<script setup>
import Page from './Page.vue'

defineProps({
  api: { type: Object, default: () => ({}) },
})
</script>

<template>
  <Page :api="api" />
</template>
