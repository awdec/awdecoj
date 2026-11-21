/**
 * W1 / L10 · MotionProvider 的注入上下文。
 * 与 SFC 分离，便于组件测试直接导入 useMotion()，也避免 <script setup> 无法导出。
 */
import { inject, ref, type InjectionKey, type Ref } from 'vue'
import {
  sitePrefersReducedMotion,
  systemPrefersReducedMotion,
} from '../../features/home/reducedMotion'
import {
  isMotionAllowed,
  resolveReducedMotion,
  resolveTransition,
  type MotionFeature,
  type MotionTransition,
  type MotionTransitionKind,
  type SiteMotionPreference,
} from '../../lib/motion'

export interface MotionContext {
  readonly reduced: Readonly<Ref<boolean>>
  readonly preference: Readonly<Ref<SiteMotionPreference>>
  setPreference(next: SiteMotionPreference): void
  isAllowed(feature: MotionFeature): boolean
  transition(kind?: MotionTransitionKind): MotionTransition
}

export const MOTION_CONTEXT: InjectionKey<MotionContext> = Symbol('oj-v2-motion')

/** 计算降级态：双重控制，系统偏好优先（07 §4）。 */
export function computeReducedMotion(preference: SiteMotionPreference): boolean {
  return (
    resolveReducedMotion(systemPrefersReducedMotion(), preference) || sitePrefersReducedMotion()
  )
}

/** 无 Provider 时的安全兜底：按系统偏好降级，不抛异常。 */
export function useMotion(): MotionContext {
  const context = inject(MOTION_CONTEXT, null)
  if (context !== null) {
    return context
  }
  const reduced = ref(computeReducedMotion('system'))
  const preference = ref<SiteMotionPreference>('system')
  return {
    reduced,
    preference,
    setPreference() {
      /* 无 Provider 时为空操作，不持久化、不写 DOM */
    },
    isAllowed: (feature: MotionFeature) => isMotionAllowed(feature, reduced.value),
    transition: (kind?: MotionTransitionKind) => resolveTransition(reduced.value, kind),
  }
}
