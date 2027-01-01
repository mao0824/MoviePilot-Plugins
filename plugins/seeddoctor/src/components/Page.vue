<script setup>
import { computed, onMounted, ref } from 'vue'
import { ISSUE_COLOR, ISSUE_LABEL, describeError, fmtBytes, unwrapResponse } from '../utils'

const props = defineProps({
  api: { type: Object, default: () => ({}) },
})

const REL_BASE = 'plugin/SeedDoctor'
const ABS_BASE = `/api/v1/${REL_BASE}`

const activeTab = ref('overview')
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const snack = ref({ show: false, text: '', color: 'success' })

// Tab 1: Overview
const overview = ref({
  scanned_at: null,
  downloaders: [],
  summary: { total: 0, working: 0, unregistered: 0, timeout: 0, missing_files: 0, error: 0, unknown: 0 },
  hosts: [],
  protected_paths: [],
})
const hostSearch = ref('')

// Tab 2: Tracker Migrate
const migForm = ref({
  downloaders: [],
  mode: 'prefix',
  old_pattern: '',
  new_pattern: '',
  reannounce: false,
  reannounce_limit: 20,
})
const migPreview = ref(null)
const migConfirmOpen = ref(false)

// Tab 3: Triage
const triageForm = ref({
  downloaders: [],
  host: '',
  issues: ['unregistered', 'missing_files'],
})
const triageResult = ref(null)
const triageTab = ref('exclusive')
const selectedExclusive = ref([])
const selectedShared = ref([])
const selectedProtected = ref([])
const triageConfirm = ref({ open: false, deleteFiles: false, items: [], bytes: 0, label: '' })

// Tab 4: History & Rollback
const historyData = ref({ history: [], snapshots: [] })

// Connectivity Diagnose Dialog
const diagDialog = ref({ open: false, host: '', loading: false, error: '', data: null })

function toast(text, color = 'success') {
  snack.value = { show: true, text, color }
}

async function req(method, path, body) {
  let raw
  if (props.api && typeof props.api[method] === 'function') {
    raw = await props.api[method](REL_BASE + path, body)
  } else {
    const res = await fetch(ABS_BASE + path, {
      method: method.toUpperCase(),
      credentials: 'include',
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    })
    raw = await res.json()
  }
  return unwrapResponse(raw)
}

const downloaderOptions = computed(() =>
  (overview.value.downloaders || []).map(d => ({
    title: `${d.name} (${d.type === 'qbittorrent' ? 'qBT' : 'TR'} · ${d.count} 种)`,
    value: d.name,
  })),
)

const filteredHosts = computed(() => {
  const kw = hostSearch.value.trim().toLowerCase()
  const rows = overview.value.hosts || []
  if (!kw) return rows
  return rows.filter(h => h.host.toLowerCase().includes(kw) || (h.sample_msg || '').toLowerCase().includes(kw))
})

async function loadOverview(force = false) {
  loading.value = true
  error.value = ''
  try {
    overview.value = await req('get', `/overview?force=${force ? 1 : 0}`)
  } catch (e) {
    error.value = describeError(e)
  } finally {
    loading.value = false
  }
}

async function loadHistory() {
  try {
    historyData.value = await req('get', '/history')
  } catch (e) {
    toast(describeError(e), 'error')
  }
}

function jumpToMigrate(host) {
  migForm.value.mode = 'host'
  migForm.value.old_pattern = host
  migForm.value.new_pattern = ''
  migPreview.value = null
  activeTab.value = 'migrate'
}

function jumpToTriage(h) {
  const host = typeof h === 'string' ? h : (h?.host || '')
  triageForm.value.host = host
  if (h && typeof h === 'object') {
    const picked = []
    if (h.unregistered > 0) picked.push('unregistered')
    if (h.missing_files > 0) picked.push('missing_files')
    if (h.timeout > 0) picked.push('timeout')
    if (h.error > 0) picked.push('error')
    triageForm.value.issues = picked.length
      ? picked
      : ['unregistered', 'missing_files', 'timeout', 'error']
  }
  triageResult.value = null
  activeTab.value = 'triage'
  runTriageScan()
}

async function openDiagnose(host) {
  diagDialog.value = { open: true, host, loading: true, error: '', data: null }
  try {
    diagDialog.value.data = await req('post', '/diagnose', { host })
  } catch (e) {
    diagDialog.value.error = describeError(e)
  } finally {
    diagDialog.value.loading = false
  }
}

function migrateFromDiagnose() {
  const host = diagDialog.value.host
  diagDialog.value.open = false
  if (host) jumpToMigrate(host)
}

async function runMigratePreview() {
  if (!migForm.value.old_pattern.trim() || !migForm.value.new_pattern.trim()) {
    toast('请填写旧 Tracker 与新 Tracker', 'warning')
    return
  }
  busy.value = true
  migPreview.value = null
  try {
    migPreview.value = await req('post', '/migrate/preview', migForm.value)
    if (!migPreview.value.matched_count) {
      toast('未匹配到任何 Tracker，请检查匹配模式与前缀', 'info')
    }
  } catch (e) {
    toast(describeError(e), 'error')
  } finally {
    busy.value = false
  }
}

async function executeMigrate() {
  migConfirmOpen.value = false
  busy.value = true
  try {
    const res = await req('post', '/migrate/apply', migForm.value)
    toast(`替换完成：成功 ${res.success_count} 条，失败 ${res.failed_count} 条（已生成回滚快照）`, 'success')
    migPreview.value = null
    await Promise.all([loadOverview(true), loadHistory()])
  } catch (e) {
    toast(describeError(e), 'error')
  } finally {
    busy.value = false
  }
}

async function doRollback(snapshotId) {
  busy.value = true
  try {
    const res = await req('post', '/migrate/rollback', { snapshot_id: snapshotId })
    toast(`回滚完成：已恢复 ${res.success_count} 条，失败 ${res.failed_count} 条`, 'success')
    await Promise.all([loadOverview(true), loadHistory()])
  } catch (e) {
    toast(describeError(e), 'error')
  } finally {
    busy.value = false
  }
}

async function runTriageScan() {
  if (!triageForm.value.issues.length) {
    toast('请至少勾选一种异常类型', 'warning')
    return
  }
  busy.value = true
  selectedExclusive.value = []
  selectedShared.value = []
  selectedProtected.value = []
  try {
    triageResult.value = await req('post', '/triage/scan', triageForm.value)
    const c = triageResult.value.counts || {}
    if (c.exclusive > 0) triageTab.value = 'exclusive'
    else if (c.shared > 0) triageTab.value = 'shared'
    else if (c.protected > 0) triageTab.value = 'protected'
  } catch (e) {
    toast(describeError(e), 'error')
  } finally {
    busy.value = false
  }
}

function itemKey(it) {
  return `${it.downloader}::${it.hash}`
}

function toggleSelectAll(groupName) {
  const list = triageResult.value?.groups?.[groupName] || []
  const targetRef = groupName === 'exclusive' ? selectedExclusive
    : groupName === 'shared' ? selectedShared : selectedProtected
  if (targetRef.value.length === list.length) {
    targetRef.value = []
  } else {
    targetRef.value = list.map(itemKey)
  }
}

function openTriageConfirm(groupName, deleteFiles) {
  const list = triageResult.value?.groups?.[groupName] || []
  const selectedKeys = new Set(
    groupName === 'exclusive' ? selectedExclusive.value
      : groupName === 'shared' ? selectedShared.value : selectedProtected.value,
  )
  const picked = list.filter(x => selectedKeys.has(itemKey(x)))
  if (!picked.length) {
    toast('请先勾选要清理的种子', 'warning')
    return
  }
  const allowFiles = groupName === 'exclusive' && deleteFiles
  triageConfirm.value = {
    open: true,
    deleteFiles: allowFiles,
    items: picked.map(x => ({ downloader: x.downloader, hash: x.hash })),
    bytes: picked.reduce((acc, x) => acc + (x.size || 0), 0),
    label: allowFiles ? '连同磁盘文件删除（独占目录）' : '仅删除下载器条目（保留磁盘文件）',
  }
}

async function executeTriageDelete() {
  const cfg = triageConfirm.value
  triageConfirm.value.open = false
  busy.value = true
  try {
    const res = await req('post', '/triage/execute', {
      items: cfg.items,
      delete_files: cfg.deleteFiles,
    })
    toast(`清理完成：成功 ${res.success_count} 个${res.reclaimed_bytes ? `，预计释放 ${fmtBytes(res.reclaimed_bytes)}` : '（未删磁盘文件）'}`, 'success')
    await Promise.all([runTriageScan(), loadOverview(true), loadHistory()])
  } catch (e) {
    toast(describeError(e), 'error')
  } finally {
    busy.value = false
  }
}

onMounted(async () => {
  await Promise.all([loadOverview(false), loadHistory()])
})
</script>

<template>
  <VContainer fluid class="pa-4">
    <!-- Header -->
    <VRow dense align="center" class="mb-2">
      <VCol cols="auto">
        <VIcon icon="mdi-shield-sync-outline" color="primary" size="28" />
      </VCol>
      <VCol>
        <div class="text-h6">做种诊断与迁移 (SeedDoctor)</div>
        <div class="text-caption text-medium-emphasis">
          上次扫描：{{ overview.scanned_at || '尚未扫描' }} ·
          下载器 {{ overview.downloaders.length }} 个 ·
          种子总数 {{ overview.summary.total }} 个
        </div>
      </VCol>
      <VCol cols="auto" class="d-flex ga-2">
        <VBtn size="small" variant="tonal" prepend-icon="mdi-refresh" :loading="loading" @click="loadOverview(true)">
          重新扫描全部下载器
        </VBtn>
      </VCol>
    </VRow>

    <VAlert v-if="error" type="error" variant="tonal" density="compact" class="mb-3" closable @click:close="error = ''">
      {{ error }}
    </VAlert>

    <!-- Summary Cards -->
    <VRow dense class="mb-3">
      <VCol cols="6" sm="3" md="2">
        <VCard variant="outlined" class="pa-3">
          <div class="text-caption text-medium-emphasis">正常做种</div>
          <div class="text-h6 text-success">{{ overview.summary.working }}</div>
        </VCard>
      </VCol>
      <VCol cols="6" sm="3" md="2">
        <VCard variant="outlined" class="pa-3">
          <div class="text-caption text-medium-emphasis">未注册废种</div>
          <div class="text-h6" :class="overview.summary.unregistered ? 'text-error' : ''">
            {{ overview.summary.unregistered }}
          </div>
        </VCard>
      </VCol>
      <VCol cols="6" sm="3" md="2">
        <VCard variant="outlined" class="pa-3">
          <div class="text-caption text-medium-emphasis">超时 / 离线</div>
          <div class="text-h6" :class="overview.summary.timeout ? 'text-warning' : ''">
            {{ overview.summary.timeout }}
          </div>
        </VCard>
      </VCol>
      <VCol cols="6" sm="3" md="2">
        <VCard variant="outlined" class="pa-3">
          <div class="text-caption text-medium-emphasis">文件丢失</div>
          <div class="text-h6" :class="overview.summary.missing_files ? 'text-error' : ''">
            {{ overview.summary.missing_files }}
          </div>
        </VCard>
      </VCol>
      <VCol cols="12" md="4">
        <VCard variant="outlined" class="pa-3 h-100 d-flex flex-column justify-center">
          <div class="text-caption text-medium-emphasis mb-1">已接入下载器</div>
          <div class="d-flex flex-wrap ga-1">
            <VChip v-for="d in overview.downloaders" :key="d.name" size="x-small"
                   :color="d.ok ? 'primary' : 'error'" variant="tonal">
              {{ d.name }} · {{ d.ok ? `${d.count}种` : '离线' }}
            </VChip>
            <span v-if="!overview.downloaders.length" class="text-caption text-medium-emphasis">未检测到已启用的 qBT/TR</span>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Main Tabs -->
    <VCard variant="outlined">
      <VTabs v-model="activeTab" color="primary" density="comfortable" class="sd-tabs">
        <VTab value="overview" prepend-icon="mdi-radar">全览诊断</VTab>
        <VTab value="migrate" prepend-icon="mdi-swap-horizontal-bold">Tracker 批量迁移</VTab>
        <VTab value="triage" prepend-icon="mdi-shield-check-outline">废种安全分诊</VTab>
        <VTab value="history" prepend-icon="mdi-history" @click="loadHistory">历史与一键回滚</VTab>
      </VTabs>
      <VDivider />

      <!-- ========== Tab 1: Overview ========== -->
      <VCardText v-if="activeTab === 'overview'">
        <div class="d-flex align-center flex-wrap ga-2 mb-3">
          <VTextField v-model="hostSearch" density="compact" variant="outlined" hide-details clearable
                      prepend-inner-icon="mdi-magnify" placeholder="搜索 Tracker 域名或错误信息…"
                      style="max-width:280px" />
          <VSpacer />
          <span class="text-caption text-medium-emphasis">
            保护路径：{{ overview.protected_paths.length ? overview.protected_paths.join(', ') : '未设置' }}
          </span>
        </div>
        <VProgressLinear v-if="loading" indeterminate color="primary" class="mb-2" />
        <div class="sd-table-wrap">
          <VTable density="compact">
            <thead>
              <tr>
                <th>Tracker 域名</th>
                <th style="width:76px">总数</th>
                <th style="width:76px">正常</th>
                <th style="width:84px">未注册</th>
                <th style="width:84px">超时/错</th>
                <th style="width:100px">总体积</th>
                <th>下载器 / 示例报错</th>
                <th style="width:216px">快捷操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="h in filteredHosts" :key="h.host">
                <td class="font-weight-medium text-body-2">{{ h.host }}</td>
                <td>{{ h.total }}</td>
                <td class="text-success">{{ h.working }}</td>
                <td>
                  <VChip v-if="h.unregistered" size="x-small" color="error" variant="tonal">{{ h.unregistered }}</VChip>
                  <span v-else class="text-medium-emphasis">0</span>
                </td>
                <td>
                  <VChip v-if="h.timeout + h.error + h.missing_files" size="x-small" color="warning" variant="tonal">
                    {{ h.timeout + h.error + h.missing_files }}
                  </VChip>
                  <span v-else class="text-medium-emphasis">0</span>
                </td>
                <td class="text-caption text-no-wrap">{{ fmtBytes(h.total_size) }}</td>
                <td class="text-caption">
                  <div>{{ h.downloaders.join(', ') }}</div>
                  <div v-if="h.sample_msg" class="text-error text-truncate" style="max-width:260px" :title="h.sample_msg">
                    {{ h.sample_msg }}
                  </div>
                </td>
                <td class="text-no-wrap">
                  <VBtn size="x-small" variant="tonal" color="info" class="mr-1"
                        :disabled="h.host === '(无 Tracker)'"
                        @click="openDiagnose(h.host)">
                    诊断
                  </VBtn>
                  <VBtn size="x-small" variant="tonal" color="primary" class="mr-1"
                        :disabled="h.host === '(无 Tracker)'"
                        @click="jumpToMigrate(h.host)">
                    换域名
                  </VBtn>
                  <VBtn size="x-small" variant="tonal" :color="h.abnormal ? 'error' : 'default'"
                        @click="jumpToTriage(h)">
                    分诊
                  </VBtn>
                </td>
              </tr>
            </tbody>
          </VTable>
        </div>
      </VCardText>

      <!-- ========== Tab 2: Tracker Migrate ========== -->
      <VCardText v-else-if="activeTab === 'migrate'">
        <VAlert type="info" variant="tonal" density="compact" class="mb-3">
          自动兼容 qBittorrent v4/v5 与 Transmission；仅修改 Tracker URL，<b>零文件变动、不触发校验或下载</b>。
          执行前自动保存完整回滚快照，随时可在「历史与一键回滚」中无损撤回。
        </VAlert>

        <VRow dense>
          <VCol cols="12" md="6">
            <VSelect v-model="migForm.downloaders" :items="downloaderOptions" item-title="title" item-value="value"
                     label="目标下载器（留空 = 全部）" multiple chips clearable density="compact" variant="outlined" hide-details />
          </VCol>
          <VCol cols="12" md="6">
            <VSelect v-model="migForm.mode" :items="[
              { title: '前缀替换（推荐，如 https://old.org/announce.php → https://new.top/announce）', value: 'prefix' },
              { title: '按域名替换（仅替换主机名，保留路径与 passkey）', value: 'host' },
              { title: '包含子串替换（用于更换 passkey 或路径片段）', value: 'contains' },
            ]" item-title="title" item-value="value" label="匹配替换模式" density="compact" variant="outlined" hide-details />
          </VCol>
          <VCol cols="12" md="6" class="mt-2">
            <VTextField v-model="migForm.old_pattern" label="旧 Tracker（前缀 / 域名 / 子串）"
                        placeholder="例如 https://tracker.old.org/announce.php 或 tracker.old.org"
                        density="compact" variant="outlined" hide-details />
          </VCol>
          <VCol cols="12" md="6" class="mt-2">
            <VTextField v-model="migForm.new_pattern" label="新 Tracker（替换目标）"
                        placeholder="例如 https://www.new.top/announce 或 www.new.top"
                        density="compact" variant="outlined" hide-details />
          </VCol>
          <VCol cols="12" md="6" class="mt-1 d-flex align-center ga-3">
            <VSwitch v-model="migForm.reannounce" label="替换后抽样触发汇报（默认平滑自然汇报防限流）" hide-details density="compact" />
          </VCol>
          <VCol v-if="migForm.reannounce" cols="12" md="3" class="mt-1">
            <VTextField v-model.number="migForm.reannounce_limit" type="number" label="每下载器抽样数"
                        density="compact" variant="outlined" hide-details />
          </VCol>
        </VRow>

        <div class="d-flex align-center ga-2 mt-3">
          <VBtn color="primary" variant="tonal" prepend-icon="mdi-eye-outline" :loading="busy" @click="runMigratePreview">
            干跑预览（不修改）
          </VBtn>
          <VBtn v-if="migPreview && migPreview.matched_count > 0" color="primary" variant="flat"
                prepend-icon="mdi-check-bold" :loading="busy" @click="migConfirmOpen = true">
            确认批量替换 ({{ migPreview.matched_count }} 条)
          </VBtn>
        </div>

        <VCard v-if="migPreview" variant="outlined" class="mt-3">
          <VCardTitle class="text-subtitle-2 d-flex align-center flex-wrap ga-2">
            预览结果：命中 <b>{{ migPreview.matched_count }}</b> 条 Tracker
            <VChip v-for="(cnt, dl) in migPreview.by_downloader" :key="dl" size="x-small" color="primary" variant="tonal">
              {{ dl }}: {{ cnt }}
            </VChip>
          </VCardTitle>
          <VDivider />
          <div class="sd-table-wrap">
            <VTable v-if="migPreview.samples.length" density="compact">
              <thead>
                <tr>
                  <th style="width:110px">下载器</th>
                  <th>种子</th>
                  <th>替换前（已脱敏）</th>
                  <th>替换后（已脱敏）</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="s in migPreview.samples" :key="s.downloader + s.hash + s.old_masked">
                  <td class="text-caption">{{ s.downloader }}</td>
                  <td class="text-caption text-truncate" style="max-width:220px" :title="s.name">{{ s.name }}</td>
                  <td class="text-caption text-medium-emphasis">{{ s.old_masked }}</td>
                  <td class="text-caption text-success">{{ s.new_masked }}</td>
                </tr>
              </tbody>
            </VTable>
          </div>
          <div v-if="migPreview.matched_count > migPreview.samples.length" class="pa-2 text-caption text-medium-emphasis">
            仅展示前 {{ migPreview.samples.length }} 条抽样，共 {{ migPreview.matched_count }} 条将被替换。
          </div>
        </VCard>
      </VCardText>

      <!-- ========== Tab 3: Dead Torrent Triage ========== -->
      <VCardText v-else-if="activeTab === 'triage'">
        <VAlert type="success" variant="tonal" density="compact" class="mb-3">
          <b>跨下载器双向路径共享护栏</b>：扫描时会对比全部下载器内所有存活种子的 <code>content_path</code>。
          凡与他站辅种共享目录或命中受保护路径的废种，<b>后端硬锁定仅删条目、绝不删盘</b>。
        </VAlert>

        <VRow dense>
          <VCol cols="12" md="4">
            <VSelect v-model="triageForm.downloaders" :items="downloaderOptions" item-title="title" item-value="value"
                     label="目标下载器（留空 = 全部）" multiple chips clearable density="compact" variant="outlined" hide-details />
          </VCol>
          <VCol cols="12" md="3">
            <VTextField v-model="triageForm.host" label="按 Tracker 域名筛选（可选）" placeholder="如 stageabove.top"
                        density="compact" variant="outlined" hide-details clearable />
          </VCol>
          <VCol cols="12" md="5">
            <VSelect v-model="triageForm.issues" :items="[
              { title: '未在站点注册 (unregistered)', value: 'unregistered' },
              { title: '本地文件丢失 (missingFiles)', value: 'missing_files' },
              { title: '连接超时 / 502-504 (timeout)', value: 'timeout' },
              { title: '其他 Tracker 报错 (error)', value: 'error' },
            ]" item-title="title" item-value="value" label="异常类型" multiple chips density="compact" variant="outlined" hide-details />
          </VCol>
        </VRow>

        <div class="mt-3">
          <VBtn color="primary" variant="flat" prepend-icon="mdi-magnify-scan" :loading="busy" @click="runTriageScan">
            开始安全分诊扫描
          </VBtn>
        </div>

        <template v-if="triageResult">
          <VRow dense class="mt-3 mb-2">
            <VCol cols="12" md="4">
              <VCard variant="outlined" class="pa-3">
                <div class="text-caption text-success font-weight-medium">🟢 独占目录废种（可连文件删）</div>
                <div class="text-h6">{{ triageResult.counts.exclusive }} 个 · 预计释放 {{ fmtBytes(triageResult.reclaimable_bytes) }}</div>
              </VCard>
            </VCol>
            <VCol cols="12" md="4">
              <VCard variant="outlined" class="pa-3">
                <div class="text-caption text-warning font-weight-medium">🟡 共享目录废种（锁定仅删条目）</div>
                <div class="text-h6">{{ triageResult.counts.shared }} 个（保护辅种）</div>
              </VCard>
            </VCol>
            <VCol cols="12" md="4">
              <VCard variant="outlined" class="pa-3">
                <div class="text-caption text-info font-weight-medium">🔵 受保护路径废种（锁定仅删条目）</div>
                <div class="text-h6">{{ triageResult.counts.protected }} 个</div>
              </VCard>
            </VCol>
          </VRow>

          <VCard variant="outlined">
            <VTabs v-model="triageTab" density="compact" color="primary">
              <VTab value="exclusive">🟢 独占目录 ({{ triageResult.counts.exclusive }})</VTab>
              <VTab value="shared">🟡 共享辅种 ({{ triageResult.counts.shared }})</VTab>
              <VTab value="protected">🔵 受保护路径 ({{ triageResult.counts.protected }})</VTab>
            </VTabs>
            <VDivider />
            <VCardText>
              <div class="d-flex align-center flex-wrap ga-2 mb-2">
                <VBtn size="small" variant="text" @click="toggleSelectAll(triageTab)">全选 / 反选本组</VBtn>
                <VSpacer />
                <VBtn size="small" variant="tonal" color="warning" :loading="busy"
                      @click="openTriageConfirm(triageTab, false)">
                  仅删选中条目（保留文件）
                </VBtn>
                <VBtn v-if="triageTab === 'exclusive'" size="small" variant="flat" color="error" :loading="busy"
                      @click="openTriageConfirm('exclusive', true)">
                  连同文件删除选中（释放空间）
                </VBtn>
              </div>

              <div class="sd-table-wrap">
                <VTable density="compact">
                  <thead>
                    <tr>
                      <th style="width:42px"></th>
                      <th style="width:95px">下载器</th>
                      <th>种子名 & 路径</th>
                      <th style="width:88px">体积</th>
                      <th style="width:88px">状态</th>
                      <th>原因 / 共享引用</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="it in triageResult.groups[triageTab]" :key="itemKey(it)">
                      <td>
                        <VCheckboxBtn
                          v-if="triageTab === 'exclusive'"
                          v-model="selectedExclusive"
                          :value="itemKey(it)"
                          density="compact"
                        />
                        <VCheckboxBtn
                          v-else-if="triageTab === 'shared'"
                          v-model="selectedShared"
                          :value="itemKey(it)"
                          density="compact"
                        />
                        <VCheckboxBtn
                          v-else
                          v-model="selectedProtected"
                          :value="itemKey(it)"
                          density="compact"
                        />
                      </td>
                      <td class="text-caption">{{ it.downloader }}</td>
                      <td class="text-caption">
                        <div class="font-weight-medium text-truncate" style="max-width:300px" :title="it.name">{{ it.name }}</div>
                        <div class="text-medium-emphasis text-truncate" style="max-width:300px" :title="it.content_path">{{ it.content_path }}</div>
                      </td>
                      <td class="text-caption text-no-wrap">{{ fmtBytes(it.size) }}</td>
                      <td>
                        <VChip size="x-small" :color="ISSUE_COLOR[it.issue] || 'default'" variant="tonal">
                          {{ ISSUE_LABEL[it.issue] || it.issue }}
                        </VChip>
                      </td>
                      <td class="text-caption">
                        <div v-if="it.issue_msg" class="text-error text-truncate" style="max-width:240px" :title="it.issue_msg">
                          {{ it.issue_msg }}
                        </div>
                        <div v-if="it.shared_with?.length" class="text-warning">
                          共享于：{{ it.shared_with.map(r => `${r.downloader}/${r.host || r.name}`).join('、') }}
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </VTable>
                <div v-if="!(triageResult.groups[triageTab] || []).length" class="pa-4 text-caption text-medium-emphasis">
                  本分组没有异常种子。
                </div>
              </div>
            </VCardText>
          </VCard>
        </template>
      </VCardText>

      <!-- ========== Tab 4: History & Rollback ========== -->
      <VCardText v-else>
        <div class="text-subtitle-2 mb-2">可一键无损回滚的 Tracker 迁移快照</div>
        <VTable v-if="historyData.snapshots.length" density="compact" class="mb-4">
          <thead>
            <tr>
              <th style="width:150px">时间</th>
              <th>替换内容（已脱敏）</th>
              <th style="width:80px">数量</th>
              <th style="width:120px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in historyData.snapshots" :key="s.id">
              <td class="text-caption">{{ s.time }}</td>
              <td class="text-caption">{{ s.old_masked }} → {{ s.new_masked }}</td>
              <td class="text-caption">{{ s.count }}</td>
              <td>
                <VChip v-if="s.rolled_back" size="x-small" color="default" variant="tonal">已回滚</VChip>
                <VBtn v-else size="x-small" color="warning" variant="tonal" :loading="busy" @click="doRollback(s.id)">
                  一键回滚
                </VBtn>
              </td>
            </tr>
          </tbody>
        </VTable>
        <div v-else class="text-caption text-medium-emphasis mb-4">暂无 Tracker 替换快照。</div>

        <div class="text-subtitle-2 mb-2">最近操作审计日志</div>
        <VTable v-if="historyData.history.length" density="compact">
          <thead>
            <tr>
              <th style="width:150px">时间</th>
              <th style="width:100px">动作</th>
              <th>摘要</th>
              <th style="width:110px">结果</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="h in historyData.history" :key="h.id + h.time">
              <td class="text-caption">{{ h.time }}</td>
              <td class="text-caption">{{ h.action }}</td>
              <td class="text-caption">{{ h.summary }}</td>
              <td class="text-caption">成功 {{ h.success_count }} / 败 {{ h.failed_count }}</td>
            </tr>
          </tbody>
        </VTable>
        <div v-else class="text-caption text-medium-emphasis">暂无操作记录。</div>
      </VCardText>
    </VCard>

    <!-- Diagnose Dialog -->
    <VDialog v-model="diagDialog.open" max-width="520">
      <VCard>
        <VCardTitle class="text-subtitle-1 d-flex align-center ga-2">
          <VIcon icon="mdi-lan-check" color="info" size="20" />
          <span>连通性诊断 · {{ diagDialog.host }}</span>
        </VCardTitle>
        <VCardText class="text-body-2">
          <VProgressLinear v-if="diagDialog.loading" indeterminate color="info" class="mb-3" />
          <div v-if="diagDialog.loading" class="text-caption text-medium-emphasis">
            正在并行探测 DNS 解析、直连与代理可达性（最长约 5 秒）…
          </div>
          <VAlert v-else-if="diagDialog.error" type="error" variant="tonal" density="compact">
            {{ diagDialog.error }}
          </VAlert>
          <template v-else-if="diagDialog.data">
            <VAlert :type="diagDialog.data.severity || 'info'" variant="tonal" density="compact" class="mb-3">
              <div class="font-weight-medium">{{ diagDialog.data.verdict }}</div>
              <div class="text-caption mt-1">{{ diagDialog.data.advice }}</div>
            </VAlert>
            <VTable density="compact">
              <tbody>
                <tr>
                  <td class="text-caption text-medium-emphasis" style="width:110px">DNS 解析</td>
                  <td class="text-caption">
                    <VChip size="x-small" :color="diagDialog.data.dns?.ok ? 'success' : 'error'" variant="tonal" class="mr-1">
                      {{ diagDialog.data.dns?.ok ? '正常' : '失败' }}
                    </VChip>
                    <span v-if="diagDialog.data.dns?.ips?.length">{{ diagDialog.data.dns.ips.join(', ') }}</span>
                    <span v-else class="text-medium-emphasis">未解析到 IP</span>
                  </td>
                </tr>
                <tr>
                  <td class="text-caption text-medium-emphasis">直连探测</td>
                  <td class="text-caption">
                    <VChip size="x-small" :color="diagDialog.data.direct?.ok ? 'success' : 'error'" variant="tonal" class="mr-1">
                      {{ diagDialog.data.direct?.ok ? `可达 HTTP ${diagDialog.data.direct.status}` : '失败' }}
                    </VChip>
                    <span class="mr-2">{{ diagDialog.data.direct?.ms }} ms</span>
                    <span v-if="diagDialog.data.direct?.error" class="text-error">{{ diagDialog.data.direct.error }}</span>
                  </td>
                </tr>
                <tr>
                  <td class="text-caption text-medium-emphasis">代理探测</td>
                  <td class="text-caption">
                    <span v-if="!diagDialog.data.proxy?.configured" class="text-medium-emphasis">
                      未检测到 MoviePilot 代理配置
                    </span>
                    <template v-else>
                      <VChip size="x-small" :color="diagDialog.data.proxy?.ok ? 'success' : 'error'" variant="tonal" class="mr-1">
                        {{ diagDialog.data.proxy?.ok ? `可达 HTTP ${diagDialog.data.proxy.status}` : '失败' }}
                      </VChip>
                      <span class="mr-2">{{ diagDialog.data.proxy?.ms }} ms</span>
                      <span v-if="diagDialog.data.proxy?.error" class="text-error">{{ diagDialog.data.proxy.error }}</span>
                    </template>
                  </td>
                </tr>
                <tr>
                  <td class="text-caption text-medium-emphasis">探测路径</td>
                  <td class="text-caption text-medium-emphasis">
                    https://{{ diagDialog.data.host }}{{ diagDialog.data.probe_path }}（无凭据探测）
                  </td>
                </tr>
              </tbody>
            </VTable>
          </template>
        </VCardText>
        <VCardActions>
          <VSpacer />
          <VBtn variant="text" @click="diagDialog.open = false">关闭</VBtn>
          <VBtn v-if="diagDialog.data?.suggest_migrate" color="primary" variant="flat"
                prepend-icon="mdi-swap-horizontal-bold" @click="migrateFromDiagnose">
            去换域名
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Confirm Migrate Dialog -->
    <VDialog v-model="migConfirmOpen" max-width="460">
      <VCard>
        <VCardTitle class="text-subtitle-1">确认批量替换 Tracker？</VCardTitle>
        <VCardText class="text-body-2">
          即将修改 <b>{{ migPreview?.matched_count || 0 }}</b> 条 Tracker URL（仅改 Tracker，不动磁盘文件，自动保存回滚快照）。确认执行？
        </VCardText>
        <VCardActions>
          <VSpacer />
          <VBtn variant="text" @click="migConfirmOpen = false">取消</VBtn>
          <VBtn color="primary" variant="flat" :loading="busy" @click="executeMigrate">确认执行</VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Confirm Triage Delete Dialog -->
    <VDialog v-model="triageConfirm.open" max-width="480">
      <VCard>
        <VCardTitle class="text-subtitle-1">确认执行废种清理？</VCardTitle>
        <VCardText class="text-body-2">
          <div>操作方式：<b>{{ triageConfirm.label }}</b></div>
          <div class="mt-1">选中数量：<b>{{ triageConfirm.items.length }}</b> 个（体量 {{ fmtBytes(triageConfirm.bytes) }}）</div>
          <VAlert v-if="triageConfirm.deleteFiles" type="warning" variant="tonal" density="compact" class="mt-2">
            连同磁盘文件删除不可逆；后端仍会在执行瞬间做二次跨下载器路径共享校验，遇共享或受保护路径自动降级为仅删条目。
          </VAlert>
        </VCardText>
        <VCardActions>
          <VSpacer />
          <VBtn variant="text" @click="triageConfirm.open = false">取消</VBtn>
          <VBtn :color="triageConfirm.deleteFiles ? 'error' : 'warning'" variant="flat" :loading="busy"
                @click="executeTriageDelete">
            确认清理
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <VSnackbar v-model="snack.show" :color="snack.color" :timeout="3500" location="bottom">
      {{ snack.text }}
    </VSnackbar>
  </VContainer>
</template>

<style scoped>
.sd-tabs {
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.sd-table-wrap {
  overflow-x: auto;
}
</style>
