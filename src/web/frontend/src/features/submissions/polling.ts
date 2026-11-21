/**
 * W1 / B4 · 判题状态轮询生命周期（composable + 可单测的纯函数）。
 *
 * 行为契约（分批计划 §5 B4、05-api-v1-openapi.yaml）：
 *  - 约 1 秒起步、指数退避封顶 30s、失败有上限退避 + 抖动；
 *  - 终态立即停止（消费服务端 is_terminal，不自行推断）；
 *  - 页面隐藏暂停并取消在途请求，重新可见立即校准一次；
 *  - AbortController 取消、卸载清理 rAF/定时器/监听器，无卸载后更新。
 *
 * 本批只做样板与只读实验组件，不替换 theme/js/auto_refresh.js，不接入线上状态页。
 */

import { getCurrentScope, onScopeDispose, ref, type Ref } from 'vue'
import { fetchStatusBatch, MAX_BATCH_IDS, normalizeSolutionIds } from './api'
import type { BatchStatusResponse, SubmissionDTO } from './types'

export const POLLING_LIMITS = {
  initialDelayMs: 1000,
  maxDelayMs: 30000,
  backoffFactor: 2,
  jitterRatio: 0.2,
  maxFailures: 5,
} as const

/**
 * 纯函数：下次轮询延迟（毫秒）。失败会叠加到指数上，抖动避免多客户端同步请求。
 * random 可注入，便于单测得到确定性结果。
 */
export function nextDelay(
  attempt: number,
  failures = 0,
  random: () => number = Math.random,
): number {
  const exponent = Math.max(0, attempt + failures)
  const base = Math.min(
    POLLING_LIMITS.initialDelayMs * Math.pow(POLLING_LIMITS.backoffFactor, exponent),
    POLLING_LIMITS.maxDelayMs,
  )
  const jitter = base * POLLING_LIMITS.jitterRatio * (2 * random() - 1)
  return Math.max(100, Math.round(base + jitter))
}

/** 纯函数：批量响应到达后剔除已终态 id（终态以服务端 is_terminal 为准）。 */
export function prunePending(
  pending: readonly number[],
  items: readonly SubmissionDTO[],
): number[] {
  const terminal = new Set(items.filter((item) => item.is_terminal).map((item) => item.solution_id))
  return pending.filter((id) => !terminal.has(id))
}

/** 纯函数：无待轮询 id 或连续失败达上限即停止。 */
export function shouldStop(pendingCount: number, failures: number): boolean {
  return pendingCount === 0 || failures >= POLLING_LIMITS.maxFailures
}

export interface PollingOptions {
  /** 返回当前需要轮询的 id 列表；每次 tick 前重新读取，支持外部新增。 */
  ids: () => readonly (number | string)[]
  onUpdate: (items: SubmissionDTO[], serverTime: string) => void
  onError?: (error: unknown) => void
  /** 可注入的 fetcher，便于单测；默认走真实 /api/v1 批量端点。 */
  fetcher?: (ids: number[], signal: AbortSignal) => Promise<BatchStatusResponse>
  /** 可注入的 document，便于无 DOM 环境测试。 */
  document?: Document | null
  autoStart?: boolean
}

export interface PollingController {
  readonly active: Ref<boolean>
  start: () => void
  stop: () => void
  pause: () => void
  resume: () => void
}

export function useSubmissionPolling(options: PollingOptions): PollingController {
  const active = ref(false)
  const doc =
    options.document === undefined
      ? typeof document === 'undefined'
        ? null
        : document
      : options.document
  const fetcher =
    options.fetcher ?? ((ids: number[], signal: AbortSignal) => fetchStatusBatch(ids, signal))

  let pending: number[] = normalizeSolutionIds(options.ids()).slice(0, MAX_BATCH_IDS)
  let attempt = 0
  let failures = 0
  let paused = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let controller: AbortController | null = null

  const clearTimer = (): void => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const abortInFlight = (): void => {
    if (controller !== null) {
      controller.abort()
      controller = null
    }
  }

  const schedule = (): void => {
    if (!active.value || paused) {
      return
    }
    clearTimer()
    timer = setTimeout(() => void tick(), nextDelay(attempt, failures))
  }

  const tick = async (): Promise<void> => {
    if (!active.value || paused) {
      return
    }
    // 合并外部新增 id；已知终态 id 在上轮 prunePending 中移除。
    pending = normalizeSolutionIds([...pending, ...options.ids()]).slice(0, MAX_BATCH_IDS)
    if (pending.length === 0) {
      stop()
      return
    }
    controller = new AbortController()
    try {
      const response = await fetcher(pending, controller.signal)
      pending = prunePending(pending, response.items)
      attempt += 1
      failures = 0
      options.onUpdate(response.items, response.server_time)
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return // 主动取消，不算失败、不重试
      }
      failures += 1
      options.onError?.(error)
    } finally {
      controller = null
    }
    if (shouldStop(pending.length, failures)) {
      stop()
      return
    }
    schedule()
  }

  const pause = (): void => {
    if (!active.value) {
      return
    }
    paused = true
    clearTimer()
    abortInFlight()
  }

  const resume = (): void => {
    if (!active.value || !paused) {
      return
    }
    paused = false
    attempt = 0 // 重新可见只校准一次，然后回到 1 秒起步
    void tick()
  }

  const onVisibilityChange = (): void => {
    if (doc?.hidden) {
      pause()
    } else {
      resume()
    }
  }

  const start = (): void => {
    if (active.value) {
      return
    }
    active.value = true
    pending = normalizeSolutionIds(options.ids()).slice(0, MAX_BATCH_IDS)
    attempt = 0
    failures = 0
    paused = doc?.hidden === true
    doc?.addEventListener('visibilitychange', onVisibilityChange)
    if (!paused) {
      void tick()
    }
  }

  const stop = (): void => {
    active.value = false
    paused = false
    clearTimer()
    abortInFlight()
    doc?.removeEventListener('visibilitychange', onVisibilityChange)
  }

  // 组件/effectScope 卸载时自动清理，避免卸载后仍发请求或更新。
  if (getCurrentScope()) {
    onScopeDispose(stop)
  }
  if (options.autoStart !== false) {
    start()
  }

  return { active, start, stop, pause, resume }
}
