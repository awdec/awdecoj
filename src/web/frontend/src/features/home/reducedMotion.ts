/**
 * W1 / B3 · 减少动态效果判定
 *
 * 双重控制（07-motion-spec.md §4）：系统 prefers-reduced-motion + 站内偏好开关。
 * 站内开关的接入点为 <html data-oj-reduced-motion="true">，由 B2 MotionProvider /
 * 后续偏好 UI 设置；B3 岛屿只读取，不自行持久化偏好，也不引入 Pinia 依赖。
 */

/** 系统偏好是否要求减少动态效果（无 window 时按 false 处理，便于单测）。 */
export function systemPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 站内偏好开关（由 documentElement 上的 data 属性提供）。 */
export function sitePrefersReducedMotion(): boolean {
  if (typeof document === 'undefined' || document.documentElement === null) {
    return false
  }
  return document.documentElement.dataset.ojReducedMotion === 'true'
}

/** 任一开启即进入降级模式。 */
export function prefersReducedMotion(): boolean {
  return systemPrefersReducedMotion() || sitePrefersReducedMotion()
}
