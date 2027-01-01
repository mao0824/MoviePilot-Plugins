"""
做种诊断与迁移 (SeedDoctor) — MoviePilot v3 插件

【核心能力】
  1. 全览诊断 : 扫描 MoviePilot 已配置的全部 qBittorrent / Transmission 下载器,
                按 Tracker 域名汇总健康分布(正常 / 未注册 / 超时 / 服务端异常 / 文件丢失)。
  2. 安全迁移 : 站点换域名 / 换 Tracker 前缀 / 换 Passkey 时,先干跑预览(脱敏展示),
                再批量替换(自动兼容 qBT v4/v5 editTracker 与 Transmission tracker_replace),
                每次替换自动保存**回滚快照**,支持一键无损撤回;默认平滑汇报避免触发新站限流。
  3. 废种分诊 : 跨下载器 + 跨站点双向路径包含校验(``content_path``),自动将异常种子分为:
                - 独占目录废种(可安全连文件删除,并预估释放空间)
                - 共享目录废种(正被其他存活种引用,后端强制 delete_files=False 保护辅种)
                - 受保护路径废种(命中保护路径前缀如媒体库,强制仅删条目不动盘)
                清理按每批 50 个分批执行,避免下载器阻塞或 IO 尖峰。
  4. 定时巡检 : 可选定时扫描,当某域名 Tracker 批量未注册/超时达到阈值时发送汇总提醒(去重防骚扰)。

【安全红线】
  * 所有 Tracker URL 展示与日志一律脱敏 passkey / token / sign / authkey;
  * 共享目录与受保护路径的种子在后端二次硬校验,即便前端伪造参数也绝不删盘;
  * 所有破坏性操作必须先预览再显式确认,默认干跑,不自动删种。
"""

import ipaddress
import json
import os
import posixpath
import re
import socket
import ssl
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple
from urllib.parse import urlsplit

from apscheduler.triggers.cron import CronTrigger
from pydantic import BaseModel

from app import schemas
from app.log import logger
from app.plugins import _PluginBase

try:
    from app.schemas.types import MessageType
    _MSG_TYPE = getattr(MessageType, "Plugin", None)
except Exception:  # pragma: no cover
    _MSG_TYPE = None

try:
    from app.schemas.types import NotificationChannel
except Exception:  # pragma: no cover
    NotificationChannel = None


# 常见「未注册 / 已删除 / 不存在」Tracker 报错关键词(中英文主流 PT 架构)
UNREGISTERED_PATTERNS = (
    "未在站点注册",
    "未注册",
    "unregistered",
    "not registered",
    "torrent not found",
    "torrent does not exist",
    "not exist",
    "not authorized",
    "deleted",
    "banned",
    "invalid info_hash",
    "unknown torrent",
)

TIMEOUT_PATTERNS = (
    "timed out",
    "timeout",
    "connection refused",
    "host not found",
    "could not resolve",
    "unreachable",
    "ssl",
    "handshake",
    "502",
    "503",
    "504",
    "bad gateway",
)

# 脱敏正则:隐藏 URL 查询参数与路径中的 passkey / credential / token / authkey / key / sign
_SECRET_QS_RE = re.compile(
    r"([?&](?:passkey|credential|token|authkey|auth|key|sign|secret|pid)=)([^&#\s]+)",
    re.I,
)
_SECRET_PATH_RE = re.compile(r"(/(?:announce(?:\.php)?|tracker)/)([0-9a-fA-F]{16,64})(/|$)")

BATCH_DELETE_SIZE = 50
MAX_HISTORY_RECORDS = 30
MAX_SNAPSHOTS = 15


def mask_tracker_url(url: str) -> str:
    """脱敏 Tracker URL 中的 passkey/token,保留域名与路径结构以便核对。"""
    text = str(url or "").strip()
    if not text:
        return ""

    def _mask_qs(m: re.Match) -> str:
        val = m.group(2)
        shown = (val[:4] + "***" + val[-3:]) if len(val) > 10 else "***"
        return m.group(1) + shown

    def _mask_path(m: re.Match) -> str:
        val = m.group(2)
        return m.group(1) + val[:4] + "***" + val[-3:] + m.group(3)

    text = _SECRET_QS_RE.sub(_mask_qs, text)
    text = _SECRET_PATH_RE.sub(_mask_path, text)
    return text


def extract_tracker_host(url: str) -> str:
    """从 Tracker URL 提取小写主机名(非 HTTP/UDP 协议返回空)。"""
    raw = str(url or "").strip()
    if not raw or raw.startswith("**"):
        return ""
    try:
        host = (urlsplit(raw).hostname or "").lower().strip(".")
        return host
    except Exception:
        return ""


def normalize_path(path: str) -> str:
    """把下载器返回的 content_path / save_path 规范化为统一 POSIX 路径用于前缀包含比对。"""
    raw = str(path or "").strip().replace("\\", "/")
    if not raw:
        return ""
    norm = posixpath.normpath(raw)
    if norm == ".":
        return ""
    return norm.rstrip("/") or "/"


def paths_overlap(a: str, b: str) -> bool:
    """双向路径包含判定:同一路径,或一方是另一方的子路径,均视为共享磁盘文件。

    ⚠️ 必须加路径边界 ``/``:``/data/movie`` 与 ``/data/movie2`` 不是共享关系。
    """
    na, nb = normalize_path(a), normalize_path(b)
    if not na or not nb:
        return False
    if na == nb:
        return True
    return na.startswith(nb + "/") or nb.startswith(na + "/")


def classify_tracker_status(status: str, msg: str, torrent_state: str = "") -> str:
    """将下载器原始 Tracker 状态归类为统一诊断枚举:
    ``working`` | ``unregistered`` | ``timeout`` | ``missing_files`` | ``error`` | ``disabled`` | ``unknown``
    """
    st_t = str(torrent_state or "").lower()
    if st_t == "missingfiles":
        return "missing_files"
    st = str(status or "").lower()
    low_msg = str(msg or "").lower()
    if st == "working":
        return "working"
    if st == "disabled":
        return "disabled"
    if any(p in low_msg for p in UNREGISTERED_PATTERNS):
        return "unregistered"
    if any(p in low_msg for p in TIMEOUT_PATTERNS):
        return "timeout"
    if st in ("error", "not_working"):
        return "error"
    if st in ("updating", "not_contacted"):
        return "unknown"
    return "unknown"


def parse_protected_prefixes(text: str) -> List[str]:
    """解析用户配置的受保护路径前缀(每行或逗号分隔),命中者强制禁止删盘。"""
    out: List[str] = []
    for raw in re.split(r"[\r\n,，]+", str(text or "")):
        p = normalize_path(raw)
        if p and p != "/" and p not in out:
            out.append(p)
    return out


def is_path_protected(path: str, prefixes: Sequence[str]) -> bool:
    norm = normalize_path(path)
    if not norm:
        return False
    for pref in prefixes:
        if norm == pref or norm.startswith(pref + "/"):
            return True
    return False


_HOST_RE = re.compile(r"^[a-z0-9.-]+$")


def _is_non_public_ip(ip_str: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return True
    return (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_reserved
        or addr.is_multicast
        or addr.is_unspecified
    )


def validate_public_host(host: str) -> Tuple[bool, str, List[str]]:
    """校验待诊断的 Tracker 域名是否为合法公网地址(防止 SSRF 探测内网)。

    返回 ``(ok, error_message, resolved_ips)``。
    DNS 解析失败时返回 ``(True, "", [])``，交由后续探测输出「域名无法解析」结论。
    """
    raw = str(host or "").strip().lower().strip(".")
    if not raw or raw == "(无 tracker)":
        return False, "无效的 Tracker 域名", []
    if raw == "localhost" or raw.endswith(".localhost") or raw.endswith(".local"):
        return False, "出于安全限制，仅允许诊断公网 Tracker 域名", []
    if len(raw) > 253 or ".." in raw or raw.startswith("-") or raw.endswith("-") or not _HOST_RE.match(raw):
        return False, "Tracker 域名格式不合法", []

    # 若本身是 IP 字面量, 直接检查公网属性
    try:
        ipaddress.ip_address(raw)
        if _is_non_public_ip(raw):
            return False, "出于安全限制，仅允许诊断公网 Tracker 域名", []
        return True, "", [raw]
    except ValueError:
        pass

    try:
        infos = socket.getaddrinfo(raw, 443, type=socket.SOCK_STREAM)
    except Exception:
        return True, "", []

    ips = sorted({info[4][0] for info in infos if info and info[4]})
    for ip_str in ips:
        if _is_non_public_ip(ip_str):
            return False, "出于安全限制，仅允许诊断公网 Tracker 域名", []
    return True, "", ips


def classify_diagnose_verdict(
    direct_ok: bool,
    proxy_configured: bool,
    proxy_ok: Optional[bool],
    dns_ok: bool,
) -> Dict[str, Any]:
    """根据 DNS、直连与代理探测结果输出可读诊断结论与建议。"""
    if not dns_ok and not proxy_ok:
        return {
            "severity": "error",
            "verdict": "域名无法解析",
            "advice": "DNS 无法解析该域名（且代理未连通），请确认站点是否已更换域名或停服。",
            "suggest_migrate": True,
        }
    if direct_ok:
        return {
            "severity": "success",
            "verdict": "直连正常",
            "advice": "当前网络直连该 Tracker 正常。若个别种子仍提示超时，可能是偶发抖动，可稍后重新汇报观察。",
            "suggest_migrate": False,
        }
    if proxy_configured and proxy_ok:
        return {
            "severity": "warning",
            "verdict": "直连受阻，但代理可达",
            "advice": "站点本身存活，但下载器直连被阻断或握手超时。建议前往站点查看是否有官方备用/直连 Tracker 域名，然后点击「去换域名」批量迁移。",
            "suggest_migrate": True,
        }
    if proxy_configured and not proxy_ok:
        return {
            "severity": "error",
            "verdict": "直连与代理均不可达",
            "advice": "直连和代理均无法连通该 Tracker，可能是站点维护中或已更换域名，请先核实站点公告，切勿贸然删种。",
            "suggest_migrate": True,
        }
    return {
        "severity": "warning",
        "verdict": "直连不可达（未配置代理对照）",
        "advice": "直连探测失败，且未检测到 MoviePilot 代理配置可供对照。建议核实站点公告是否提供备用域名，或检查网络连通性。",
        "suggest_migrate": True,
    }


def _format_probe_error(exc: Exception) -> str:
    msg = str(exc or "").lower()
    name = type(exc).__name__.lower()
    if "ssl" in msg or "handshake" in msg or "certificate" in msg or "ssl" in name:
        return "SSL 握手超时或失败"
    if "timed out" in msg or "timeout" in msg or "timeout" in name:
        return "连接超时"
    if "refused" in msg:
        return "连接被拒绝"
    if "name or service not known" in msg or "getaddrinfo" in msg or "nodename" in msg:
        return "DNS 解析失败"
    if "reset" in msg:
        return "连接被重置"
    if "proxy" in msg:
        return "代理连接失败"
    return f"连接异常（{type(exc).__name__}）"


def _get_mp_proxy_url() -> Optional[str]:
    """读取 MoviePilot 配置的代理地址(仅用于内部探测请求, 绝不在响应或日志中回显)。"""
    raw: Any = None
    try:
        from app.core.config import settings
        raw = getattr(settings, "PROXY_HOST", None)
    except Exception:
        raw = None

    if not raw:
        for env_key in ("PROXY_HOST", "HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"):
            val = os.environ.get(env_key)
            if val:
                raw = val
                break

    if isinstance(raw, dict):
        raw = raw.get("https") or raw.get("http") or ""
    text = str(raw or "").strip()
    if not text:
        return None
    if "://" not in text:
        text = "http://" + text
    return text


def _probe_tracker_endpoint(
    url: str,
    proxy_url: Optional[str] = None,
    timeout: Tuple[int, int] = (4, 5),
) -> Dict[str, Any]:
    """无凭据探测 Tracker 端点可达性(仅请求不含 passkey 的基础路径)。"""
    headers = {"User-Agent": "qBittorrent/5.2.4"}
    t0 = time.monotonic()
    try:
        import requests  # type: ignore

        sess = requests.Session()
        sess.trust_env = False
        kwargs: Dict[str, Any] = {
            "headers": headers,
            "timeout": timeout,
            "allow_redirects": False,
        }
        if proxy_url:
            kwargs["proxies"] = {"http": proxy_url, "https": proxy_url}
        try:
            resp = sess.get(url, **kwargs)
            code = int(resp.status_code)
            ms = int((time.monotonic() - t0) * 1000)
            if code < 500:
                return {"ok": True, "status": code, "ms": ms, "error": ""}
            return {"ok": False, "status": code, "ms": ms, "error": f"HTTP {code}"}
        finally:
            sess.close()
    except ImportError:
        import urllib.error
        import urllib.request

        handlers: List[Any] = [
            urllib.request.HTTPSHandler(context=ssl.create_default_context()),
            urllib.request.ProxyHandler({"http": proxy_url, "https": proxy_url} if proxy_url else {}),
        ]
        opener = urllib.request.build_opener(*handlers)
        req = urllib.request.Request(url, headers=headers)
        try:
            with opener.open(req, timeout=timeout[1]) as resp:
                code = int(getattr(resp, "status", 200))
                ms = int((time.monotonic() - t0) * 1000)
                if code < 500:
                    return {"ok": True, "status": code, "ms": ms, "error": ""}
                return {"ok": False, "status": code, "ms": ms, "error": f"HTTP {code}"}
        except urllib.error.HTTPError as e:
            code = int(e.code)
            ms = int((time.monotonic() - t0) * 1000)
            if code < 500:
                return {"ok": True, "status": code, "ms": ms, "error": ""}
            return {"ok": False, "status": code, "ms": ms, "error": f"HTTP {code}"}
        except Exception as e:
            ms = int((time.monotonic() - t0) * 1000)
            return {"ok": False, "status": None, "ms": ms, "error": _format_probe_error(e)}
    except Exception as e:
        ms = int((time.monotonic() - t0) * 1000)
        return {"ok": False, "status": None, "ms": ms, "error": _format_probe_error(e)}


def build_triage_groups(
    all_torrents: Sequence[Dict[str, Any]],
    candidate_keys: Set[Tuple[str, str]],
    protected_prefixes: Sequence[str],
) -> Dict[str, List[Dict[str, Any]]]:
    """核心安全分诊引擎:将候选废种安全分为 ``exclusive`` / ``shared`` / ``protected`` 三组。

    :param all_torrents: 全下载器所有种子(用于跨下载器 + 跨站点路径引用保护)
    :param candidate_keys: 命中本次清理条件的 ``(downloader, hash)`` 集合
    :param protected_prefixes: 受保护路径前缀(如 ``/media`` 媒体库目录)
    """
    # 所有「非本次候选删除」的种子都视为受保护的存活引用
    survivors: List[Dict[str, Any]] = [
        t for t in all_torrents
        if (t["downloader"], t["hash"]) not in candidate_keys
    ]
    # 另外:如果本次候选里有两个不同种子指向同一路径,为了保守起见,只要同一路径
    # 被任一存活种子占用即入 shared;若仅在候选内部共享且无存活引用,也安全标出
    exclusive: List[Dict[str, Any]] = []
    shared: List[Dict[str, Any]] = []
    protected: List[Dict[str, Any]] = []

    for t in all_torrents:
        key = (t["downloader"], t["hash"])
        if key not in candidate_keys:
            continue
        cpath = normalize_path(t.get("content_path") or t.get("save_path") or "")
        item = {
            "downloader": t["downloader"],
            "downloader_type": t.get("downloader_type", ""),
            "hash": t["hash"],
            "name": t.get("name") or t["hash"][:12],
            "size": int(t.get("size") or 0),
            "state": t.get("state") or "",
            "category": t.get("category") or "",
            "content_path": cpath,
            "save_path": normalize_path(t.get("save_path") or ""),
            "tracker_host": t.get("primary_host") or "",
            "issue": t.get("issue") or "error",
            "issue_msg": t.get("issue_msg") or "",
            "shared_with": [],
            "can_delete_files": False,
            "group": "protected",
        }

        if not cpath or is_path_protected(cpath, protected_prefixes):
            item["group"] = "protected"
            item["can_delete_files"] = False
            protected.append(item)
            continue

        # 双向路径包含比对:检查是否与任何存活种子共享目录/文件
        refs = []
        for s in survivors:
            spath = normalize_path(s.get("content_path") or "")
            if spath and paths_overlap(cpath, spath):
                refs.append({
                    "downloader": s["downloader"],
                    "name": s.get("name") or s["hash"][:12],
                    "host": s.get("primary_host") or "",
                })
                if len(refs) >= 3:
                    break

        if refs:
            item["group"] = "shared"
            item["shared_with"] = refs
            item["can_delete_files"] = False
            shared.append(item)
        else:
            item["group"] = "exclusive"
            item["can_delete_files"] = True
            exclusive.append(item)

    exclusive.sort(key=lambda x: -x["size"])
    shared.sort(key=lambda x: -x["size"])
    protected.sort(key=lambda x: -x["size"])
    return {"exclusive": exclusive, "shared": shared, "protected": protected}


# ===========================================================================
# 下载器统一适配器(同时兼容 qBittorrent v4/v5 与 Transmission 3/4)
# ===========================================================================
class _BaseAdapter:
    dtype: str = ""

    def __init__(self, name: str, instance: Any):
        self.name = name
        self.instance = instance

    def list_torrents_with_trackers(self) -> List[Dict[str, Any]]:
        raise NotImplementedError

    def edit_tracker(self, torrent_hash: str, old_url: str, new_url: str,
                     tracker_id: Optional[int] = None) -> Tuple[bool, str]:
        raise NotImplementedError

    def reannounce(self, hashes: List[str]) -> bool:
        return False

    def delete_torrents(self, hashes: List[str], delete_files: bool) -> Tuple[bool, str]:
        raise NotImplementedError


class _QbtAdapter(_BaseAdapter):
    dtype = "qbittorrent"

    def _client(self):
        qbc = getattr(self.instance, "qbc", None)
        if not qbc and hasattr(self.instance, "reconnect"):
            self.instance.reconnect()
            qbc = getattr(self.instance, "qbc", None)
        if not qbc:
            raise RuntimeError(f"qBittorrent 下载器「{self.name}」未连接")
        return qbc

    @staticmethod
    def _qbt_status_str(code: Any) -> str:
        mapping = {0: "disabled", 1: "not_contacted", 2: "working", 3: "updating", 4: "not_working"}
        try:
            c = int(code)
            return mapping.get(c, "error" if c >= 4 else "unknown")
        except Exception:
            return "unknown"

    def list_torrents_with_trackers(self) -> List[Dict[str, Any]]:
        qbc = self._client()
        raw_torrents = qbc.torrents_info() or []

        def _fetch_one(t: Any) -> Dict[str, Any]:
            h = str(t.get("hash") or "")
            state = str(t.get("state") or "")
            trackers_out: List[Dict[str, Any]] = []
            try:
                raw_tr = qbc.torrents_trackers(torrent_hash=h) or []
            except Exception as e:
                raw_tr = []
                logger.debug(f"【SeedDoctor】读取 {self.name} 种子 {h[:8]} trackers 失败:{e}")
            for tr in raw_tr:
                u = str(tr.get("url") or "")
                host = extract_tracker_host(u)
                if not host:
                    continue
                st_str = self._qbt_status_str(tr.get("status"))
                msg = str(tr.get("msg") or "").strip()
                trackers_out.append({
                    "id": None,
                    "url": u,
                    "masked_url": mask_tracker_url(u),
                    "host": host,
                    "status": st_str,
                    "kind": classify_tracker_status(st_str, msg, state),
                    "msg": msg,
                })
            if not trackers_out and t.get("tracker"):
                u = str(t.get("tracker") or "")
                host = extract_tracker_host(u)
                if host:
                    trackers_out.append({
                        "id": None,
                        "url": u,
                        "masked_url": mask_tracker_url(u),
                        "host": host,
                        "status": "unknown",
                        "kind": classify_tracker_status("unknown", "", state),
                        "msg": "",
                    })
            return _summarize_torrent(
                downloader=self.name,
                dtype=self.dtype,
                torrent_hash=h,
                name=str(t.get("name") or ""),
                size=int(t.get("size") or t.get("total_size") or 0),
                state=state,
                progress=float(t.get("progress") or 0.0),
                ratio=float(t.get("ratio") or 0.0),
                category=str(t.get("category") or ""),
                tags=str(t.get("tags") or ""),
                save_path=str(t.get("save_path") or ""),
                content_path=str(t.get("content_path") or t.get("save_path") or ""),
                trackers=trackers_out,
            )

        # 并发拉取单种 trackers(8 线程,2000 种子约 3~5 秒)
        out: List[Dict[str, Any]] = []
        with ThreadPoolExecutor(max_workers=8) as pool:
            futs = [pool.submit(_fetch_one, t) for t in raw_torrents]
            for fut in as_completed(futs):
                out.append(fut.result())
        return out

    def edit_tracker(self, torrent_hash: str, old_url: str, new_url: str,
                     tracker_id: Optional[int] = None) -> Tuple[bool, str]:
        qbc = self._client()
        # 优先使用 qbittorrentapi 原生方法;qBT 5.2+ 参数改为 url/newUrl,旧库传 origUrl 会报 400
        try:
            qbc.torrents_edit_tracker(torrent_hash=torrent_hash, original_url=old_url, new_url=new_url)
            return True, ""
        except Exception as e1:
            try:
                # 兜底直调 v5.2+ WebAPI 参数名: hash / url / newUrl
                qbc._post(_name="torrents", _method="editTracker",
                          data={"hash": torrent_hash, "url": old_url, "newUrl": new_url})
                return True, ""
            except Exception as e2:
                return False, f"{e1} | v5回退: {e2}"

    def reannounce(self, hashes: List[str]) -> bool:
        if not hashes:
            return True
        try:
            qbc = self._client()
            for i in range(0, len(hashes), 50):
                qbc.torrents_reannounce(torrent_hashes=hashes[i:i + 50])
            return True
        except Exception as e:
            logger.warn(f"【SeedDoctor】qBT {self.name} reannounce 失败:{e}")
            return False

    def delete_torrents(self, hashes: List[str], delete_files: bool) -> Tuple[bool, str]:
        if not hashes:
            return True, ""
        try:
            qbc = self._client()
            for i in range(0, len(hashes), BATCH_DELETE_SIZE):
                qbc.torrents_delete(delete_files=bool(delete_files),
                                    torrent_hashes=hashes[i:i + BATCH_DELETE_SIZE])
            return True, ""
        except Exception as e:
            return False, str(e)


class _TrAdapter(_BaseAdapter):
    dtype = "transmission"

    def _client(self):
        trc = getattr(self.instance, "trc", None)
        if not trc and hasattr(self.instance, "reconnect"):
            self.instance.reconnect()
            trc = getattr(self.instance, "trc", None)
        if not trc:
            raise RuntimeError(f"Transmission 下载器「{self.name}」未连接")
        return trc

    def list_torrents_with_trackers(self) -> List[Dict[str, Any]]:
        trc = self._client()
        args = [
            "id", "hashString", "name", "totalSize", "downloadDir", "files",
            "trackers", "trackerStats", "status", "percentDone", "labels",
            "uploadRatio", "error", "errorString",
        ]
        raw_torrents = trc.get_torrents(arguments=args) or []
        out: List[Dict[str, Any]] = []
        for t in raw_torrents:
            fields = getattr(t, "_fields", {}) or {}
            h = str(getattr(t, "hashString", None) or fields.get("hashString") or "")
            name = str(getattr(t, "name", None) or fields.get("name") or "")
            save_path = str(getattr(t, "download_dir", None) or fields.get("downloadDir") or "")
            files = fields.get("files") or []
            top_seg = ""
            if files and isinstance(files, list):
                first_name = str((files[0] or {}).get("name") or "").replace("\\", "/")
                top_seg = first_name.split("/")[0] if first_name else ""
            content_path = posixpath.join(save_path.rstrip("/"), top_seg) if (save_path and top_seg) else save_path

            err_code = int(fields.get("error") or 0)
            err_str = str(fields.get("errorString") or "")
            state = "missingFiles" if (err_code == 3 and "no data" in err_str.lower()) else str(getattr(t, "status", ""))

            stats = fields.get("trackerStats") or []
            trackers_out: List[Dict[str, Any]] = []
            for st in stats:
                u = str(st.get("announce") or "")
                host = extract_tracker_host(u)
                if not host:
                    continue
                ok = bool(st.get("lastAnnounceSucceeded"))
                has_announced = bool(st.get("hasAnnounced"))
                res_msg = str(st.get("lastAnnounceResult") or "").strip()
                st_str = "working" if ok else ("not_working" if has_announced else "not_contacted")
                trackers_out.append({
                    "id": st.get("id"),
                    "url": u,
                    "masked_url": mask_tracker_url(u),
                    "host": host,
                    "status": st_str,
                    "kind": classify_tracker_status(st_str, res_msg, state),
                    "msg": res_msg,
                })
            labels = fields.get("labels") or []
            out.append(_summarize_torrent(
                downloader=self.name,
                dtype=self.dtype,
                torrent_hash=h,
                name=name,
                size=int(fields.get("totalSize") or 0),
                state=state,
                progress=float(fields.get("percentDone") or 0.0),
                ratio=float(fields.get("uploadRatio") or 0.0),
                category="",
                tags=",".join(str(x) for x in labels),
                save_path=save_path,
                content_path=content_path,
                trackers=trackers_out,
            ))
        return out

    def edit_tracker(self, torrent_hash: str, old_url: str, new_url: str,
                     tracker_id: Optional[int] = None) -> Tuple[bool, str]:
        trc = self._client()
        try:
            if tracker_id is not None:
                trc.change_torrent(ids=[torrent_hash], tracker_replace=(int(tracker_id), new_url))
                return True, ""
            # 没传 tracker_id 时先查当前 tracker_list 做精确替换
            t = trc.get_torrent(torrent_hash, arguments=["id", "trackers"])
            trs = (getattr(t, "_fields", {}) or {}).get("trackers") or []
            for tr in trs:
                if tr.get("announce") == old_url and tr.get("id") is not None:
                    trc.change_torrent(ids=[torrent_hash], tracker_replace=(int(tr["id"]), new_url))
                    return True, ""
            return False, "未找到匹配的 Tracker URL"
        except Exception as e:
            return False, str(e)

    def reannounce(self, hashes: List[str]) -> bool:
        if not hashes:
            return True
        try:
            trc = self._client()
            for i in range(0, len(hashes), 50):
                trc.reannounce_torrent(ids=hashes[i:i + 50])
            return True
        except Exception as e:
            logger.warn(f"【SeedDoctor】TR {self.name} reannounce 失败:{e}")
            return False

    def delete_torrents(self, hashes: List[str], delete_files: bool) -> Tuple[bool, str]:
        if not hashes:
            return True, ""
        try:
            trc = self._client()
            for i in range(0, len(hashes), BATCH_DELETE_SIZE):
                trc.remove_torrent(ids=hashes[i:i + BATCH_DELETE_SIZE], delete_data=bool(delete_files))
            return True, ""
        except Exception as e:
            return False, str(e)


def _summarize_torrent(
    *,
    downloader: str,
    dtype: str,
    torrent_hash: str,
    name: str,
    size: int,
    state: str,
    progress: float,
    ratio: float,
    category: str,
    tags: str,
    save_path: str,
    content_path: str,
    trackers: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """把单种的多个 Tracker 综合为一种整体健康结论。"""
    primary_host = trackers[0]["host"] if trackers else ""
    if str(state or "").lower() == "missingfiles":
        issue, issue_msg = "missing_files", "本地文件丢失 (missingFiles)"
    elif any(tr["kind"] == "working" for tr in trackers):
        issue, issue_msg = "working", ""
    else:
        # 优先按严重程度归因:unregistered > timeout > error > unknown
        prio = {"unregistered": 0, "timeout": 1, "error": 2, "unknown": 3, "disabled": 4}
        ranked = sorted(trackers, key=lambda x: prio.get(x["kind"], 9))
        if ranked:
            issue, issue_msg = ranked[0]["kind"], ranked[0]["msg"]
            primary_host = ranked[0]["host"]
        else:
            issue, issue_msg = "unknown", ""

    return {
        "downloader": downloader,
        "downloader_type": dtype,
        "hash": torrent_hash,
        "name": name,
        "size": size,
        "state": state,
        "progress": progress,
        "ratio": ratio,
        "category": category,
        "tags": tags,
        "save_path": normalize_path(save_path),
        "content_path": normalize_path(content_path),
        "primary_host": primary_host,
        "issue": issue,
        "issue_msg": issue_msg,
        "trackers": trackers,
    }


# ===========================================================================
# 请求体 Schema
# ===========================================================================
class MigratePreviewPayload(BaseModel):
    downloaders: List[str] = []
    old_pattern: str = ""
    new_pattern: str = ""
    mode: str = "prefix"          # prefix | host | contains


class MigrateApplyPayload(BaseModel):
    downloaders: List[str] = []
    old_pattern: str = ""
    new_pattern: str = ""
    mode: str = "prefix"
    reannounce: bool = False
    reannounce_limit: int = 20


class RollbackPayload(BaseModel):
    snapshot_id: str = ""


class TriageScanPayload(BaseModel):
    downloaders: List[str] = []
    host: str = ""
    issues: List[str] = ["unregistered"]    # unregistered | timeout | missing_files | error


class TriageDeleteItem(BaseModel):
    downloader: str
    hash: str


class TriageExecutePayload(BaseModel):
    items: List[TriageDeleteItem] = []
    delete_files: bool = False


class DiagnosePayload(BaseModel):
    host: str = ""


class ConfigPayload(BaseModel):
    enabled: Optional[bool] = None
    patrol_enabled: Optional[bool] = None
    notify: Optional[bool] = None
    notify_channel: Optional[str] = None
    cron: Optional[str] = None
    alert_threshold: Optional[int] = None
    protected_paths: Optional[str] = None
    debug: Optional[bool] = None


# ===========================================================================
# 插件主体
# ===========================================================================
class SeedDoctor(_PluginBase):
    plugin_name = "做种诊断与迁移"
    plugin_desc = "PT 站点换域名/Tracker 批量替换(带干跑与一键回滚)、跨下载器路径共享保护的废种安全分诊，以及 Tracker 批量异常巡检。"
    plugin_icon = "https://raw.githubusercontent.com/mao0824/MoviePilot-Plugins/main/icons/seed-doctor.png"
    plugin_version = "1.0.2"
    plugin_author = "Niven"
    author_url = "https://github.com/mao0824"
    plugin_config_prefix = "seeddoctor_"
    plugin_order = 56
    auth_level = 1

    _enabled: bool = True
    _patrol_enabled: bool = False
    _notify: bool = True
    _notify_channel: str = ""
    _cron: str = "30 9 * * *"
    _alert_threshold: int = 10
    _protected_paths: str = "/media"
    _debug: bool = False

    _scan_lock = threading.Lock()
    _cache_lock = threading.Lock()
    _scan_cache: Dict[str, Any] = {}
    _scan_ttl: int = 120

    def init_plugin(self, config: dict = None):
        cfg = config or {}
        self._enabled = bool(cfg.get("enabled", True))
        self._patrol_enabled = bool(cfg.get("patrol_enabled", False))
        self._notify = cfg.get("notify", True)
        self._notify_channel = (cfg.get("notify_channel") or "").strip()
        self._cron = (cfg.get("cron") or "30 9 * * *").strip()
        try:
            self._alert_threshold = max(1, min(5000, int(cfg.get("alert_threshold") or 10)))
        except Exception:
            self._alert_threshold = 10
        self._protected_paths = str(cfg.get("protected_paths") if cfg.get("protected_paths") is not None else "/media").strip()
        self._debug = bool(cfg.get("debug", False))
        logger.info(
            f"【SeedDoctor】初始化完成: 启用={self._enabled} | 定时巡检={self._patrol_enabled}"
            f"({self._cron}) | 保护路径={parse_protected_prefixes(self._protected_paths)}"
        )

    def get_state(self) -> bool:
        return self._enabled

    @staticmethod
    def get_render_mode() -> Tuple[str, str]:
        return "vue", "dist/assets"

    def get_service(self) -> List[Dict[str, Any]]:
        if not self._enabled or not self._patrol_enabled:
            return []
        if len([x for x in (self._cron or "").split() if x]) != 5:
            return []
        return [{
            "id": "SeedDoctorPatrol",
            "name": "做种诊断与迁移-异常巡检",
            "trigger": CronTrigger.from_crontab(self._cron),
            "func": self.run_patrol,
            "kwargs": {},
        }]

    def get_api(self) -> List[Dict[str, Any]]:
        return [
            {"path": "/overview", "endpoint": self.api_overview, "methods": ["GET"],
             "auth": "bear", "summary": "全览诊断(下载器列表 + Tracker 域名健康分布)"},
            {"path": "/diagnose", "endpoint": self.api_diagnose, "methods": ["POST"],
             "auth": "bear", "summary": "Tracker 域名连通性诊断(DNS + 直连 vs 代理)"},
            {"path": "/migrate/preview", "endpoint": self.api_migrate_preview, "methods": ["POST"],
             "auth": "bear", "summary": "Tracker 批量替换干跑预览"},
            {"path": "/migrate/apply", "endpoint": self.api_migrate_apply, "methods": ["POST"],
             "auth": "bear", "summary": "执行 Tracker 批量替换并存回滚快照"},
            {"path": "/migrate/rollback", "endpoint": self.api_migrate_rollback, "methods": ["POST"],
             "auth": "bear", "summary": "按快照一键无损回滚 Tracker 替换"},
            {"path": "/triage/scan", "endpoint": self.api_triage_scan, "methods": ["POST"],
             "auth": "bear", "summary": "废种安全分诊(跨下载器路径共享校验)"},
            {"path": "/triage/execute", "endpoint": self.api_triage_execute, "methods": ["POST"],
             "auth": "bear", "summary": "分批执行废种清理(后端二次安全护栏)"},
            {"path": "/history", "endpoint": self.api_history, "methods": ["GET"],
             "auth": "bear", "summary": "操作审计历史与可回滚快照列表"},
            {"path": "/config", "endpoint": self.api_config, "methods": ["GET"],
             "auth": "bear", "summary": "读取插件配置"},
            {"path": "/config/save", "endpoint": self.api_config_save, "methods": ["POST"],
             "auth": "bear", "summary": "保存插件配置"},
            {"path": "/test_notify", "endpoint": self.api_test_notify, "methods": ["POST"],
             "auth": "bear", "summary": "发送测试通知"},
        ]

    def get_form(self) -> Tuple[List[dict], Dict[str, Any]]:
        return [], {
            "enabled": True,
            "patrol_enabled": False,
            "notify": True,
            "notify_channel": "",
            "cron": "30 9 * * *",
            "alert_threshold": 10,
            "protected_paths": "/media",
            "debug": False,
        }

    def get_page(self) -> List[dict]:
        return []

    def stop_service(self) -> None:
        pass

    # =====================================================================
    # 下载器发现与全量扫描(带短期 TTL 缓存,避免切页签反复全扫)
    # =====================================================================
    def _adapters(self) -> Dict[str, _BaseAdapter]:
        out: Dict[str, _BaseAdapter] = {}
        try:
            from app.helper.downloader import DownloaderHelper
            svcs = DownloaderHelper().get_services() or {}
        except Exception as e:
            logger.error(f"【SeedDoctor】获取 MoviePilot 下载器列表失败:{e}")
            return out
        for name, svc in svcs.items():
            inst = getattr(svc, "instance", None)
            if not inst:
                continue
            dtype = str(getattr(svc, "type", "") or "").lower()
            if dtype == "qbittorrent" or hasattr(inst, "qbc"):
                out[name] = _QbtAdapter(name, inst)
            elif dtype == "transmission" or hasattr(inst, "trc"):
                out[name] = _TrAdapter(name, inst)
        return out

    def _scan_all(self, force: bool = False) -> Dict[str, Any]:
        now = time.time()
        if not force:
            with self._cache_lock:
                if self._scan_cache and now - self._scan_cache.get("ts", 0) < self._scan_ttl:
                    return self._scan_cache

        adapters = self._adapters()
        torrents: List[Dict[str, Any]] = []
        dl_meta: List[Dict[str, Any]] = []
        for name, adp in adapters.items():
            t0 = time.time()
            try:
                rows = adp.list_torrents_with_trackers()
                torrents.extend(rows)
                dl_meta.append({
                    "name": name, "type": adp.dtype, "ok": True,
                    "count": len(rows), "total_size": sum(r["size"] for r in rows),
                    "elapsed_ms": int((time.time() - t0) * 1000), "error": None,
                })
            except Exception as e:
                logger.warn(f"【SeedDoctor】扫描下载器 {name} 失败:{e}")
                dl_meta.append({
                    "name": name, "type": adp.dtype, "ok": False,
                    "count": 0, "total_size": 0, "elapsed_ms": 0, "error": str(e),
                })

        snap = {
            "ts": time.time(),
            "scanned_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "downloaders": dl_meta,
            "torrents": torrents,
        }
        with self._cache_lock:
            self._scan_cache = snap
        logger.info(
            f"【SeedDoctor】扫描完成: 下载器 {len(dl_meta)} 个 | 种子 {len(torrents)} 个"
        )
        return snap

    def _invalidate_cache(self) -> None:
        with self._cache_lock:
            self._scan_cache = {}

    # =====================================================================
    # API 1: 全览诊断
    # =====================================================================
    def api_overview(self, force: int = 0):
        try:
            snap = self._scan_all(force=bool(force))
            torrents = snap["torrents"]
            by_host: Dict[str, Dict[str, Any]] = {}
            summary = {"total": len(torrents), "working": 0, "unregistered": 0,
                       "timeout": 0, "missing_files": 0, "error": 0, "unknown": 0}
            for t in torrents:
                issue = t["issue"]
                summary[issue] = summary.get(issue, 0) + 1
                host = t.get("primary_host") or "(无 Tracker)"
                rec = by_host.setdefault(host, {
                    "host": host, "total": 0, "total_size": 0,
                    "working": 0, "unregistered": 0, "timeout": 0,
                    "missing_files": 0, "error": 0, "unknown": 0,
                    "downloaders": set(), "sample_url": "", "sample_msg": "",
                })
                rec["total"] += 1
                rec["total_size"] += t["size"]
                rec[issue] = rec.get(issue, 0) + 1
                rec["downloaders"].add(t["downloader"])
                if not rec["sample_url"] and t["trackers"]:
                    rec["sample_url"] = t["trackers"][0]["masked_url"]
                if not rec["sample_msg"] and t["issue_msg"]:
                    rec["sample_msg"] = t["issue_msg"]

            hosts = []
            for rec in by_host.values():
                rec["downloaders"] = sorted(rec["downloaders"])
                rec["abnormal"] = rec["unregistered"] + rec["timeout"] + rec["missing_files"] + rec["error"]
                hosts.append(rec)
            hosts.sort(key=lambda x: (-x["abnormal"], -x["total"]))

            return schemas.Response(success=True, data={
                "scanned_at": snap["scanned_at"],
                "downloaders": snap["downloaders"],
                "summary": summary,
                "hosts": hosts,
                "protected_paths": parse_protected_prefixes(self._protected_paths),
            })
        except Exception as e:
            logger.error(f"【SeedDoctor】全览诊断失败:{e}")
            return schemas.Response(success=False, message=f"诊断失败:{e}")

    # =====================================================================
    # API 1.5: Tracker 域名连通性诊断(DNS + 直连 vs 代理)
    # =====================================================================
    def _resolve_safe_probe_path(self, host: str) -> str:
        """从缓存里判断探测路径类型(仅返回无凭据的 /announce.php 或 /announce)。"""
        with self._cache_lock:
            snap = dict(self._scan_cache) if self._scan_cache else {}
        for t in snap.get("torrents") or []:
            if (t.get("primary_host") or "").lower() != host:
                continue
            for tr in t.get("trackers") or []:
                raw_url = str(tr.get("url") or "")
                if extract_tracker_host(raw_url) == host:
                    p = (urlsplit(raw_url).path or "").lower()
                    if "announce.php" in p:
                        return "/announce.php"
                    if "announce" in p:
                        return "/announce"
        return "/announce.php"

    def api_diagnose(self, payload: DiagnosePayload):
        host = str(payload.host or "").strip().lower().strip(".")
        ok, err, ips = validate_public_host(host)
        if not ok:
            return schemas.Response(success=False, message=err)

        probe_path = self._resolve_safe_probe_path(host)
        probe_url = f"https://{host}{probe_path}"
        proxy_url = _get_mp_proxy_url()

        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                fut_direct = pool.submit(_probe_tracker_endpoint, probe_url, None, (4, 5))
                fut_proxy = pool.submit(_probe_tracker_endpoint, probe_url, proxy_url, (4, 5)) if proxy_url else None
                direct_res = fut_direct.result()
                proxy_res = fut_proxy.result() if fut_proxy is not None else None

            dns_ok = bool(ips)
            proxy_ok = bool(proxy_res.get("ok")) if proxy_res is not None else None
            verdict_info = classify_diagnose_verdict(
                direct_ok=bool(direct_res.get("ok")),
                proxy_configured=bool(proxy_url),
                proxy_ok=proxy_ok,
                dns_ok=dns_ok,
            )

            logger.info(
                f"【SeedDoctor】连通性诊断: {host} | DNS={len(ips)} IP | "
                f"直连={'OK' if direct_res.get('ok') else direct_res.get('error')}({direct_res.get('ms')}ms) | "
                f"代理={'未配置' if not proxy_url else ('OK' if proxy_ok else proxy_res.get('error'))} | "
                f"结论={verdict_info['verdict']}"
            )
            return schemas.Response(success=True, data={
                "host": host,
                "probe_path": probe_path,
                "dns": {"ok": dns_ok, "ips": ips[:6]},
                "direct": direct_res,
                "proxy": {"configured": bool(proxy_url), **(proxy_res or {})},
                "verdict": verdict_info["verdict"],
                "severity": verdict_info["severity"],
                "advice": verdict_info["advice"],
                "suggest_migrate": verdict_info["suggest_migrate"],
            })
        except Exception as e:
            logger.error(f"【SeedDoctor】连通性诊断异常:{host} | {type(e).__name__}")
            return schemas.Response(success=False, message=f"诊断失败:{_format_probe_error(e)}")

    # =====================================================================
    # API 2~4: Tracker 批量迁移(干跑预览 / 执行 / 一键回滚)
    # =====================================================================
    @staticmethod
    def _compute_new_url(url: str, old_pat: str, new_pat: str, mode: str) -> Optional[str]:
        if not old_pat or not new_pat or old_pat == new_pat:
            return None
        if mode == "prefix":
            if url.startswith(old_pat):
                return new_pat + url[len(old_pat):]
            return None
        if mode == "host":
            host = extract_tracker_host(url)
            if host == old_pat.lower().strip("."):
                return url.replace(host, new_pat.lower().strip("."), 1)
            return None
        # contains
        if old_pat in url:
            return url.replace(old_pat, new_pat, 1)
        return None

    def _plan_migration(self, downloaders: Sequence[str], old_pat: str, new_pat: str,
                        mode: str, force_scan: bool = False) -> List[Dict[str, Any]]:
        snap = self._scan_all(force=force_scan)
        dl_set = set(downloaders) if downloaders else None
        plan: List[Dict[str, Any]] = []
        for t in snap["torrents"]:
            if dl_set and t["downloader"] not in dl_set:
                continue
            for tr in t["trackers"]:
                new_u = self._compute_new_url(tr["url"], old_pat, new_pat, mode)
                if new_u and new_u != tr["url"]:
                    plan.append({
                        "downloader": t["downloader"],
                        "hash": t["hash"],
                        "name": t["name"],
                        "tracker_id": tr.get("id"),
                        "old_url": tr["url"],
                        "new_url": new_u,
                        "old_masked": mask_tracker_url(tr["url"]),
                        "new_masked": mask_tracker_url(new_u),
                    })
        return plan

    def api_migrate_preview(self, payload: MigratePreviewPayload):
        old_p = (payload.old_pattern or "").strip()
        new_p = (payload.new_pattern or "").strip()
        if not old_p or not new_p:
            return schemas.Response(success=False, message="请填写旧 Tracker 与新 Tracker")
        if old_p == new_p:
            return schemas.Response(success=False, message="新旧 Tracker 完全相同,无需替换")
        try:
            plan = self._plan_migration(payload.downloaders, old_p, new_p, payload.mode)
            by_dl: Dict[str, int] = {}
            for item in plan:
                by_dl[item["downloader"]] = by_dl.get(item["downloader"], 0) + 1
            samples = [{
                "downloader": x["downloader"], "hash": x["hash"][:10], "name": x["name"],
                "old_masked": x["old_masked"], "new_masked": x["new_masked"],
            } for x in plan[:25]]
            return schemas.Response(success=True, data={
                "matched_count": len(plan),
                "by_downloader": by_dl,
                "samples": samples,
            })
        except Exception as e:
            return schemas.Response(success=False, message=f"预览失败:{e}")

    def api_migrate_apply(self, payload: MigrateApplyPayload):
        old_p = (payload.old_pattern or "").strip()
        new_p = (payload.new_pattern or "").strip()
        if not old_p or not new_p or old_p == new_p:
            return schemas.Response(success=False, message="新旧 Tracker 参数无效")
        try:
            adapters = self._adapters()
            plan = self._plan_migration(payload.downloaders, old_p, new_p, payload.mode, force_scan=True)
            if not plan:
                return schemas.Response(success=False, message="没有匹配到任何需要替换的 Tracker")

            ok_items: List[Dict[str, Any]] = []
            failed: List[Dict[str, str]] = []
            reannounce_map: Dict[str, List[str]] = {}

            for item in plan:
                adp = adapters.get(item["downloader"])
                if not adp:
                    failed.append({"hash": item["hash"][:10], "error": "下载器不可用"})
                    continue
                ok, err = adp.edit_tracker(item["hash"], item["old_url"], item["new_url"],
                                           tracker_id=item.get("tracker_id"))
                if ok:
                    ok_items.append(item)
                    reannounce_map.setdefault(item["downloader"], []).append(item["hash"])
                else:
                    failed.append({"hash": item["hash"][:10], "error": err})

            # 可选限速抽样汇报(避免瞬时数千次汇报触发新站风控)
            if payload.reannounce and ok_items:
                limit = max(1, min(200, int(payload.reannounce_limit or 20)))
                for dl_name, hashes in reannounce_map.items():
                    adp = adapters.get(dl_name)
                    if adp:
                        adp.reannounce(hashes[:limit])

            snapshot_id = ""
            if ok_items:
                snapshot_id = self._save_rollback_snapshot(old_p, new_p, payload.mode, ok_items)
                self._append_history({
                    "id": snapshot_id,
                    "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                    "action": "migrate",
                    "summary": f"Tracker 替换: {mask_tracker_url(old_p)} → {mask_tracker_url(new_p)}",
                    "success_count": len(ok_items),
                    "failed_count": len(failed),
                    "snapshot_id": snapshot_id,
                    "rolled_back": False,
                })
                self._invalidate_cache()
            logger.info(
                f"【SeedDoctor】Tracker 批量替换完成: {mask_tracker_url(old_p)} → {mask_tracker_url(new_p)}"
                f" | 成功 {len(ok_items)} / 失败 {len(failed)} | 快照 {snapshot_id or '-'}"
            )

            return schemas.Response(success=True, message=f"完成:成功 {len(ok_items)} 条,失败 {len(failed)} 条", data={
                "success_count": len(ok_items),
                "failed_count": len(failed),
                "failed_samples": failed[:10],
                "snapshot_id": snapshot_id,
            })
        except Exception as e:
            logger.error(f"【SeedDoctor】批量替换 Tracker 失败:{e}")
            return schemas.Response(success=False, message=f"执行失败:{e}")

    def api_migrate_rollback(self, payload: RollbackPayload):
        sid = (payload.snapshot_id or "").strip()
        if not sid:
            return schemas.Response(success=False, message="缺少 snapshot_id")
        snaps = self.get_data("rollback_snapshots") or []
        target = next((s for s in snaps if s.get("id") == sid), None)
        if not target:
            return schemas.Response(success=False, message="未找到对应回滚快照(可能已过期)")
        try:
            adapters = self._adapters()
            ok_cnt, fail_cnt = 0, 0
            for item in target.get("items") or []:
                adp = adapters.get(item["downloader"])
                if not adp:
                    fail_cnt += 1
                    continue
                ok, _ = adp.edit_tracker(item["hash"], item["new_url"], item["old_url"],
                                         tracker_id=item.get("tracker_id"))
                if ok:
                    ok_cnt += 1
                else:
                    fail_cnt += 1
            target["rolled_back"] = True
            self.save_data("rollback_snapshots", snaps)
            hist = self.get_data("op_history") or []
            for h in hist:
                if h.get("snapshot_id") == sid:
                    h["rolled_back"] = True
            self.save_data("op_history", hist)
            self._append_history({
                "id": uuid.uuid4().hex[:10],
                "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "action": "rollback",
                "summary": f"回滚快照 {sid}: {mask_tracker_url(target.get('new_pattern', ''))} → {mask_tracker_url(target.get('old_pattern', ''))}",
                "success_count": ok_cnt,
                "failed_count": fail_cnt,
                "snapshot_id": "",
                "rolled_back": False,
            })
            self._invalidate_cache()
            return schemas.Response(success=True, message=f"回滚完成:恢复 {ok_cnt} 条,失败 {fail_cnt} 条", data={
                "success_count": ok_cnt, "failed_count": fail_cnt,
            })
        except Exception as e:
            return schemas.Response(success=False, message=f"回滚失败:{e}")

    # =====================================================================
    # API 5~6: 废种安全分诊与执行(跨下载器路径共享护栏)
    # =====================================================================
    def api_triage_scan(self, payload: TriageScanPayload):
        try:
            snap = self._scan_all(force=True)
            dl_set = set(payload.downloaders) if payload.downloaders else None
            issue_set = set(payload.issues or ["unregistered"])
            host_filter = (payload.host or "").strip().lower()

            cand_keys: Set[Tuple[str, str]] = set()
            for t in snap["torrents"]:
                if dl_set and t["downloader"] not in dl_set:
                    continue
                if t["issue"] not in issue_set:
                    continue
                if host_filter and host_filter not in (t.get("primary_host") or "").lower():
                    continue
                cand_keys.add((t["downloader"], t["hash"]))

            protected = parse_protected_prefixes(self._protected_paths)
            groups = build_triage_groups(snap["torrents"], cand_keys, protected)
            return schemas.Response(success=True, data={
                "scanned_at": snap["scanned_at"],
                "counts": {
                    "exclusive": len(groups["exclusive"]),
                    "shared": len(groups["shared"]),
                    "protected": len(groups["protected"]),
                },
                "reclaimable_bytes": sum(x["size"] for x in groups["exclusive"]),
                "protected_bytes": sum(x["size"] for x in groups["shared"]) + sum(x["size"] for x in groups["protected"]),
                "groups": groups,
            })
        except Exception as e:
            logger.error(f"【SeedDoctor】废种分诊扫描失败:{e}")
            return schemas.Response(success=False, message=f"扫描失败:{e}")

    def api_triage_execute(self, payload: TriageExecutePayload):
        if not payload.items:
            return schemas.Response(success=False, message="未选择任何要清理的种子")
        try:
            # 后端强制二次实时核验:绝不信任前端传入的 delete_files,
            # 只要命中共享目录或受保护路径,强制降级为 delete_files=False!
            snap = self._scan_all(force=True)
            req_keys = {(it.downloader, it.hash) for it in payload.items}
            protected = parse_protected_prefixes(self._protected_paths)
            groups = build_triage_groups(snap["torrents"], req_keys, protected)

            exclusive_keys = {(x["downloader"], x["hash"]) for x in groups["exclusive"]}
            safe_delete_files_map: Dict[str, List[str]] = {}
            entry_only_map: Dict[str, List[str]] = {}
            reclaimed_bytes = 0
            downgraded = 0

            size_lookup = {(t["downloader"], t["hash"]): t["size"] for t in snap["torrents"]}
            for dl, h in req_keys:
                if (dl, h) not in size_lookup:
                    continue
                if payload.delete_files and (dl, h) in exclusive_keys:
                    safe_delete_files_map.setdefault(dl, []).append(h)
                    reclaimed_bytes += size_lookup[(dl, h)]
                else:
                    if payload.delete_files and (dl, h) not in exclusive_keys:
                        downgraded += 1
                    entry_only_map.setdefault(dl, []).append(h)

            adapters = self._adapters()
            ok_cnt, fail_cnt = 0, 0
            errors: List[str] = []

            for dl, hashes in safe_delete_files_map.items():
                adp = adapters.get(dl)
                if not adp:
                    fail_cnt += len(hashes)
                    continue
                ok, err = adp.delete_torrents(hashes, delete_files=True)
                if ok:
                    ok_cnt += len(hashes)
                else:
                    fail_cnt += len(hashes)
                    errors.append(f"{dl}(删文件): {err}")

            for dl, hashes in entry_only_map.items():
                adp = adapters.get(dl)
                if not adp:
                    fail_cnt += len(hashes)
                    continue
                ok, err = adp.delete_torrents(hashes, delete_files=False)
                if ok:
                    ok_cnt += len(hashes)
                else:
                    fail_cnt += len(hashes)
                    errors.append(f"{dl}(仅删条目): {err}")

            self._append_history({
                "id": uuid.uuid4().hex[:10],
                "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                "action": "triage_delete",
                "summary": (f"废种清理: 删除 {ok_cnt} 个"
                            + (f" (连文件删 {sum(len(v) for v in safe_delete_files_map.values())} 个, 预计释放 {reclaimed_bytes / (1024**3):.2f} GiB)"
                               if safe_delete_files_map else " (仅删条目, 磁盘零变动)")
                            + (f" · 自动降级保护 {downgraded} 个共享/受保护种" if downgraded else "")),
                "success_count": ok_cnt,
                "failed_count": fail_cnt,
                "snapshot_id": "",
                "rolled_back": False,
            })
            self._invalidate_cache()
            logger.info(
                f"【SeedDoctor】废种清理完成: 成功 {ok_cnt} / 失败 {fail_cnt}"
                f" | 降级保护 {downgraded} | 预计释放 {reclaimed_bytes / (1024**3):.2f} GiB"
            )
            return schemas.Response(success=fail_cnt == 0, message=(
                f"清理完成:成功 {ok_cnt} 个" + (f", 失败 {fail_cnt} 个" if fail_cnt else "")
                + (f"(后端护栏已自动保护 {downgraded} 个共享/受保护文件不删盘)" if downgraded else "")
            ), data={
                "success_count": ok_cnt, "failed_count": fail_cnt,
                "downgraded_protected": downgraded, "reclaimed_bytes": reclaimed_bytes,
                "errors": errors,
            })
        except Exception as e:
            logger.error(f"【SeedDoctor】废种清理失败:{e}")
            return schemas.Response(success=False, message=f"清理失败:{e}")

    # =====================================================================
    # API 7~10: 历史 / 配置 / 定时巡检
    # =====================================================================
    def api_history(self):
        return schemas.Response(success=True, data={
            "history": self.get_data("op_history") or [],
            "snapshots": [{
                "id": s["id"], "time": s["time"], "count": len(s.get("items") or []),
                "old_masked": mask_tracker_url(s.get("old_pattern", "")),
                "new_masked": mask_tracker_url(s.get("new_pattern", "")),
                "rolled_back": bool(s.get("rolled_back")),
            } for s in (self.get_data("rollback_snapshots") or [])],
        })

    def api_config(self):
        return schemas.Response(success=True, data=self.get_config() or {})

    def api_config_save(self, payload: ConfigPayload):
        try:
            cfg = dict(self.get_config() or {})
            for k, v in payload.model_dump(exclude_none=True).items():
                cfg[k] = v
            from app.api.dependencies.plugin import get_plugin_config_command
            res = get_plugin_config_command().update(self.__class__.__name__, cfg)
            if getattr(res, "success", False):
                self._invalidate_cache()
                return schemas.Response(success=True, message="配置已保存")
            return schemas.Response(success=False, message=getattr(res, "message", "") or "保存失败")
        except Exception as e:
            return schemas.Response(success=False, message=f"保存失败:{e}")

    def api_test_notify(self):
        self._send_notify("做种诊断与迁移 · 测试通知",
                          f"通知链路正常。\n时间：{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        return schemas.Response(success=True, message="测试通知已发送")

    def run_patrol(self) -> None:
        """定时异常巡检:当某 Tracker 域名批量未注册/超时达到阈值时推送汇总(去重防骚扰)。"""
        if not self._scan_lock.acquire(blocking=False):
            return
        try:
            res = self.api_overview(force=1)
            if not getattr(res, "success", False):
                return
            hosts = (res.data or {}).get("hosts") or []
            alerts: List[str] = []
            cur_sig: Dict[str, int] = {}
            prev_sig: Dict[str, int] = self.get_data("patrol_sig") or {}
            for h in hosts:
                abn = int(h.get("abnormal") or 0)
                if abn >= self._alert_threshold:
                    host_name = h["host"]
                    cur_sig[host_name] = abn
                    # 仅在首次达到阈值或异常数明显增加(>= +20%)时推送,防每天重复轰炸
                    if host_name not in prev_sig or abn >= int(prev_sig[host_name] * 1.2) + 1:
                        alerts.append(
                            f"• {host_name}: 异常 {abn}/{h['total']} 个"
                            f"（未注册 {h['unregistered']} / 超时 {h['timeout']} / 缺文件 {h['missing_files']}）"
                        )
            self.save_data("patrol_sig", cur_sig)
            if alerts and self._notify:
                body = (
                    "检测到以下站点 Tracker 存在批量异常，可能发生了换域名、停服或旧种下架：\n\n"
                    + "\n".join(alerts)
                    + "\n\n可前往 MoviePilot「做种诊断与迁移」进行一键替换或安全分诊清理。"
                )
                self._send_notify("做种诊断与迁移 · Tracker 批量异常告警", body)
        finally:
            self._scan_lock.release()

    def _save_rollback_snapshot(self, old_p: str, new_p: str, mode: str,
                                items: List[Dict[str, Any]]) -> str:
        sid = uuid.uuid4().hex[:10]
        snaps = list(self.get_data("rollback_snapshots") or [])
        snaps.insert(0, {
            "id": sid,
            "time": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            "old_pattern": old_p,
            "new_pattern": new_p,
            "mode": mode,
            "rolled_back": False,
            "items": [{
                "downloader": x["downloader"], "hash": x["hash"],
                "tracker_id": x.get("tracker_id"),
                "old_url": x["old_url"], "new_url": x["new_url"],
            } for x in items],
        })
        self.save_data("rollback_snapshots", snaps[:MAX_SNAPSHOTS])
        return sid

    def _append_history(self, record: Dict[str, Any]) -> None:
        hist = list(self.get_data("op_history") or [])
        hist.insert(0, record)
        self.save_data("op_history", hist[:MAX_HISTORY_RECORDS])

    def _send_notify(self, title: str, text: str) -> None:
        ch = None
        if self._notify_channel and NotificationChannel is not None:
            ch = getattr(NotificationChannel, self._notify_channel, None)
        try:
            self.post_message(mtype=_MSG_TYPE, title=title, text=text, channel=ch)
        except Exception:
            try:
                self.post_message(mtype=_MSG_TYPE, title=title, text=text)
            except Exception as e:
                logger.warn(f"【SeedDoctor】通知推送失败:{e}")
