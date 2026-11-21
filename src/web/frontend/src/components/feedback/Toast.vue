<template>
  <div class="oj-c-toast-region" role="status" aria-live="polite">
    <div class="oj-c-toast" :data-tone="tone">
      <span
        ><slot>{{ message }}</slot></span
      >
      <button
        v-if="closable"
        class="oj-c-toast-close"
        type="button"
        aria-label="关闭通知"
        @click="emit('close')"
      >
        ×
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
/** 不自动抢焦点、不自行起定时器（避免卸载后定时器泄漏，07 §4）。 */
withDefaults(
  defineProps<{
    message?: string
    tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger'
    closable?: boolean
  }>(),
  { message: '', tone: 'neutral', closable: true },
)
const emit = defineEmits<{ close: [] }>()
</script>
