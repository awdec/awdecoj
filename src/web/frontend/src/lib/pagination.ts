/**
 * W1 / B2 分页计算纯函数，供 OjPagination 与后续列表页复用。
 * 不在前端假造全局排序：只按服务端给的 page / pageSize / totalItems 计算展示信息。
 */

export interface PaginationInput {
  page: number
  pageSize: number
  totalItems: number
}

export interface PaginationState {
  page: number
  pageSize: number
  totalItems: number
  pageCount: number
  /** 本页第一条的序号（从 1 开始），空数据为 0。 */
  from: number
  /** 本页最后一条的序号，空数据为 0。 */
  to: number
  hasPrev: boolean
  hasNext: boolean
  /** 传给服务端的 offset。 */
  offset: number
}

/** 页码夹取：非有限数、越界一律收敛到合法页（空数据至少 1 页）。 */
export function clampPage(page: number, pageCount: number): number {
  const count = Number.isFinite(pageCount) ? Math.max(1, Math.floor(pageCount)) : 1
  if (!Number.isFinite(page)) {
    return 1
  }
  return Math.min(count, Math.max(1, Math.floor(page)))
}

export function pageOffset(page: number, pageSize: number, pageCount: number): number {
  const size = Math.max(1, Math.floor(Number.isFinite(pageSize) ? pageSize : 1))
  return (clampPage(page, pageCount) - 1) * size
}

/** 统一计算分页展示状态，空数据不返回 0 页（用 1 页 + 空态提示）。 */
export function resolvePagination(input: PaginationInput): PaginationState {
  const pageSize = Math.max(1, Math.floor(Number.isFinite(input.pageSize) ? input.pageSize : 1))
  const totalItems = Math.max(
    0,
    Math.floor(Number.isFinite(input.totalItems) ? input.totalItems : 0),
  )
  const pageCount = Math.max(1, Math.ceil(totalItems / pageSize))
  const page = clampPage(input.page, pageCount)
  const offset = (page - 1) * pageSize
  const from = totalItems === 0 ? 0 : offset + 1
  const to = Math.min(offset + pageSize, totalItems)
  return {
    page,
    pageSize,
    totalItems,
    pageCount,
    from,
    to,
    hasPrev: page > 1,
    hasNext: page < pageCount,
    offset,
  }
}

export type PageItem = number | 'ellipsis'

/**
 * 生成带省略号的页码列表：始终含首尾页与当前页附近 span 页。
 * 不产生连续省略号，便于 OjPagination 直接渲染。
 */
export function buildPageItems(current: number, pageCount: number, span = 1): PageItem[] {
  const count = Math.max(1, Math.floor(Number.isFinite(pageCount) ? pageCount : 1))
  const active = clampPage(current, count)
  const radius = Math.max(0, Math.floor(Number.isFinite(span) ? span : 1))
  const pages = new Set<number>([1, count])
  for (let value = active - radius; value <= active + radius; value += 1) {
    if (value >= 1 && value <= count) {
      pages.add(value)
    }
  }
  const sorted = [...pages].sort((a, b) => a - b)
  const items: PageItem[] = []
  let previous = 0
  for (const value of sorted) {
    if (value - previous > 1) {
      items.push('ellipsis')
    }
    items.push(value)
    previous = value
  }
  return items
}
