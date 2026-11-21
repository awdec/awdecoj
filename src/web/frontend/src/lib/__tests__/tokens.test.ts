import { describe, expect, it } from 'vitest'
import {
  ALL_CSS_VARS,
  CSS_VARS,
  CSS_VAR_PREFIX,
  ELEVATION_STEPS,
  MOTION_DISTANCE_KEYS,
  MOTION_DURATION_KEYS,
  MOTION_EASING_KEYS,
  RADIUS_STEPS,
  SPACE_STEPS,
  TOKEN_GROUPS,
  VERDICT_TONES,
  Z_INDEX_STEPS,
  flattenCssVars,
} from '../tokens'

describe('B2 令牌表完整性', () => {
  it('每个变量名以 --oj- 开头且无重复', () => {
    expect(ALL_CSS_VARS.length).toBeGreaterThan(60)
    for (const name of ALL_CSS_VARS) {
      expect(name.startsWith(CSS_VAR_PREFIX)).toBe(true)
    }
    expect(new Set(ALL_CSS_VARS).size).toBe(ALL_CSS_VARS.length)
  })

  it('9 个令牌分组齐全', () => {
    for (const group of TOKEN_GROUPS) {
      expect(CSS_VARS).toHaveProperty(group)
    }
  })

  it('color 子分组（surface / text / brand / verdict）齐全', () => {
    expect(Object.keys(CSS_VARS.color.surface)).toHaveLength(6)
    expect(Object.keys(CSS_VARS.color.text)).toHaveLength(5)
    expect(Object.keys(CSS_VARS.color.brand)).toHaveLength(5)
    expect(Object.keys(CSS_VARS.color.verdict)).toHaveLength(6)
  })

  it('space 1..12、elevation 1..4、radius、zIndex 齐全', () => {
    expect(SPACE_STEPS).toHaveLength(12)
    expect(ELEVATION_STEPS).toHaveLength(4)
    expect(RADIUS_STEPS).toHaveLength(5)
    expect(Z_INDEX_STEPS).toHaveLength(7)
    for (const step of SPACE_STEPS) {
      expect(CSS_VARS.space[step]).toBe(`--oj-space-${step}`)
    }
    for (const step of ELEVATION_STEPS) {
      expect(CSS_VARS.elevation[step]).toBe(`--oj-elevation-${step}`)
    }
    for (const key of Z_INDEX_STEPS) {
      expect(CSS_VARS.zIndex[key]).toBeTruthy()
    }
  })

  it('font / layout / focus / motion 令牌齐全', () => {
    expect(Object.keys(CSS_VARS.font.size)).toHaveLength(7)
    expect(Object.keys(CSS_VARS.font.line)).toHaveLength(3)
    expect(Object.keys(CSS_VARS.layout)).toHaveLength(4)
    expect(Object.keys(CSS_VARS.focus)).toHaveLength(2)
    for (const key of MOTION_DURATION_KEYS) {
      expect(CSS_VARS.motion.duration[key]).toBeTruthy()
    }
    for (const key of MOTION_EASING_KEYS) {
      expect(CSS_VARS.motion.easing[key]).toBeTruthy()
    }
    for (const key of MOTION_DISTANCE_KEYS) {
      expect(CSS_VARS.motion.distance[key]).toBeTruthy()
    }
  })

  it('tone 只有五个语义名', () => {
    expect(VERDICT_TONES).toEqual(['neutral', 'info', 'success', 'warning', 'danger'])
  })

  it('flattenCssVars 对非对象输入安全', () => {
    expect(flattenCssVars('--oj-x')).toEqual(['--oj-x'])
    expect(flattenCssVars(null)).toEqual([])
    expect(flattenCssVars(42)).toEqual([])
    expect(flattenCssVars({ a: '--oj-a', b: { c: '--oj-c' } })).toEqual(['--oj-a', '--oj-c'])
  })
})
