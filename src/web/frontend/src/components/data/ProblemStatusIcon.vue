<template>
  <span class="oj-c-status-icon" :data-tone="mapping.tone">
    <span class="oj-c-status-icon-mark" aria-hidden="true">{{ mapping.icon }}</span>
    <span>{{ mapping.label }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'

type ProblemStatus = 'accepted' | 'attempted' | 'none'

const MAPPINGS: Record<ProblemStatus, { label: string; icon: string; tone: string }> = {
  accepted: { label: '已通过', icon: '✓', tone: 'success' },
  attempted: { label: '已尝试', icon: '✗', tone: 'danger' },
  none: { label: '未做', icon: '○', tone: 'neutral' },
}

const props = withDefaults(defineProps<{ status?: ProblemStatus }>(), { status: 'none' })
const mapping = computed(() => MAPPINGS[props.status])
</script>
