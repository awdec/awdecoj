/**
 * W1 / B2 设计令牌的 TypeScript 单一事实来源。
 * 与 src/styles/tokens.css 的 CSS 自定义属性一一对应：语义名 -> 变量名。
 * 组件只消费令牌（CSS 变量或这里的映射），不硬编码十六进制语义色。
 */

/** 判题语义 tone：/api/v1 的 verdict_tone 也只用这五个语义名，不返回十六进制。 */
export type VerdictTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

export const VERDICT_TONES: readonly VerdictTone[] = [
  'neutral',
  'info',
  'success',
  'warning',
  'danger',
]

export const CSS_VAR_PREFIX = '--oj-'

/**
 * 语义令牌表。分组与 docs/w0-baseline/06-design-tokens.md 一致：
 * color / space / radius / elevation / font / motion / layout / zIndex / focus。
 */
export const CSS_VARS = {
  color: {
    surface: {
      canvas: '--oj-color-surface-canvas',
      base: '--oj-color-surface-base',
      raised: '--oj-color-surface-raised',
      sunken: '--oj-color-surface-sunken',
      border: '--oj-color-surface-border',
      overlay: '--oj-color-surface-overlay',
    },
    text: {
      primary: '--oj-color-text-primary',
      secondary: '--oj-color-text-secondary',
      muted: '--oj-color-text-muted',
      inverse: '--oj-color-text-inverse',
      link: '--oj-color-text-link',
    },
    brand: {
      primary: '--oj-color-brand-primary',
      primaryHover: '--oj-color-brand-primary-hover',
      accent: '--oj-color-brand-accent',
      focus: '--oj-color-brand-focus',
      glow: '--oj-color-brand-glow',
    },
    verdict: {
      accepted: '--oj-color-verdict-accepted',
      wrong: '--oj-color-verdict-wrong',
      resource: '--oj-color-verdict-resource',
      pending: '--oj-color-verdict-pending',
      running: '--oj-color-verdict-running',
      neutral: '--oj-color-verdict-neutral',
    },
  },
  space: {
    1: '--oj-space-1',
    2: '--oj-space-2',
    3: '--oj-space-3',
    4: '--oj-space-4',
    5: '--oj-space-5',
    6: '--oj-space-6',
    7: '--oj-space-7',
    8: '--oj-space-8',
    9: '--oj-space-9',
    10: '--oj-space-10',
    11: '--oj-space-11',
    12: '--oj-space-12',
  },
  radius: {
    sm: '--oj-radius-sm',
    md: '--oj-radius-md',
    lg: '--oj-radius-lg',
    xl: '--oj-radius-xl',
    full: '--oj-radius-full',
  },
  elevation: {
    1: '--oj-elevation-1',
    2: '--oj-elevation-2',
    3: '--oj-elevation-3',
    4: '--oj-elevation-4',
  },
  font: {
    family: {
      body: '--oj-font-body',
      display: '--oj-font-display',
      mono: '--oj-font-mono',
    },
    size: {
      xs: '--oj-font-size-xs',
      sm: '--oj-font-size-sm',
      md: '--oj-font-size-md',
      base: '--oj-font-size-base',
      lg: '--oj-font-size-lg',
      xl: '--oj-font-size-xl',
      '2xl': '--oj-font-size-2xl',
    },
    line: {
      tight: '--oj-font-line-tight',
      normal: '--oj-font-line-normal',
      loose: '--oj-font-line-loose',
    },
  },
  motion: {
    duration: {
      instant: '--oj-motion-duration-instant',
      fast: '--oj-motion-duration-fast',
      enter: '--oj-motion-duration-enter',
      view: '--oj-motion-duration-view',
      celebrate: '--oj-motion-duration-celebrate',
    },
    easing: {
      standard: '--oj-motion-easing-standard',
      decelerate: '--oj-motion-easing-decelerate',
      accelerate: '--oj-motion-easing-accelerate',
      spring: '--oj-motion-easing-spring',
    },
    distance: {
      sm: '--oj-motion-distance-sm',
      md: '--oj-motion-distance-md',
    },
    stagger: {
      max: '--oj-motion-stagger-max',
      total: '--oj-motion-stagger-total',
    },
    spinnerDelay: '--oj-motion-spinner-delay',
  },
  layout: {
    content: '--oj-layout-content',
    wide: '--oj-layout-wide',
    readable: '--oj-layout-readable',
    gutter: '--oj-layout-gutter',
  },
  zIndex: {
    base: '--oj-z-base',
    sticky: '--oj-z-sticky',
    dropdown: '--oj-z-dropdown',
    overlay: '--oj-z-overlay',
    dialog: '--oj-z-dialog',
    toast: '--oj-z-toast',
    tooltip: '--oj-z-tooltip',
  },
  focus: {
    ringWidth: '--oj-focus-ring-width',
    ringOffset: '--oj-focus-ring-offset',
  },
} as const

/** 递归取出令牌表中所有 CSS 变量名，构成联合类型。 */
type CssVarLeaf<T> = T extends string ? T : { [K in keyof T]: CssVarLeaf<T[K]> }[keyof T]

export type CssVarName = CssVarLeaf<typeof CSS_VARS>

export const TOKEN_GROUPS = [
  'color',
  'space',
  'radius',
  'elevation',
  'font',
  'motion',
  'layout',
  'zIndex',
  'focus',
] as const

export const SPACE_STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const
export const ELEVATION_STEPS = [1, 2, 3, 4] as const
export const RADIUS_STEPS = ['sm', 'md', 'lg', 'xl', 'full'] as const
export const Z_INDEX_STEPS = [
  'base',
  'sticky',
  'dropdown',
  'overlay',
  'dialog',
  'toast',
  'tooltip',
] as const
export const MOTION_DURATION_KEYS = ['instant', 'fast', 'enter', 'view', 'celebrate'] as const
export const MOTION_EASING_KEYS = ['standard', 'decelerate', 'accelerate', 'spring'] as const
export const MOTION_DISTANCE_KEYS = ['sm', 'md'] as const

export type SpaceScale = (typeof SPACE_STEPS)[number]
export type ElevationScale = (typeof ELEVATION_STEPS)[number]
export type RadiusScale = (typeof RADIUS_STEPS)[number]
export type ZIndexScale = (typeof Z_INDEX_STEPS)[number]
export type MotionDurationKey = (typeof MOTION_DURATION_KEYS)[number]
export type MotionEasingKey = (typeof MOTION_EASING_KEYS)[number]
export type MotionDistanceKey = (typeof MOTION_DISTANCE_KEYS)[number]

/** 纯函数：把嵌套令牌表扁平化为变量名数组，便于完整性测试与文档生成。 */
export function flattenCssVars(node: unknown): string[] {
  if (typeof node === 'string') {
    return [node]
  }
  if (node !== null && typeof node === 'object') {
    return Object.values(node).flatMap((child) => flattenCssVars(child))
  }
  return []
}

/** 全部 CSS 变量名清单；应覆盖 tokens.css 中每个自定义属性。 */
export const ALL_CSS_VARS: readonly string[] = flattenCssVars(CSS_VARS)
