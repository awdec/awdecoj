<template>
  <span class="oj-c-verdict" :data-tone="meta.tone" :title="meta.labelEn">
    <span class="oj-c-verdict-icon" aria-hidden="true">{{ meta.icon }}</span>
    <span>{{ meta.label }}</span>
    <span class="oj-sr-only">（结果码 {{ meta.key }}）</span>
  </span>
</template>

<script setup lang="ts">
/** 结果码 0–17 → 文案 + 图标 + tone；颜色只作辅助（06 §1 规则 5）。 */
import { computed } from 'vue'
import { getVerdict } from '../../lib/verdicts'

const props = defineProps<{ code: number }>()
const meta = computed(() => getVerdict(props.code))
</script>
