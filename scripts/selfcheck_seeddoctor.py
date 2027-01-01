#!/usr/bin/env python3
"""SeedDoctor 离线自检:覆盖抽象方法、联邦产物、端点契约、安全分诊护栏、迁移与回滚。"""

from __future__ import annotations

import importlib.util
import json
import re
import sys
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN_DIR = ROOT / "plugins" / "seeddoctor"
PLUGIN_FILE = PLUGIN_DIR / "__init__.py"
FAILED: list[str] = []


def check(label: str, ok: bool, detail: str = "") -> None:
    print(f"  {'OK  ' if ok else 'FAIL'} {label}{(' — ' + detail) if detail and not ok else ''}")
    if not ok:
        FAILED.append(label)


def install_stubs() -> None:
    def module(name: str, **attrs: object) -> types.ModuleType:
        mod = types.ModuleType(name)
        for k, v in attrs.items():
            setattr(mod, k, v)
        sys.modules[name] = mod
        return mod

    aps = module("apscheduler")
    aps_t = module("apscheduler.triggers")
    module("apscheduler.triggers.cron", CronTrigger=object)
    aps.triggers = aps_t
    aps_t.cron = sys.modules["apscheduler.triggers.cron"]

    class _Logger:
        def __getattr__(self, _name):
            return lambda *a, **k: None

    module("app", __path__=[])
    module("app.log", logger=_Logger())
    module("app.plugins", _PluginBase=type("_PluginBase", (), {}))
    module("app.schemas", __path__=[])

    class Response:
        def __init__(self, success: bool = True, message=None, data=None):
            self.success, self.message, self.data = success, message, data

    sys.modules["app.schemas"].Response = Response
    module("app.schemas.types", MessageType=type("MessageType", (), {"Plugin": "Plugin"}),
           NotificationChannel=None)

    try:
        import pydantic  # noqa: F401
    except Exception:
        class BaseModel:
            def __init__(self, **kwargs):
                for k, v in self.__class__.__dict__.items():
                    if not k.startswith("_") and not callable(v):
                        setattr(self, k, v)
                self.__dict__.update(kwargs)

            def model_dump(self, exclude_none: bool = False):
                items = dict(self.__dict__)
                return {k: v for k, v in items.items() if v is not None} if exclude_none else items

        module("pydantic", BaseModel=BaseModel)


def load_plugin():
    spec = importlib.util.spec_from_file_location("seeddoctor", PLUGIN_FILE)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


def main() -> int:
    src = PLUGIN_FILE.read_text(encoding="utf-8")
    print("[1] 抽象方法")
    for name in ("init_plugin", "get_state", "get_api", "get_form", "get_page", "stop_service"):
        check(f"def {name}", bool(re.search(rf"^    def {name}\(", src, re.M)))

    install_stubs()
    mod = load_plugin()

    print("[2] 渲染模式与联邦产物")
    check('get_render_mode() == ("vue", "dist/assets")', mod.SeedDoctor.get_render_mode() == ("vue", "dist/assets"))
    check("dist/assets/remoteEntry.js 存在", (PLUGIN_DIR / "dist" / "assets" / "remoteEntry.js").is_file())

    print("[3] 端点契约")
    store: dict = {}
    inst = object.__new__(mod.SeedDoctor)
    inst.save_data = lambda k, v=None, **kw: store.__setitem__(k, v)
    inst.get_data = lambda k, d=None: store.get(k, d)
    inst.init_plugin({"enabled": True, "protected_paths": "/media\n/keep"})
    paths = [a["path"] for a in inst.get_api()]
    expected = ["/overview", "/diagnose", "/migrate/preview", "/migrate/apply", "/migrate/rollback",
                "/triage/scan", "/triage/execute", "/history", "/config", "/config/save", "/test_notify"]
    for ep in expected:
        check(ep, ep in paths)
    check(f"端点总数 {len(paths)} == 11", len(paths) == 11)

    print("[4] 脱敏与路径包含引擎")
    masked = mod.mask_tracker_url("https://tracker.old.org/announce.php?passkey=abcdef1234567890&foo=1")
    check("passkey 查询参数已脱敏", "abcdef1234567890" not in masked and "abcd***890" in masked, masked)
    masked_mt = mod.mask_tracker_url("https://tracker.m-team.io/announce?credential=c2lnbj0wNGE5MjhiYzJjYjhhYTZi")
    check("credential 查询参数已脱敏", "c2lnbj0wNGE5MjhiYzJjYjhhYTZi" not in masked_mt and "***" in masked_mt, masked_mt)
    masked_rs = mod.mask_tracker_url("https://rousi.pro/tracker/a8c5f2c0537ca8199b435309d45ed407/announce")
    check("/tracker/<hex>/ 路径凭据已脱敏", "a8c5f2c0537ca8199b435309d45ed407" not in masked_rs and "a8c5***407" in masked_rs, masked_rs)
    check("启用插件与定时巡检解耦(enabled=True, patrol_enabled=False → 亮绿灯但不挂定时任务)",
          inst.get_state() is True and inst.get_service() == [])
    check("同名目录边界不误判(/data/movie vs /data/movie2)",
          not mod.paths_overlap("/data/movie", "/data/movie2"))
    check("父子目录包含判定命中", mod.paths_overlap("/data/movie", "/data/movie/sub.mkv"))
    check("同路径判定命中", mod.paths_overlap("/data/a/", "/data/a"))
    check("状态分类: 种子未在站点注册 → unregistered",
          mod.classify_tracker_status("not_working", "种子未在站点注册") == "unregistered")
    check("状态分类: 502 Bad Gateway → timeout",
          mod.classify_tracker_status("not_working", "502 Bad Gateway") == "timeout")
    check("状态分类: missingFiles → missing_files",
          mod.classify_tracker_status("working", "", "missingFiles") == "missing_files")

    print("[5] 跨下载器废种安全分诊护栏")
    all_t = [
        # 独占目录废种(可连文件删)
        {"downloader": "刷流", "hash": "h_excl", "name": "DeadOnly", "size": 1000,
         "content_path": "/seed/DeadOnly", "primary_host": "old.org", "issue": "unregistered", "issue_msg": "未注册"},
        # 跨站共享目录废种(必须锁死不删文件)
        {"downloader": "刷流", "hash": "h_shared", "name": "SharedDead", "size": 2000,
         "content_path": "/seed/SharedMovie", "primary_host": "old.org", "issue": "unregistered", "issue_msg": "未注册"},
        # 存活辅种(引用同一目录)
        {"downloader": "刷流", "hash": "h_alive", "name": "SharedAlive", "size": 2000,
         "content_path": "/seed/SharedMovie/movie.mkv", "primary_host": "m-team.io", "issue": "working", "issue_msg": ""},
        # 媒体库受保护路径废种(必须锁死不删文件)
        {"downloader": "主下载器", "hash": "h_media", "name": "MediaDead", "size": 3000,
         "content_path": "/media/video/Film.mkv", "primary_host": "old.org", "issue": "unregistered", "issue_msg": "未注册"},
    ]
    groups = mod.build_triage_groups(
        all_t,
        {("刷流", "h_excl"), ("刷流", "h_shared"), ("主下载器", "h_media")},
        ["/media"],
    )
    check("独占组仅含 h_excl 且 can_delete_files=True",
          [x["hash"] for x in groups["exclusive"]] == ["h_excl"] and groups["exclusive"][0]["can_delete_files"])
    check("共享组仅含 h_shared 且 can_delete_files=False",
          [x["hash"] for x in groups["shared"]] == ["h_shared"] and not groups["shared"][0]["can_delete_files"])
    check("受保护组仅含 h_media 且 can_delete_files=False",
          [x["hash"] for x in groups["protected"]] == ["h_media"] and not groups["protected"][0]["can_delete_files"])

    print("[6] 后端执行二次护栏(伪造 delete_files=True 时强制降级保护)")
    deleted_calls: list[tuple[str, list[str], bool]] = []

    class FakeAdapter:
        dtype = "qbittorrent"
        def __init__(self, name): self.name = name
        def delete_torrents(self, hashes, delete_files):
            deleted_calls.append((self.name, sorted(hashes), delete_files))
            return True, ""

    inst._scan_all = lambda force=False: {"torrents": all_t, "scanned_at": "now", "downloaders": []}
    inst._adapters = lambda: {"刷流": FakeAdapter("刷流"), "主下载器": FakeAdapter("主下载器")}
    res = inst.api_triage_execute(mod.TriageExecutePayload(
        items=[mod.TriageDeleteItem(downloader="刷流", hash="h_excl"),
               mod.TriageDeleteItem(downloader="刷流", hash="h_shared"),
               mod.TriageDeleteItem(downloader="主下载器", hash="h_media")],
        delete_files=True,
    ))
    check("清理返回成功且降级保护 2 个", res.success and res.data["downgraded_protected"] == 2)
    check("只有 h_excl 走了 delete_files=True",
          ("刷流", ["h_excl"], True) in deleted_calls
          and ("刷流", ["h_shared"], False) in deleted_calls
          and ("主下载器", ["h_media"], False) in deleted_calls, str(deleted_calls))

    print("[7] 私有引用扫描")
    denylist = ["NasSentinel", "192.168.", "m99m.synology", "/volume1", "nas-ops"]
    for p in sorted(PLUGIN_DIR.rglob("*")):
        if not p.is_file() or "node_modules" in p.parts or "__pycache__" in p.parts:
            continue
        if p.suffix not in {".py", ".md", ".js", ".vue", ".json", ".html"}:
            continue
        txt = p.read_text(encoding="utf-8", errors="replace")
        for w in denylist:
            if w in txt:
                check(f"{p.relative_to(ROOT)} 不含 {w!r}", False)

    print("[8] 连通性诊断安全护栏与结论判定")
    for bad in ("127.0.0.1", "localhost", "192.168.1.1", "bad host!", "", "(无 Tracker)", "a..b.com"):
        ok, _msg, _ips = mod.validate_public_host(bad)
        check(f"validate_public_host 拒绝 {bad!r}", not ok)
        r_bad = inst.api_diagnose(mod.DiagnosePayload(host=bad))
        check(f"api_diagnose 拒绝 {bad!r}", not r_bad.success)

    v1 = mod.classify_diagnose_verdict(direct_ok=True, proxy_configured=True, proxy_ok=True, dns_ok=True)
    check("结论: 直连正常 → success 且不建议迁移", v1["severity"] == "success" and v1["verdict"] == "直连正常" and not v1["suggest_migrate"])
    v2 = mod.classify_diagnose_verdict(direct_ok=False, proxy_configured=True, proxy_ok=True, dns_ok=True)
    check("结论: 直连受阻代理可达 → warning 且建议迁移", v2["severity"] == "warning" and v2["verdict"] == "直连受阻，但代理可达" and v2["suggest_migrate"])
    v3 = mod.classify_diagnose_verdict(direct_ok=False, proxy_configured=True, proxy_ok=False, dns_ok=True)
    check("结论: 直连与代理均不可达 → error 且建议迁移", v3["severity"] == "error" and v3["verdict"] == "直连与代理均不可达" and v3["suggest_migrate"])
    v4 = mod.classify_diagnose_verdict(direct_ok=False, proxy_configured=False, proxy_ok=None, dns_ok=True)
    check("结论: 直连不可达(无代理) → warning 且建议迁移", v4["severity"] == "warning" and v4["verdict"] == "直连不可达（未配置代理对照）" and v4["suggest_migrate"])
    v5 = mod.classify_diagnose_verdict(direct_ok=False, proxy_configured=True, proxy_ok=False, dns_ok=False)
    check("结论: 域名无法解析 → error 且建议迁移", v5["severity"] == "error" and v5["verdict"] == "域名无法解析" and v5["suggest_migrate"])

    print()
    if FAILED:
        print(f"未通过 {len(FAILED)} 项: {FAILED}")
        return 1
    print("全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
