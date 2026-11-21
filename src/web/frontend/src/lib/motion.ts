/**
 * W1 / B2 动效令牌与降级判定，对应 docs/w0-baseline/07-motion-spec.md。
 * 本文件全部为纯函数 / 常量，不访问 DOM，便于 Vitest 在 Node 环境测试。
 * 取值与 src/styles/tokens.css 的 --oj-motion-* 一一对应。
 */

/** 时长（毫秒），取 07 §2.1 各区间中值。 */
export const MOTION_DURATION = Object.freeze({
  instant: 120,
  fast: 160,
  enter: 240,
  view: 320,
  celebrate: 800,
})

export const MOTION_EASING = Object.freeze({
  standard: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  decelerate: 'cubic-bezier(0, 0, 0.2, 1)',
  accelerate: 'cubic-bezier(0.4, 0, 1, 1)',
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
})

/** 距离（像素）。 */
export const MOTION_DISTANCE = Object.freeze({ sm: 8, md: 16 })

/** stagger 上限：最多 6 项、总 stagger ≤ 240ms。 */
export const MOTION_STAGGER = Object.freeze({ max: 6, totalMs: 240 })

/** 数据加载超过该延迟才显示 spinner，之前用结构骨架。 */
export const MOTION_SPINNER_DELAY_MS = 300

/** MotionProvider 对外暴露的令牌集合（只读）。 */
export const MOTION_TOKENS = Object.freeze({
  duration: MOTION_DURATION,
  easing: MOTION_EASING,
  distance: MOTION_DISTANCE,
  stagger: MOTION_STAGGER,
  spinnerDelayMs: MOTION_SPINNER_DELAY_MS,
})

/** 站内偏好三态：跟随系统 / 强制减少 / 允许动效。 */
export type SiteMotionPreference = 'system' | 'reduce' | 'full'

/**
 * 双重开关降级判定：系统 prefers-reduced-motion 与站内偏好任一开启即降级。
 * site 为 'system' 时只看系统；'full' 不会覆盖系统偏好（系统仍优先）。
 */
export function resolveReducedMotion(systemReduced: boolean, site: SiteMotionPreference): boolean {
  if (systemReduced) {
    return true
  }
  return site === 'reduce'
}

export const MOTION_FEATURES = [
  'reveal',
  'parallax',
  'smoothScroll',
  'enterShift',
  'autoplay',
  'celebrate',
  'viewTransition',
  'flip',
  'stagger',
  'pulse',
  'continuousBackground',
] as const

export type MotionFeature = (typeof MOTION_FEATURES)[number]

/** 07 §4：降级时必须禁用的特性；当前规范下全部特性都禁用。 */
export const MOTION_FEATURES_DISABLED_ON_REDUCE: readonly MotionFeature[] = MOTION_FEATURES

/** 受控能力判定：降级时禁用特性，但瞬时状态切换与 aria-live 播报不受影响。 */
export function isMotionAllowed(feature: MotionFeature, reducedMotion: boolean): boolean {
  return !(reducedMotion && MOTION_FEATURES_DISABLED_ON_REDUCE.includes(feature))
}

export type MotionTransitionKind = 'instant' | 'fast' | 'enter' | 'view' | 'celebrate'

export interface MotionTransition {
  readonly durationMs: number
  readonly easing: string
  /** 只动画 transform / opacity，降级时仅保留 opacity 的瞬时切换。 */
  readonly property: 'transform, opacity' | 'opacity'
  readonly reduced: boolean
}

/**
 * 受控过渡描述：组件不得绕过 MotionProvider 自己写 animation 时长。
 * 降级时返回 instant + opacity-only，不做 0ms 隐藏、不产生位移。
 */
export function resolveTransition(
  reducedMotion: boolean,
  kind: MotionTransitionKind = 'enter',
): MotionTransition {
  if (reducedMotion) {
    return {
      durationMs: MOTION_DURATION.instant,
      easing: 'linear',
      property: 'opacity',
      reduced: true,
    }
  }
  return {
    durationMs: MOTION_DURATION[kind],
    easing: MOTION_EASING.standard,
    property: 'transform, opacity',
    reduced: false,
  }
}
