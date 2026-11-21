import type { Meta, StoryObj } from '@storybook/vue3'
import SiteShell from './SiteShell.vue'
import Button from '../components/ui/Button.vue'

const meta: Meta = {
  title: 'Layout/SiteShell',
  tags: ['autodocs'],
}
export default meta

type Story = StoryObj

export const ShellStory: Story = {
  name: 'SiteShell',
  render: () => ({
    components: { SiteShell, Button },
    template: `
      <SiteShell site-name="HUSTOJ-lite · 设计系统" footer-text="W1 / L10 · B2 组件库">
        <h2 class="oj-ds-title">主要内容区</h2>
        <p class="oj-ds-subtitle">跳转链接在键盘聚焦时可见；main 为唯一主 landmark。</p>
        <Button variant="primary">示例操作</Button>
      </SiteShell>`,
  }),
}
