import { describe, expect, it } from 'vitest'
import { buildPageItems, clampPage, pageOffset, resolvePagination } from '../pagination'

describe('B2 分页计算', () => {
  it('clampPage 收敛非有限数与越界页码', () => {
    expect(clampPage(3, 10)).toBe(3)
    expect(clampPage(0, 10)).toBe(1)
    expect(clampPage(99, 10)).toBe(10)
    expect(clampPage(-5, 10)).toBe(1)
    expect(clampPage(2.9, 10)).toBe(2)
    expect(clampPage(Number.NaN, 10)).toBe(1)
    expect(clampPage(1, 0)).toBe(1)
  })

  it('正常分页状态：序号 / 前后页 / offset', () => {
    expect(resolvePagination({ page: 2, pageSize: 20, totalItems: 95 })).toEqual({
      page: 2,
      pageSize: 20,
      totalItems: 95,
      pageCount: 5,
      from: 21,
      to: 40,
      hasPrev: true,
      hasNext: true,
      offset: 20,
    })
    const last = resolvePagination({ page: 5, pageSize: 20, totalItems: 95 })
    expect(last.to).toBe(95)
    expect(last.hasNext).toBe(false)
  })

  it('空数据返回 1 页与零序号，不返回 0 页', () => {
    const state = resolvePagination({ page: 3, pageSize: 20, totalItems: 0 })
    expect(state.pageCount).toBe(1)
    expect(state.page).toBe(1)
    expect(state.from).toBe(0)
    expect(state.to).toBe(0)
    expect(state.hasPrev).toBe(false)
    expect(state.hasNext).toBe(false)
  })

  it('非法 pageSize / totalItems 归一', () => {
    const state = resolvePagination({ page: 1, pageSize: 0, totalItems: -10 })
    expect(state.pageSize).toBe(1)
    expect(state.totalItems).toBe(0)
    expect(state.pageCount).toBe(1)
  })

  it('页码越界时夹取到最后一页', () => {
    const state = resolvePagination({ page: 999, pageSize: 10, totalItems: 25 })
    expect(state.page).toBe(3)
    expect(state.from).toBe(21)
    expect(state.to).toBe(25)
    expect(pageOffset(999, 10, 3)).toBe(20)
  })

  it('buildPageItems 生成带省略号的页码且无连续省略号', () => {
    expect(buildPageItems(1, 3)).toEqual([1, 2, 3])
    expect(buildPageItems(1, 1)).toEqual([1])
    expect(buildPageItems(10, 20, 1)).toEqual([1, 'ellipsis', 9, 10, 11, 'ellipsis', 20])
    expect(buildPageItems(1, 20, 1)).toEqual([1, 2, 'ellipsis', 20])
    const items = buildPageItems(10, 20, 1)
    for (let index = 1; index < items.length; index += 1) {
      expect(items[index] === 'ellipsis' && items[index - 1] === 'ellipsis').toBe(false)
    }
  })
})
