/**
 * W1 / B2 判题语义映射，对应 docs/w0-baseline/06-design-tokens.md §2.3 与 B2 验收 AC 4。
 * 结果码 0–17 全部提供「文案 + 图标 + tone」；tone 只用五个语义名，不返回十六进制。
 * 颜色只作辅助（colorVar 是令牌名），必须同时有文字与图标；并提供图例。
 */

import { CSS_VARS, type VerdictTone } from './tokens'

export type VerdictGroup = 'accepted' | 'wrong' | 'resource' | 'pending' | 'running' | 'neutral'

export interface VerdictMeta {
  readonly code: number
  /** 短缩写，如 AC / WA / TLE。 */
  readonly key: string
  /** 中文文案，屏幕阅读器与视觉都可读。 */
  readonly label: string
  /** 英文文案，与 HUSTOJ 结果枚举对齐。 */
  readonly labelEn: string
  /** 非颜色等价表达：图标符号。 */
  readonly icon: string
  /** 语义 tone，只用 neutral / info / success / warning / danger。 */
  readonly tone: VerdictTone
  /** 颜色令牌名（非十六进制），仅作辅助。 */
  readonly colorVar: string
  /** 是否终态，供轮询停止判定使用。 */
  readonly terminal: boolean
  readonly group: VerdictGroup
}

const GROUP_COLOR_VAR: Readonly<Record<VerdictGroup, string>> = {
  accepted: CSS_VARS.color.verdict.accepted,
  wrong: CSS_VARS.color.verdict.wrong,
  resource: CSS_VARS.color.verdict.resource,
  pending: CSS_VARS.color.verdict.pending,
  running: CSS_VARS.color.verdict.running,
  neutral: CSS_VARS.color.verdict.neutral,
}

function defineVerdict(
  code: number,
  key: string,
  label: string,
  labelEn: string,
  icon: string,
  tone: VerdictTone,
  group: VerdictGroup,
  terminal: boolean,
): VerdictMeta {
  return {
    code,
    key,
    label,
    labelEn,
    icon,
    tone,
    colorVar: GROUP_COLOR_VAR[group],
    terminal,
    group,
  }
}

/**
 * 结果码 0–17 完整映射。
 * 分组与 06 文档一致：accepted=4；wrong=5/6；resource=7..11；
 * pending=0/1/14/15/16；running=2/3/17；neutral=12/13。
 */
export const VERDICTS: Readonly<Record<number, VerdictMeta>> = Object.freeze({
  0: defineVerdict(0, 'PD', '等待中', 'Pending', '◌', 'neutral', 'pending', false),
  1: defineVerdict(1, 'PR', '等待重判', 'Pending Rejudging', '◌', 'neutral', 'pending', false),
  2: defineVerdict(2, 'CI', '编译中', 'Compiling', '⟳', 'info', 'running', false),
  3: defineVerdict(3, 'RJ', '判题中', 'Running & Judging', '⟳', 'info', 'running', false),
  4: defineVerdict(4, 'AC', '正确', 'Accepted', '✓', 'success', 'accepted', true),
  5: defineVerdict(5, 'PE', '格式错误', 'Presentation Error', '✗', 'danger', 'wrong', true),
  6: defineVerdict(6, 'WA', '答案错误', 'Wrong Answer', '✗', 'danger', 'wrong', true),
  7: defineVerdict(7, 'TLE', '时间超限', 'Time Limit Exceed', '⏱', 'warning', 'resource', true),
  8: defineVerdict(8, 'MLE', '内存超限', 'Memory Limit Exceed', '⏱', 'warning', 'resource', true),
  9: defineVerdict(9, 'OLE', '输出超限', 'Output Limit Exceed', '⏱', 'warning', 'resource', true),
  10: defineVerdict(10, 'RE', '运行错误', 'Runtime Error', '⚠', 'warning', 'resource', true),
  11: defineVerdict(11, 'CE', '编译错误', 'Compile Error', '⚠', 'warning', 'resource', true),
  12: defineVerdict(12, 'CO', '编译成功', 'Compile OK', '◇', 'neutral', 'neutral', false),
  13: defineVerdict(13, 'TR', '测试运行', 'Test Running Done', '◇', 'neutral', 'neutral', false),
  14: defineVerdict(14, 'PD', '等待中', 'Pending', '◌', 'neutral', 'pending', false),
  15: defineVerdict(15, 'PR', '等待重判', 'Pending Rejudging', '◌', 'neutral', 'pending', false),
  16: defineVerdict(16, 'RP', '等待重判', 'Rejudging Pending', '◌', 'neutral', 'pending', false),
  17: defineVerdict(17, 'RJ', '判题中', 'Running & Judging', '⟳', 'info', 'running', false),
})

/** 未知 / 越界结果码的安全兜底：中性、可读、非终态。 */
export const UNKNOWN_VERDICT: VerdictMeta = defineVerdict(
  -1,
  '??',
  '未知结果',
  'Unknown',
  '?',
  'neutral',
  'pending',
  false,
)

export const VERDICT_CODES: readonly number[] = Array.from({ length: 18 }, (_, index) => index)

/** 查表：非整数 / NaN / 越界一律返回兜底，不抛异常。 */
export function getVerdict(code: number): VerdictMeta {
  const normalized = Number.isInteger(code) ? code : -1
  return VERDICTS[normalized] ?? UNKNOWN_VERDICT
}

export function verdictTone(code: number): VerdictTone {
  return getVerdict(code).tone
}

export function isTerminalVerdict(code: number): boolean {
  return getVerdict(code).terminal
}

export interface VerdictLegendItem {
  readonly tone: VerdictTone
  readonly label: string
  readonly icon: string
  readonly description: string
  readonly colorVar: string
}

/** 图例：颜色只作辅助，逐项给出文字、图标与代表结果。 */
export const VERDICT_LEGEND: readonly VerdictLegendItem[] = Object.freeze([
  {
    tone: 'success',
    label: '通过',
    icon: '✓',
    description: 'AC 正确',
    colorVar: CSS_VARS.color.verdict.accepted,
  },
  {
    tone: 'danger',
    label: '未通过',
    icon: '✗',
    description: 'WA 答案错误 / PE 格式错误',
    colorVar: CSS_VARS.color.verdict.wrong,
  },
  {
    tone: 'warning',
    label: '资源或编译问题',
    icon: '⚠',
    description: 'TLE / MLE / OLE / RE / CE',
    colorVar: CSS_VARS.color.verdict.resource,
  },
  {
    tone: 'info',
    label: '进行中',
    icon: '⟳',
    description: 'CI 编译中 / RJ 判题中',
    colorVar: CSS_VARS.color.verdict.running,
  },
  {
    tone: 'neutral',
    label: '等待或中间态',
    icon: '◌',
    description: 'PD / PR / RP / CO / TR',
    colorVar: CSS_VARS.color.verdict.pending,
  },
])
