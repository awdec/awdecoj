import '../styles/tokens.css'
import { createEntryMarker } from './bootstrap'

// B1 占位入口：仅导出标记，不挂载组件、不触碰现有 DOM。
export const problemsetEntry = createEntryMarker('problemset')
