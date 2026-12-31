<script setup>
/**
 * 站点等级看板 · 主界面(左侧站点列表 + 右侧等级详情)
 *
 * 宿主(MP)在渲染本组件时注入 ``api``(HTTP 客户端:get/post/put/delete);
 * 独立开发时没有 ``api``,自动退化为 fetch(带 cookie)。
 * 数据全部来自插件后端 11 个端点,契约见插件 __init__.py 顶部说明。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  CONFIDENCE_LABEL, LEVEL_MATCH_LABEL, SOURCE_LABEL, describeError, fmtEta, fmtGb, fmtNum,
  isSoftMatch, unwrapResponse,
} from '../utils'

const props = defineProps({
  api: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['action', 'close'])

/**
 * ⚠️ 宿主(MP)注入的 ``api`` 客户端**自带前缀**:其 axios 实例 ``baseURL: 'api/v1/'``
 *    (见 MP 前端 bundles,「站点刷流」等插件同样按此约定调用)。
 *    所以传给它的必须是**相对 path** ``plugin/SiteLevelBoard/...``;
 *    若自己再叠一层 ``/api/v1`` 前缀,axios 会拼成 ``/api/v1/api/v1/...``
 *    → 前端报「Not Found」(2026-10-11 实际踩坑就是这个)。
 *    ``ABS_BASE`` 只在没有 ``api``(独立开发,退化为 fetch)时使用。
 */
const REL_BASE = 'plugin/SiteLevelBoard'
const ABS_BASE = `/api/v1/${REL_BASE}`

const loading = ref(true)
const busy = ref(false)
const error = ref('')
const snack = ref({ show: false, text: '', color: 'success' })

const tracked = ref([])
const candidates = ref([])
const meta = ref({
  last_refresh: null,
  snapshot_date: null,
  rules_count: 0,
  refreshing: false,
  refresh_progress: { done: 0, total: 0 },
})
const selectedId = ref(0)
const detail = ref(null)
const detailLoading = ref(false)
const pollTimer = ref(null)
const pollDeadline = ref(0)

/**
 * 右侧详情分三个页签:等级概览 / 等级阶梯 / 流量趋势(与「站点刷流」同样的切法)。
 * 切换站点时**保留当前页签**(正在看阶梯,点下一个站点还停在阶梯);数据都由 /detail
 * 一次性返回,切页签不发请求。
 */
const activeTab = ref('overview')

/**
 * 视图:detail=单站详情(默认) / compare=全站对比。
 *
 * 原来只有单站详情:想知道「4 个站里哪个快掉级、哪个卡住了」,得逐个点进左侧列表,
 * 每点一次 0.3~3 秒,看完还得凭记忆横向比 —— 这是这个插件最不顺手的地方。
 * 对比视图把 /sites 已经带回的摘要(等级/进度/ETA/卡点/风险)铺成一屏。
 */
const viewMode = ref('detail')
const compareSort = ref('list')
const compareFilter = ref('all')
const compareSearch = ref('')

/** 站点详情客户端缓存:切回刚看过的站立刻出内容(后端 TTL 180s,这里 120s 更保守)。 */
const detailCache = new Map()
const DETAIL_CACHE_MS = 120000

const addOpen = ref(false)
const addSearch = ref('')
const addSelected = ref([])
const confirmTarget = ref(null)

const reportOpen = ref(false)
const reportText = ref('')
const reportLoading = ref(false)

const filteredCandidates = computed(() => {
  const kw = addSearch.value.trim().toLowerCase()
  if (!kw) return candidates.value
  return candidates.value.filter(
    item => `${item.name} ${item.domain}`.toLowerCase().includes(kw),
  )
})

const current = computed(() => tracked.value.find(item => item.id === selectedId.value) || null)

/**
 * 「当前展示的是骨架,不是真数据」。
 *
 * 首屏与切站都先用 /sites 摘要拼一个骨架顶上(见 detailFromTracked),但骨架的
 * reqs / ladder / history 都是**空数组**。模板里那些「该站没有可解析的晋级条件」
 * 「站点未提供保号条款」空态,判据正是「数组为空」—— 于是加载的 0.3~3 秒里,
 * 用户看到的是一句句「这站没规则」的假消息(2026-11-22 真机确认)。
 * 所以空态一律要再过一道 !skeleton:骨架阶段宁可什么都不说,等真数据回来再说。
 */
const skeleton = computed(() => !detail.value || detail.value.detail_pending === true)

/** 首次安装且从未跑过评估 → 顶部展示开箱引导条。 */
const needsFirstEval = computed(
  () => !loading.value && tracked.value.length > 0 && !meta.value.last_refresh
    && tracked.value.every(s => !s.evaluated),
)

/** 刷新按钮文案:后台并发刷新时实时展示 (已完成/总数)。 */
const refreshBtnText = computed(() => {
  if (!meta.value.refreshing) return '刷新全部'
  const p = meta.value.refresh_progress || {}
  return p.total > 0 ? `刷新中 (${p.done || 0}/${p.total})` : '刷新中…'
})

function toast(text, color = 'success') {
  snack.value = { show: true, text, color }
}

/** 发请求,拿**原始响应体**(有些端点把文本放在 message 里,比如 /report)。 */
async function rawReq(method, path, body) {
  if (props.api && typeof props.api[method] === 'function') {
    // 走宿主 api:相对 path(宿主已带 api/v1 前缀),见上方 REL_BASE 注释
    return await props.api[method](REL_BASE + path, body)
  }
  const res = await fetch(ABS_BASE + path, {
    method: method.toUpperCase(),
    credentials: 'include',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  return await res.json()
}

async function req(method, path, body) {
  return unwrapResponse(await rawReq(method, path, body))
}

/**
 * 用 /sites 返回的摘要拼一个「详情骨架」。
 *
 * 目的:首屏不要等 /detail(它可能现场抓站点页,实测 0.3~3s)。
 * 状态条与三页签需要的等级信息,/sites 里其实已经有(level/next_level/eta_days/progress 等),
 * 先用它渲染,等 /detail 回来再整体替换 —— 用户看到的是「立刻出内容」。
 * 标 detail_pending,便于模板区分「真数据」与「骨架」(表格/图表这类细节等真数据再显示)。
 */
function detailFromTracked(site) {
  if (!site || !site.evaluated) return null       // 没评估过就没有摘要可用,老实等详情
  return {
    detail_pending: true,
    site_id: site.id,
    site_name: site.name,
    domain: site.domain,
    level: site.level,
    next_level: site.next_level,
    // 骨架也要带上:否则加载的 1 秒里,状态条会把「未知」闪成「已最高」
    has_ladder: site.has_ladder !== false,
    is_top: !!site.is_top,
    eta_days: site.eta_days,
    confidence: site.confidence,
    manual_blocked: site.manual_blocked,
    progress_pct: site.progress === null || site.progress === undefined
      ? null : Math.round(site.progress * 100),
    source: site.source,
    l1_updated: site.updated,
    reqs: [],
    risks: [],
    history: [],
    ladder: [],
  }
}

/**
 * @param keepSelection 是否保留当前选中站点(新增/删除站点后要保留,首次进入不保留)
 * @param withDetail    是否顺带拉详情。⚠️ 单站刷新后调用时传 false —— 那个接口
 *                      已经把刷新后的详情直接返回了,再拉一次 /detail 等于白跑一轮
 *                      (每次 0.3~3s),这是 2026-11-22 顺手修掉的重复请求。
 */
async function loadSites(keepSelection = true, withDetail = true) {
  loading.value = true
  error.value = ''
  try {
    const data = await req('get', '/sites')
    tracked.value = data.tracked || []
    candidates.value = data.candidates || []
    meta.value = {
      last_refresh: data.last_refresh,
      snapshot_date: data.snapshot_date,
      rules_count: data.rules_count || 0,
      refreshing: !!data.refreshing,
      refresh_progress: data.refresh_progress || { done: 0, total: 0 },
    }
    if (meta.value.refreshing && !pollTimer.value) {
      startRefreshPoll(false)
    }
    const exists = tracked.value.some(item => item.id === selectedId.value)
    if (!keepSelection || !exists) {
      selectedId.value = tracked.value.length ? tracked.value[0].id : 0
    }
    if (selectedId.value) {
      if (!withDetail) {
        detailLoading.value = false
        return
      }
      /**
       * 静默重取(「刷新全部」之后 12s / 40s 那两次)不许把已经画好的详情打回骨架:
       * 原来这里无条件 ``detail.value = 骨架``,于是整张表先消失、再重新长出来,
       * 页面明显闪一下(2026-11-22 真机确认)。只要还是同一个站,就保留旧数据,
       * 让 /detail 的结果悄悄替换上去 —— 数据照样会更新,只是不再闪。
       */
      const sameSite = detail.value && !skeleton.value && detail.value.site_id === selectedId.value
      if (!sameSite) {
        const seedSite = tracked.value.find(s => s.id === selectedId.value)
        if (seedSite) detail.value = detailFromTracked(seedSite)   // 先用 /sites 里的摘要顶上
      }
      // ⚠️ 不 await:详情可能现场抓站点(实测 0.3~3s),等它会拖住整个列表的渲染。
      // 列表先画出来,详情在后台补上(detailLoading 期间显示占位)。
      loadDetail(selectedId.value)
    } else {
      detail.value = null
    }
  } catch (e) {
    error.value = describeError(e)
  } finally {
    loading.value = false
  }
}

async function loadDetail(siteId) {
  if (!siteId) return
  detailLoading.value = true
  try {
    const data = await req('get', `/detail?site_id=${siteId}`)
    // 快速连点不同站点时,先发的请求可能后回来 —— 不是当前选中站就丢弃,避免显示错站数据
    if (siteId !== selectedId.value) return
    detail.value = data
    writeCache(siteId, data)
  } catch (e) {
    if (siteId !== selectedId.value) return
    detail.value = null
    error.value = describeError(e)
  } finally {
    if (siteId === selectedId.value) detailLoading.value = false
  }
}

/** 读客户端缓存:命中过期的当场丢掉,别把 5 分钟前的数字当现在。 */
function readCache(siteId) {
  const hit = detailCache.get(siteId)
  if (!hit) return null
  if (Date.now() - hit.ts > DETAIL_CACHE_MS) {
    detailCache.delete(siteId)
    return null
  }
  return hit.data
}

/** 骨架(detail_pending)不入缓存 —— 缓存里只留真数据,否则切回来又是空的。 */
function writeCache(siteId, data) {
  if (!siteId || !data || data.detail_pending) return
  detailCache.set(siteId, { ts: Date.now(), data })
}

function clearCache() {
  detailCache.clear()
}

function selectSite(id) {
  if (selectedId.value === id) return
  selectedId.value = id
  const hit = readCache(id)
  if (hit) {
    // 同一会话里看过的站点:直接上真数据,0 请求 0 等待
    detail.value = hit
    detailLoading.value = false
    return
  }
  const seedSite = tracked.value.find(s => s.id === id)
  if (seedSite) detail.value = detailFromTracked(seedSite)   // 切站也先顶上摘要,别白屏
  loadDetail(id)
}

/** 对比表点某行:选中该站并切回单站视图。 */
function openSite(id) {
  viewMode.value = 'detail'
  if (selectedId.value === id) {
    if (!detail.value) loadDetail(id)
    return
  }
  selectSite(id)
}

/**
 * 全量刷新是后台跑的,前端只能「过一会儿再看一眼」。这些 setTimeout **必须登记**:
 * 插件页是可切走的,组件卸载后定时器仍在跑,回调里 loadSites 会对着已卸载的组件
 * 改状态 + 白发两个请求(2026-11-22 发现原来两条 setTimeout 完全没登记,也没清理)。
 */
const pendingTimers = []

function later(fn, ms) {
  const id = setTimeout(() => {
    const i = pendingTimers.indexOf(id)
    if (i >= 0) pendingTimers.splice(i, 1)
    fn()
  }, ms)
  pendingTimers.push(id)
  return id
}

function stopRefreshPoll() {
  if (pollTimer.value) {
    clearTimeout(pollTimer.value)
    pollTimer.value = null
  }
}

/**
 * 轮询后端刷新进度:每 2 秒查一次 /sites 的 refreshing 标志,
 * 一旦后台完成立刻清除缓存并拉最新列表与详情,不再靠 12s/40s 盲等。
 */
function startRefreshPoll(notifyDone = true) {
  stopRefreshPoll()
  pollDeadline.value = Date.now() + 90000
  const tick = async () => {
    try {
      const data = await req('get', '/sites')
      meta.value = {
        ...meta.value,
        last_refresh: data.last_refresh,
        snapshot_date: data.snapshot_date,
        rules_count: data.rules_count || meta.value.rules_count,
        refreshing: !!data.refreshing,
        refresh_progress: data.refresh_progress || { done: 0, total: 0 },
      }
      if (!data.refreshing || Date.now() >= pollDeadline.value) {
        stopRefreshPoll()
        clearCache()
        tracked.value = data.tracked || []
        candidates.value = data.candidates || []
        if (selectedId.value) loadDetail(selectedId.value)
        if (notifyDone && !data.refreshing) toast('全量刷新完成', 'success')
        return
      }
      pollTimer.value = setTimeout(tick, 2000)
    } catch {
      stopRefreshPoll()
    }
  }
  pollTimer.value = setTimeout(tick, 2000)
}

async function refreshAll() {
  busy.value = true
  try {
    await req('post', '/refresh', {})
    clearCache()   // 全量刷新后旧详情一律作废,免得切站看到刷新前的数字
    meta.value = {
      ...meta.value,
      refreshing: true,
      refresh_progress: { done: 0, total: tracked.value.length },
    }
    toast('已开始并行刷新全部站点…', 'info')
    startRefreshPoll(true)
  } catch (e) {
    toast(describeError(e), 'error')
  } finally {
    busy.value = false
  }
}

async function refreshOne() {
  const site = current.value
  if (!site) return
  busy.value = true
  try {
    const data = await req('post', '/refresh', { site_id: site.id })
    detail.value = data
    writeCache(site.id, data)
    await loadSites(true, false)   // 详情已在上面拿到,别再拉一遍
    toast('已刷新该站点', 'success')
  } catch (e) {
    toast(describeError(e), 'error')
  } finally {
    busy.value = false
  }
}

function openAdd() {
  addSearch.value = ''
  addSelected.value = []
  addOpen.value = true
}

async function submitAdd() {
  if (!addSelected.value.length) {
    toast('请先勾选要加入的站点', 'warning')
    return
  }
  busy.value = true
  try {
    await req('post', '/track', { site_ids: addSelected.value })
    addOpen.value = false
    await loadSites(true)
    toast(`已加入 ${addSelected.value.length} 个站点`, 'success')
  } catch (e) {
    toast(describeError(e), 'error')
  } finally {
    busy.value = false
  }
}

async function doRemove(site) {
  busy.value = true
  try {
    await req('post', '/untrack', { site_id: site.id })
    confirmTarget.value = null
    if (selectedId.value === site.id) {
      detail.value = null
      selectedId.value = 0
    }
    await loadSites(false)
    toast(`已把「${site.name}」移出看板(不影响 mp 站点管理)`, 'info')
  } catch (e) {
    toast(describeError(e), 'error')
  } finally {
    busy.value = false
  }
}

/**
 * 复制汇总:取 /report 的文字版(全站等级/条件/风险),弹窗里可全选、一键复制。
 * 注意 /report 把文本放在 message 里(不是 data),所以这里用 rawReq 取原始响应。
 */
async function loadReport() {
  reportLoading.value = true
  try {
    const raw = await rawReq('get', '/report')
    const text = String((raw && (raw.message || raw.data)) || '').trim()
    reportText.value = text || '(暂无内容:先在插件里刷新一次数据)'
    reportOpen.value = true
  } catch (e) {
    toast(describeError(e), 'error')
  } finally {
    reportLoading.value = false
  }
}

async function copyReport() {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(reportText.value)
    } else {
      // http 页面不是安全上下文,没有 clipboard API → 退回隐藏 textarea + execCommand
      const area = document.createElement('textarea')
      area.value = reportText.value
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
    }
    toast('已复制到剪贴板', 'success')
    reportOpen.value = false
  } catch (e) {
    toast('复制失败,可在弹窗里手动全选复制', 'warning')
  }
}

/**
 * 左侧列表拖拽排序:用原生 HTML5 DnD,不引第三方库(vuedraggable 没在宿主 shared 里,
 * 自己打包一份不划算)。落点用 dragIndex/overIndex 标出插入线,松手后先本地生效、
 * 再 POST /reorder 落库;失败就把顺序回滚,避免界面与后端不一致。
 */
const dragIndex = ref(-1)
const overIndex = ref(-1)

function onDragStart(index, event) {
  dragIndex.value = index
  overIndex.value = index
  if (event?.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(tracked.value[index]?.id ?? ''))
  }
}

function onDragOver(index) {
  if (dragIndex.value >= 0) overIndex.value = index
}

async function onDrop(index) {
  const from = dragIndex.value
  dragIndex.value = -1
  overIndex.value = -1
  if (from < 0 || from === index) return
  const before = tracked.value.slice()
  const list = tracked.value.slice()
  const [moved] = list.splice(from, 1)
  list.splice(index, 0, moved)
  tracked.value = list
  try {
    await req('post', '/reorder', { site_ids: list.map(x => x.id) })
  } catch (e) {
    tracked.value = before
    toast(describeError(e), 'error')
  }
}

function onDragEnd() {
  dragIndex.value = -1
  overIndex.value = -1
}

/** 趋势可选指标(键名 = /detail 里 history 的字段)。 */
const TRAFFIC_METRICS = [
  { key: 'upload_gb', label: '上传', fmt: v => fmtGb(v) },
  { key: 'download_gb', label: '下载', fmt: v => fmtGb(v) },
  { key: 'ratio', label: '分享率', fmt: v => fmtNum(v, 3) },
  { key: 'bonus', label: '魔力/积分', fmt: v => fmtNum(v, 1) },
  { key: 'seeding_size_gb', label: '做种体积', fmt: v => fmtGb(v) },
  { key: 'seeding', label: '做种数', fmt: v => fmtNum(v, 0) },
]
const trafficMetric = ref('upload_gb')
const trafficRange = ref(14)
const trafficHover = ref(-1)

const trafficRows = computed(() => (detail.value?.history || []).slice(-trafficRange.value))
const trafficMetricDef = computed(
  () => TRAFFIC_METRICS.find(m => m.key === trafficMetric.value) || TRAFFIC_METRICS[0],
)

/**
 * 内联 SVG 走势(不引第三方图表库;纵轴按当前指标自适应)。
 *
 * 2026-11-22 升级:原来只有一根 0.8px 的折线,看不出「最近是加速还是走平」,
 * 也判断不出量级。现在补了面积填充(渐变)+ 三条水平参考线 + 悬浮十字准星,
 * 并把上下留白从 0 改成 12% —— 之前曲线最高点永远贴着图表顶边,像被切掉。
 */
const trafficChart = computed(() => {
  const rows = trafficRows.value
  if (rows.length < 2) return null
  const vals = rows.map(h => Number(h[trafficMetric.value]) || 0)
  const rawMin = Math.min(...vals)
  const rawMax = Math.max(...vals)
  const flat = rawMax === rawMin
  // 全平的走势也要有高度:否则 span=0 → 除零后线跑到 NaN,图直接空白
  const pad = flat
    ? Math.max(Math.abs(rawMax) * 0.05, 0.5)
    : (rawMax - rawMin) * 0.12
  const min = rawMin - pad
  const max = rawMax + pad
  const span = max - min || 1
  const w = 100
  const h = 28
  const pts = vals.map((v, i) => ({
    x: (i / (vals.length - 1)) * w,
    y: h - ((v - min) / span) * h,
    v,
  }))
  const line = pts.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ')
  return {
    min: rawMin, max: rawMax, w, h, pts, line,
    area: `0,${h} ${line} ${w},${h}`,          // 折线 + 落到基线 → 填充区
    grid: [0.25, 0.5, 0.75].map(r => Number((h * r).toFixed(2))),
  }
})

/** 悬浮点(用 HTML 绝对定位画,不用 SVG 圆点 —— 非等比缩放下圆会被压成椭圆)。 */
const hoverPoint = computed(() => {
  const c = trafficChart.value
  if (!c || trafficHover.value < 0) return null
  return c.pts[trafficHover.value] || null
})

/** 鼠标在图上移动 → 定位到最近的采样日,读出当天数值。 */
function onChartMove(event) {
  const rows = trafficRows.value
  if (!rows.length || !trafficChart.value) return
  const rect = event.currentTarget.getBoundingClientRect()
  const ratio = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1)
  trafficHover.value = Math.round(ratio * (rows.length - 1))
}

/** 悬浮读数:当天值 + 相对区间首日的累计变化(只看单点无法判断涨得快还是慢)。 */
const hoverInfo = computed(() => {
  const rows = trafficRows.value
  const i = trafficHover.value
  if (i < 0 || !rows.length) return null
  const row = rows[i]
  if (!row) return null
  const def = trafficMetricDef.value
  const key = trafficMetric.value
  const delta = (Number(row[key]) || 0) - (Number(rows[0][key]) || 0)
  return {
    day: row.day,
    label: def.label,
    value: def.fmt(Number(row[key]) || 0),
    delta: i === 0 ? '' : `较 ${rows[0].day} ${delta >= 0 ? '+' : ''}${def.fmt(delta)}`,
  }
})

/** 区间变化一行:按当前指标与范围算首末差 + 日均。 */
const trafficTrend = computed(() => {
  const rows = trafficRows.value
  if (rows.length < 2) return ''
  const key = trafficMetric.value
  const def = trafficMetricDef.value
  const first = Number(rows[0][key]) || 0
  const last = Number(rows[rows.length - 1][key]) || 0
  const delta = last - first
  const perDay = delta / Math.max(rows.length - 1, 1)
  const sign = v => (v >= 0 ? '+' : '')
  return `${rows[0].day} → ${rows[rows.length - 1].day}:${def.label} ${sign(delta)}${def.fmt(delta)}`
    + ` · 日均 ${sign(perDay)}${def.fmt(perDay)}`
})

/**
 * 「最紧条件」——与后端 __progress 同一口径:取未达成条件里 当前/目标 最小的那个,
 * 让「到底卡在哪一项」直接写在脸上(进度条只给了个百分比)。
 */
const tightest = computed(() => {
  const unmet = (detail.value?.reqs || []).filter(r => !r.met)
  if (!unmet.length) return null
  const ratio = r => (r.target && typeof r.current === 'number' && r.target > 0
    ? Math.min(1, r.current / r.target) : null)
  const scored = unmet.map(r => ({ r, v: ratio(r) })).filter(x => x.v !== null)
  if (!scored.length) return unmet[0]
  return scored.reduce((a, b) => (b.v < a.v ? b : a)).r
})

/** 站点侧实时信息(官方 API 给的:最后登录 / 封存 / 警告 / H&R)。 */
const liveExtraText = computed(() => {
  const x = detail.value?.live_extras || {}
  const parts = []
  if (x.joined) parts.push(`注册于 ${String(x.joined).slice(0, 10)}`)
  if (x.last_login) parts.push(`最后登录 ${String(x.last_login).slice(0, 16)}`)
  if ('parked' in x) parts.push(x.parked ? '已封存' : '未封存')
  if (x.warned) parts.push('⚠️ 有警告')
  if (x.leech_warn) parts.push('⚠️ 有下载警告')
  if (x.hr_failed) parts.push(`⚠️ 未通过 H&R: ${x.hr_failed}`)
  return parts.join(' · ')
})

/** 保号路线图(后端 roadmap:到「可封存 / 永久保留」档还差几级、照当前增速多久、卡在哪)。 */
const roadmapRows = computed(() => {
  const rm = detail.value?.roadmap || {}
  return [
    { key: 'parkable', label: '可封存保号', icon: 'mdi-shield-lock-outline', tone: 'success', data: rm.parkable },
    { key: 'permanent', label: '永久保留', icon: 'mdi-shield-star-outline', tone: 'primary', data: rm.permanent },
  ].filter(row => row.data)
})

function roadmapAway(m) {
  if (!m) return ''
  if (m.reached) return '已达成'
  return `还差 ${m.levels_away} 级${m.name ? ` → ${m.name}` : ''}`
}

function roadmapEta(m) {
  if (!m) return ''
  if (m.reached) return '✅'
  const hasEta = m.eta_days !== null && m.eta_days !== undefined
  if (m.blockers?.length) {
    if (!hasEta) return '暂不可估'
    if (m.eta_days <= 0) return '其余条件已就位,只差卡点'
    return `最快 ${fmtEta(m.eta_days)}(仅按可推算条件)`
  }
  return hasEta ? `${fmtEta(m.eta_days)}(${CONFIDENCE_LABEL[m.confidence] || '?'})` : '暂不可估'
}

function roadmapBlocker(m) {
  return (m?.blockers || []).map(b => {
    const kind = b.kind === 'manual' ? '需人为推动' : '数据不足'
    const cur = (b.current === null || b.current === undefined) ? null : fmtNum(b.current)
    const target = `${fmtNum(b.target)}${b.unit || ''}`
    return cur === null ? `${b.label}(${kind})` : `${b.label}:当前 ${cur} / 目标 ${target}(${kind})`
  }).join(' · ')
}

/**
 * 目标值展示:分享率是比值,「目标 8 / 当前 7.19」两个数字看着像不同量纲,
 * 统一给到 1~2 位小数(8 → 8.0,7.5 → 7.5);其余走 fmtNum 的千分位。
 */
function fmtTarget(key, v) {
  const n = Number(v)
  if (!Number.isFinite(n)) return String(v ?? '-')
  if (key === 'ratio' || key === 'true_ratio') return n.toFixed(2).replace(/0$/, '')
  return fmtNum(n)
}

function riskColor(risk) {
  if (risk === 'unknown') return 'grey'
  return risk === 'danger' ? 'error' : risk === 'warn' ? 'warning' : 'success'
}

/**
 * 「下一级」只有三种说法,不许混:
 *   有下一级        → 直接写名字
 *   is_top          → 已最高(有阶梯、且确实到顶了)
 *   其余            → 未知(站点没公开阶梯,我们只是不知道)
 * 2026-11-22 之前一律兜成「已最高」,把 rousi.pro(只有 Lv.3 + 经验值,
 * 门槛在 staff 配置里、普通号读不到)说成已到顶 —— 这是假话。
 */
function nextText(s) {
  if (!s) return '-'
  if (s.next_level) return s.next_level
  return s.is_top ? '已最高' : '未知'
}

/**
 * 等级名的匹配说明。原文一致就没什么好说的;靠别名/空格差异对上的必须说清
 * 「站点写的是什么、对到了哪一档」—— 档位错一级,ETA 全错,不能让人以为一样可信。
 */
function levelMatchTip(s) {
  if (!s || !s.level_match || s.level_match === 'exact') return ''
  const label = LEVEL_MATCH_LABEL[s.level_match] || s.level_match
  const alias = s.level_alias ? ` → ${s.level_alias}` : ''
  return `${label}:站点显示「${s.level || '?'}」${alias}`
}

/** 「对不上档位」时给一句能直接抄进配置的别名写法,别让人对着文档猜格式。 */
function aliasSuggestion(s) {
  if (!s || !s.level || !s.domain) return ''
  return `${s.domain}|${s.level}|<规则库里的等级名>`
}


/** 当前站点有没有风险 —— 显示成「等级概览」页签上的小圆点,人在别的页签也能看见。 */
const riskLevel = computed(() => {
  const risks = detail.value?.risks || []
  if (risks.some(r => r.level === 'danger')) return 'danger'
  return risks.length ? 'warn' : ''
})

/**
 * 状态条上的 ETA 胶囊。原来 manual_blocked 一票否决 —— PTS 明明算出 ~12 天,
 * 却只写「受人为条件限制」,等于把已知信息藏了。现在两者都写。
 */
function etaText(site) {
  const hasEta = site.eta_days !== null && site.eta_days !== undefined
  if (hasEta) {
    const base = `${fmtEta(site.eta_days)}(${CONFIDENCE_LABEL[site.confidence] || '?'})`
    return site.manual_blocked ? `${base} + 需推动` : base
  }
  if (site.manual_blocked) return '需人为推动'
  if (site.is_top) return '已最高等级'
  return site.has_ladder ? '无法估算' : '未知(站点未公开门槛)'
}

/** ETA 胶囊颜色:只有算得出 ETA 或已到顶才给绿色,未知/无法估算用中性灰避免误导。 */
function etaColor(site) {
  if (!site) return 'default'
  if (site.manual_blocked) return 'warning'
  if (site.is_top || (site.eta_days !== null && site.eta_days !== undefined)) return 'success'
  return 'default'
}

/**
 * 进度条右侧那句「卡点」:百分比只说明差多少,说清「最紧的是哪一项、当前/目标」才知道该往哪使劲。
 * 口径与后端 __progress 一致(复用已有的 tightest 计算属性)。
 */
const tightestText = computed(() => {
  const r = tightest.value
  if (!r) return ''
  const label = r.label || '-'
  const target = fmtTarget(r.key, r.target) + (r.unit || '')
  const current = (r.current === null || r.current === undefined) ? null : fmtNum(r.current)
  return current === null ? label : label + ' ' + current + '/' + target
})

/* ---------------- 全站对比视图 ---------------- */

/**
 * 对比表的「预计」列:比单站状态条更省字,但**不许丢掉「还得自己动手」这件事**。
 * 原来直接套 etaText,馒头式的人为条件会把整列写成「受人为条件限制」——
 * 一列全是这句话就失去了比较意义(2026-11-22 真机看到的正是如此)。
 */
function etaShort(s) {
  const hasEta = s.eta_days !== null && s.eta_days !== undefined
  if (hasEta) {
    const base = fmtEta(s.eta_days)
    if (s.manual_blocked) return `${base} + 需推动`
    return `${base}(${CONFIDENCE_LABEL[s.confidence] || '?'})`
  }
  if (s.manual_blocked) return '需人为推动'
  if (s.is_top) return '已最高'
  return s.has_ladder ? '无法估算' : '未知'
}

const RISK_LABEL = { danger: '危险', warn: '留意', ok: '正常', unknown: '未知' }
const RISK_ORDER = { danger: 0, warn: 1, ok: 2, unknown: 3 }

/** 一句话卡点:与单站详情里那句「卡住晋级的是」同一个口径(后端已按最紧条件裁好)。 */
function blockerText(b) {
  if (!b || !b.label) return ''
  const target = fmtTarget(b.key, b.target) + (b.unit || '')
  const current = (b.current === null || b.current === undefined) ? null : fmtNum(b.current)
  return current === null ? b.label : `${b.label} ${current}/${target}`
}

/** 不可读条件(如 85 个外部站要求做种积分,但 MP siteuserdata 不含该列)的人话说明。 */
function unreadableLabel(r) {
  if (r?.key === 'seeding_bonus') return 'MP 快照不含'
  return '暂不可读'
}

function unreadableTip(r) {
  if (r?.key === 'seeding_bonus') return 'MoviePilot 的站点每日快照暂不含做种积分,请以站点页为准'
  return '当前数据源未提供该项实时数值'
}

/** 对比表「保号」列:一格看懂永久 / 可封存 / 还差几级。 */
function keepShort(k) {
  if (!k) return { text: '—', color: 'default' }
  if (k.permanent_now) return { text: '🏅 永久', color: 'primary' }
  if (k.parkable_now) return { text: '🔒 可封存', color: 'success' }
  if (k.levels_to_parkable !== null && k.levels_to_parkable !== undefined) {
    return { text: `差 ${k.levels_to_parkable} 级可封`, color: 'default' }
  }
  if (k.levels_to_permanent !== null && k.levels_to_permanent !== undefined) {
    return { text: `差 ${k.levels_to_permanent} 级永久`, color: 'default' }
  }
  return { text: '—', color: 'default' }
}

/**
 * 对比行:直接用 /sites 的摘要(不额外请求)。
 * 支持搜索 + 风险/待推动筛选 + 按列表/风险/进度排序,绑 20+ 站也能一眼定位。
 */
const compareRows = computed(() => {
  const kw = compareSearch.value.trim().toLowerCase()
  const rows = tracked.value
    .filter(s => {
      if (compareFilter.value === 'risk' && s.risk !== 'danger' && s.risk !== 'warn') return false
      if (compareFilter.value === 'manual' && !s.manual_blocked) return false
      if (kw && !`${s.name || ''} ${s.domain || ''} ${s.level || ''}`.toLowerCase().includes(kw)) return false
      return true
    })
    .map(s => {
      const pct = (s.progress === null || s.progress === undefined)
        ? null : Math.round(s.progress * 100)
      const ks = keepShort(s.keep)
      return {
        ...s,
        pct,
        bar: pct === null ? 0 : pct,     // 模板里不做 ?? 运算,进度条单独给个 0 兜底值
        eta: etaShort(s),
        blockerText: blockerText(s.blocker),
        riskLabel: RISK_LABEL[s.risk] || RISK_LABEL.ok,
        keepText: ks.text,
        keepColor: ks.color,
      }
    })
  const byPct = (a, b) => (a.pct === null ? 101 : a.pct) - (b.pct === null ? 101 : b.pct)
  if (compareSort.value === 'risk') {
    return rows.slice().sort(
      (a, b) => (RISK_ORDER[a.risk] ?? 9) - (RISK_ORDER[b.risk] ?? 9) || byPct(a, b),
    )
  }
  if (compareSort.value === 'progress') return rows.slice().sort(byPct)
  return rows
})

/** 顶部的「几个站需要留意」—— 对比表的结论先说出来,别让人自己在表里数。 */
const riskCounts = computed(() => {
  const c = { danger: 0, warn: 0 }
  for (const s of tracked.value) {
    if (s.risk === 'danger') c.danger += 1
    else if (s.risk === 'warn') c.warn += 1
  }
  return c
})

onMounted(() => loadSites(true))

onUnmounted(() => {
  // 组件卸载 = 用户已经离开看板,挂着的定时器与轮询全部作废
  stopRefreshPoll()
  while (pendingTimers.length) clearTimeout(pendingTimers.pop())
})
</script>

<template>
  <VContainer fluid class="pa-4">
    <!-- 顶部 -->
    <VRow dense align="center" class="mb-2">
      <VCol cols="auto">
        <VIcon icon="mdi-account-star-outline" color="primary" size="28" />
      </VCol>
      <VCol>
        <div class="text-h6">站点等级看板</div>
        <div class="text-caption text-medium-emphasis">
          上次刷新:{{ meta.last_refresh || '从未' }} · 等级规则库:{{ meta.rules_count ? `${meta.rules_count} 域名 · ` : '' }}{{ meta.snapshot_date || '-' }}
          · 看板站点 {{ tracked.length }} 个
        </div>
      </VCol>
      <VCol cols="auto" class="d-flex align-center ga-2">
        <VBtnToggle v-model="viewMode" density="compact" variant="outlined" divided mandatory>
          <VBtn value="detail" size="small" prepend-icon="mdi-card-account-details-outline">单站详情</VBtn>
          <VBtn value="compare" size="small" prepend-icon="mdi-view-list-outline">全站对比</VBtn>
        </VBtnToggle>
        <VBtn size="small" variant="text" prepend-icon="mdi-file-document-outline"
              :loading="reportLoading" @click="loadReport">
          复制汇总
        </VBtn>
        <VBtn size="small" variant="tonal" prepend-icon="mdi-refresh"
              :loading="busy || meta.refreshing" @click="refreshAll">
          {{ refreshBtnText }}
        </VBtn>
      </VCol>
    </VRow>

    <VAlert v-if="needsFirstEval && !meta.refreshing" type="info" variant="tonal" density="compact"
            class="mb-3">
      <div class="d-flex align-center flex-wrap ga-2">
        <span>欢迎使用站点等级看板：已检测到 {{ tracked.length }} 个绑定站点，尚未执行首次评估。</span>
        <VSpacer />
        <VBtn size="small" color="primary" variant="flat" prepend-icon="mdi-play" @click="refreshAll">
          立即首次评估
        </VBtn>
      </div>
    </VAlert>

    <VAlert v-if="error" type="error" variant="tonal" density="compact" class="mb-3" closable @click:close="error = ''">
      {{ error }}
    </VAlert>

    <!-- ============ 全站对比:一屏看完全部站点的等级/进度/卡点/风险 ============ -->
    <VRow v-if="viewMode === 'compare'">
      <VCol cols="12">
        <VCard variant="outlined">
          <VCardTitle class="text-subtitle-2 d-flex align-center flex-wrap ga-2 py-2">
            <VIcon icon="mdi-view-list-outline" size="18" color="primary" />
            全站对比({{ compareRows.length }} 个)
            <VChip v-if="riskCounts.danger" size="x-small" color="error" variant="flat">
              {{ riskCounts.danger }} 个危险
            </VChip>
            <VChip v-if="riskCounts.warn" size="x-small" color="warning" variant="tonal">
              {{ riskCounts.warn }} 个留意
            </VChip>
            <VSpacer />
            <VTextField v-if="tracked.length > 4" v-model="compareSearch" density="compact" variant="outlined"
                        hide-details clearable prepend-inner-icon="mdi-magnify" placeholder="筛选站点…"
                        style="max-width:170px" />
            <VBtnToggle v-model="compareFilter" density="compact" variant="outlined" divided mandatory>
              <VBtn value="all" size="small">全部</VBtn>
              <VBtn value="risk" size="small">有风险</VBtn>
              <VBtn value="manual" size="small">需推动</VBtn>
            </VBtnToggle>
            <VBtnToggle v-model="compareSort" density="compact" variant="outlined" divided mandatory>
              <VBtn value="list" size="small">列表顺序</VBtn>
              <VBtn value="risk" size="small">按风险</VBtn>
              <VBtn value="progress" size="small">按进度</VBtn>
            </VBtnToggle>
          </VCardTitle>
          <VDivider />
          <div v-if="compareRows.length" class="slb-table-wrap">
          <VTable density="compact" class="slb-compare">
            <thead>
              <tr>
                <th style="min-width:110px">站点</th>
                <th style="width:130px">等级 → 下一级</th>
                <th style="width:140px">晋级进度</th>
                <th style="width:125px">预计</th>
                <th style="width:98px">保号</th>
                <th>卡点(最紧的一项)</th>
                <th style="width:74px">风险</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in compareRows" :key="s.id" class="slb-crow" @click="openSite(s.id)">
                <td>
                  <div class="slb-cname text-body-2">{{ s.name }}</div>
                  <div class="text-caption text-medium-emphasis slb-cdomain">{{ s.domain || '-' }}</div>
                </td>
                <td class="text-caption text-no-wrap" :title="levelMatchTip(s)">
                  <span class="font-weight-medium">{{ s.level || '?' }}</span>
                  <VIcon v-if="isSoftMatch(s.level_match)" icon="mdi-approximately-equal"
                         size="12" color="warning" />
                  <span class="text-medium-emphasis"> → {{ nextText(s) }}</span>
                </td>
                <td>
                  <div class="d-flex align-center ga-2">
                    <VProgressLinear :model-value="s.bar" height="6" rounded color="primary"
                                     class="flex-grow-1" style="min-width:52px" />
                    <span class="text-caption flex-shrink-0" style="min-width:34px;text-align:right">
                      {{ s.pct === null ? (s.has_unreadable_req ? '待核' : '-') : s.pct + '%' }}
                    </span>
                  </div>
                </td>
                <td class="text-caption text-no-wrap"
                    :class="s.manual_blocked ? 'text-warning' : ''">{{ s.eta }}</td>
                <td class="text-caption text-no-wrap">
                  <VChip v-if="s.keepText !== '—'" size="x-small" :color="s.keepColor" variant="tonal">
                    {{ s.keepText }}
                  </VChip>
                  <span v-else class="text-medium-emphasis">—</span>
                </td>
                <td class="text-caption">
                  <span v-if="s.error" class="text-error">{{ s.error }}</span>
                  <span v-else-if="!s.evaluated" class="text-medium-emphasis">未评估(刷新一次即可)</span>
                  <span v-else-if="s.blockerText">{{ s.blockerText }}</span>
                  <span v-else-if="s.exp_metric" class="text-medium-emphasis">
                    经验 {{ fmtNum(s.exp_metric.current) }}<template v-if="s.exp_metric.per_day !== null"> (日均 +{{ s.exp_metric.per_day }})</template>
                  </span>
                  <span v-else-if="s.is_top" class="text-medium-emphasis">已最高等级</span>
                  <span v-else-if="!s.has_ladder" class="text-medium-emphasis">站点未公开门槛</span>
                  <span v-else class="text-success">全部达成</span>
                </td>
                <td>
                  <VChip size="x-small" :color="riskColor(s.risk)" variant="tonal"
                         :title="s.risk_text || ''">
                    {{ s.riskLabel }}
                  </VChip>
                </td>
              </tr>
            </tbody>
          </VTable>
          </div>
          <div v-else-if="loading" class="pa-4 d-flex align-center ga-2">
            <VProgressLinear indeterminate color="primary" style="max-width:80px" />
            <span class="text-caption text-medium-emphasis">正在读取站点列表…</span>
          </div>
          <div v-else-if="tracked.length" class="pa-4 text-caption text-medium-emphasis">
            当前筛选条件下没有匹配的站点。
          </div>
          <div v-else class="pa-4 text-caption text-medium-emphasis">
            看板里还没有站点。切回「单站」点左下角「新增站点」挑几个进来。
          </div>
          <div v-if="compareRows.length" class="pa-3 text-caption text-medium-emphasis slb-compare-tip">
            点任一行进入该站详情。卡点 = 未达成条件里「当前/目标」最紧的那一项,与进度条同一口径。
          </div>
        </VCard>
      </VCol>
    </VRow>

    <VRow v-else>
      <!-- ============ 左:站点列表 ============ -->
      <VCol cols="12" md="3">
        <VCard variant="outlined">
          <VCardTitle class="text-subtitle-2 d-flex align-center ga-1 py-2">
            <VIcon icon="mdi-server-network" size="18" color="primary" />站点({{ tracked.length }})
            <VSpacer />
            <span v-if="tracked.length > 1" class="text-caption text-medium-emphasis font-weight-regular"
                  title="按住条目可拖动调整顺序">
              <VIcon icon="mdi-drag-vertical" size="14" />拖动排序
            </span>
          </VCardTitle>
          <VDivider />
          <VList v-if="tracked.length" density="compact" nav class="py-0">
            <VListItem
              v-for="(s, i) in tracked"
              :key="s.id"
              :active="s.id === selectedId"
              color="primary"
              draggable="true"
              :class="[
                'slb-item',
                dragIndex === i ? 'slb-dragging' : '',
                overIndex === i && dragIndex >= 0 && dragIndex !== i
                  ? (dragIndex > i ? 'slb-drop-above' : 'slb-drop-below') : '',
              ]"
              @click="selectSite(s.id)"
              @dragstart="onDragStart(i, $event)"
              @dragover.prevent="onDragOver(i)"
              @drop.prevent.stop="onDrop(i)"
              @dragend="onDragEnd"
            >
              <VListItemTitle class="text-body-2 d-flex align-center ga-1">
                <span class="slb-name">{{ s.name }}</span>
                <VChip size="x-small" variant="tonal" class="flex-shrink-0"
                       :title="levelMatchTip(s)">{{ s.level || '?' }}</VChip>
                <VIcon v-if="isSoftMatch(s.level_match)" icon="mdi-approximately-equal"
                       size="12" color="warning" :title="levelMatchTip(s)" />
              </VListItemTitle>
              <VListItemSubtitle class="text-caption slb-sub">
                <span class="slb-domain">{{ s.domain || '-' }}</span>
                <span v-if="s.username" class="slb-account">
                  <VIcon icon="mdi-account-outline" size="11" />{{ s.username }}
                </span>
              </VListItemSubtitle>
              <template #append>
                <VBtn
                  icon="mdi-delete-outline"
                  size="x-small"
                  variant="text"
                  color="error"
                  title="移出看板"
                  class="slb-del"
                  @click.stop="confirmTarget = s"
                />
              </template>
            </VListItem>
          </VList>
          <div v-else-if="loading" class="pa-3 d-flex align-center ga-2">
            <VProgressLinear indeterminate color="primary" style="max-width:64px" />
            <span class="text-caption text-medium-emphasis">正在读取站点列表…</span>
          </div>
          <div v-else class="pa-3 text-caption text-medium-emphasis">
            还没有站点。点下方「新增站点」从你的 mp 站点里挑。
          </div>
          <VDivider />
          <div class="pa-2">
            <VBtn block variant="tonal" size="small" prepend-icon="mdi-plus" @click="openAdd">新增站点</VBtn>
          </div>
        </VCard>
      </VCol>

      <!-- ============ 右:等级详情 ============ -->
      <VCol cols="12" md="9">
        <VCard v-if="!selectedId" variant="outlined">
          <VCardText class="text-medium-emphasis">从左侧选择一个站点,这里会显示它的等级统计。</VCardText>
        </VCard>

        <template v-else>
          <!-- 常驻状态条:站点名 / 等级 → 下一级 / ETA / 进度;页签只切下半部分 -->
          <VCard variant="outlined" class="mb-3">
            <div class="d-flex align-center flex-wrap ga-2 pa-4 pb-2">
              <span class="text-h6">{{ detail?.site_name || current?.name }}</span>
              <VChip color="primary" variant="tonal" size="small">{{ detail?.level || '?' }}</VChip>
              <VIcon icon="mdi-arrow-right" size="16" class="text-medium-emphasis" />
              <VChip variant="outlined" size="small">{{ nextText(detail) }}</VChip>
              <VChip v-if="detail" :color="etaColor(detail)" variant="tonal"
                     size="small">
                {{ etaText(detail) }}
              </VChip>
              <VSpacer />
              <VBtn icon="mdi-refresh" size="x-small" variant="text" title="刷新本站" :loading="busy"
                    @click="refreshOne" />
              <VBtn v-if="detail?.site_url" icon="mdi-open-in-new" size="x-small" variant="text"
                    title="打开站点" :href="detail.site_url" target="_blank" />
              <VTooltip v-if="detail" location="bottom end" max-width="420" open-delay="150">
                <template #activator="{ props: tip }">
                  <VBtn v-bind="tip" icon="mdi-information-outline" size="x-small" variant="text"
                        title="数据来源与新鲜度" />
                </template>
                <div class="slb-meta">
                  <div>
                    <b>数据来源</b>{{ SOURCE_LABEL[detail.source] || detail.source || '-' }}
                  </div>
                  <div v-if="detail.source === 'ptd_snapshot' || detail.source === 'depiler_snapshot'">
                    <b>快照日期</b>{{ detail.snapshot_date || '-' }}
                  </div>
                  <div>
                    <b>数据更新</b>{{ detail.l1_updated || '-' }}
                  </div>
                  <div v-if="detail.level_match && detail.level_match !== 'exact'">
                    <b>等级名匹配</b>{{ LEVEL_MATCH_LABEL[detail.level_match] || detail.level_match
                    }}<template v-if="detail.level_alias"> · 「{{ detail.level }}」→ {{ detail.level_alias }}</template>
                  </div>
                  <div v-if="liveExtraText">
                    <b>站点侧</b>{{ liveExtraText }}
                  </div>
                </div>
              </VTooltip>
            </div>
            <VCardText v-if="detail && detail.progress_pct !== null && detail.progress_pct !== undefined"
                       class="pt-0 pb-3">
              <div class="d-flex align-center ga-3">
                <VProgressLinear :model-value="detail.progress_pct" height="6" rounded color="primary"
                                 class="flex-grow-1" style="min-width: 120px" />
                <span class="text-caption font-weight-medium flex-shrink-0">晋级 {{ detail.progress_pct }}%</span>
                <span v-if="tightestText" class="text-caption text-medium-emphasis flex-shrink-0">
                  {{ tightestText }}
                </span>
              </div>
            </VCardText>
            <VTabs v-model="activeTab" color="primary" density="comfortable" class="slb-tabs">
              <VTab value="overview">
                等级概览
                <VIcon v-if="riskLevel" icon="mdi-circle" size="10" :color="riskColor(riskLevel)" class="ml-1" />
              </VTab>
              <VTab value="ladder">等级阶梯</VTab>
              <VTab value="traffic">流量趋势</VTab>
            </VTabs>
          </VCard>

          <!-- 骨架阶段:状态条已用 /sites 摘要渲染,这里补一句说明为什么下半部分是空的 -->
          <div v-if="detailLoading" class="d-flex align-center ga-2 mb-3">
            <VProgressLinear indeterminate color="primary" class="flex-grow-1" style="max-width: 160px" />
            <span class="text-caption text-medium-emphasis">
              正在读取详情{{ detail?.detail_pending ? '(上方为上次刷新的摘要)' : '(上方为上次结果,马上更新)' }}…
            </span>
          </div>

          <template v-if="activeTab === 'overview'">
          <!-- 最紧条件:把「到底卡在哪一项」写在最前面 -->
          <VCard v-if="tightest" variant="outlined" class="mb-3">
            <VCardTitle class="text-subtitle-2 d-flex align-center">
              <VIcon icon="mdi-target" start size="18" color="primary" />卡住晋级的是
            </VCardTitle>
            <VDivider />
            <VCardText class="text-body-2">
              <div class="mb-1 font-weight-medium">{{ tightest.label }}</div>
              <div class="text-caption text-medium-emphasis">
                当前 {{ tightest.current === null ? '取不到' : fmtNum(tightest.current) + tightest.unit }}
                → 目标 {{ fmtTarget(tightest.key, tightest.target) }}{{ tightest.unit }}
                <template v-if="typeof tightest.current === 'number' && tightest.target">
                  · 还差 {{ fmtNum(Math.max(0, tightest.target - tightest.current)) }}{{ tightest.unit }}
                </template>
                · {{ tightest.eta_days !== null && tightest.eta_days !== undefined
                  ? `${tightest.rate_label || ''} → ${fmtEta(tightest.eta_days)}`
                  : (tightest.eta_kind === 'manual' ? '需人为推动,光等不会达成' : '趋势不足(攒够样本后可估)') }}
              </div>
            </VCardText>
          </VCard>
          <VAlert v-else-if="detail?.reqs?.length" type="success" variant="tonal" density="compact" class="mb-3">
            当前等级的自动条件已全部达成 ✅<span v-if="detail.manual_blocked">;仍有人为条件需要推进</span>
          </VAlert>

          <!-- 下一级条件 -->
          <VCard v-if="detail?.reqs?.length" variant="outlined" class="mb-3">
            <VCardTitle class="text-subtitle-2 d-flex align-center">
              <VIcon icon="mdi-checkbox-marked-circle-outline" start size="18" color="primary" />
              下一级条件(已达成 {{ detail.reqs.filter(r => r.met).length }} / {{ detail.reqs.length }})
            </VCardTitle>
            <VDivider />
            <VTable density="compact">
              <thead>
                <tr>
                  <th style="width:58px;white-space:nowrap">状态</th>
                  <th>条件</th>
                  <th style="width:120px">目标</th>
                  <th style="width:120px">当前</th>
                  <th style="width:190px">增速 / 预计</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in detail.reqs" :key="r.key" :class="{ 'text-medium-emphasis': r.met }">
                  <td>
                    <VIcon :icon="r.met ? 'mdi-check-circle' : 'mdi-close-circle'"
                           :color="r.met ? 'success' : 'error'" size="18" />
                  </td>
                  <td>{{ r.label }}</td>
                  <td>{{ fmtTarget(r.key, r.target) }}{{ r.unit }}</td>
                  <td>
                    <span v-if="r.current === null" class="text-medium-emphasis" :title="unreadableTip(r)">
                      {{ unreadableLabel(r) }}
                    </span>
                    <span v-else>{{ fmtNum(r.current) }}{{ r.unit }}</span>
                  </td>
                  <td>
                    <span v-if="r.met">已达成</span>
                    <span v-else-if="r.eta_days !== null && r.eta_days !== undefined">
                      {{ r.rate_label || '' }} → {{ fmtEta(r.eta_days) }}
                    </span>
                    <span v-else>{{ r.rate_label || (r.eta_kind === 'manual' ? '需人为推动' : '趋势不足') }}</span>
                  </td>
                </tr>
              </tbody>
            </VTable>
            <div v-if="detail.next_has_alternative" class="px-4 py-2 text-caption text-medium-emphasis">
              提示:该档位在站点规则中存在多种达成路径(或条件),此处仅展示主路径条件。
            </div>
            <div v-if="detail.has_unreadable_req" class="px-4 py-2 text-caption text-medium-emphasis">
              注:标注「MP 快照不含 / 暂不可读」的指标不在 MoviePilot 每日站点快照中,请以站点实际页面为准;看板不会因此虚报 100%。
            </div>
          </VCard>
          <!-- 没有 reqs 有三种原因,分开说清楚;合成一句会把「到顶了」说成「没规则」 -->
          <VAlert v-else-if="detail && !skeleton && detail.is_top" type="success" variant="tonal"
                  density="compact" class="mb-3">
            已在该站最高等级 —— 没有更高的档位需要晋级,所以这里没有条件可列。
          </VAlert>
          <VAlert v-else-if="detail && !skeleton && !detail.has_ladder" type="info" variant="tonal"
                  density="compact" class="mb-3">
            该站没有公开等级门槛({{ detail.level || '当前等级' }} 是站点实际等级)。
            拿不到门槛就不推算下一级、进度与 ETA —— 这类站常见于等级由经验值/站内成长决定的站点。
            若你知道规则,可在插件配置里用「手动规则」补上。
          </VAlert>
          <VAlert v-else-if="detail && !skeleton && detail.level_match === 'off_ladder'"
                  type="info" variant="tonal" density="compact" class="mb-3">
            该站当前等级「{{ detail.level }}」属于 <b>{{ detail.level_alias }}</b> 档,
            而这一档不在它的晋级阶梯里(捐赠/贵宾这类特殊身份常见如此)。
            没有对应档位就不推算下一级与 ETA —— 猜一个只会误导。
          </VAlert>
          <VAlert v-else-if="detail && !skeleton && detail.level_match === 'ambiguous'"
                  type="warning" variant="tonal" density="compact" class="mb-3">
            等级名「{{ detail.level }}」在别名表里同时对上多个档位,插件不替你猜 ——
            请在插件配置的「等级名别名」里写明它对应哪一档,再刷新本站。
          </VAlert>
          <VAlert v-else-if="detail && !skeleton && detail.level_order !== null"
                  type="info" variant="tonal" density="compact" class="mb-3">
            当前等级「{{ detail.level }}」已匹配,下一档「{{ detail.next_level || '下一级' }}」未设定自动晋级条件(常见于恢复默认档或需人工申请的特殊档)。
          </VAlert>
          <VAlert v-else-if="detail && !skeleton" type="warning" variant="tonal"
                  density="compact" class="mb-3">
            当前等级「{{ detail.level || '?' }}」在已解析的阶梯里没有对上档位,条件无法评估 ——
            多半是站点用了自己的等级名。下面仍显示等级阶梯原文,可核对;
            确认对应关系后填一行别名(插件配置 → 等级名别名):
            <code>{{ aliasSuggestion(detail) }}</code>
          </VAlert>

          <!-- 站内成长指标(目前只有 Rousi 给经验值):给数字,不给目标,也不画进度条 -->
          <VCard v-if="detail?.exp_metric" variant="outlined" class="mb-3">
            <VCardTitle class="text-subtitle-2 d-flex align-center">
              <VIcon icon="mdi-chart-timeline-variant" start size="18" color="primary" />
              经验值(该站等级由经验决定)
            </VCardTitle>
            <VDivider />
            <VCardText class="text-body-2">
              <span class="text-h6 font-weight-medium">{{ fmtNum(detail.exp_metric.current) }}</span>
              <span class="text-medium-emphasis"> 经验</span>
              <template v-if="detail.exp_metric.per_day !== null">
                <span class="ml-2 text-caption">日均 <b>+{{ detail.exp_metric.per_day }}</b>
                  <span class="text-medium-emphasis">({{ detail.exp_metric.days }} 个样本)</span>
                </span>
              </template>
              <span v-else class="ml-2 text-caption text-medium-emphasis">
                日均待积累 —— 需要连续几天的样本才敢给速度
              </span>
              <div class="text-caption text-medium-emphasis mt-1">
                站点未公开各级经验门槛,所以这里只如实展示经验值本身,不推算「还差多少 / 多久升级」。
                数值取自站点官方 API,不是 mp 的每日快照。
              </div>
            </VCardText>
          </VCard>

          <!-- 保号 / 封号 -->
          <VRow class="mb-1">
            <VCol cols="12" md="6">
              <VCard variant="outlined" class="h-100">
                <VCardTitle class="text-subtitle-2 d-flex align-center">
                  <VIcon icon="mdi-shield-check-outline" start size="18" color="success" />保号状态与路线
                </VCardTitle>
                <VDivider />
                <VCardText class="text-body-2">
                  <div v-if="detail">
                    <div v-for="row in roadmapRows" :key="row.key" class="mb-2">
                      <div class="d-flex align-center flex-wrap">
                        <VIcon :icon="row.icon" size="16" :color="row.tone" class="mr-1" />
                        <b>{{ row.label }}</b>
                        <span class="ml-1 text-medium-emphasis">{{ roadmapAway(row.data) }}</span>
                        <VSpacer />
                        <span class="text-caption">{{ roadmapEta(row.data) }}</span>
                      </div>
                      <div v-if="roadmapBlocker(row.data)" class="text-caption text-warning ml-5">
                        卡点:{{ roadmapBlocker(row.data) }}
                      </div>
                    </div>
                    <div v-if="!skeleton && !roadmapRows.length" class="text-medium-emphasis mb-2">
                      该站规则里没有保号档信息(仍可看下面的条款原文)
                    </div>
                    <VDivider class="my-2" />
                    <div v-for="(t, i) in detail.keep_rules || []" :key="'k' + i">✅ {{ t }}</div>
                    <div v-if="!skeleton && !(detail.keep_rules || []).length" class="text-medium-emphasis">站点未提供保号条款</div>
                  </div>
                </VCardText>
              </VCard>
            </VCol>
            <VCol cols="12" md="6">
              <VCard variant="outlined" class="h-100">
                <VCardTitle class="text-subtitle-2 d-flex align-center">
                  <VIcon icon="mdi-alert-octagon-outline" start size="18" color="error" />封号 / 降级条款
                </VCardTitle>
                <VDivider />
                <VCardText class="text-body-2">
                  <div v-for="(t, i) in detail?.ban_rules || []" :key="'b' + i" class="mb-1">⛔ {{ t }}</div>
                  <div v-if="!skeleton && !detail?.ban_rules?.length" class="text-medium-emphasis">
                    站点未提供(或不在公开页面)——请以站点公告为准
                  </div>
                  <template v-if="detail?.risks?.length">
                    <VDivider class="my-2" />
                    <div v-for="(r, i) in detail.risks" :key="'r' + i"
                         :class="r.level === 'danger' ? 'text-error' : 'text-warning'">
                      {{ r.level === 'danger' ? '🔴' : '⚠️' }} {{ r.text }}
                    </div>
                  </template>
                </VCardText>
              </VCard>
            </VCol>
          </VRow>
          </template>

          <!-- ============ 页签二:全部等级阶梯 ============ -->
          <template v-else-if="activeTab === 'ladder'">
          <VCard v-if="detail?.ladder?.length" variant="outlined" class="mb-3">
            <VCardTitle class="text-subtitle-2 d-flex align-center">
              <VIcon icon="mdi-stairs" start size="18" color="primary" />全部等级阶梯
              <VSpacer />
              <span class="text-caption text-medium-emphasis">🏅 永久保号 · 🔒 可封存保号</span>
            </VCardTitle>
            <VDivider />
            <VTable density="compact">
              <thead>
                <tr>
                  <th style="width:150px">等级</th>
                  <th>晋级条件</th>
                  <th style="width:150px">特权 / 备注</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="lv in detail.ladder" :key="lv.order"
                    :class="{ 'slb-lv-current': lv.order === detail.level_order, 'font-weight-bold': lv.order === detail.next_order }">
                  <td>
                    <span class="mr-1">{{ lv.order }}</span>{{ lv.name }}
                    <span v-if="lv.is_permanent">🏅</span>
                    <span v-if="lv.is_parkable">🔒</span>
                    <VChip v-if="lv.order === detail.level_order" size="x-small" color="primary" class="ml-1">当前</VChip>
                    <VChip v-else-if="lv.order === detail.next_order" size="x-small" variant="outlined" class="ml-1">下一级</VChip>
                  </td>
                  <td class="text-caption">
                    <span v-if="!lv.requirements.length" class="text-medium-emphasis">默认/无自动条件</span>
                    <span v-else>{{ lv.requirements.map(r => r.label).join(' · ') }}</span>
                    <span v-if="lv.demote_ratio" class="text-error"> (分享率 &lt; {{ lv.demote_ratio }} 降级)</span>
                  </td>
                  <td class="text-caption">{{ lv.privilege || '-' }}</td>
                </tr>
              </tbody>
            </VTable>
            <div v-if="detail.next_has_alternative" class="px-4 py-2 text-caption text-medium-emphasis">
              提示:该档位在站点规则中存在多种达成路径(或条件),此处仅展示主路径条件。
            </div>
            <div v-if="detail.has_unreadable_req" class="px-4 py-2 text-caption text-medium-emphasis">
              注:标注「MP 快照不含 / 暂不可读」的指标不在 MoviePilot 每日站点快照中,请以站点实际页面为准;看板不会因此虚报 100%。
            </div>
          </VCard>
          <VAlert v-else-if="!skeleton" type="info" variant="tonal" density="compact">
            该站没有可解析的等级阶梯 —— 站点未公开等级规则,可在插件配置里用「手动规则」补。
          </VAlert>
          </template>

          <!-- ============ 页签三:流量趋势 ============ -->
          <template v-else>
          <VCard v-if="detail?.history?.length" variant="outlined" class="mb-3">
            <VCardTitle class="text-subtitle-2 d-flex align-center">
              <VIcon icon="mdi-chart-line" start size="18" color="primary" />
              流量趋势
              <VSpacer />
              <span class="text-caption text-medium-emphasis">来自 mp 的 siteuserdata 日快照</span>
            </VCardTitle>
            <VDivider />
            <VCardText>
              <div class="d-flex align-center flex-wrap ga-2 mb-2">
                <VBtnToggle v-model="trafficMetric" density="compact" variant="outlined" divided mandatory>
                  <VBtn v-for="m in TRAFFIC_METRICS" :key="m.key" :value="m.key" size="small">{{ m.label }}</VBtn>
                </VBtnToggle>
                <VSpacer />
                <VBtnToggle v-model="trafficRange" density="compact" variant="outlined" divided mandatory>
                  <VBtn :value="7" size="small">7 天</VBtn>
                  <VBtn :value="14" size="small">14 天</VBtn>
                  <VBtn :value="30" size="small">30 天</VBtn>
                </VBtnToggle>
              </div>
              <div v-if="trafficChart" class="slb-chart" @mousemove="onChartMove" @mouseleave="trafficHover = -1">
                <svg :viewBox="`0 0 ${trafficChart.w} ${trafficChart.h}`" preserveAspectRatio="none">
                  <defs>
                    <linearGradient id="slbAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color="rgb(var(--v-theme-primary))" stop-opacity="0.38" />
                      <stop offset="100%" stop-color="rgb(var(--v-theme-primary))" stop-opacity="0.02" />
                    </linearGradient>
                  </defs>
                  <polygon :points="trafficChart.area" fill="url(#slbAreaGrad)" stroke="none" />
                  <!-- 参考线画在填充层**之后**:先画会被面积色盖住,一条都看不见 -->
                  <line v-for="(y, i) in trafficChart.grid" :key="'g' + i"
                        x1="0" :y1="y" :x2="trafficChart.w" :y2="y"
                        stroke="rgb(var(--v-theme-on-surface))" stroke-opacity="0.28"
                        stroke-width="1" vector-effect="non-scaling-stroke" />
                  <polyline :points="trafficChart.line" fill="none"
                            stroke="rgb(var(--v-theme-primary))" stroke-width="1.8"
                            stroke-linejoin="round" stroke-linecap="round"
                            vector-effect="non-scaling-stroke" />
                </svg>
                <!-- 准星与数据点用 HTML 画:SVG 里非等比缩放会把圆压成椭圆 -->
                <div v-if="hoverPoint" class="slb-cross" :style="{ left: hoverPoint.x + '%' }" />
                <div v-if="hoverPoint" class="slb-dot"
                     :style="{ left: hoverPoint.x + '%', top: (hoverPoint.y / trafficChart.h * 100) + '%' }" />
              </div>
              <div class="text-caption mt-1 mb-2 d-flex flex-wrap align-center ga-3">
                <template v-if="hoverInfo">
                  <span><b>{{ hoverInfo.day }}</b> · {{ hoverInfo.label }} <b>{{ hoverInfo.value }}</b></span>
                  <span v-if="hoverInfo.delta" class="text-medium-emphasis">{{ hoverInfo.delta }}</span>
                </template>
                <span v-else-if="trafficChart" class="text-medium-emphasis">
                  纵轴 {{ trafficMetricDef.fmt(trafficChart.min) }} ~ {{ trafficMetricDef.fmt(trafficChart.max) }}
                  · 鼠标移到曲线上可读某天数值
                </span>
              </div>
              <div class="text-caption mb-2">{{ trafficTrend }}</div>
              <VTable density="compact">
                <thead>
                  <tr>
                    <th>日期</th><th>上传</th><th>下载</th><th>分享率</th><th>魔力/积分</th><th>做种</th><th>做种体积</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="h in trafficRows" :key="h.day">
                    <td>{{ h.day }}</td>
                    <td>{{ fmtGb(h.upload_gb) }}</td>
                    <td>{{ fmtGb(h.download_gb) }}</td>
                    <td>{{ fmtNum(h.ratio, 3) }}</td>
                    <td>{{ fmtNum(h.bonus, 1) }}</td>
                    <td>{{ h.seeding ?? '-' }}</td>
                    <td>{{ fmtGb(h.seeding_size_gb) }}</td>
                  </tr>
                </tbody>
              </VTable>
            </VCardText>
          </VCard>
          <VAlert v-else-if="!skeleton" type="info" variant="tonal" density="compact">
            还没有历史快照 —— mp 的 siteuserdata 每天更新一行,攒几天后这里会出现曲线。
          </VAlert>
          </template>
        </template>
      </VCol>
    </VRow>

    <!-- 新增站点弹窗 -->
    <VDialog v-model="addOpen" max-width="640" scrollable>
      <VCard>
        <VCardTitle class="text-subtitle-1 d-flex align-center">
          <VIcon icon="mdi-plus-circle-outline" start color="primary" />新增站点到看板
        </VCardTitle>
        <VDivider />
        <VCardText>
          <VTextField v-model="addSearch" density="compact" variant="outlined" hide-details
                      prepend-inner-icon="mdi-magnify" label="筛选站点(名称或域名)" class="mb-3" />
          <div v-if="!filteredCandidates.length" class="text-caption text-medium-emphasis">
            没有可添加的站点(要么都已在看板里,要么 mp 里还没绑定站点)
          </div>
          <VList v-else density="compact" class="py-0">
            <VListItem v-for="c in filteredCandidates" :key="c.id" @click="addSelected.includes(c.id)
              ? (addSelected = addSelected.filter(x => x !== c.id))
              : addSelected.push(c.id)">
              <template #prepend>
                <VCheckboxBtn :model-value="addSelected.includes(c.id)" color="primary" />
              </template>
              <VListItemTitle class="text-body-2">{{ c.name }}</VListItemTitle>
              <VListItemSubtitle class="text-caption">{{ c.domain }}</VListItemSubtitle>
            </VListItem>
          </VList>
        </VCardText>
        <VDivider />
        <VCardActions>
          <div class="text-caption text-medium-emphasis ml-2">已选 {{ addSelected.length }} 个</div>
          <VSpacer />
          <VBtn variant="text" @click="addOpen = false">取消</VBtn>
          <VBtn color="primary" variant="flat" :loading="busy" @click="submitAdd">加入看板</VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- 移出确认 -->
    <VDialog :model-value="!!confirmTarget" max-width="420" @update:model-value="confirmTarget = null">
      <VCard>
        <VCardTitle class="text-subtitle-1">移出看板?</VCardTitle>
        <VCardText class="text-body-2">
          将把「{{ confirmTarget?.name }}」从本站点看板里移除 —— <b>不会</b>删除 mp 里的站点配置,之后还能再添加回来。
        </VCardText>
        <VCardActions>
          <VSpacer />
          <VBtn variant="text" @click="confirmTarget = null">取消</VBtn>
          <VBtn color="error" variant="flat" :loading="busy" @click="doRemove(confirmTarget)">移出</VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- 复制汇总:取 /report 的文字版,弹窗里可全选、一键复制 -->
    <VDialog v-model="reportOpen" max-width="760" scrollable>
      <VCard>
        <VCardTitle class="text-subtitle-1 d-flex align-center">
          <VIcon icon="mdi-file-document-outline" start color="primary" />等级汇总(可复制)
        </VCardTitle>
        <VDivider />
        <VCardText>
          <VTextarea v-model="reportText" readonly variant="outlined" rows="18" hide-details
                     class="slb-report" />
        </VCardText>
        <VCardActions>
          <VSpacer />
          <VBtn variant="text" @click="reportOpen = false">关闭</VBtn>
          <VBtn color="primary" variant="flat" prepend-icon="mdi-content-copy" @click="copyReport">复制</VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <VSnackbar v-model="snack.show" :color="snack.color" :timeout="3000" location="bottom">
      {{ snack.text }}
    </VSnackbar>
  </VContainer>
</template>

<style scoped>
/* 只做微调;主题色/间距一律沿用宿主 Vuetify 主题 */
tr.slb-lv-current td {
  background: rgba(var(--v-theme-primary), 0.12);
}

/* 右侧页签:贴着状态条底部,与内容区用同一条分隔线 */
.slb-tabs {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}

/* 流量趋势曲线:撑满宽度、鼠标可读数值 */
.slb-chart {
  cursor: crosshair;
  position: relative;          /* 准星/数据点按百分比绝对定位,需要它做参照 */
}
.slb-chart svg {
  display: block;
  width: 100%;
  height: 80px;                 /* 原来 64px:14 天的折线挤在一起,涨跌看不出斜率差别 */
}
/* 悬浮准星:一条竖线 + 一个圆点,比「只能读下面那行字」更容易对上某天 */
.slb-cross {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: rgba(var(--v-theme-primary), 0.45);
  pointer-events: none;
}
.slb-dot {
  position: absolute;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: rgb(var(--v-theme-primary));
  box-shadow: 0 0 0 2px rgb(var(--v-theme-surface));
  transform: translate(-50%, -50%);
  pointer-events: none;
}

/* 全站对比表:整行可点 —— 悬停给底色,窄屏允许横向滚动不撑破 */
.slb-table-wrap {
  overflow-x: auto;
}
.slb-compare tbody tr {
  cursor: pointer;
}
.slb-compare tbody tr:hover td {
  background: rgba(var(--v-theme-primary), 0.06);
}
.slb-cname,
.slb-cdomain {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 汇总文本:等宽字体,便于阅读对齐 */
.slb-report :deep(textarea) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

/* ⓘ tooltip:数据来源/更新于/站点侧实时 两列对齐,标签灰、值正常色。
   ⚠️ 必须用 :deep() —— tooltip 内容被 Teleport 到 body,普通 scoped 选择器选不中 */
:deep(.slb-meta) {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 10px;
  row-gap: 4px;
  font-size: 12px;
  line-height: 1.45;
}
:deep(.slb-meta) div {
  display: contents;
}
:deep(.slb-meta) b {
  font-weight: 500;
  opacity: 0.7;
  white-space: nowrap;
}

/* 左侧站点列表:可拖动 + 插入位置提示 */
.slb-item {
  cursor: grab;
}
.slb-item.slb-dragging {
  opacity: 0.4;
}
.slb-item.slb-drop-above {
  box-shadow: inset 0 2px 0 0 rgb(var(--v-theme-primary));
}
.slb-item.slb-drop-below {
  box-shadow: inset 0 -2px 0 0 rgb(var(--v-theme-primary));
}
/* 站点名过长时省略,别把等级 chip 挤掉。
   ⚠️ 必须 min-width:0 + flex:1:flex item 默认 min-width:auto 会拒绝收缩,
   名字一长就把 chip 顶到下一行(2026-11-22 「Rousi Pro / Lv.3」实测换行)。 */
.slb-name {
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* 副标题:域名 + 账号名,一行放不下时省略;账号名靠右灰显,不与域名抢视线 */
.slb-sub {
  display: flex;
  align-items: center;
  gap: 8px;
}
.slb-domain {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.slb-account {
  margin-left: auto;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  opacity: 0.75;
}
/* 删除按钮:默认淡一点,鼠标移到该条目才显眼(减少视觉噪音) */
.slb-del {
  opacity: 0.35;
  transition: opacity 0.15s;
}
.slb-item:hover .slb-del {
  opacity: 1;
}
</style>
