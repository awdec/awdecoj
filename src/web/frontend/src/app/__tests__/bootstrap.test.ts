import { describe, expect, it } from 'vitest'
import { createEntryMarker, entryName, FRONTEND_V2_VERSION } from '../bootstrap'

describe('B1 bootstrap', () => {
  it('冻结 B1 版本号', () => {
    expect(FRONTEND_V2_VERSION).toBe('b1')
  })

  it('生成页面级开关名', () => {
    expect(entryName('home')).toBe('frontend_v2.home')
    expect(entryName('problemset')).toBe('frontend_v2.problemset')
  })

  it('入口标记是纯函数，无副作用', () => {
    expect(createEntryMarker('problem')).toEqual({ page: 'problem', version: 'b1' })
  })
})
