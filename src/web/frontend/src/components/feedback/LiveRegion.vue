<template>
  <div class="oj-c-live" role="status" :aria-live="politeness" aria-atomic="true">
    <slot>{{ message }}</slot>
  </div>
</template>

<script setup lang="ts">
/** 播报容器：视觉等价文本始终存在，不因减少动态效果而缺失（07 §4）。 */
withDefaults(defineProps<{ message?: string; politeness?: 'polite' | 'assertive' }>(), {
  message: '',
  politeness: 'polite',
})
</script>
