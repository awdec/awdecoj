import '../styles/tokens.css'
import '../features/home/home.css'
import { createApp } from 'vue'
import HomeIslands from '../features/home/HomeIslands.vue'
import { createEntryMarker, FRONTEND_V2_VERSION } from './bootstrap'
import { installTelemetry } from './telemetry'

export const homeEntry = createEntryMarker('home')

/** G2：遥测只在 v2 入口加载时安装；开关全关时首页不加载本模块，线上零变化保持不变。 */
const telemetry = installTelemetry({
  page: 'home',
  version: FRONTEND_V2_VERSION,
  endpoint: '/api/v1/telemetry.php',
})

/**
 * W1 / B3：仅在服务端注入的挂载点存在且页面为 home 时挂载交互岛屿。
 * 首屏 HTML 由 theme/index_v2.php 输出；挂载失败一律静默降级并上报 mount_error，
 * 不抛未处理异常、不留空白页、无 JavaScript 时内容仍可读（D4 / 08 §2）。
 */
function mountHomeIslands(): void {
  const root = document.getElementById('frontend-v2-root')
  if (root === null || root.dataset.page !== 'home') {
    return
  }
  try {
    createApp(HomeIslands).mount(root)
  } catch (error) {
    telemetry.reportMountError(error instanceof Error ? error.message : 'mount failed')
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountHomeIslands, { once: true })
} else {
  mountHomeIslands()
}

window.addEventListener('pagehide', () => telemetry.dispose(), { once: true })
