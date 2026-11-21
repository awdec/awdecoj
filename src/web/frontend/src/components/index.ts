/** W1 / L10 · B2 设计系统包统一出口。后续页面批次按需引入，不自动挂载到线上。 */
export { default as Button } from './ui/Button.vue'
export { default as IconButton } from './ui/IconButton.vue'
export { default as Field } from './ui/Field.vue'
export { default as Select } from './ui/Select.vue'
export { default as Tabs } from './ui/Tabs.vue'
export { default as Tooltip } from './ui/Tooltip.vue'
export { default as Pagination } from './ui/Pagination.vue'
export { default as DataTable } from './ui/DataTable.vue'

export { default as Dialog } from './feedback/Dialog.vue'
export { default as Drawer } from './feedback/Drawer.vue'
export { default as Toast } from './feedback/Toast.vue'
export { default as LiveRegion } from './feedback/LiveRegion.vue'
export { default as Skeleton } from './feedback/Skeleton.vue'
export { default as Empty } from './feedback/Empty.vue'
export { default as ErrorState } from './feedback/ErrorState.vue'

export { default as JudgeVerdictBadge } from './data/JudgeVerdictBadge.vue'
export { default as ProblemStatusIcon } from './data/ProblemStatusIcon.vue'
export { default as SubmissionMetrics } from './data/SubmissionMetrics.vue'
export { default as ContestCountdown } from './data/ContestCountdown.vue'
export { default as PenaltyText } from './data/PenaltyText.vue'

export { default as MotionProvider } from './motion/MotionProvider.vue'
export { MOTION_CONTEXT, useMotion, computeReducedMotion } from './motion/context'
export { default as SiteShell } from '../layouts/SiteShell.vue'

export { COMPONENT_MANIFEST, COMPONENT_GROUPS, componentsOf } from '../lib/componentManifest'
