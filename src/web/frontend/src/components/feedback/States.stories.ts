import type { Meta, StoryObj } from '@storybook/vue3'
import Skeleton from './Skeleton.vue'
import Empty from './Empty.vue'
import ErrorState from './ErrorState.vue'
import Button from '../ui/Button.vue'

const meta: Meta = {
  title: 'Feedback/States',
  tags: ['autodocs'],
}
export default meta

type Story = StoryObj

export const SkeletonStory: Story = {
  name: 'Skeleton',
  render: () => ({
    components: { Skeleton },
    template: '<Skeleton :lines="4" label="题目列表加载中" />',
  }),
}

export const EmptyStory: Story = {
  name: 'Empty',
  render: () => ({
    components: { Empty, Button },
    template: `
      <Empty title="暂无匹配的题目" description="试试清除筛选条件，或浏览完整题库。">
        <template #actions><Button>清除筛选</Button></template>
      </Empty>`,
  }),
}

export const ErrorStateStory: Story = {
  name: 'ErrorState',
  render: () => ({
    components: { ErrorState },
    template:
      '<ErrorState title="加载失败" description="接口暂时不可用，请稍后重试。" retry-label="重新加载" />',
  }),
}
