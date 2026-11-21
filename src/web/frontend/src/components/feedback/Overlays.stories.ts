import type { Meta, StoryObj } from '@storybook/vue3'
import Dialog from './Dialog.vue'
import Drawer from './Drawer.vue'
import Toast from './Toast.vue'
import LiveRegion from './LiveRegion.vue'
import Button from '../ui/Button.vue'

const meta: Meta = {
  title: 'Feedback/Overlays',
  tags: ['autodocs'],
}
export default meta

type Story = StoryObj

export const DialogStory: Story = {
  name: 'Dialog',
  render: () => ({
    components: { Dialog, Button },
    data: () => ({ open: false }),
    template: `
      <div>
        <Button variant="primary" @click="open = true">打开对话框</Button>
        <Dialog v-model:open="open" title="确认提交">
          确认后代码将进入判题队列。按 Esc 或点击遮罩可关闭，焦点会归还到触发按钮。
          <template #footer>
            <Button @click="open = false">取消</Button>
            <Button variant="primary" @click="open = false">确认提交</Button>
          </template>
        </Dialog>
      </div>`,
  }),
}

export const DrawerStory: Story = {
  name: 'Drawer',
  render: () => ({
    components: { Drawer, Button },
    data: () => ({ open: false }),
    template: `
      <div>
        <Button @click="open = true">打开筛选抽屉</Button>
        <Drawer v-model:open="open" title="题目筛选">
          抽屉与对话框共用焦点陷阱：Tab 循环、Esc 关闭、关闭后焦点归还。
        </Drawer>
      </div>`,
  }),
}

export const ToastStory: Story = {
  name: 'Toast',
  render: () => ({
    components: { Toast },
    template: `
      <div class="oj-ds-row">
        <Toast tone="success" message="提交成功，正在等待判题" :closable="false" />
        <Toast tone="danger" message="编译错误，请查看 CE 详情" :closable="false" />
      </div>`,
  }),
}

export const LiveRegionStory: Story = {
  name: 'LiveRegion',
  render: () => ({
    components: { LiveRegion },
    template: '<LiveRegion message="判题已完成：正确" politeness="polite" />',
  }),
}
