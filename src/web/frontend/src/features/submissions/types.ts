/**
 * W1 / B4 · /api/v1 判题状态 DTO 的 TypeScript 定稿类型。
 *
 * 与 docs/w0-baseline/05-api-v1-openapi.yaml 的 SubmissionDTO / BatchStatusResponse /
 * Error 一一对应，运行时枚举与 src/web/include/submission_dto.php 保持一致，
 * 由 __tests__ 下的契约测试校验。
 *
 * 硬约束：DTO 只暴露页面所需最小字段，不含 solution 整行（judger / ip / source 等）；
 * visibility 全部由服务端判定，前端不得自行推断。
 */

/** solution.result 编号空间，语义见 02-permission-matrix.md §2，不得改变含义。 */
export const JUDGE_RESULTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17] as const

export type JudgeVerdict = (typeof JUDGE_RESULTS)[number]

/** 语义令牌名，不返回十六进制颜色；B2 的 verdict 组件按此映射。 */
export const VERDICT_TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const

export type VerdictTone = (typeof VERDICT_TONES)[number]

/**
 * 4–13 为终态，0–3 与 14–17 为非终态（与 PHP submission_v1_is_terminal 一致）。
 * 这是 B4 统一的单一权威口径，取代旧 auto_refresh.js / submitpage.php / status.php
 * 三套不一致阈值。
 */
export const TERMINAL_RESULTS: readonly JudgeVerdict[] = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13]

/**
 * 仅用于在发起批量请求前过滤「已知终态」以减少请求量。
 * **展示与权限判断必须消费服务端的 SubmissionDTO.is_terminal，不得用本函数替代。**
 */
export function isTerminalResult(result: number): boolean {
  return result >= 4 && result <= 13
}

export interface SubmissionVisibility {
  source_visible: boolean
  ce_visible: boolean
  re_visible: boolean
  diff_visible: boolean
  judger_visible: boolean
  reason: string | null
}

export interface ContestContext {
  cid: number
  problem_id: number | null
  num: number | null
}

export interface SubmissionDTO {
  solution_id: number
  result: JudgeVerdict
  verdict_text: string
  verdict_tone: VerdictTone
  is_terminal: boolean
  time_ms: number | null
  memory_kb: number | null
  score: number | null
  language: number
  submit_time: string | null
  contest_context: ContestContext | null
  visibility: SubmissionVisibility
}

export interface BatchStatusRequest {
  solution_ids: number[]
}

export interface BatchStatusResponse {
  items: SubmissionDTO[]
  server_time: string
}

export interface ApiErrorBody {
  code: string
  message: string
  request_id: string
  fields?: Record<string, unknown>
}

/** DTO 字段白名单；契约测试用它防止端点意外新增越权字段。 */
export const SUBMISSION_DTO_KEYS: readonly (keyof SubmissionDTO)[] = [
  'solution_id',
  'result',
  'verdict_text',
  'verdict_tone',
  'is_terminal',
  'time_ms',
  'memory_kb',
  'score',
  'language',
  'submit_time',
  'contest_context',
  'visibility',
]

export const VISIBILITY_KEYS: readonly (keyof SubmissionVisibility)[] = [
  'source_visible',
  'ce_visible',
  're_visible',
  'diff_visible',
  'judger_visible',
  'reason',
]

/** 服务端 is_terminal 是唯一权威；此函数只供轮询调度使用。 */
export function shouldPoll(dto: SubmissionDTO): boolean {
  return !dto.is_terminal
}
