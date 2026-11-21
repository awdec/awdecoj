<template>
  <!-- 首屏内容由 PHP 输出；本组件只承载交互副作用，不渲染可见 UI。 -->
  <span hidden aria-hidden="true"></span>
</template>

<script setup lang="ts">
/**
 * W1 / B3 · 首页 Vue 岛屿挂载点（B1 的 #frontend-v2-root，默认 hidden）
 *
 * 组件不接管首屏渲染：轮播、倒计时、Hero 等内容均由 theme/index_v2.php 服务端输出，
 * 无 JavaScript 时依然可读可点。这里只做交互增强并在卸载时清理。
 * 减少动态效果采用「系统偏好 + 站内偏好」双重开关（07 §4）。
 */
import { onMounted, onUnmounted } from 'vue'
import { enhanceCarousel, enhanceCountdowns } from './enhance'
import { prefersReducedMotion } from './reducedMotion'

const cleanups: Array<() => void> = []

onMounted(() => {
  const home = document.querySelector<HTMLElement>('.oj-v2.oj-home')
  if (home === null) {
    return
  }
  const reduced = prefersReducedMotion()
  if (reduced) {
    home.dataset.reducedMotion = 'true'
  }
  cleanups.push(enhanceCarousel(home, reduced))
  cleanups.push(enhanceCountdowns(home))
})

onUnmounted(() => {
  for (const cleanup of cleanups) {
    cleanup()
  }
  cleanups.length = 0
})
</script>
