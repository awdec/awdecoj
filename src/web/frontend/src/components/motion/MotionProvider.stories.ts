import type { Meta, StoryObj } from '@storybook/vue3'
import MotionProvider from './MotionProvider.vue'

const meta: Meta = {
  title: 'Motion/MotionProvider',
  tags: ['autodocs'],
}
export default meta

type Story = StoryObj

export const ReducedMotionStory: Story = {
  name: 'MotionProvider',
  render: () => ({
    components: { MotionProvider },
    template: `
      <MotionProvider preference="reduce">
        <div class="oj-ds-stack">
          <p class="oj-ds-subtitle">
            站内偏好选择「减少动态效果」后，根元素获得 data-oj-reduced-motion=true，
            入场位移、脉冲与自动轮播全部禁用，但状态与文本反馈完整保留。
          </p>
          <span data-oj-reveal data-oj-revealed="true">这块内容在降级态下立即可见、无位移。</span>
          <span data-oj-pulse>这块内容在降级态下不脉冲。</span>
        </div>
      </MotionProvider>`,
  }),
}
