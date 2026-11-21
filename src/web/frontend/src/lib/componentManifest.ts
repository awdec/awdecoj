/**
 * W1 / L10 · B2 组件清单（单一事实源）。
 *
 * 分批计划 §5 B2 关键任务 2/3 列出的 20 个组件 + MotionProvider + SiteShell，
 * 供组件文档、Storybook 目录、组件测试与门禁脚本共同消费，避免清单与实现漂移。
 */
export type ComponentGroup = 'ui' | 'feedback' | 'data' | 'motion' | 'layout'

export interface ComponentSpec {
  readonly name: string
  readonly group: ComponentGroup
  readonly file: string
  readonly summary: string
  readonly a11y: string
}

export const COMPONENT_MANIFEST: readonly ComponentSpec[] = Object.freeze([
  {
    name: 'Button',
    group: 'ui',
    file: 'ui/Button.vue',
    summary: '主/次/幽灵/危险四种变体与三档尺寸',
    a11y: '原生 button、禁用态、loading 用 aria-busy',
  },
  {
    name: 'IconButton',
    group: 'ui',
    file: 'ui/IconButton.vue',
    summary: '纯图标按钮',
    a11y: 'aria-label 必填、aria-pressed 支持切换态',
  },
  {
    name: 'Field',
    group: 'ui',
    file: 'ui/Field.vue',
    summary: '标签 + 输入 + 提示 + 错误',
    a11y: 'label for、aria-describedby、aria-invalid、role=alert',
  },
  {
    name: 'Select',
    group: 'ui',
    file: 'ui/Select.vue',
    summary: '选项列表下拉',
    a11y: 'label for、原生 select、禁用选项',
  },
  {
    name: 'Dialog',
    group: 'feedback',
    file: 'feedback/Dialog.vue',
    summary: '模态对话框',
    a11y: 'role=dialog、aria-modal、焦点陷阱、Esc、焦点归还',
  },
  {
    name: 'Drawer',
    group: 'feedback',
    file: 'feedback/Drawer.vue',
    summary: '右侧抽屉',
    a11y: 'role=dialog、aria-modal、焦点陷阱、Esc、焦点归还',
  },
  {
    name: 'Tabs',
    group: 'ui',
    file: 'ui/Tabs.vue',
    summary: '标签页与面板',
    a11y: 'role=tablist/tab/tabpanel、方向键、Home/End、roving tabindex',
  },
  {
    name: 'Tooltip',
    group: 'ui',
    file: 'ui/Tooltip.vue',
    summary: '悬浮/聚焦说明',
    a11y: 'aria-describedby、焦点可触发、非仅 hover',
  },
  {
    name: 'Toast',
    group: 'feedback',
    file: 'feedback/Toast.vue',
    summary: '短时反馈，可关闭',
    a11y: 'role=status、关闭按钮有可读名称、不自动抢焦点',
  },
  {
    name: 'LiveRegion',
    group: 'feedback',
    file: 'feedback/LiveRegion.vue',
    summary: '屏幕阅读器播报',
    a11y: 'aria-live 可配 polite/assertive、视觉等价文本',
  },
  {
    name: 'Skeleton',
    group: 'feedback',
    file: 'feedback/Skeleton.vue',
    summary: '加载占位结构',
    a11y: 'aria-busy、aria-hidden 装饰块、等价加载文案',
  },
  {
    name: 'Empty',
    group: 'feedback',
    file: 'feedback/Empty.vue',
    summary: '空状态与操作入口',
    a11y: '标题语义、操作为真实可聚焦控件',
  },
  {
    name: 'ErrorState',
    group: 'feedback',
    file: 'feedback/ErrorState.vue',
    summary: '错误态与重试',
    a11y: 'role=alert、错误文案可读、重试按钮可聚焦',
  },
  {
    name: 'Pagination',
    group: 'ui',
    file: 'ui/Pagination.vue',
    summary: '分页导航',
    a11y: 'nav + aria-label、aria-current=page、省略号不可聚焦',
  },
  {
    name: 'DataTable',
    group: 'ui',
    file: 'ui/DataTable.vue',
    summary: '语义表格 + 移动端横向滚动',
    a11y: 'caption、th scope、无布局表格',
  },
  {
    name: 'JudgeVerdictBadge',
    group: 'data',
    file: 'data/JudgeVerdictBadge.vue',
    summary: '结果码 0–17 语义徽章',
    a11y: '文字 + 图标 + 颜色三重表达、不靠颜色',
  },
  {
    name: 'ProblemStatusIcon',
    group: 'data',
    file: 'data/ProblemStatusIcon.vue',
    summary: '题目 AC/尝试/未做状态',
    a11y: '图标 + 文字标签，非仅颜色/形状',
  },
  {
    name: 'SubmissionMetrics',
    group: 'data',
    file: 'data/SubmissionMetrics.vue',
    summary: '时间/内存/分数指标',
    a11y: '等宽 tabular-nums 避免 CLS、文本标签',
  },
  {
    name: 'ContestCountdown',
    group: 'data',
    file: 'data/ContestCountdown.vue',
    summary: '比赛倒计时',
    a11y: '等宽数字、不逐秒 aria-live 播报、终态有文本',
  },
  {
    name: 'PenaltyText',
    group: 'data',
    file: 'data/PenaltyText.vue',
    summary: 'ACM 罚时文本',
    a11y: '罚时与尝试次数均为文本，可复制',
  },
  {
    name: 'MotionProvider',
    group: 'motion',
    file: 'motion/MotionProvider.vue',
    summary: '动效降级上下文与站内偏好',
    a11y: '降级时保留瞬时状态切换与 aria-live 播报',
  },
  {
    name: 'SiteShell',
    group: 'layout',
    file: 'layouts/SiteShell.vue',
    summary: '公共壳布局（跳转链接 + 头/主/脚）',
    a11y: 'skip link、main 唯一、landmark 完整',
  },
])

export const COMPONENT_GROUPS: readonly ComponentGroup[] = Object.freeze([
  'ui',
  'feedback',
  'data',
  'motion',
  'layout',
])

export function componentsOf(group: ComponentGroup): readonly ComponentSpec[] {
  return COMPONENT_MANIFEST.filter((spec) => spec.group === group)
}
