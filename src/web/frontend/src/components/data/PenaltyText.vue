<template>
  <span class="oj-c-penalty oj-mono">
    <slot>罚时 {{ penalty }} 分钟 · 尝试 {{ attempts }} 次</slot>
  </span>
</template>

<script setup lang="ts">
/** ACM 罚时：纯文本、可复制，不用颜色/图形暗示（06 §1 规则 5）。 */
withDefaults(defineProps<{ penalty?: number; attempts?: number }>(), {
  penalty: 0,
  attempts: 0,
})
</script>
