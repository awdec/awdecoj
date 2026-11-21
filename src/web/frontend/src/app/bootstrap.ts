/**
 * W0 / B1 共享引导模块。
 *
 * 本批只提供入口元信息与开关命名，不渲染组件、不注册全局事件、不修改 DOM。
 * 真实页面组件自 B2/B3 起按批次接入，且必须限定在 .oj-v2 作用域内。
 */

export const FRONTEND_V2_VERSION = 'b1'

/** 页面级开关名，与 AGENTS.md / 09 决策记录 D3 的 frontend_v2.<page> 一致。 */
export function entryName(page: string): string {
  return `frontend_v2.${page}`
}

export interface EntryMarker {
  page: string
  version: string
}

/** 纯函数：不产生任何副作用，便于 B1 门禁单测与后续批次复用。 */
export function createEntryMarker(page: string): EntryMarker {
  return { page, version: FRONTEND_V2_VERSION }
}
