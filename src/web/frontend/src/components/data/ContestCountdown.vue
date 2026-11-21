<template>
  <time class="oj-c-countdown oj-mono" :datetime="isoEnd" aria-live="off">
    {{ label }}：{{ text }}
  </time>
</template>

<script setup lang="ts">
/**
 * 等宽定长文本、只更新 text 节点（避免 CLS）；不逐秒 aria-live 播报。
 * 终态给出可读文本；页面隐藏时暂停计时器，重新可见时校准一次；卸载清理。
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { formatCountdown, toTimestamp } from '../../lib/countdown'

const props = withDefaults(defineProps<{ endTime: number | string | Date; label?: string }>(), {
  label: '剩余时间',
})

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null
const end = computed(() => toTimestamp(props.endTime))
const isoEnd = computed(() => new Date(end.value).toISOString())
const text = computed(() => {
  const remaining = end.value - now.value
  return remaining <= 0 ? '已结束' : formatCountdown(remaining)
})

function refresh(): void {
  now.value = Date.now()
}

function onVisibilityChange(): void {
  if (document.hidden) {
    stopTimer()
  } else {
    refresh()
    startTimer()
  }
}

function startTimer(): void {
  if (timer === null) {
    timer = setInterval(refresh, 1000)
  }
}

function stopTimer(): void {
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

onMounted(() => {
  refresh()
  startTimer()
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onUnmounted(() => {
  stopTimer()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>
