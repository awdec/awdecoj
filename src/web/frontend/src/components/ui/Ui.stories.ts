import type { Meta, StoryObj } from '@storybook/vue3'
import Button from './Button.vue'
import IconButton from './IconButton.vue'
import Field from './Field.vue'
import Select from './Select.vue'
import Tabs from './Tabs.vue'
import Tooltip from './Tooltip.vue'
import Pagination from './Pagination.vue'
import DataTable from './DataTable.vue'

const meta: Meta = {
  title: 'UI/Primitives',
  tags: ['autodocs'],
}
export default meta

type Story = StoryObj

export const ButtonStory: Story = {
  name: 'Button',
  render: () => ({
    components: { Button },
    template: `
      <div class="oj-ds-row">
        <Button variant="primary">主操作</Button>
        <Button>次操作</Button>
        <Button variant="ghost">幽灵</Button>
        <Button variant="danger">危险</Button>
        <Button disabled>禁用</Button>
        <Button loading>加载中</Button>
      </div>`,
  }),
}

export const IconButtonStory: Story = {
  name: 'IconButton',
  render: () => ({
    components: { IconButton },
    template: `
      <div class="oj-ds-row">
        <IconButton label="上一页">‹</IconButton>
        <IconButton label="收藏" :pressed="true">★</IconButton>
        <IconButton label="删除" disabled>×</IconButton>
      </div>`,
  }),
}

export const FieldStory: Story = {
  name: 'Field',
  render: () => ({
    components: { Field },
    template: `
      <div class="oj-ds-stack">
        <Field label="题号" hint="输入整数题号" placeholder="1000" />
        <Field label="标题" invalid error="标题不能为空" required />
      </div>`,
  }),
}

export const SelectStory: Story = {
  name: 'Select',
  render: () => ({
    components: { Select },
    template: `
      <Select label="语言" :options="[
        { value: 'c', label: 'C' },
        { value: 'cpp', label: 'C++' },
        { value: 'java', label: 'Java（暂不可用）', disabled: true }
      ]" hint="选择提交语言" />`,
  }),
}

export const TabsStory: Story = {
  name: 'Tabs',
  render: () => ({
    components: { Tabs },
    template: `
      <Tabs :tabs="[
        { id: 'statement', label: '题面' },
        { id: 'submit', label: '提交' },
        { id: 'status', label: '状态', disabled: true }
      ]">
        <template #panel-statement>题面内容：支持键盘方向键切换标签。</template>
        <template #panel-submit>提交区内容。</template>
      </Tabs>`,
  }),
}

export const TooltipStory: Story = {
  name: 'Tooltip',
  render: () => ({
    components: { Tooltip },
    template: '<Tooltip label="编译选项" text="O2 优化与 -static 由服务端决定" />',
  }),
}

export const PaginationStory: Story = {
  name: 'Pagination',
  render: () => ({
    components: { Pagination },
    template: '<Pagination :page-count="12" :model-value="5" />',
  }),
}

export const DataTableStory: Story = {
  name: 'DataTable',
  render: () => ({
    components: { DataTable },
    template: `
      <DataTable
        caption="题目列表（示例）"
        :columns="[{ key: 'id', label: '题号' }, { key: 'title', label: '标题' }, { key: 'ac', label: '通过率' }]"
        :rows="[
          { id: 1000, title: 'A + B Problem', ac: '82%' },
          { id: 1001, title: '排序', ac: '47%' }
        ]" />`,
  }),
}
