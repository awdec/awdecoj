/**
 * W1 / B3 · 首页岛屿纯函数测试（不依赖浏览器 DOM）
 *
 * 覆盖：倒计时格式化与终态、轮播下标循环、减少动态效果双重开关判定。
 */

import { describe, expect, it } from 'vitest'
import { formatRemaining, nextCarouselIndex } from '../enhance'
import {
  prefersReducedMotion,
  sitePrefersReducedMotion,
  systemPrefersReducedMotion,
} from '../reducedMotion'

describe('倒计时文本', () => {
  it('格式化为 HH:MM:SS 且等宽补零', () => {
    expect(formatRemaining(0)).toBe('已结束')
    expect(formatRemaining(-1000)).toBe('已结束')
    expect(formatRemaining(Number.NaN)).toBe('已结束')
    expect(formatRemaining(59_000)).toBe('00:00:59')
    expect(formatRemaining(3_661_000)).toBe('01:01:01')
    expect(formatRemaining(36_000_000)).toBe('10:00:00')
  })
})

describe('轮播下标', () => {
  it('循环前进与后退，负数 delta 不越界', () => {
    expect(nextCarouselIndex(0, 3, 1)).toBe(1)
    expect(nextCarouselIndex(2, 3, 1)).toBe(0)
    expect(nextCarouselIndex(0, 3, -1)).toBe(2)
    expect(nextCarouselIndex(2, 3, -1)).toBe(1)
  })

  it('单张或空列表安全降级', () => {
    expect(nextCarouselIndex(0, 1, 1)).toBe(0)
    expect(nextCarouselIndex(5, 0, 1)).toBe(0)
  })
})

describe('减少动态效果判定', () => {
  it('无 window / document 的环境安全返回 false', () => {
    expect(systemPrefersReducedMotion()).toBe(false)
    expect(sitePrefersReducedMotion()).toBe(false)
    expect(prefersReducedMotion()).toBe(false)
  })
})
