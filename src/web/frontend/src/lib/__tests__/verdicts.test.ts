import { describe, expect, it } from 'vitest'
import {
  UNKNOWN_VERDICT,
  VERDICT_CODES,
  VERDICT_LEGEND,
  VERDICTS,
  getVerdict,
  isTerminalVerdict,
  verdictTone,
} from '../verdicts'
import { VERDICT_TONES } from '../tokens'

describe('B2 判题结果映射', () => {
  it('覆盖 0–17 全部结果码，且每项都有文案 / 图标 / tone / 颜色令牌名', () => {
    expect(VERDICT_CODES).toEqual(Array.from({ length: 18 }, (_, index) => index))
    expect(
      Object.keys(VERDICTS)
        .map(Number)
        .sort((a, b) => a - b),
    ).toEqual(VERDICT_CODES)
    expect(Object.isFrozen(VERDICTS)).toBe(true)

    for (const code of VERDICT_CODES) {
      const verdict = getVerdict(code)
      expect(verdict.code).toBe(code)
      expect(verdict.label.length).toBeGreaterThan(0)
      expect(verdict.labelEn.length).toBeGreaterThan(0)
      expect(verdict.icon.length).toBeGreaterThan(0)
      expect(VERDICT_TONES).toContain(verdict.tone)
      expect(verdict.colorVar.startsWith('--oj-')).toBe(true)
      expect(verdict.colorVar).not.toMatch(/#[0-9a-f]{3,8}/i)
    }
  })

  it('关键结果码的缩写 / 文案 / tone 与 06 文档一致', () => {
    expect(getVerdict(4)).toMatchObject({ key: 'AC', label: '正确', tone: 'success' })
    expect(getVerdict(6)).toMatchObject({ key: 'WA', label: '答案错误', tone: 'danger' })
    expect(getVerdict(5)).toMatchObject({ key: 'PE', tone: 'danger' })
    expect(getVerdict(7)).toMatchObject({ key: 'TLE', tone: 'warning' })
    expect(getVerdict(8)).toMatchObject({ key: 'MLE', tone: 'warning' })
    expect(getVerdict(9)).toMatchObject({ key: 'OLE', tone: 'warning' })
    expect(getVerdict(10)).toMatchObject({ key: 'RE', tone: 'warning' })
    expect(getVerdict(11)).toMatchObject({ key: 'CE', tone: 'warning' })
    expect(getVerdict(0)).toMatchObject({ key: 'PD', tone: 'neutral' })
    expect(getVerdict(2)).toMatchObject({ key: 'CI', tone: 'info' })
    expect(getVerdict(16)).toMatchObject({ key: 'RP', tone: 'neutral' })
    expect(getVerdict(17)).toMatchObject({ key: 'RJ', tone: 'info' })
  })

  it('终态判定：AC/错误/资源类为终态，等待/进行中/中间态不是', () => {
    for (const code of [4, 5, 6, 7, 8, 9, 10, 11]) {
      expect(isTerminalVerdict(code)).toBe(true)
    }
    for (const code of [0, 1, 2, 3, 12, 13, 14, 15, 16, 17]) {
      expect(isTerminalVerdict(code)).toBe(false)
    }
  })

  it('未知 / 非整数 / 越界结果码安全兜底', () => {
    expect(getVerdict(999)).toEqual(UNKNOWN_VERDICT)
    expect(getVerdict(-1)).toEqual(UNKNOWN_VERDICT)
    expect(getVerdict(Number.NaN)).toEqual(UNKNOWN_VERDICT)
    expect(verdictTone(4)).toBe('success')
    expect(verdictTone(999)).toBe('neutral')
    expect(isTerminalVerdict(999)).toBe(false)
  })

  it('图例覆盖全部 tone，且每项都有文字与图标', () => {
    expect(VERDICT_LEGEND).toHaveLength(VERDICT_TONES.length)
    for (const item of VERDICT_LEGEND) {
      expect(VERDICT_TONES).toContain(item.tone)
      expect(item.label.length).toBeGreaterThan(0)
      expect(item.icon.length).toBeGreaterThan(0)
      expect(item.description.length).toBeGreaterThan(0)
      expect(item.colorVar.startsWith('--oj-')).toBe(true)
    }
  })
})
