<template>
  <dl class="oj-c-metrics">
    <div v-for="item in items" :key="item.label" class="oj-c-metrics-item">
      <dt class="oj-c-metrics-label">{{ item.label }}</dt>
      <dd class="oj-c-metrics-value oj-mono">{{ item.value }}</dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
/** 等宽 + tabular-nums 避免数值更新造成 CLS；缺值显示「—」而不是空串。 */
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{ timeMs?: number | null; memoryKb?: number | null; score?: number | null }>(),
  { timeMs: null, memoryKb: null, score: null },
)

const items = computed(() => [
  { label: '运行时间', value: props.timeMs === null ? '—' : `${props.timeMs} ms` },
  { label: '内存', value: props.memoryKb === null ? '—' : `${props.memoryKb} KB` },
  { label: '得分', value: props.score === null ? '—' : String(props.score) },
])
</script>
