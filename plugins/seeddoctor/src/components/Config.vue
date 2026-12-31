<script setup>
import { onMounted, ref } from 'vue'
import { describeError, unwrapResponse } from '../utils'

const props = defineProps({
  api: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['action', 'close'])

const REL_BASE = 'plugin/SeedDoctor'
const ABS_BASE = `/api/v1/${REL_BASE}`
const loading = ref(true)
const saving = ref(false)
const testing = ref(false)
const message = ref('')
const messageType = ref('success')

const form = ref({
  enabled: true,
  patrol_enabled: false,
  notify: true,
  notify_channel: '',
  cron: '30 9 * * *',
  alert_threshold: 10,
  protected_paths: '/media',
  debug: false,
})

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

onMounted(async () => {
  try {
    const cfg = (await req('get', '/config')) || {}
    form.value = { ...form.value, ...cfg }
  } catch (e) {
    message.value = describeError(e)
    messageType.value = 'error'
  } finally {
    loading.value = false
  }
})

async function save() {
  const parts = String(form.value.cron || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length !== 5) {
    message.value = '巡检周期(cron)必须为 5 段格式,例如 30 9 * * *'
    messageType.value = 'warning'
    return
  }
  const threshold = Number(form.value.alert_threshold)
  if (!Number.isFinite(threshold) || threshold < 1 || threshold > 5000) {
    message.value = '异常告警阈值需在 1 ~ 5000 之间'
    messageType.value = 'warning'
    return
  }
  saving.value = true
  message.value = ''
  try {
    await req('post', '/config/save', { ...form.value, alert_threshold: Math.round(threshold) })
    message.value = '配置已保存'
    messageType.value = 'success'
    emit('action')
  } catch (e) {
    message.value = describeError(e)
    messageType.value = 'error'
  } finally {
    saving.value = false
  }
}

async function testNotify() {
  testing.value = true
  message.value = ''
  try {
    await req('post', '/test_notify', {})
    message.value = '测试通知已发送'
    messageType.value = 'info'
  } catch (e) {
    message.value = describeError(e)
    messageType.value = 'error'
  } finally {
    testing.value = false
  }
}
</script>

<template>
  <VContainer fluid class="pa-4">
    <div class="text-h6 mb-1">做种诊断与迁移 · 配置</div>
    <div class="text-caption text-medium-emphasis mb-3">
      下载器自动复用 MoviePilot 系统设置中的 qBittorrent 与 Transmission，无需重复填写账号密码。
    </div>

    <VProgressLinear v-if="loading" indeterminate color="primary" class="mb-3" />
    <VAlert v-if="message" :type="messageType" variant="tonal" density="compact" class="mb-3">{{ message }}</VAlert>

    <VCard variant="outlined" class="mb-3">
      <VCardTitle class="text-subtitle-2">① 通用与定时异常巡检</VCardTitle>
      <VDivider />
      <VCardText>
        <VRow dense>
          <VCol cols="12" md="3"><VSwitch v-model="form.enabled" label="启用插件" hide-details /></VCol>
          <VCol cols="12" md="3"><VSwitch v-model="form.patrol_enabled" label="定时异常巡检" hide-details /></VCol>
          <VCol cols="12" md="3"><VSwitch v-model="form.notify" label="异常时发送通知" hide-details /></VCol>
          <VCol cols="12" md="3"><VSwitch v-model="form.debug" label="详细日志" hide-details /></VCol>
        </VRow>
        <VRow dense class="mt-2">
          <VCol cols="12" md="4">
            <VTextField v-model="form.cron" label="巡检周期(cron)" placeholder="30 9 * * *"
                        density="compact" variant="outlined" hide-details />
          </VCol>
          <VCol cols="12" md="4">
            <VTextField v-model.number="form.alert_threshold" type="number" label="单域名异常告警阈值(个)"
                        density="compact" variant="outlined" hide-details />
          </VCol>
          <VCol cols="12" md="4">
            <VTextField v-model="form.notify_channel" label="通知渠道(留空=全部)"
                        density="compact" variant="outlined" hide-details />
          </VCol>
        </VRow>
        <div class="text-caption text-medium-emphasis mt-2">
          当同一 Tracker 域名的异常种子数（未注册 / 超时 / 缺文件）达到阈值时发一条汇总提醒，支持去重防轰炸；手动诊断与迁移不受开关影响。
        </div>
      </VCardText>
    </VCard>

    <VCard variant="outlined" class="mb-3">
      <VCardTitle class="text-subtitle-2">② 废种清理安全护栏（受保护路径）</VCardTitle>
      <VDivider />
      <VCardText>
        <VTextarea v-model="form.protected_paths" label="受保护路径前缀(每行一个,命中者强制禁止删除磁盘文件)"
                   rows="3" density="compact" variant="outlined" hide-details
                   placeholder="/media&#10;/downloads/keep" />
        <div class="text-caption text-medium-emphasis mt-2">
          命中以上前缀的种子，以及跨下载器/跨站点共享目录的种子，后端二次校验会<b>强制锁定仅删除种子条目（deleteFiles=false）</b>，绝不误删媒体库或辅种文件。
        </div>
      </VCardText>
    </VCard>

    <div class="d-flex align-center flex-wrap ga-2">
      <VBtn color="primary" variant="flat" prepend-icon="mdi-content-save" :loading="saving" @click="save">
        保存配置
      </VBtn>
      <VBtn variant="tonal" prepend-icon="mdi-bell-check-outline" :loading="testing" @click="testNotify">
        测试通知
      </VBtn>
    </div>
  </VContainer>
</template>
