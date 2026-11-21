/**
 * W1 / B4 · /api/v1 状态端点客户端（同源 credentials、显式 Accept、可取消）。
 *
 * 物理映射按 D1：扁平 PHP 文件 + query 参数，不使用 REST 路径参数。
 * 所有请求可传 AbortSignal，页面隐藏 / 卸载时由轮询层取消，避免迟到响应更新。
 * 错误结构统一为 {code, message, request_id, fields}，不记录源码 / token / 密码。
 */

import type { ApiErrorBody, BatchStatusRequest, BatchStatusResponse, SubmissionDTO } from './types'

const API_ROOT = '/api/v1'

/** 与 PHP submission_v1_normalize_ids 的 maxItems 一致。 */
export const MAX_BATCH_IDS = 200

export class ApiV1Error extends Error {
  readonly status: number
  readonly body: ApiErrorBody

  constructor(status: number, body: ApiErrorBody) {
    super(body.message || `HTTP ${status}`)
    this.name = 'ApiV1Error'
    this.status = status
    this.body = body
  }
}

function fallbackError(status: number): ApiErrorBody {
  return { code: 'INTERNAL_ERROR', message: `HTTP ${status}`, request_id: '' }
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let body: ApiErrorBody
    try {
      body = (await response.json()) as ApiErrorBody
    } catch {
      body = fallbackError(response.status)
    }
    throw new ApiV1Error(response.status, body)
  }
  return (await response.json()) as T
}

/** GET /api/v1/submission.php?sid=<id> */
export async function fetchSubmission(sid: number, signal?: AbortSignal): Promise<SubmissionDTO> {
  const query = new URLSearchParams({ sid: String(sid) })
  const response = await fetch(`${API_ROOT}/submission.php?${query.toString()}`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
    signal,
  })
  return readJson<SubmissionDTO>(response)
}

/** POST /api/v1/submission-status-batch.php，body 携带 id 列表。 */
export async function fetchStatusBatch(
  ids: readonly number[],
  signal?: AbortSignal,
): Promise<BatchStatusResponse> {
  const payload: BatchStatusRequest = {
    solution_ids: normalizeSolutionIds(ids).slice(0, MAX_BATCH_IDS),
  }
  const response = await fetch(`${API_ROOT}/submission-status-batch.php`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
    signal,
  })
  return readJson<BatchStatusResponse>(response)
}

/**
 * 归一化 id 列表：接受正整数或纯数字字符串，去重、丢弃非法项。
 * 与 PHP submission_v1_normalize_ids 语义对齐（后者对非法项整体报错，这里在客户端先过滤）。
 */
export function normalizeSolutionIds(raw: readonly (number | string)[]): number[] {
  const seen = new Set<number>()
  const result: number[] = []
  for (const value of raw) {
    let n: number
    if (typeof value === 'number') {
      n = value
    } else if (typeof value === 'string' && /^[1-9][0-9]*$/.test(value)) {
      n = Number(value)
    } else {
      continue
    }
    if (!Number.isSafeInteger(n) || n <= 0 || seen.has(n)) {
      continue
    }
    seen.add(n)
    result.push(n)
  }
  return result
}
