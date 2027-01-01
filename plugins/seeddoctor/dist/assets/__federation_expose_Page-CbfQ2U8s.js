import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { f as fmtBytes, I as ISSUE_COLOR, a as ISSUE_LABEL, d as describeError, u as unwrapResponse } from './utils-BCz0Q74G.js';

const _export_sfc = (sfc, props) => {
  const target = sfc.__vccOpts || sfc;
  for (const [key, val] of props) {
    target[key] = val;
  }
  return target;
};

const {resolveComponent:_resolveComponent,createVNode:_createVNode,withCtx:_withCtx,createElementVNode:_createElementVNode,toDisplayString:_toDisplayString,createTextVNode:_createTextVNode,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,normalizeClass:_normalizeClass,renderList:_renderList,Fragment:_Fragment,createElementBlock:_createElementBlock,unref:_unref} = await importShared('vue');


const _hoisted_1 = { class: "text-caption text-medium-emphasis" };
const _hoisted_2 = { class: "text-h6 text-success" };
const _hoisted_3 = { class: "d-flex flex-wrap ga-1" };
const _hoisted_4 = {
  key: 0,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_5 = { class: "d-flex align-center flex-wrap ga-2 mb-3" };
const _hoisted_6 = { class: "text-caption text-medium-emphasis" };
const _hoisted_7 = { class: "sd-table-wrap" };
const _hoisted_8 = { class: "font-weight-medium text-body-2" };
const _hoisted_9 = { class: "text-success" };
const _hoisted_10 = {
  key: 1,
  class: "text-medium-emphasis"
};
const _hoisted_11 = {
  key: 1,
  class: "text-medium-emphasis"
};
const _hoisted_12 = { class: "text-caption text-no-wrap" };
const _hoisted_13 = { class: "text-caption" };
const _hoisted_14 = ["title"];
const _hoisted_15 = { class: "text-no-wrap" };
const _hoisted_16 = { class: "d-flex align-center ga-2 mt-3" };
const _hoisted_17 = { class: "sd-table-wrap" };
const _hoisted_18 = { class: "text-caption" };
const _hoisted_19 = ["title"];
const _hoisted_20 = { class: "text-caption text-medium-emphasis" };
const _hoisted_21 = { class: "text-caption text-success" };
const _hoisted_22 = {
  key: 0,
  class: "pa-2 text-caption text-medium-emphasis"
};
const _hoisted_23 = { class: "mt-3" };
const _hoisted_24 = { class: "text-h6" };
const _hoisted_25 = { class: "text-h6" };
const _hoisted_26 = { class: "text-h6" };
const _hoisted_27 = { class: "d-flex align-center flex-wrap ga-2 mb-2" };
const _hoisted_28 = { class: "sd-table-wrap" };
const _hoisted_29 = { class: "text-caption" };
const _hoisted_30 = { class: "text-caption" };
const _hoisted_31 = ["title"];
const _hoisted_32 = ["title"];
const _hoisted_33 = { class: "text-caption text-no-wrap" };
const _hoisted_34 = { class: "text-caption" };
const _hoisted_35 = ["title"];
const _hoisted_36 = {
  key: 1,
  class: "text-warning"
};
const _hoisted_37 = {
  key: 0,
  class: "pa-4 text-caption text-medium-emphasis"
};
const _hoisted_38 = { class: "text-caption" };
const _hoisted_39 = { class: "text-caption" };
const _hoisted_40 = { class: "text-caption" };
const _hoisted_41 = {
  key: 1,
  class: "text-caption text-medium-emphasis mb-4"
};
const _hoisted_42 = { class: "text-caption" };
const _hoisted_43 = { class: "text-caption" };
const _hoisted_44 = { class: "text-caption" };
const _hoisted_45 = { class: "text-caption" };
const _hoisted_46 = {
  key: 3,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_47 = {
  key: 1,
  class: "text-caption text-medium-emphasis"
};
const _hoisted_48 = { class: "font-weight-medium" };
const _hoisted_49 = { class: "text-caption mt-1" };
const _hoisted_50 = { class: "text-caption" };
const _hoisted_51 = { key: 0 };
const _hoisted_52 = {
  key: 1,
  class: "text-medium-emphasis"
};
const _hoisted_53 = { class: "text-caption" };
const _hoisted_54 = { class: "mr-2" };
const _hoisted_55 = {
  key: 0,
  class: "text-error"
};
const _hoisted_56 = { class: "text-caption" };
const _hoisted_57 = {
  key: 0,
  class: "text-medium-emphasis"
};
const _hoisted_58 = { class: "mr-2" };
const _hoisted_59 = {
  key: 0,
  class: "text-error"
};
const _hoisted_60 = { class: "text-caption text-medium-emphasis" };
const _hoisted_61 = { class: "mt-1" };

const {computed,onMounted,ref} = await importShared('vue');

const REL_BASE = 'plugin/SeedDoctor';

const _sfc_main = {
  __name: 'Page',
  props: {
  api: { type: Object, default: () => ({}) },
},
  setup(__props) {

const props = __props;

const ABS_BASE = `/api/v1/${REL_BASE}`;

const activeTab = ref('overview');
const loading = ref(false);
const busy = ref(false);
const error = ref('');
const snack = ref({ show: false, text: '', color: 'success' });

// Tab 1: Overview
const overview = ref({
  scanned_at: null,
  downloaders: [],
  summary: { total: 0, working: 0, unregistered: 0, timeout: 0, missing_files: 0, error: 0, unknown: 0 },
  hosts: [],
  protected_paths: [],
});
const hostSearch = ref('');

// Tab 2: Tracker Migrate
const migForm = ref({
  downloaders: [],
  mode: 'prefix',
  old_pattern: '',
  new_pattern: '',
  reannounce: false,
  reannounce_limit: 20,
});
const migPreview = ref(null);
const migConfirmOpen = ref(false);

// Tab 3: Triage
const triageForm = ref({
  downloaders: [],
  host: '',
  issues: ['unregistered', 'missing_files'],
});
const triageResult = ref(null);
const triageTab = ref('exclusive');
const selectedExclusive = ref([]);
const selectedShared = ref([]);
const selectedProtected = ref([]);
const triageConfirm = ref({ open: false, deleteFiles: false, items: [], bytes: 0, label: '' });

// Tab 4: History & Rollback
const historyData = ref({ history: [], snapshots: [] });

// Connectivity Diagnose Dialog
const diagDialog = ref({ open: false, host: '', loading: false, error: '', data: null });

function toast(text, color = 'success') {
  snack.value = { show: true, text, color };
}

async function req(method, path, body) {
  let raw;
  if (props.api && typeof props.api[method] === 'function') {
    raw = await props.api[method](REL_BASE + path, body);
  } else {
    const res = await fetch(ABS_BASE + path, {
      method: method.toUpperCase(),
      credentials: 'include',
      cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    raw = await res.json();
  }
  return unwrapResponse(raw)
}

const downloaderOptions = computed(() =>
  (overview.value.downloaders || []).map(d => ({
    title: `${d.name} (${d.type === 'qbittorrent' ? 'qBT' : 'TR'} · ${d.count} 种)`,
    value: d.name,
  })),
);

const filteredHosts = computed(() => {
  const kw = hostSearch.value.trim().toLowerCase();
  const rows = overview.value.hosts || [];
  if (!kw) return rows
  return rows.filter(h => h.host.toLowerCase().includes(kw) || (h.sample_msg || '').toLowerCase().includes(kw))
});

async function loadOverview(force = false) {
  loading.value = true;
  error.value = '';
  try {
    overview.value = await req('get', `/overview?force=${force ? 1 : 0}`);
  } catch (e) {
    error.value = describeError(e);
  } finally {
    loading.value = false;
  }
}

async function loadHistory() {
  try {
    historyData.value = await req('get', '/history');
  } catch (e) {
    toast(describeError(e), 'error');
  }
}

function jumpToMigrate(host) {
  migForm.value.mode = 'host';
  migForm.value.old_pattern = host;
  migForm.value.new_pattern = '';
  migPreview.value = null;
  activeTab.value = 'migrate';
}

function jumpToTriage(h) {
  const host = typeof h === 'string' ? h : (h?.host || '');
  triageForm.value.host = host;
  if (h && typeof h === 'object') {
    const picked = [];
    if (h.unregistered > 0) picked.push('unregistered');
    if (h.missing_files > 0) picked.push('missing_files');
    if (h.timeout > 0) picked.push('timeout');
    if (h.error > 0) picked.push('error');
    triageForm.value.issues = picked.length
      ? picked
      : ['unregistered', 'missing_files', 'timeout', 'error'];
  }
  triageResult.value = null;
  activeTab.value = 'triage';
  runTriageScan();
}

async function openDiagnose(host) {
  diagDialog.value = { open: true, host, loading: true, error: '', data: null };
  try {
    diagDialog.value.data = await req('post', '/diagnose', { host });
  } catch (e) {
    diagDialog.value.error = describeError(e);
  } finally {
    diagDialog.value.loading = false;
  }
}

function migrateFromDiagnose() {
  const host = diagDialog.value.host;
  diagDialog.value.open = false;
  if (host) jumpToMigrate(host);
}

async function runMigratePreview() {
  if (!migForm.value.old_pattern.trim() || !migForm.value.new_pattern.trim()) {
    toast('请填写旧 Tracker 与新 Tracker', 'warning');
    return
  }
  busy.value = true;
  migPreview.value = null;
  try {
    migPreview.value = await req('post', '/migrate/preview', migForm.value);
    if (!migPreview.value.matched_count) {
      toast('未匹配到任何 Tracker，请检查匹配模式与前缀', 'info');
    }
  } catch (e) {
    toast(describeError(e), 'error');
  } finally {
    busy.value = false;
  }
}

async function executeMigrate() {
  migConfirmOpen.value = false;
  busy.value = true;
  try {
    const res = await req('post', '/migrate/apply', migForm.value);
    toast(`替换完成：成功 ${res.success_count} 条，失败 ${res.failed_count} 条（已生成回滚快照）`, 'success');
    migPreview.value = null;
    await Promise.all([loadOverview(true), loadHistory()]);
  } catch (e) {
    toast(describeError(e), 'error');
  } finally {
    busy.value = false;
  }
}

async function doRollback(snapshotId) {
  busy.value = true;
  try {
    const res = await req('post', '/migrate/rollback', { snapshot_id: snapshotId });
    toast(`回滚完成：已恢复 ${res.success_count} 条，失败 ${res.failed_count} 条`, 'success');
    await Promise.all([loadOverview(true), loadHistory()]);
  } catch (e) {
    toast(describeError(e), 'error');
  } finally {
    busy.value = false;
  }
}

async function runTriageScan() {
  if (!triageForm.value.issues.length) {
    toast('请至少勾选一种异常类型', 'warning');
    return
  }
  busy.value = true;
  selectedExclusive.value = [];
  selectedShared.value = [];
  selectedProtected.value = [];
  try {
    triageResult.value = await req('post', '/triage/scan', triageForm.value);
    const c = triageResult.value.counts || {};
    if (c.exclusive > 0) triageTab.value = 'exclusive';
    else if (c.shared > 0) triageTab.value = 'shared';
    else if (c.protected > 0) triageTab.value = 'protected';
  } catch (e) {
    toast(describeError(e), 'error');
  } finally {
    busy.value = false;
  }
}

function itemKey(it) {
  return `${it.downloader}::${it.hash}`
}

function toggleSelectAll(groupName) {
  const list = triageResult.value?.groups?.[groupName] || [];
  const targetRef = groupName === 'exclusive' ? selectedExclusive
    : groupName === 'shared' ? selectedShared : selectedProtected;
  if (targetRef.value.length === list.length) {
    targetRef.value = [];
  } else {
    targetRef.value = list.map(itemKey);
  }
}

function openTriageConfirm(groupName, deleteFiles) {
  const list = triageResult.value?.groups?.[groupName] || [];
  const selectedKeys = new Set(
    groupName === 'exclusive' ? selectedExclusive.value
      : groupName === 'shared' ? selectedShared.value : selectedProtected.value,
  );
  const picked = list.filter(x => selectedKeys.has(itemKey(x)));
  if (!picked.length) {
    toast('请先勾选要清理的种子', 'warning');
    return
  }
  const allowFiles = groupName === 'exclusive' && deleteFiles;
  triageConfirm.value = {
    open: true,
    deleteFiles: allowFiles,
    items: picked.map(x => ({ downloader: x.downloader, hash: x.hash })),
    bytes: picked.reduce((acc, x) => acc + (x.size || 0), 0),
    label: allowFiles ? '连同磁盘文件删除（独占目录）' : '仅删除下载器条目（保留磁盘文件）',
  };
}

async function executeTriageDelete() {
  const cfg = triageConfirm.value;
  triageConfirm.value.open = false;
  busy.value = true;
  try {
    const res = await req('post', '/triage/execute', {
      items: cfg.items,
      delete_files: cfg.deleteFiles,
    });
    toast(`清理完成：成功 ${res.success_count} 个${res.reclaimed_bytes ? `，预计释放 ${fmtBytes(res.reclaimed_bytes)}` : '（未删磁盘文件）'}`, 'success');
    await Promise.all([runTriageScan(), loadOverview(true), loadHistory()]);
  } catch (e) {
    toast(describeError(e), 'error');
  } finally {
    busy.value = false;
  }
}

onMounted(async () => {
  await Promise.all([loadOverview(false), loadHistory()]);
});

return (_ctx, _cache) => {
  const _component_VIcon = _resolveComponent("VIcon");
  const _component_VCol = _resolveComponent("VCol");
  const _component_VBtn = _resolveComponent("VBtn");
  const _component_VRow = _resolveComponent("VRow");
  const _component_VAlert = _resolveComponent("VAlert");
  const _component_VCard = _resolveComponent("VCard");
  const _component_VChip = _resolveComponent("VChip");
  const _component_VTab = _resolveComponent("VTab");
  const _component_VTabs = _resolveComponent("VTabs");
  const _component_VDivider = _resolveComponent("VDivider");
  const _component_VTextField = _resolveComponent("VTextField");
  const _component_VSpacer = _resolveComponent("VSpacer");
  const _component_VProgressLinear = _resolveComponent("VProgressLinear");
  const _component_VTable = _resolveComponent("VTable");
  const _component_VCardText = _resolveComponent("VCardText");
  const _component_VSelect = _resolveComponent("VSelect");
  const _component_VSwitch = _resolveComponent("VSwitch");
  const _component_VCardTitle = _resolveComponent("VCardTitle");
  const _component_VCheckboxBtn = _resolveComponent("VCheckboxBtn");
  const _component_VCardActions = _resolveComponent("VCardActions");
  const _component_VDialog = _resolveComponent("VDialog");
  const _component_VSnackbar = _resolveComponent("VSnackbar");
  const _component_VContainer = _resolveComponent("VContainer");

  return (_openBlock(), _createBlock(_component_VContainer, {
    fluid: "",
    class: "pa-4"
  }, {
    default: _withCtx(() => [
      _createVNode(_component_VRow, {
        dense: "",
        align: "center",
        class: "mb-2"
      }, {
        default: _withCtx(() => [
          _createVNode(_component_VCol, { cols: "auto" }, {
            default: _withCtx(() => [
              _createVNode(_component_VIcon, {
                icon: "mdi-shield-sync-outline",
                color: "primary",
                size: "28"
              })
            ]),
            _: 1
          }),
          _createVNode(_component_VCol, null, {
            default: _withCtx(() => [
              _cache[28] || (_cache[28] = _createElementVNode("div", { class: "text-h6" }, "做种诊断与迁移 (SeedDoctor)", -1)),
              _createElementVNode("div", _hoisted_1, " 上次扫描：" + _toDisplayString(overview.value.scanned_at || '尚未扫描') + " · 下载器 " + _toDisplayString(overview.value.downloaders.length) + " 个 · 种子总数 " + _toDisplayString(overview.value.summary.total) + " 个 ", 1)
            ]),
            _: 1
          }),
          _createVNode(_component_VCol, {
            cols: "auto",
            class: "d-flex ga-2"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_VBtn, {
                size: "small",
                variant: "tonal",
                "prepend-icon": "mdi-refresh",
                loading: loading.value,
                onClick: _cache[0] || (_cache[0] = $event => (loadOverview(true)))
              }, {
                default: _withCtx(() => [...(_cache[29] || (_cache[29] = [
                  _createTextVNode(" 重新扫描全部下载器 ", -1)
                ]))]),
                _: 1
              }, 8, ["loading"])
            ]),
            _: 1
          })
        ]),
        _: 1
      }),
      (error.value)
        ? (_openBlock(), _createBlock(_component_VAlert, {
            key: 0,
            type: "error",
            variant: "tonal",
            density: "compact",
            class: "mb-3",
            closable: "",
            "onClick:close": _cache[1] || (_cache[1] = $event => (error.value = ''))
          }, {
            default: _withCtx(() => [
              _createTextVNode(_toDisplayString(error.value), 1)
            ]),
            _: 1
          }))
        : _createCommentVNode("", true),
      _createVNode(_component_VRow, {
        dense: "",
        class: "mb-3"
      }, {
        default: _withCtx(() => [
          _createVNode(_component_VCol, {
            cols: "6",
            sm: "3",
            md: "2"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_VCard, {
                variant: "outlined",
                class: "pa-3"
              }, {
                default: _withCtx(() => [
                  _cache[30] || (_cache[30] = _createElementVNode("div", { class: "text-caption text-medium-emphasis" }, "正常做种", -1)),
                  _createElementVNode("div", _hoisted_2, _toDisplayString(overview.value.summary.working), 1)
                ]),
                _: 1
              })
            ]),
            _: 1
          }),
          _createVNode(_component_VCol, {
            cols: "6",
            sm: "3",
            md: "2"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_VCard, {
                variant: "outlined",
                class: "pa-3"
              }, {
                default: _withCtx(() => [
                  _cache[31] || (_cache[31] = _createElementVNode("div", { class: "text-caption text-medium-emphasis" }, "未注册废种", -1)),
                  _createElementVNode("div", {
                    class: _normalizeClass(["text-h6", overview.value.summary.unregistered ? 'text-error' : ''])
                  }, _toDisplayString(overview.value.summary.unregistered), 3)
                ]),
                _: 1
              })
            ]),
            _: 1
          }),
          _createVNode(_component_VCol, {
            cols: "6",
            sm: "3",
            md: "2"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_VCard, {
                variant: "outlined",
                class: "pa-3"
              }, {
                default: _withCtx(() => [
                  _cache[32] || (_cache[32] = _createElementVNode("div", { class: "text-caption text-medium-emphasis" }, "超时 / 离线", -1)),
                  _createElementVNode("div", {
                    class: _normalizeClass(["text-h6", overview.value.summary.timeout ? 'text-warning' : ''])
                  }, _toDisplayString(overview.value.summary.timeout), 3)
                ]),
                _: 1
              })
            ]),
            _: 1
          }),
          _createVNode(_component_VCol, {
            cols: "6",
            sm: "3",
            md: "2"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_VCard, {
                variant: "outlined",
                class: "pa-3"
              }, {
                default: _withCtx(() => [
                  _cache[33] || (_cache[33] = _createElementVNode("div", { class: "text-caption text-medium-emphasis" }, "文件丢失", -1)),
                  _createElementVNode("div", {
                    class: _normalizeClass(["text-h6", overview.value.summary.missing_files ? 'text-error' : ''])
                  }, _toDisplayString(overview.value.summary.missing_files), 3)
                ]),
                _: 1
              })
            ]),
            _: 1
          }),
          _createVNode(_component_VCol, {
            cols: "12",
            md: "4"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_VCard, {
                variant: "outlined",
                class: "pa-3 h-100 d-flex flex-column justify-center"
              }, {
                default: _withCtx(() => [
                  _cache[34] || (_cache[34] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-1" }, "已接入下载器", -1)),
                  _createElementVNode("div", _hoisted_3, [
                    (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(overview.value.downloaders, (d) => {
                      return (_openBlock(), _createBlock(_component_VChip, {
                        key: d.name,
                        size: "x-small",
                        color: d.ok ? 'primary' : 'error',
                        variant: "tonal"
                      }, {
                        default: _withCtx(() => [
                          _createTextVNode(_toDisplayString(d.name) + " · " + _toDisplayString(d.ok ? `${d.count}种` : '离线'), 1)
                        ]),
                        _: 2
                      }, 1032, ["color"]))
                    }), 128)),
                    (!overview.value.downloaders.length)
                      ? (_openBlock(), _createElementBlock("span", _hoisted_4, "未检测到已启用的 qBT/TR"))
                      : _createCommentVNode("", true)
                  ])
                ]),
                _: 1
              })
            ]),
            _: 1
          })
        ]),
        _: 1
      }),
      _createVNode(_component_VCard, { variant: "outlined" }, {
        default: _withCtx(() => [
          _createVNode(_component_VTabs, {
            modelValue: activeTab.value,
            "onUpdate:modelValue": _cache[2] || (_cache[2] = $event => ((activeTab).value = $event)),
            color: "primary",
            density: "comfortable",
            class: "sd-tabs"
          }, {
            default: _withCtx(() => [
              _createVNode(_component_VTab, {
                value: "overview",
                "prepend-icon": "mdi-radar"
              }, {
                default: _withCtx(() => [...(_cache[35] || (_cache[35] = [
                  _createTextVNode("全览诊断", -1)
                ]))]),
                _: 1
              }),
              _createVNode(_component_VTab, {
                value: "migrate",
                "prepend-icon": "mdi-swap-horizontal-bold"
              }, {
                default: _withCtx(() => [...(_cache[36] || (_cache[36] = [
                  _createTextVNode("Tracker 批量迁移", -1)
                ]))]),
                _: 1
              }),
              _createVNode(_component_VTab, {
                value: "triage",
                "prepend-icon": "mdi-shield-check-outline"
              }, {
                default: _withCtx(() => [...(_cache[37] || (_cache[37] = [
                  _createTextVNode("废种安全分诊", -1)
                ]))]),
                _: 1
              }),
              _createVNode(_component_VTab, {
                value: "history",
                "prepend-icon": "mdi-history",
                onClick: loadHistory
              }, {
                default: _withCtx(() => [...(_cache[38] || (_cache[38] = [
                  _createTextVNode("历史与一键回滚", -1)
                ]))]),
                _: 1
              })
            ]),
            _: 1
          }, 8, ["modelValue"]),
          _createVNode(_component_VDivider),
          (activeTab.value === 'overview')
            ? (_openBlock(), _createBlock(_component_VCardText, { key: 0 }, {
                default: _withCtx(() => [
                  _createElementVNode("div", _hoisted_5, [
                    _createVNode(_component_VTextField, {
                      modelValue: hostSearch.value,
                      "onUpdate:modelValue": _cache[3] || (_cache[3] = $event => ((hostSearch).value = $event)),
                      density: "compact",
                      variant: "outlined",
                      "hide-details": "",
                      clearable: "",
                      "prepend-inner-icon": "mdi-magnify",
                      placeholder: "搜索 Tracker 域名或错误信息…",
                      style: {"max-width":"280px"}
                    }, null, 8, ["modelValue"]),
                    _createVNode(_component_VSpacer),
                    _createElementVNode("span", _hoisted_6, " 保护路径：" + _toDisplayString(overview.value.protected_paths.length ? overview.value.protected_paths.join(', ') : '未设置'), 1)
                  ]),
                  (loading.value)
                    ? (_openBlock(), _createBlock(_component_VProgressLinear, {
                        key: 0,
                        indeterminate: "",
                        color: "primary",
                        class: "mb-2"
                      }))
                    : _createCommentVNode("", true),
                  _createElementVNode("div", _hoisted_7, [
                    _createVNode(_component_VTable, { density: "compact" }, {
                      default: _withCtx(() => [
                        _cache[42] || (_cache[42] = _createElementVNode("thead", null, [
                          _createElementVNode("tr", null, [
                            _createElementVNode("th", null, "Tracker 域名"),
                            _createElementVNode("th", { style: {"width":"76px"} }, "总数"),
                            _createElementVNode("th", { style: {"width":"76px"} }, "正常"),
                            _createElementVNode("th", { style: {"width":"84px"} }, "未注册"),
                            _createElementVNode("th", { style: {"width":"84px"} }, "超时/错"),
                            _createElementVNode("th", { style: {"width":"100px"} }, "总体积"),
                            _createElementVNode("th", null, "下载器 / 示例报错"),
                            _createElementVNode("th", { style: {"width":"216px"} }, "快捷操作")
                          ])
                        ], -1)),
                        _createElementVNode("tbody", null, [
                          (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(filteredHosts.value, (h) => {
                            return (_openBlock(), _createElementBlock("tr", {
                              key: h.host
                            }, [
                              _createElementVNode("td", _hoisted_8, _toDisplayString(h.host), 1),
                              _createElementVNode("td", null, _toDisplayString(h.total), 1),
                              _createElementVNode("td", _hoisted_9, _toDisplayString(h.working), 1),
                              _createElementVNode("td", null, [
                                (h.unregistered)
                                  ? (_openBlock(), _createBlock(_component_VChip, {
                                      key: 0,
                                      size: "x-small",
                                      color: "error",
                                      variant: "tonal"
                                    }, {
                                      default: _withCtx(() => [
                                        _createTextVNode(_toDisplayString(h.unregistered), 1)
                                      ]),
                                      _: 2
                                    }, 1024))
                                  : (_openBlock(), _createElementBlock("span", _hoisted_10, "0"))
                              ]),
                              _createElementVNode("td", null, [
                                (h.timeout + h.error + h.missing_files)
                                  ? (_openBlock(), _createBlock(_component_VChip, {
                                      key: 0,
                                      size: "x-small",
                                      color: "warning",
                                      variant: "tonal"
                                    }, {
                                      default: _withCtx(() => [
                                        _createTextVNode(_toDisplayString(h.timeout + h.error + h.missing_files), 1)
                                      ]),
                                      _: 2
                                    }, 1024))
                                  : (_openBlock(), _createElementBlock("span", _hoisted_11, "0"))
                              ]),
                              _createElementVNode("td", _hoisted_12, _toDisplayString(_unref(fmtBytes)(h.total_size)), 1),
                              _createElementVNode("td", _hoisted_13, [
                                _createElementVNode("div", null, _toDisplayString(h.downloaders.join(', ')), 1),
                                (h.sample_msg)
                                  ? (_openBlock(), _createElementBlock("div", {
                                      key: 0,
                                      class: "text-error text-truncate",
                                      style: {"max-width":"260px"},
                                      title: h.sample_msg
                                    }, _toDisplayString(h.sample_msg), 9, _hoisted_14))
                                  : _createCommentVNode("", true)
                              ]),
                              _createElementVNode("td", _hoisted_15, [
                                _createVNode(_component_VBtn, {
                                  size: "x-small",
                                  variant: "tonal",
                                  color: "info",
                                  class: "mr-1",
                                  disabled: h.host === '(无 Tracker)',
                                  onClick: $event => (openDiagnose(h.host))
                                }, {
                                  default: _withCtx(() => [...(_cache[39] || (_cache[39] = [
                                    _createTextVNode(" 诊断 ", -1)
                                  ]))]),
                                  _: 1
                                }, 8, ["disabled", "onClick"]),
                                _createVNode(_component_VBtn, {
                                  size: "x-small",
                                  variant: "tonal",
                                  color: "primary",
                                  class: "mr-1",
                                  disabled: h.host === '(无 Tracker)',
                                  onClick: $event => (jumpToMigrate(h.host))
                                }, {
                                  default: _withCtx(() => [...(_cache[40] || (_cache[40] = [
                                    _createTextVNode(" 换域名 ", -1)
                                  ]))]),
                                  _: 1
                                }, 8, ["disabled", "onClick"]),
                                _createVNode(_component_VBtn, {
                                  size: "x-small",
                                  variant: "tonal",
                                  color: h.abnormal ? 'error' : 'default',
                                  onClick: $event => (jumpToTriage(h))
                                }, {
                                  default: _withCtx(() => [...(_cache[41] || (_cache[41] = [
                                    _createTextVNode(" 分诊 ", -1)
                                  ]))]),
                                  _: 1
                                }, 8, ["color", "onClick"])
                              ])
                            ]))
                          }), 128))
                        ])
                      ]),
                      _: 1
                    })
                  ])
                ]),
                _: 1
              }))
            : (activeTab.value === 'migrate')
              ? (_openBlock(), _createBlock(_component_VCardText, { key: 1 }, {
                  default: _withCtx(() => [
                    _createVNode(_component_VAlert, {
                      type: "info",
                      variant: "tonal",
                      density: "compact",
                      class: "mb-3"
                    }, {
                      default: _withCtx(() => [...(_cache[43] || (_cache[43] = [
                        _createTextVNode(" 自动兼容 qBittorrent v4/v5 与 Transmission；仅修改 Tracker URL，", -1),
                        _createElementVNode("b", null, "零文件变动、不触发校验或下载", -1),
                        _createTextVNode("。 执行前自动保存完整回滚快照，随时可在「历史与一键回滚」中无损撤回。 ", -1)
                      ]))]),
                      _: 1
                    }),
                    _createVNode(_component_VRow, { dense: "" }, {
                      default: _withCtx(() => [
                        _createVNode(_component_VCol, {
                          cols: "12",
                          md: "6"
                        }, {
                          default: _withCtx(() => [
                            _createVNode(_component_VSelect, {
                              modelValue: migForm.value.downloaders,
                              "onUpdate:modelValue": _cache[4] || (_cache[4] = $event => ((migForm.value.downloaders) = $event)),
                              items: downloaderOptions.value,
                              "item-title": "title",
                              "item-value": "value",
                              label: "目标下载器（留空 = 全部）",
                              multiple: "",
                              chips: "",
                              clearable: "",
                              density: "compact",
                              variant: "outlined",
                              "hide-details": ""
                            }, null, 8, ["modelValue", "items"])
                          ]),
                          _: 1
                        }),
                        _createVNode(_component_VCol, {
                          cols: "12",
                          md: "6"
                        }, {
                          default: _withCtx(() => [
                            _createVNode(_component_VSelect, {
                              modelValue: migForm.value.mode,
                              "onUpdate:modelValue": _cache[5] || (_cache[5] = $event => ((migForm.value.mode) = $event)),
                              items: [
              { title: '前缀替换（推荐，如 https://old.org/announce.php → https://new.top/announce）', value: 'prefix' },
              { title: '按域名替换（仅替换主机名，保留路径与 passkey）', value: 'host' },
              { title: '包含子串替换（用于更换 passkey 或路径片段）', value: 'contains' },
            ],
                              "item-title": "title",
                              "item-value": "value",
                              label: "匹配替换模式",
                              density: "compact",
                              variant: "outlined",
                              "hide-details": ""
                            }, null, 8, ["modelValue"])
                          ]),
                          _: 1
                        }),
                        _createVNode(_component_VCol, {
                          cols: "12",
                          md: "6",
                          class: "mt-2"
                        }, {
                          default: _withCtx(() => [
                            _createVNode(_component_VTextField, {
                              modelValue: migForm.value.old_pattern,
                              "onUpdate:modelValue": _cache[6] || (_cache[6] = $event => ((migForm.value.old_pattern) = $event)),
                              label: "旧 Tracker（前缀 / 域名 / 子串）",
                              placeholder: "例如 https://tracker.old.org/announce.php 或 tracker.old.org",
                              density: "compact",
                              variant: "outlined",
                              "hide-details": ""
                            }, null, 8, ["modelValue"])
                          ]),
                          _: 1
                        }),
                        _createVNode(_component_VCol, {
                          cols: "12",
                          md: "6",
                          class: "mt-2"
                        }, {
                          default: _withCtx(() => [
                            _createVNode(_component_VTextField, {
                              modelValue: migForm.value.new_pattern,
                              "onUpdate:modelValue": _cache[7] || (_cache[7] = $event => ((migForm.value.new_pattern) = $event)),
                              label: "新 Tracker（替换目标）",
                              placeholder: "例如 https://www.new.top/announce 或 www.new.top",
                              density: "compact",
                              variant: "outlined",
                              "hide-details": ""
                            }, null, 8, ["modelValue"])
                          ]),
                          _: 1
                        }),
                        _createVNode(_component_VCol, {
                          cols: "12",
                          md: "6",
                          class: "mt-1 d-flex align-center ga-3"
                        }, {
                          default: _withCtx(() => [
                            _createVNode(_component_VSwitch, {
                              modelValue: migForm.value.reannounce,
                              "onUpdate:modelValue": _cache[8] || (_cache[8] = $event => ((migForm.value.reannounce) = $event)),
                              label: "替换后抽样触发汇报（默认平滑自然汇报防限流）",
                              "hide-details": "",
                              density: "compact"
                            }, null, 8, ["modelValue"])
                          ]),
                          _: 1
                        }),
                        (migForm.value.reannounce)
                          ? (_openBlock(), _createBlock(_component_VCol, {
                              key: 0,
                              cols: "12",
                              md: "3",
                              class: "mt-1"
                            }, {
                              default: _withCtx(() => [
                                _createVNode(_component_VTextField, {
                                  modelValue: migForm.value.reannounce_limit,
                                  "onUpdate:modelValue": _cache[9] || (_cache[9] = $event => ((migForm.value.reannounce_limit) = $event)),
                                  modelModifiers: { number: true },
                                  type: "number",
                                  label: "每下载器抽样数",
                                  density: "compact",
                                  variant: "outlined",
                                  "hide-details": ""
                                }, null, 8, ["modelValue"])
                              ]),
                              _: 1
                            }))
                          : _createCommentVNode("", true)
                      ]),
                      _: 1
                    }),
                    _createElementVNode("div", _hoisted_16, [
                      _createVNode(_component_VBtn, {
                        color: "primary",
                        variant: "tonal",
                        "prepend-icon": "mdi-eye-outline",
                        loading: busy.value,
                        onClick: runMigratePreview
                      }, {
                        default: _withCtx(() => [...(_cache[44] || (_cache[44] = [
                          _createTextVNode(" 干跑预览（不修改） ", -1)
                        ]))]),
                        _: 1
                      }, 8, ["loading"]),
                      (migPreview.value && migPreview.value.matched_count > 0)
                        ? (_openBlock(), _createBlock(_component_VBtn, {
                            key: 0,
                            color: "primary",
                            variant: "flat",
                            "prepend-icon": "mdi-check-bold",
                            loading: busy.value,
                            onClick: _cache[10] || (_cache[10] = $event => (migConfirmOpen.value = true))
                          }, {
                            default: _withCtx(() => [
                              _createTextVNode(" 确认批量替换 (" + _toDisplayString(migPreview.value.matched_count) + " 条) ", 1)
                            ]),
                            _: 1
                          }, 8, ["loading"]))
                        : _createCommentVNode("", true)
                    ]),
                    (migPreview.value)
                      ? (_openBlock(), _createBlock(_component_VCard, {
                          key: 0,
                          variant: "outlined",
                          class: "mt-3"
                        }, {
                          default: _withCtx(() => [
                            _createVNode(_component_VCardTitle, { class: "text-subtitle-2 d-flex align-center flex-wrap ga-2" }, {
                              default: _withCtx(() => [
                                _cache[45] || (_cache[45] = _createTextVNode(" 预览结果：命中 ", -1)),
                                _createElementVNode("b", null, _toDisplayString(migPreview.value.matched_count), 1),
                                _cache[46] || (_cache[46] = _createTextVNode(" 条 Tracker ", -1)),
                                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(migPreview.value.by_downloader, (cnt, dl) => {
                                  return (_openBlock(), _createBlock(_component_VChip, {
                                    key: dl,
                                    size: "x-small",
                                    color: "primary",
                                    variant: "tonal"
                                  }, {
                                    default: _withCtx(() => [
                                      _createTextVNode(_toDisplayString(dl) + ": " + _toDisplayString(cnt), 1)
                                    ]),
                                    _: 2
                                  }, 1024))
                                }), 128))
                              ]),
                              _: 1
                            }),
                            _createVNode(_component_VDivider),
                            _createElementVNode("div", _hoisted_17, [
                              (migPreview.value.samples.length)
                                ? (_openBlock(), _createBlock(_component_VTable, {
                                    key: 0,
                                    density: "compact"
                                  }, {
                                    default: _withCtx(() => [
                                      _cache[47] || (_cache[47] = _createElementVNode("thead", null, [
                                        _createElementVNode("tr", null, [
                                          _createElementVNode("th", { style: {"width":"110px"} }, "下载器"),
                                          _createElementVNode("th", null, "种子"),
                                          _createElementVNode("th", null, "替换前（已脱敏）"),
                                          _createElementVNode("th", null, "替换后（已脱敏）")
                                        ])
                                      ], -1)),
                                      _createElementVNode("tbody", null, [
                                        (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(migPreview.value.samples, (s) => {
                                          return (_openBlock(), _createElementBlock("tr", {
                                            key: s.downloader + s.hash + s.old_masked
                                          }, [
                                            _createElementVNode("td", _hoisted_18, _toDisplayString(s.downloader), 1),
                                            _createElementVNode("td", {
                                              class: "text-caption text-truncate",
                                              style: {"max-width":"220px"},
                                              title: s.name
                                            }, _toDisplayString(s.name), 9, _hoisted_19),
                                            _createElementVNode("td", _hoisted_20, _toDisplayString(s.old_masked), 1),
                                            _createElementVNode("td", _hoisted_21, _toDisplayString(s.new_masked), 1)
                                          ]))
                                        }), 128))
                                      ])
                                    ]),
                                    _: 1
                                  }))
                                : _createCommentVNode("", true)
                            ]),
                            (migPreview.value.matched_count > migPreview.value.samples.length)
                              ? (_openBlock(), _createElementBlock("div", _hoisted_22, " 仅展示前 " + _toDisplayString(migPreview.value.samples.length) + " 条抽样，共 " + _toDisplayString(migPreview.value.matched_count) + " 条将被替换。 ", 1))
                              : _createCommentVNode("", true)
                          ]),
                          _: 1
                        }))
                      : _createCommentVNode("", true)
                  ]),
                  _: 1
                }))
              : (activeTab.value === 'triage')
                ? (_openBlock(), _createBlock(_component_VCardText, { key: 2 }, {
                    default: _withCtx(() => [
                      _createVNode(_component_VAlert, {
                        type: "success",
                        variant: "tonal",
                        density: "compact",
                        class: "mb-3"
                      }, {
                        default: _withCtx(() => [...(_cache[48] || (_cache[48] = [
                          _createElementVNode("b", null, "跨下载器双向路径共享护栏", -1),
                          _createTextVNode("：扫描时会对比全部下载器内所有存活种子的 ", -1),
                          _createElementVNode("code", null, "content_path", -1),
                          _createTextVNode("。 凡与他站辅种共享目录或命中受保护路径的废种，", -1),
                          _createElementVNode("b", null, "后端硬锁定仅删条目、绝不删盘", -1),
                          _createTextVNode("。 ", -1)
                        ]))]),
                        _: 1
                      }),
                      _createVNode(_component_VRow, { dense: "" }, {
                        default: _withCtx(() => [
                          _createVNode(_component_VCol, {
                            cols: "12",
                            md: "4"
                          }, {
                            default: _withCtx(() => [
                              _createVNode(_component_VSelect, {
                                modelValue: triageForm.value.downloaders,
                                "onUpdate:modelValue": _cache[11] || (_cache[11] = $event => ((triageForm.value.downloaders) = $event)),
                                items: downloaderOptions.value,
                                "item-title": "title",
                                "item-value": "value",
                                label: "目标下载器（留空 = 全部）",
                                multiple: "",
                                chips: "",
                                clearable: "",
                                density: "compact",
                                variant: "outlined",
                                "hide-details": ""
                              }, null, 8, ["modelValue", "items"])
                            ]),
                            _: 1
                          }),
                          _createVNode(_component_VCol, {
                            cols: "12",
                            md: "3"
                          }, {
                            default: _withCtx(() => [
                              _createVNode(_component_VTextField, {
                                modelValue: triageForm.value.host,
                                "onUpdate:modelValue": _cache[12] || (_cache[12] = $event => ((triageForm.value.host) = $event)),
                                label: "按 Tracker 域名筛选（可选）",
                                placeholder: "如 stageabove.top",
                                density: "compact",
                                variant: "outlined",
                                "hide-details": "",
                                clearable: ""
                              }, null, 8, ["modelValue"])
                            ]),
                            _: 1
                          }),
                          _createVNode(_component_VCol, {
                            cols: "12",
                            md: "5"
                          }, {
                            default: _withCtx(() => [
                              _createVNode(_component_VSelect, {
                                modelValue: triageForm.value.issues,
                                "onUpdate:modelValue": _cache[13] || (_cache[13] = $event => ((triageForm.value.issues) = $event)),
                                items: [
              { title: '未在站点注册 (unregistered)', value: 'unregistered' },
              { title: '本地文件丢失 (missingFiles)', value: 'missing_files' },
              { title: '连接超时 / 502-504 (timeout)', value: 'timeout' },
              { title: '其他 Tracker 报错 (error)', value: 'error' },
            ],
                                "item-title": "title",
                                "item-value": "value",
                                label: "异常类型",
                                multiple: "",
                                chips: "",
                                density: "compact",
                                variant: "outlined",
                                "hide-details": ""
                              }, null, 8, ["modelValue"])
                            ]),
                            _: 1
                          })
                        ]),
                        _: 1
                      }),
                      _createElementVNode("div", _hoisted_23, [
                        _createVNode(_component_VBtn, {
                          color: "primary",
                          variant: "flat",
                          "prepend-icon": "mdi-magnify-scan",
                          loading: busy.value,
                          onClick: runTriageScan
                        }, {
                          default: _withCtx(() => [...(_cache[49] || (_cache[49] = [
                            _createTextVNode(" 开始安全分诊扫描 ", -1)
                          ]))]),
                          _: 1
                        }, 8, ["loading"])
                      ]),
                      (triageResult.value)
                        ? (_openBlock(), _createElementBlock(_Fragment, { key: 0 }, [
                            _createVNode(_component_VRow, {
                              dense: "",
                              class: "mt-3 mb-2"
                            }, {
                              default: _withCtx(() => [
                                _createVNode(_component_VCol, {
                                  cols: "12",
                                  md: "4"
                                }, {
                                  default: _withCtx(() => [
                                    _createVNode(_component_VCard, {
                                      variant: "outlined",
                                      class: "pa-3"
                                    }, {
                                      default: _withCtx(() => [
                                        _cache[50] || (_cache[50] = _createElementVNode("div", { class: "text-caption text-success font-weight-medium" }, "🟢 独占目录废种（可连文件删）", -1)),
                                        _createElementVNode("div", _hoisted_24, _toDisplayString(triageResult.value.counts.exclusive) + " 个 · 预计释放 " + _toDisplayString(_unref(fmtBytes)(triageResult.value.reclaimable_bytes)), 1)
                                      ]),
                                      _: 1
                                    })
                                  ]),
                                  _: 1
                                }),
                                _createVNode(_component_VCol, {
                                  cols: "12",
                                  md: "4"
                                }, {
                                  default: _withCtx(() => [
                                    _createVNode(_component_VCard, {
                                      variant: "outlined",
                                      class: "pa-3"
                                    }, {
                                      default: _withCtx(() => [
                                        _cache[51] || (_cache[51] = _createElementVNode("div", { class: "text-caption text-warning font-weight-medium" }, "🟡 共享目录废种（锁定仅删条目）", -1)),
                                        _createElementVNode("div", _hoisted_25, _toDisplayString(triageResult.value.counts.shared) + " 个（保护辅种）", 1)
                                      ]),
                                      _: 1
                                    })
                                  ]),
                                  _: 1
                                }),
                                _createVNode(_component_VCol, {
                                  cols: "12",
                                  md: "4"
                                }, {
                                  default: _withCtx(() => [
                                    _createVNode(_component_VCard, {
                                      variant: "outlined",
                                      class: "pa-3"
                                    }, {
                                      default: _withCtx(() => [
                                        _cache[52] || (_cache[52] = _createElementVNode("div", { class: "text-caption text-info font-weight-medium" }, "🔵 受保护路径废种（锁定仅删条目）", -1)),
                                        _createElementVNode("div", _hoisted_26, _toDisplayString(triageResult.value.counts.protected) + " 个", 1)
                                      ]),
                                      _: 1
                                    })
                                  ]),
                                  _: 1
                                })
                              ]),
                              _: 1
                            }),
                            _createVNode(_component_VCard, { variant: "outlined" }, {
                              default: _withCtx(() => [
                                _createVNode(_component_VTabs, {
                                  modelValue: triageTab.value,
                                  "onUpdate:modelValue": _cache[14] || (_cache[14] = $event => ((triageTab).value = $event)),
                                  density: "compact",
                                  color: "primary"
                                }, {
                                  default: _withCtx(() => [
                                    _createVNode(_component_VTab, { value: "exclusive" }, {
                                      default: _withCtx(() => [
                                        _createTextVNode("🟢 独占目录 (" + _toDisplayString(triageResult.value.counts.exclusive) + ")", 1)
                                      ]),
                                      _: 1
                                    }),
                                    _createVNode(_component_VTab, { value: "shared" }, {
                                      default: _withCtx(() => [
                                        _createTextVNode("🟡 共享辅种 (" + _toDisplayString(triageResult.value.counts.shared) + ")", 1)
                                      ]),
                                      _: 1
                                    }),
                                    _createVNode(_component_VTab, { value: "protected" }, {
                                      default: _withCtx(() => [
                                        _createTextVNode("🔵 受保护路径 (" + _toDisplayString(triageResult.value.counts.protected) + ")", 1)
                                      ]),
                                      _: 1
                                    })
                                  ]),
                                  _: 1
                                }, 8, ["modelValue"]),
                                _createVNode(_component_VDivider),
                                _createVNode(_component_VCardText, null, {
                                  default: _withCtx(() => [
                                    _createElementVNode("div", _hoisted_27, [
                                      _createVNode(_component_VBtn, {
                                        size: "small",
                                        variant: "text",
                                        onClick: _cache[15] || (_cache[15] = $event => (toggleSelectAll(triageTab.value)))
                                      }, {
                                        default: _withCtx(() => [...(_cache[53] || (_cache[53] = [
                                          _createTextVNode("全选 / 反选本组", -1)
                                        ]))]),
                                        _: 1
                                      }),
                                      _createVNode(_component_VSpacer),
                                      _createVNode(_component_VBtn, {
                                        size: "small",
                                        variant: "tonal",
                                        color: "warning",
                                        loading: busy.value,
                                        onClick: _cache[16] || (_cache[16] = $event => (openTriageConfirm(triageTab.value, false)))
                                      }, {
                                        default: _withCtx(() => [...(_cache[54] || (_cache[54] = [
                                          _createTextVNode(" 仅删选中条目（保留文件） ", -1)
                                        ]))]),
                                        _: 1
                                      }, 8, ["loading"]),
                                      (triageTab.value === 'exclusive')
                                        ? (_openBlock(), _createBlock(_component_VBtn, {
                                            key: 0,
                                            size: "small",
                                            variant: "flat",
                                            color: "error",
                                            loading: busy.value,
                                            onClick: _cache[17] || (_cache[17] = $event => (openTriageConfirm('exclusive', true)))
                                          }, {
                                            default: _withCtx(() => [...(_cache[55] || (_cache[55] = [
                                              _createTextVNode(" 连同文件删除选中（释放空间） ", -1)
                                            ]))]),
                                            _: 1
                                          }, 8, ["loading"]))
                                        : _createCommentVNode("", true)
                                    ]),
                                    _createElementVNode("div", _hoisted_28, [
                                      _createVNode(_component_VTable, { density: "compact" }, {
                                        default: _withCtx(() => [
                                          _cache[56] || (_cache[56] = _createElementVNode("thead", null, [
                                            _createElementVNode("tr", null, [
                                              _createElementVNode("th", { style: {"width":"42px"} }),
                                              _createElementVNode("th", { style: {"width":"95px"} }, "下载器"),
                                              _createElementVNode("th", null, "种子名 & 路径"),
                                              _createElementVNode("th", { style: {"width":"88px"} }, "体积"),
                                              _createElementVNode("th", { style: {"width":"88px"} }, "状态"),
                                              _createElementVNode("th", null, "原因 / 共享引用")
                                            ])
                                          ], -1)),
                                          _createElementVNode("tbody", null, [
                                            (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(triageResult.value.groups[triageTab.value], (it) => {
                                              return (_openBlock(), _createElementBlock("tr", {
                                                key: itemKey(it)
                                              }, [
                                                _createElementVNode("td", null, [
                                                  (triageTab.value === 'exclusive')
                                                    ? (_openBlock(), _createBlock(_component_VCheckboxBtn, {
                                                        key: 0,
                                                        modelValue: selectedExclusive.value,
                                                        "onUpdate:modelValue": _cache[18] || (_cache[18] = $event => ((selectedExclusive).value = $event)),
                                                        value: itemKey(it),
                                                        density: "compact"
                                                      }, null, 8, ["modelValue", "value"]))
                                                    : (triageTab.value === 'shared')
                                                      ? (_openBlock(), _createBlock(_component_VCheckboxBtn, {
                                                          key: 1,
                                                          modelValue: selectedShared.value,
                                                          "onUpdate:modelValue": _cache[19] || (_cache[19] = $event => ((selectedShared).value = $event)),
                                                          value: itemKey(it),
                                                          density: "compact"
                                                        }, null, 8, ["modelValue", "value"]))
                                                      : (_openBlock(), _createBlock(_component_VCheckboxBtn, {
                                                          key: 2,
                                                          modelValue: selectedProtected.value,
                                                          "onUpdate:modelValue": _cache[20] || (_cache[20] = $event => ((selectedProtected).value = $event)),
                                                          value: itemKey(it),
                                                          density: "compact"
                                                        }, null, 8, ["modelValue", "value"]))
                                                ]),
                                                _createElementVNode("td", _hoisted_29, _toDisplayString(it.downloader), 1),
                                                _createElementVNode("td", _hoisted_30, [
                                                  _createElementVNode("div", {
                                                    class: "font-weight-medium text-truncate",
                                                    style: {"max-width":"300px"},
                                                    title: it.name
                                                  }, _toDisplayString(it.name), 9, _hoisted_31),
                                                  _createElementVNode("div", {
                                                    class: "text-medium-emphasis text-truncate",
                                                    style: {"max-width":"300px"},
                                                    title: it.content_path
                                                  }, _toDisplayString(it.content_path), 9, _hoisted_32)
                                                ]),
                                                _createElementVNode("td", _hoisted_33, _toDisplayString(_unref(fmtBytes)(it.size)), 1),
                                                _createElementVNode("td", null, [
                                                  _createVNode(_component_VChip, {
                                                    size: "x-small",
                                                    color: _unref(ISSUE_COLOR)[it.issue] || 'default',
                                                    variant: "tonal"
                                                  }, {
                                                    default: _withCtx(() => [
                                                      _createTextVNode(_toDisplayString(_unref(ISSUE_LABEL)[it.issue] || it.issue), 1)
                                                    ]),
                                                    _: 2
                                                  }, 1032, ["color"])
                                                ]),
                                                _createElementVNode("td", _hoisted_34, [
                                                  (it.issue_msg)
                                                    ? (_openBlock(), _createElementBlock("div", {
                                                        key: 0,
                                                        class: "text-error text-truncate",
                                                        style: {"max-width":"240px"},
                                                        title: it.issue_msg
                                                      }, _toDisplayString(it.issue_msg), 9, _hoisted_35))
                                                    : _createCommentVNode("", true),
                                                  (it.shared_with?.length)
                                                    ? (_openBlock(), _createElementBlock("div", _hoisted_36, " 共享于：" + _toDisplayString(it.shared_with.map(r => `${r.downloader}/${r.host || r.name}`).join('、')), 1))
                                                    : _createCommentVNode("", true)
                                                ])
                                              ]))
                                            }), 128))
                                          ])
                                        ]),
                                        _: 1
                                      }),
                                      (!(triageResult.value.groups[triageTab.value] || []).length)
                                        ? (_openBlock(), _createElementBlock("div", _hoisted_37, " 本分组没有异常种子。 "))
                                        : _createCommentVNode("", true)
                                    ])
                                  ]),
                                  _: 1
                                })
                              ]),
                              _: 1
                            })
                          ], 64))
                        : _createCommentVNode("", true)
                    ]),
                    _: 1
                  }))
                : (_openBlock(), _createBlock(_component_VCardText, { key: 3 }, {
                    default: _withCtx(() => [
                      _cache[61] || (_cache[61] = _createElementVNode("div", { class: "text-subtitle-2 mb-2" }, "可一键无损回滚的 Tracker 迁移快照", -1)),
                      (historyData.value.snapshots.length)
                        ? (_openBlock(), _createBlock(_component_VTable, {
                            key: 0,
                            density: "compact",
                            class: "mb-4"
                          }, {
                            default: _withCtx(() => [
                              _cache[59] || (_cache[59] = _createElementVNode("thead", null, [
                                _createElementVNode("tr", null, [
                                  _createElementVNode("th", { style: {"width":"150px"} }, "时间"),
                                  _createElementVNode("th", null, "替换内容（已脱敏）"),
                                  _createElementVNode("th", { style: {"width":"80px"} }, "数量"),
                                  _createElementVNode("th", { style: {"width":"120px"} }, "操作")
                                ])
                              ], -1)),
                              _createElementVNode("tbody", null, [
                                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(historyData.value.snapshots, (s) => {
                                  return (_openBlock(), _createElementBlock("tr", {
                                    key: s.id
                                  }, [
                                    _createElementVNode("td", _hoisted_38, _toDisplayString(s.time), 1),
                                    _createElementVNode("td", _hoisted_39, _toDisplayString(s.old_masked) + " → " + _toDisplayString(s.new_masked), 1),
                                    _createElementVNode("td", _hoisted_40, _toDisplayString(s.count), 1),
                                    _createElementVNode("td", null, [
                                      (s.rolled_back)
                                        ? (_openBlock(), _createBlock(_component_VChip, {
                                            key: 0,
                                            size: "x-small",
                                            color: "default",
                                            variant: "tonal"
                                          }, {
                                            default: _withCtx(() => [...(_cache[57] || (_cache[57] = [
                                              _createTextVNode("已回滚", -1)
                                            ]))]),
                                            _: 1
                                          }))
                                        : (_openBlock(), _createBlock(_component_VBtn, {
                                            key: 1,
                                            size: "x-small",
                                            color: "warning",
                                            variant: "tonal",
                                            loading: busy.value,
                                            onClick: $event => (doRollback(s.id))
                                          }, {
                                            default: _withCtx(() => [...(_cache[58] || (_cache[58] = [
                                              _createTextVNode(" 一键回滚 ", -1)
                                            ]))]),
                                            _: 1
                                          }, 8, ["loading", "onClick"]))
                                    ])
                                  ]))
                                }), 128))
                              ])
                            ]),
                            _: 1
                          }))
                        : (_openBlock(), _createElementBlock("div", _hoisted_41, "暂无 Tracker 替换快照。")),
                      _cache[62] || (_cache[62] = _createElementVNode("div", { class: "text-subtitle-2 mb-2" }, "最近操作审计日志", -1)),
                      (historyData.value.history.length)
                        ? (_openBlock(), _createBlock(_component_VTable, {
                            key: 2,
                            density: "compact"
                          }, {
                            default: _withCtx(() => [
                              _cache[60] || (_cache[60] = _createElementVNode("thead", null, [
                                _createElementVNode("tr", null, [
                                  _createElementVNode("th", { style: {"width":"150px"} }, "时间"),
                                  _createElementVNode("th", { style: {"width":"100px"} }, "动作"),
                                  _createElementVNode("th", null, "摘要"),
                                  _createElementVNode("th", { style: {"width":"110px"} }, "结果")
                                ])
                              ], -1)),
                              _createElementVNode("tbody", null, [
                                (_openBlock(true), _createElementBlock(_Fragment, null, _renderList(historyData.value.history, (h) => {
                                  return (_openBlock(), _createElementBlock("tr", {
                                    key: h.id + h.time
                                  }, [
                                    _createElementVNode("td", _hoisted_42, _toDisplayString(h.time), 1),
                                    _createElementVNode("td", _hoisted_43, _toDisplayString(h.action), 1),
                                    _createElementVNode("td", _hoisted_44, _toDisplayString(h.summary), 1),
                                    _createElementVNode("td", _hoisted_45, "成功 " + _toDisplayString(h.success_count) + " / 败 " + _toDisplayString(h.failed_count), 1)
                                  ]))
                                }), 128))
                              ])
                            ]),
                            _: 1
                          }))
                        : (_openBlock(), _createElementBlock("div", _hoisted_46, "暂无操作记录。"))
                    ]),
                    _: 1
                  }))
        ]),
        _: 1
      }),
      _createVNode(_component_VDialog, {
        modelValue: diagDialog.value.open,
        "onUpdate:modelValue": _cache[22] || (_cache[22] = $event => ((diagDialog.value.open) = $event)),
        "max-width": "520"
      }, {
        default: _withCtx(() => [
          _createVNode(_component_VCard, null, {
            default: _withCtx(() => [
              _createVNode(_component_VCardTitle, { class: "text-subtitle-1 d-flex align-center ga-2" }, {
                default: _withCtx(() => [
                  _createVNode(_component_VIcon, {
                    icon: "mdi-lan-check",
                    color: "info",
                    size: "20"
                  }),
                  _createElementVNode("span", null, "连通性诊断 · " + _toDisplayString(diagDialog.value.host), 1)
                ]),
                _: 1
              }),
              _createVNode(_component_VCardText, { class: "text-body-2" }, {
                default: _withCtx(() => [
                  (diagDialog.value.loading)
                    ? (_openBlock(), _createBlock(_component_VProgressLinear, {
                        key: 0,
                        indeterminate: "",
                        color: "info",
                        class: "mb-3"
                      }))
                    : _createCommentVNode("", true),
                  (diagDialog.value.loading)
                    ? (_openBlock(), _createElementBlock("div", _hoisted_47, " 正在并行探测 DNS 解析、直连与代理可达性（最长约 5 秒）… "))
                    : (diagDialog.value.error)
                      ? (_openBlock(), _createBlock(_component_VAlert, {
                          key: 2,
                          type: "error",
                          variant: "tonal",
                          density: "compact"
                        }, {
                          default: _withCtx(() => [
                            _createTextVNode(_toDisplayString(diagDialog.value.error), 1)
                          ]),
                          _: 1
                        }))
                      : (diagDialog.value.data)
                        ? (_openBlock(), _createElementBlock(_Fragment, { key: 3 }, [
                            _createVNode(_component_VAlert, {
                              type: diagDialog.value.data.severity || 'info',
                              variant: "tonal",
                              density: "compact",
                              class: "mb-3"
                            }, {
                              default: _withCtx(() => [
                                _createElementVNode("div", _hoisted_48, _toDisplayString(diagDialog.value.data.verdict), 1),
                                _createElementVNode("div", _hoisted_49, _toDisplayString(diagDialog.value.data.advice), 1)
                              ]),
                              _: 1
                            }, 8, ["type"]),
                            _createVNode(_component_VTable, { density: "compact" }, {
                              default: _withCtx(() => [
                                _createElementVNode("tbody", null, [
                                  _createElementVNode("tr", null, [
                                    _cache[63] || (_cache[63] = _createElementVNode("td", {
                                      class: "text-caption text-medium-emphasis",
                                      style: {"width":"110px"}
                                    }, "DNS 解析", -1)),
                                    _createElementVNode("td", _hoisted_50, [
                                      _createVNode(_component_VChip, {
                                        size: "x-small",
                                        color: diagDialog.value.data.dns?.ok ? 'success' : 'error',
                                        variant: "tonal",
                                        class: "mr-1"
                                      }, {
                                        default: _withCtx(() => [
                                          _createTextVNode(_toDisplayString(diagDialog.value.data.dns?.ok ? '正常' : '失败'), 1)
                                        ]),
                                        _: 1
                                      }, 8, ["color"]),
                                      (diagDialog.value.data.dns?.ips?.length)
                                        ? (_openBlock(), _createElementBlock("span", _hoisted_51, _toDisplayString(diagDialog.value.data.dns.ips.join(', ')), 1))
                                        : (_openBlock(), _createElementBlock("span", _hoisted_52, "未解析到 IP"))
                                    ])
                                  ]),
                                  _createElementVNode("tr", null, [
                                    _cache[64] || (_cache[64] = _createElementVNode("td", { class: "text-caption text-medium-emphasis" }, "直连探测", -1)),
                                    _createElementVNode("td", _hoisted_53, [
                                      _createVNode(_component_VChip, {
                                        size: "x-small",
                                        color: diagDialog.value.data.direct?.ok ? 'success' : 'error',
                                        variant: "tonal",
                                        class: "mr-1"
                                      }, {
                                        default: _withCtx(() => [
                                          _createTextVNode(_toDisplayString(diagDialog.value.data.direct?.ok ? `可达 HTTP ${diagDialog.value.data.direct.status}` : '失败'), 1)
                                        ]),
                                        _: 1
                                      }, 8, ["color"]),
                                      _createElementVNode("span", _hoisted_54, _toDisplayString(diagDialog.value.data.direct?.ms) + " ms", 1),
                                      (diagDialog.value.data.direct?.error)
                                        ? (_openBlock(), _createElementBlock("span", _hoisted_55, _toDisplayString(diagDialog.value.data.direct.error), 1))
                                        : _createCommentVNode("", true)
                                    ])
                                  ]),
                                  _createElementVNode("tr", null, [
                                    _cache[65] || (_cache[65] = _createElementVNode("td", { class: "text-caption text-medium-emphasis" }, "代理探测", -1)),
                                    _createElementVNode("td", _hoisted_56, [
                                      (!diagDialog.value.data.proxy?.configured)
                                        ? (_openBlock(), _createElementBlock("span", _hoisted_57, " 未检测到 MoviePilot 代理配置 "))
                                        : (_openBlock(), _createElementBlock(_Fragment, { key: 1 }, [
                                            _createVNode(_component_VChip, {
                                              size: "x-small",
                                              color: diagDialog.value.data.proxy?.ok ? 'success' : 'error',
                                              variant: "tonal",
                                              class: "mr-1"
                                            }, {
                                              default: _withCtx(() => [
                                                _createTextVNode(_toDisplayString(diagDialog.value.data.proxy?.ok ? `可达 HTTP ${diagDialog.value.data.proxy.status}` : '失败'), 1)
                                              ]),
                                              _: 1
                                            }, 8, ["color"]),
                                            _createElementVNode("span", _hoisted_58, _toDisplayString(diagDialog.value.data.proxy?.ms) + " ms", 1),
                                            (diagDialog.value.data.proxy?.error)
                                              ? (_openBlock(), _createElementBlock("span", _hoisted_59, _toDisplayString(diagDialog.value.data.proxy.error), 1))
                                              : _createCommentVNode("", true)
                                          ], 64))
                                    ])
                                  ]),
                                  _createElementVNode("tr", null, [
                                    _cache[66] || (_cache[66] = _createElementVNode("td", { class: "text-caption text-medium-emphasis" }, "探测路径", -1)),
                                    _createElementVNode("td", _hoisted_60, " https://" + _toDisplayString(diagDialog.value.data.host) + _toDisplayString(diagDialog.value.data.probe_path) + "（无凭据探测） ", 1)
                                  ])
                                ])
                              ]),
                              _: 1
                            })
                          ], 64))
                        : _createCommentVNode("", true)
                ]),
                _: 1
              }),
              _createVNode(_component_VCardActions, null, {
                default: _withCtx(() => [
                  _createVNode(_component_VSpacer),
                  _createVNode(_component_VBtn, {
                    variant: "text",
                    onClick: _cache[21] || (_cache[21] = $event => (diagDialog.value.open = false))
                  }, {
                    default: _withCtx(() => [...(_cache[67] || (_cache[67] = [
                      _createTextVNode("关闭", -1)
                    ]))]),
                    _: 1
                  }),
                  (diagDialog.value.data?.suggest_migrate)
                    ? (_openBlock(), _createBlock(_component_VBtn, {
                        key: 0,
                        color: "primary",
                        variant: "flat",
                        "prepend-icon": "mdi-swap-horizontal-bold",
                        onClick: migrateFromDiagnose
                      }, {
                        default: _withCtx(() => [...(_cache[68] || (_cache[68] = [
                          _createTextVNode(" 去换域名 ", -1)
                        ]))]),
                        _: 1
                      }))
                    : _createCommentVNode("", true)
                ]),
                _: 1
              })
            ]),
            _: 1
          })
        ]),
        _: 1
      }, 8, ["modelValue"]),
      _createVNode(_component_VDialog, {
        modelValue: migConfirmOpen.value,
        "onUpdate:modelValue": _cache[24] || (_cache[24] = $event => ((migConfirmOpen).value = $event)),
        "max-width": "460"
      }, {
        default: _withCtx(() => [
          _createVNode(_component_VCard, null, {
            default: _withCtx(() => [
              _createVNode(_component_VCardTitle, { class: "text-subtitle-1" }, {
                default: _withCtx(() => [...(_cache[69] || (_cache[69] = [
                  _createTextVNode("确认批量替换 Tracker？", -1)
                ]))]),
                _: 1
              }),
              _createVNode(_component_VCardText, { class: "text-body-2" }, {
                default: _withCtx(() => [
                  _cache[70] || (_cache[70] = _createTextVNode(" 即将修改 ", -1)),
                  _createElementVNode("b", null, _toDisplayString(migPreview.value?.matched_count || 0), 1),
                  _cache[71] || (_cache[71] = _createTextVNode(" 条 Tracker URL（仅改 Tracker，不动磁盘文件，自动保存回滚快照）。确认执行？ ", -1))
                ]),
                _: 1
              }),
              _createVNode(_component_VCardActions, null, {
                default: _withCtx(() => [
                  _createVNode(_component_VSpacer),
                  _createVNode(_component_VBtn, {
                    variant: "text",
                    onClick: _cache[23] || (_cache[23] = $event => (migConfirmOpen.value = false))
                  }, {
                    default: _withCtx(() => [...(_cache[72] || (_cache[72] = [
                      _createTextVNode("取消", -1)
                    ]))]),
                    _: 1
                  }),
                  _createVNode(_component_VBtn, {
                    color: "primary",
                    variant: "flat",
                    loading: busy.value,
                    onClick: executeMigrate
                  }, {
                    default: _withCtx(() => [...(_cache[73] || (_cache[73] = [
                      _createTextVNode("确认执行", -1)
                    ]))]),
                    _: 1
                  }, 8, ["loading"])
                ]),
                _: 1
              })
            ]),
            _: 1
          })
        ]),
        _: 1
      }, 8, ["modelValue"]),
      _createVNode(_component_VDialog, {
        modelValue: triageConfirm.value.open,
        "onUpdate:modelValue": _cache[26] || (_cache[26] = $event => ((triageConfirm.value.open) = $event)),
        "max-width": "480"
      }, {
        default: _withCtx(() => [
          _createVNode(_component_VCard, null, {
            default: _withCtx(() => [
              _createVNode(_component_VCardTitle, { class: "text-subtitle-1" }, {
                default: _withCtx(() => [...(_cache[74] || (_cache[74] = [
                  _createTextVNode("确认执行废种清理？", -1)
                ]))]),
                _: 1
              }),
              _createVNode(_component_VCardText, { class: "text-body-2" }, {
                default: _withCtx(() => [
                  _createElementVNode("div", null, [
                    _cache[75] || (_cache[75] = _createTextVNode("操作方式：", -1)),
                    _createElementVNode("b", null, _toDisplayString(triageConfirm.value.label), 1)
                  ]),
                  _createElementVNode("div", _hoisted_61, [
                    _cache[76] || (_cache[76] = _createTextVNode("选中数量：", -1)),
                    _createElementVNode("b", null, _toDisplayString(triageConfirm.value.items.length), 1),
                    _createTextVNode(" 个（体量 " + _toDisplayString(_unref(fmtBytes)(triageConfirm.value.bytes)) + "）", 1)
                  ]),
                  (triageConfirm.value.deleteFiles)
                    ? (_openBlock(), _createBlock(_component_VAlert, {
                        key: 0,
                        type: "warning",
                        variant: "tonal",
                        density: "compact",
                        class: "mt-2"
                      }, {
                        default: _withCtx(() => [...(_cache[77] || (_cache[77] = [
                          _createTextVNode(" 连同磁盘文件删除不可逆；后端仍会在执行瞬间做二次跨下载器路径共享校验，遇共享或受保护路径自动降级为仅删条目。 ", -1)
                        ]))]),
                        _: 1
                      }))
                    : _createCommentVNode("", true)
                ]),
                _: 1
              }),
              _createVNode(_component_VCardActions, null, {
                default: _withCtx(() => [
                  _createVNode(_component_VSpacer),
                  _createVNode(_component_VBtn, {
                    variant: "text",
                    onClick: _cache[25] || (_cache[25] = $event => (triageConfirm.value.open = false))
                  }, {
                    default: _withCtx(() => [...(_cache[78] || (_cache[78] = [
                      _createTextVNode("取消", -1)
                    ]))]),
                    _: 1
                  }),
                  _createVNode(_component_VBtn, {
                    color: triageConfirm.value.deleteFiles ? 'error' : 'warning',
                    variant: "flat",
                    loading: busy.value,
                    onClick: executeTriageDelete
                  }, {
                    default: _withCtx(() => [...(_cache[79] || (_cache[79] = [
                      _createTextVNode(" 确认清理 ", -1)
                    ]))]),
                    _: 1
                  }, 8, ["color", "loading"])
                ]),
                _: 1
              })
            ]),
            _: 1
          })
        ]),
        _: 1
      }, 8, ["modelValue"]),
      _createVNode(_component_VSnackbar, {
        modelValue: snack.value.show,
        "onUpdate:modelValue": _cache[27] || (_cache[27] = $event => ((snack.value.show) = $event)),
        color: snack.value.color,
        timeout: 3500,
        location: "bottom"
      }, {
        default: _withCtx(() => [
          _createTextVNode(_toDisplayString(snack.value.text), 1)
        ]),
        _: 1
      }, 8, ["modelValue", "color"])
    ]),
    _: 1
  }))
}
}

};
const Page = /*#__PURE__*/_export_sfc(_sfc_main, [['__scopeId',"data-v-55302171"]]);

export { Page as default };
