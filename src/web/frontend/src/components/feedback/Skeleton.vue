<template>
  <div class="oj-c-skeleton" role="status" aria-busy="true" :aria-label="label">
    <span
      v-for="index in lines"
      :key="index"
      class="oj-c-skeleton-line"
      aria-hidden="true"
      :style="{ width: `${100 - ((index - 1) % 3) * 15}%` }"
    ></span>
    <span class="oj-sr-only">{{ label }}</span>
  </div>
</template>

<script setup lang="ts">
/** 结构骨架：装饰块 aria-hidden，加载状态有屏幕阅读器等价文本。 */
withDefaults(defineProps<{ lines?: number; label?: string }>(), {
  lines: 3,
  label: '内容加载中',
})
</script>
