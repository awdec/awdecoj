import type { Preview } from '@storybook/vue3'

import '../src/styles/tokens.css'
import '../src/styles/base.css'
import '../src/styles/motion.css'
import '../src/styles/components.css'

/**
 * 所有 story 都渲染在 .oj-v2 作用域内，语义令牌、焦点环与减少动态效果规则才会生效。
 * 浅/深主题由 prefers-color-scheme 驱动（tokens.css），减少动态效果由
 * MotionProvider 写入 data-oj-reduced-motion 或系统偏好驱动（motion.css）。
 */
const preview: Preview = {
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true },
    a11y: {
      config: {
        rules: [{ id: 'color-contrast', enabled: true }],
      },
    },
    options: {
      storySort: {
        order: ['Design System', 'UI', 'Feedback', 'Verdict', 'Motion', 'Layout'],
      },
    },
  },
  decorators: [
    () => ({
      template: '<div class="oj-v2 oj-ds-canvas"><story /></div>',
    }),
  ],
}

export default preview
