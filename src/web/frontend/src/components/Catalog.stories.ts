import type { Meta, StoryObj } from '@storybook/vue3'
import {
  Button,
  IconButton,
  Field,
  Select,
  Tabs,
  Tooltip,
  Pagination,
  DataTable,
  Toast,
  LiveRegion,
  Skeleton,
  Empty,
  ErrorState,
  JudgeVerdictBadge,
  ProblemStatusIcon,
  SubmissionMetrics,
  ContestCountdown,
  PenaltyText,
  COMPONENT_MANIFEST,
} from './index'
import { VERDICT_CODES } from '../lib/verdicts'

const meta: Meta = {
  title: 'Design System/Catalog',
  tags: ['autodocs'],
}
export default meta

type Story = StoryObj

/** 一次渲染组件清单中的多数组件，作为浅/深 × 桌面/移动 × 减少动效的视觉基线总览。 */
export const CatalogStory: Story = {
  name: 'Catalog',
  render: () => ({
    components: {
      Button,
      IconButton,
      Field,
      Select,
      Tabs,
      Tooltip,
      Pagination,
      DataTable,
      Toast,
      LiveRegion,
      Skeleton,
      Empty,
      ErrorState,
      JudgeVerdictBadge,
      ProblemStatusIcon,
      SubmissionMetrics,
      ContestCountdown,
      PenaltyText,
    },
    setup: () => ({
      codes: VERDICT_CODES,
      count: COMPONENT_MANIFEST.length,
      end: Date.now() + 2 * 60 * 60 * 1000 + 37 * 1000,
      options: [
        { value: 'c', label: 'C' },
        { value: 'cpp', label: 'C++' },
      ],
      tabs: [
        { id: 'a', label: '题面' },
        { id: 'b', label: '提交' },
      ],
      columns: [
        { key: 'id', label: '题号' },
        { key: 'title', label: '标题' },
        { key: 'ac', label: '通过率' },
      ],
      rows: [
        { id: 1000, title: 'A + B Problem', ac: '82%' },
        { id: 1001, title: '排序', ac: '47%' },
      ],
    }),
    template: `
      <div class="oj-ds-stack">
        <section class="oj-ds-section">
          <h2 class="oj-ds-title">B2 组件目录（共 {{ count }} 个）</h2>
          <p class="oj-ds-subtitle">只消费语义令牌；判题语义同时提供文字与图标；全部位于 .oj-v2 作用域。</p>
        </section>

        <section class="oj-ds-section">
          <h3 class="oj-ds-title">基础与表单</h3>
          <div class="oj-ds-row">
            <Button variant="primary">主操作</Button>
            <Button>次操作</Button>
            <Button variant="ghost">幽灵</Button>
            <Button variant="danger">危险</Button>
            <Button disabled>禁用</Button>
            <IconButton label="上一页">‹</IconButton>
            <Tooltip label="编译选项" text="优化级别由服务端决定" />
          </div>
          <div class="oj-ds-row">
            <Field label="题号" hint="输入整数" placeholder="1000" />
            <Select label="语言" :options="options" hint="选择提交语言" />
          </div>
        </section>

        <section class="oj-ds-section">
          <h3 class="oj-ds-title">导航与数据</h3>
          <Tabs :tabs="tabs">
            <template #panel-a>题面内容</template>
            <template #panel-b>提交内容</template>
          </Tabs>
          <Pagination :page-count="12" :model-value="5" />
          <DataTable caption="题目列表（示例）" :columns="columns" :rows="rows" />
        </section>

        <section class="oj-ds-section">
          <h3 class="oj-ds-title">反馈与状态</h3>
          <div class="oj-ds-row">
            <Toast tone="success" message="提交成功" :closable="false" />
            <LiveRegion message="判题已完成：正确" />
            <Skeleton :lines="3" label="加载中" />
          </div>
          <div class="oj-ds-row">
            <Empty title="暂无匹配题目" description="请清除筛选条件" />
            <ErrorState title="加载失败" description="接口暂时不可用" />
          </div>
        </section>

        <section class="oj-ds-section">
          <h3 class="oj-ds-title">判题语义（结果码 0–17）</h3>
          <div class="oj-ds-row">
            <span v-for="code in codes" :key="code"><JudgeVerdictBadge :code="code" /></span>
          </div>
          <div class="oj-ds-row">
            <ProblemStatusIcon status="accepted" />
            <ProblemStatusIcon status="attempted" />
            <ProblemStatusIcon status="none" />
            <SubmissionMetrics :time-ms="16" :memory-kb="2048" :score="100" />
            <ContestCountdown :end-time="end" label="距结束" />
            <PenaltyText :penalty="43" :attempts="3" />
          </div>
        </section>
      </div>`,
  }),
}
