import { describe, expect, it } from 'vitest'
import {
  MOTION_DURATION,
  MOTION_FEATURES,
  MOTION_FEATURES_DISABLED_ON_REDUCE,
  MOTION_STAGGER,
  MOTION_TOKENS,
  isMotionAllowed,
  resolveReducedMotion,
  resolveTransition,
} from '../motion'

describe('B2 动效降级判定', () => {
  it('双重开关：系统与站内偏好任一开启即降级', () => {
    expect(resolveReducedMotion(false, 'system')).toBe(false)
    expect(resolveReducedMotion(false, 'full')).toBe(false)
    expect(resolveReducedMotion(false, 'reduce')).toBe(true)
    expect(resolveReducedMotion(true, 'system')).toBe(true)
    expect(resolveReducedMotion(true, 'full')).toBe(true)
    expect(resolveReducedMotion(true, 'reduce')).toBe(true)
  })

  it('降级时禁用全部特性，正常时全部允许', () => {
    expect(MOTION_FEATURES_DISABLED_ON_REDUCE).toHaveLength(MOTION_FEATURES.length)
    for (const feature of MOTION_FEATURES) {
      expect(isMotionAllowed(feature, true)).toBe(false)
      expect(isMotionAllowed(feature, false)).toBe(true)
    }
  })

  it('受控过渡：降级为 instant + opacity-only，不产生位移', () => {
    expect(resolveTransition(true, 'view')).toEqual({
      durationMs: MOTION_DURATION.instant,
      easing: 'linear',
      property: 'opacity',
      reduced: true,
    })
    expect(resolveTransition(false, 'enter')).toEqual({
      durationMs: MOTION_DURATION.enter,
      easing: MOTION_TOKENS.easing.standard,
      property: 'transform, opacity',
      reduced: false,
    })
    expect(resolveTransition(false, 'fast').durationMs).toBe(MOTION_DURATION.fast)
  })

  it('动效令牌取值与 stagger 上限符合 07 文档', () => {
    expect(MOTION_TOKENS.duration.instant).toBeLessThan(MOTION_TOKENS.duration.fast)
    expect(MOTION_TOKENS.duration.fast).toBeLessThan(MOTION_TOKENS.duration.enter)
    expect(MOTION_TOKENS.duration.enter).toBeLessThan(MOTION_TOKENS.duration.view)
    expect(MOTION_TOKENS.duration.view).toBeLessThan(MOTION_TOKENS.duration.celebrate)
    expect(MOTION_TOKENS.distance.sm).toBe(8)
    expect(MOTION_TOKENS.distance.md).toBe(16)
    expect(MOTION_STAGGER.max).toBe(6)
    expect(MOTION_STAGGER.totalMs).toBeLessThanOrEqual(240)
    expect(MOTION_TOKENS.spinnerDelayMs).toBe(300)
  })
})
