<template>
  <div class="oj-c-motion" :data-reduced="reduced ? 'true' : 'false'">
    <div class="oj-c-motion-controls">
      <label class="oj-c-label" for="oj-motion-preference">动效偏好</label>
      <select
        id="oj-motion-preference"
        class="oj-c-select"
        :value="preference"
        @change="onPreferenceChange"
      >
        <option value="system">跟随系统</option>
        <option value="reduce">减少动态效果</option>
        <option value="full">允许动效</option>
      </select>
      <span class="oj-ds-note" role="status">
        当前：{{ reduced ? '减少动态效果（入场/自动轮播/庆祝禁用）' : '完整动效' }}
      </span>
    </div>
    <slot />
  </div>
</template>

<script setup lang="ts">
/**
 * W1 / L10 · B2 MotionProvider（07-motion-spec.md §4）。
 *
 * 双重控制：系统 prefers-reduced-motion 与站内偏好任一开启即降级。
 * 降级结果写入最近的 .oj-v2 根元素 data-oj-reduced-motion，让 motion.css
 * 的统一规则生效；组件自身不写死动画时长，只通过 useMotion() 暴露受控能力。
 * 卸载时清理 MediaQueryList 监听与根属性，无残留。
 */
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import {
  sitePrefersReducedMotion,
  systemPrefersReducedMotion,
} from '../../features/home/reducedMotion'
import {
  isMotionAllowed,
  resolveReducedMotion,
  resolveTransition,
  type MotionFeature,
  type MotionTransitionKind,
  type SiteMotionPreference,
} from '../../lib/motion'
import { MOTION_CONTEXT, type MotionContext } from './context'

const props = withDefaults(defineProps<{ preference?: SiteMotionPreference }>(), {
  preference: 'system',
})
const emit = defineEmits<{ 'update:preference': [value: SiteMotionPreference] }>()

const preference = ref<SiteMotionPreference>(props.preference)
const systemReduced = ref(false)
const reduced = computed(
  () => resolveReducedMotion(systemReduced.value, preference.value) || sitePrefersReducedMotion(),
)

let media: MediaQueryList | null = null
let scopeRoot: HTMLElement | null = null

function onMediaChange(event: MediaQueryListEvent): void {
  systemReduced.value = event.matches
}

function syncScopeRoot(): void {
  if (scopeRoot !== null) {
    scopeRoot.dataset.ojReducedMotion = reduced.value ? 'true' : 'false'
  }
}

onMounted(() => {
  systemReduced.value = systemPrefersReducedMotion()
  scopeRoot = document.querySelector<HTMLElement>('.oj-v2')
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    media = window.matchMedia('(prefers-reduced-motion: reduce)')
    media.addEventListener('change', onMediaChange)
  }
  syncScopeRoot()
})

watch(reduced, syncScopeRoot)
watch(
  () => props.preference,
  (next) => {
    preference.value = next
  },
)

onUnmounted(() => {
  media?.removeEventListener('change', onMediaChange)
  media = null
  if (scopeRoot !== null) {
    delete scopeRoot.dataset.ojReducedMotion
  }
  scopeRoot = null
})

function setPreference(next: SiteMotionPreference): void {
  preference.value = next
  emit('update:preference', next)
}

function onPreferenceChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'system' || value === 'reduce' || value === 'full') {
    setPreference(value)
  }
}

const context: MotionContext = {
  reduced,
  preference,
  setPreference,
  isAllowed: (feature: MotionFeature) => isMotionAllowed(feature, reduced.value),
  transition: (kind?: MotionTransitionKind) => resolveTransition(reduced.value, kind),
}
provide(MOTION_CONTEXT, context)

defineExpose({ reduced, preference, setPreference, isAllowed: context.isAllowed })
</script>
