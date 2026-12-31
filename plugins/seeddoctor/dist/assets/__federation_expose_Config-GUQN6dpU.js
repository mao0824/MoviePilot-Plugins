import { importShared } from './__federation_fn_import-JrT3xvdd.js';
import { d as describeError, u as unwrapResponse } from './utils-BCz0Q74G.js';

const {createElementVNode:_createElementVNode,resolveComponent:_resolveComponent,openBlock:_openBlock,createBlock:_createBlock,createCommentVNode:_createCommentVNode,toDisplayString:_toDisplayString,createTextVNode:_createTextVNode,withCtx:_withCtx,createVNode:_createVNode} = await importShared('vue');


const _hoisted_1 = { class: "d-flex align-center flex-wrap ga-2" };

const {onMounted,ref} = await importShared('vue');

const REL_BASE = 'plugin/SeedDoctor';

const _sfc_main = {
  __name: 'Config',
  props: {
  api: { type: Object, default: () => ({}) },
},
  emits: ['action', 'close'],
  setup(__props, { emit: __emit }) {

const props = __props;
const emit = __emit;

const ABS_BASE = `/api/v1/${REL_BASE}`;
const loading = ref(true);
const saving = ref(false);
const testing = ref(false);
const message = ref('');
const messageType = ref('success');

const form = ref({
  enabled: true,
  patrol_enabled: false,
  notify: true,
  notify_channel: '',
  cron: '30 9 * * *',
  alert_threshold: 10,
  protected_paths: '/media',
  debug: false,
});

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

onMounted(async () => {
  try {
    const cfg = (await req('get', '/config')) || {};
    form.value = { ...form.value, ...cfg };
  } catch (e) {
    message.value = describeError(e);
    messageType.value = 'error';
  } finally {
    loading.value = false;
  }
});

async function save() {
  const parts = String(form.value.cron || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length !== 5) {
    message.value = '巡检周期(cron)必须为 5 段格式,例如 30 9 * * *';
    messageType.value = 'warning';
    return
  }
  const threshold = Number(form.value.alert_threshold);
  if (!Number.isFinite(threshold) || threshold < 1 || threshold > 5000) {
    message.value = '异常告警阈值需在 1 ~ 5000 之间';
    messageType.value = 'warning';
    return
  }
  saving.value = true;
  message.value = '';
  try {
    await req('post', '/config/save', { ...form.value, alert_threshold: Math.round(threshold) });
    message.value = '配置已保存';
    messageType.value = 'success';
    emit('action');
  } catch (e) {
    message.value = describeError(e);
    messageType.value = 'error';
  } finally {
    saving.value = false;
  }
}

async function testNotify() {
  testing.value = true;
  message.value = '';
  try {
    await req('post', '/test_notify', {});
    message.value = '测试通知已发送';
    messageType.value = 'info';
  } catch (e) {
    message.value = describeError(e);
    messageType.value = 'error';
  } finally {
    testing.value = false;
  }
}

return (_ctx, _cache) => {
  const _component_VProgressLinear = _resolveComponent("VProgressLinear");
  const _component_VAlert = _resolveComponent("VAlert");
  const _component_VCardTitle = _resolveComponent("VCardTitle");
  const _component_VDivider = _resolveComponent("VDivider");
  const _component_VSwitch = _resolveComponent("VSwitch");
  const _component_VCol = _resolveComponent("VCol");
  const _component_VRow = _resolveComponent("VRow");
  const _component_VTextField = _resolveComponent("VTextField");
  const _component_VCardText = _resolveComponent("VCardText");
  const _component_VCard = _resolveComponent("VCard");
  const _component_VTextarea = _resolveComponent("VTextarea");
  const _component_VBtn = _resolveComponent("VBtn");
  const _component_VContainer = _resolveComponent("VContainer");

  return (_openBlock(), _createBlock(_component_VContainer, {
    fluid: "",
    class: "pa-4"
  }, {
    default: _withCtx(() => [
      _cache[14] || (_cache[14] = _createElementVNode("div", { class: "text-h6 mb-1" }, "做种诊断与迁移 · 配置", -1)),
      _cache[15] || (_cache[15] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mb-3" }, " 下载器自动复用 MoviePilot 系统设置中的 qBittorrent 与 Transmission，无需重复填写账号密码。 ", -1)),
      (loading.value)
        ? (_openBlock(), _createBlock(_component_VProgressLinear, {
            key: 0,
            indeterminate: "",
            color: "primary",
            class: "mb-3"
          }))
        : _createCommentVNode("", true),
      (message.value)
        ? (_openBlock(), _createBlock(_component_VAlert, {
            key: 1,
            type: messageType.value,
            variant: "tonal",
            density: "compact",
            class: "mb-3"
          }, {
            default: _withCtx(() => [
              _createTextVNode(_toDisplayString(message.value), 1)
            ]),
            _: 1
          }, 8, ["type"]))
        : _createCommentVNode("", true),
      _createVNode(_component_VCard, {
        variant: "outlined",
        class: "mb-3"
      }, {
        default: _withCtx(() => [
          _createVNode(_component_VCardTitle, { class: "text-subtitle-2" }, {
            default: _withCtx(() => [...(_cache[8] || (_cache[8] = [
              _createTextVNode("① 通用与定时异常巡检", -1)
            ]))]),
            _: 1
          }),
          _createVNode(_component_VDivider),
          _createVNode(_component_VCardText, null, {
            default: _withCtx(() => [
              _createVNode(_component_VRow, { dense: "" }, {
                default: _withCtx(() => [
                  _createVNode(_component_VCol, {
                    cols: "12",
                    md: "3"
                  }, {
                    default: _withCtx(() => [
                      _createVNode(_component_VSwitch, {
                        modelValue: form.value.enabled,
                        "onUpdate:modelValue": _cache[0] || (_cache[0] = $event => ((form.value.enabled) = $event)),
                        label: "启用插件",
                        "hide-details": ""
                      }, null, 8, ["modelValue"])
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_VCol, {
                    cols: "12",
                    md: "3"
                  }, {
                    default: _withCtx(() => [
                      _createVNode(_component_VSwitch, {
                        modelValue: form.value.patrol_enabled,
                        "onUpdate:modelValue": _cache[1] || (_cache[1] = $event => ((form.value.patrol_enabled) = $event)),
                        label: "定时异常巡检",
                        "hide-details": ""
                      }, null, 8, ["modelValue"])
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_VCol, {
                    cols: "12",
                    md: "3"
                  }, {
                    default: _withCtx(() => [
                      _createVNode(_component_VSwitch, {
                        modelValue: form.value.notify,
                        "onUpdate:modelValue": _cache[2] || (_cache[2] = $event => ((form.value.notify) = $event)),
                        label: "异常时发送通知",
                        "hide-details": ""
                      }, null, 8, ["modelValue"])
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_VCol, {
                    cols: "12",
                    md: "3"
                  }, {
                    default: _withCtx(() => [
                      _createVNode(_component_VSwitch, {
                        modelValue: form.value.debug,
                        "onUpdate:modelValue": _cache[3] || (_cache[3] = $event => ((form.value.debug) = $event)),
                        label: "详细日志",
                        "hide-details": ""
                      }, null, 8, ["modelValue"])
                    ]),
                    _: 1
                  })
                ]),
                _: 1
              }),
              _createVNode(_component_VRow, {
                dense: "",
                class: "mt-2"
              }, {
                default: _withCtx(() => [
                  _createVNode(_component_VCol, {
                    cols: "12",
                    md: "4"
                  }, {
                    default: _withCtx(() => [
                      _createVNode(_component_VTextField, {
                        modelValue: form.value.cron,
                        "onUpdate:modelValue": _cache[4] || (_cache[4] = $event => ((form.value.cron) = $event)),
                        label: "巡检周期(cron)",
                        placeholder: "30 9 * * *",
                        density: "compact",
                        variant: "outlined",
                        "hide-details": ""
                      }, null, 8, ["modelValue"])
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_VCol, {
                    cols: "12",
                    md: "4"
                  }, {
                    default: _withCtx(() => [
                      _createVNode(_component_VTextField, {
                        modelValue: form.value.alert_threshold,
                        "onUpdate:modelValue": _cache[5] || (_cache[5] = $event => ((form.value.alert_threshold) = $event)),
                        modelModifiers: { number: true },
                        type: "number",
                        label: "单域名异常告警阈值(个)",
                        density: "compact",
                        variant: "outlined",
                        "hide-details": ""
                      }, null, 8, ["modelValue"])
                    ]),
                    _: 1
                  }),
                  _createVNode(_component_VCol, {
                    cols: "12",
                    md: "4"
                  }, {
                    default: _withCtx(() => [
                      _createVNode(_component_VTextField, {
                        modelValue: form.value.notify_channel,
                        "onUpdate:modelValue": _cache[6] || (_cache[6] = $event => ((form.value.notify_channel) = $event)),
                        label: "通知渠道(留空=全部)",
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
              _cache[9] || (_cache[9] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mt-2" }, " 当同一 Tracker 域名的异常种子数（未注册 / 超时 / 缺文件）达到阈值时发一条汇总提醒，支持去重防轰炸；手动诊断与迁移不受开关影响。 ", -1))
            ]),
            _: 1
          })
        ]),
        _: 1
      }),
      _createVNode(_component_VCard, {
        variant: "outlined",
        class: "mb-3"
      }, {
        default: _withCtx(() => [
          _createVNode(_component_VCardTitle, { class: "text-subtitle-2" }, {
            default: _withCtx(() => [...(_cache[10] || (_cache[10] = [
              _createTextVNode("② 废种清理安全护栏（受保护路径）", -1)
            ]))]),
            _: 1
          }),
          _createVNode(_component_VDivider),
          _createVNode(_component_VCardText, null, {
            default: _withCtx(() => [
              _createVNode(_component_VTextarea, {
                modelValue: form.value.protected_paths,
                "onUpdate:modelValue": _cache[7] || (_cache[7] = $event => ((form.value.protected_paths) = $event)),
                label: "受保护路径前缀(每行一个,命中者强制禁止删除磁盘文件)",
                rows: "3",
                density: "compact",
                variant: "outlined",
                "hide-details": "",
                placeholder: "/media\n/downloads/keep"
              }, null, 8, ["modelValue"]),
              _cache[11] || (_cache[11] = _createElementVNode("div", { class: "text-caption text-medium-emphasis mt-2" }, [
                _createTextVNode(" 命中以上前缀的种子，以及跨下载器/跨站点共享目录的种子，后端二次校验会"),
                _createElementVNode("b", null, "强制锁定仅删除种子条目（deleteFiles=false）"),
                _createTextVNode("，绝不误删媒体库或辅种文件。 ")
              ], -1))
            ]),
            _: 1
          })
        ]),
        _: 1
      }),
      _createElementVNode("div", _hoisted_1, [
        _createVNode(_component_VBtn, {
          color: "primary",
          variant: "flat",
          "prepend-icon": "mdi-content-save",
          loading: saving.value,
          onClick: save
        }, {
          default: _withCtx(() => [...(_cache[12] || (_cache[12] = [
            _createTextVNode(" 保存配置 ", -1)
          ]))]),
          _: 1
        }, 8, ["loading"]),
        _createVNode(_component_VBtn, {
          variant: "tonal",
          "prepend-icon": "mdi-bell-check-outline",
          loading: testing.value,
          onClick: testNotify
        }, {
          default: _withCtx(() => [...(_cache[13] || (_cache[13] = [
            _createTextVNode(" 测试通知 ", -1)
          ]))]),
          _: 1
        }, 8, ["loading"])
      ])
    ]),
    _: 1
  }))
}
}

};

export { _sfc_main as default };
