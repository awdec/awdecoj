import { describe, expect, it } from 'vitest'
import { formatCountdown, pad2, splitDuration, toTimestamp } from '../countdown'

describe('B2 倒计时格式化', () => {
  it('pad2 补零且不截断大数', () => {
    expect(pad2(0)).toBe('00')
    expect(pad2(7)).toBe('07')
    expect(pad2(123)).toBe('123')
    expect(pad2(-3)).toBe('00')
  })

  it('splitDuration 拆分天 / 时 / 分 / 秒', () => {
    const ms = (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000
    expect(splitDuration(ms)).toEqual({
      days: 2,
      hours: 3,
      minutes: 4,
      seconds: 5,
      expired: false,
    })
    expect(splitDuration(0).expired).toBe(true)
    expect(splitDuration(-1000).expired).toBe(true)
    expect(splitDuration(Number.NaN).days).toBe(0)
  })

  it('formatCountdown 输出定长等宽字符串', () => {
    expect(formatCountdown(0)).toBe('00:00:00:00')
    expect(formatCountdown(65_000)).toBe('00:00:01:05')
    expect(formatCountdown((2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000)).toBe('02:03:04:05')
  })

  it('toTimestamp 归一多种输入，非法输入返回 0', () => {
    expect(toTimestamp(1000)).toBe(1000)
    expect(toTimestamp(new Date(2000))).toBe(2000)
    expect(toTimestamp('2026-01-01T00:00:00Z')).toBe(Date.parse('2026-01-01T00:00:00Z'))
    expect(toTimestamp('not-a-date')).toBe(0)
    expect(toTimestamp(Number.NaN)).toBe(0)
  })
})
