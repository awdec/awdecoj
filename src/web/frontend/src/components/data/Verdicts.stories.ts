import type { Meta, StoryObj } from '@storybook/vue3'
import JudgeVerdictBadge from './JudgeVerdictBadge.vue'
import ProblemStatusIcon from './ProblemStatusIcon.vue'
import SubmissionMetrics from './SubmissionMetrics.vue'
import ContestCountdown from './ContestCountdown.vue'
import PenaltyText from './PenaltyText.vue'
import { VERDICT_CODES } from '../../lib/verdicts'

const meta: Meta = {
  title: 'Verdict/Judge Semantics',
  tags: ['autodocs'],
}
export default meta

type Story = StoryObj

export const AllVerdictsStory: Story = {
  name: 'JudgeVerdictBadge',
  render: () => ({
    components: { JudgeVerdictBadge },
    setup: () => ({ codes: VERDICT_CODES }),
    template: `
      <div>
        <h2 class="oj-ds-title">结果码 0–17 · 文字 + 图标 + 颜色（颜色仅辅助）</h2>
        <div class="oj-ds-row">
          <span v-for="code in codes" :key="code" class="oj-ds-stack">
            <small class="oj-ds-note">code {{ code }}</small>
            <JudgeVerdictBadge :code="code" />
          </span>
        </div>
      </div>`,
  }),
}

export const ProblemStatusStory: Story = {
  name: 'ProblemStatusIcon',
  render: () => ({
    components: { ProblemStatusIcon },
    template: `
      <div class="oj-ds-row">
        <ProblemStatusIcon status="accepted" />
        <ProblemStatusIcon status="attempted" />
        <ProblemStatusIcon status="none" />
      </div>`,
  }),
}

export const MetricsStory: Story = {
  name: 'SubmissionMetrics',
  render: () => ({
    components: { SubmissionMetrics },
    template: `
      <div class="oj-ds-stack">
        <SubmissionMetrics :time-ms="16" :memory-kb="2048" :score="100" />
        <SubmissionMetrics />
      </div>`,
  }),
}

export const CountdownStory: Story = {
  name: 'ContestCountdown',
  render: () => ({
    components: { ContestCountdown },
    setup: () => ({ end: Date.now() + 2 * 60 * 60 * 1000 + 37 * 1000 }),
    template: '<ContestCountdown :end-time="end" label="距比赛结束" />',
  }),
}

export const PenaltyStory: Story = {
  name: 'PenaltyText',
  render: () => ({
    components: { PenaltyText },
    template: '<PenaltyText :penalty="43" :attempts="3" />',
  }),
}
