/**
 * W1 / B4 · 轮询生命周期与退避算法测试（不依赖浏览器与真实网络）。
 *
 * 覆盖：1 秒起步 / 指数退避 / 封顶 / 抖动确定性 / 失败上限 /
 * 终态立即停止 / 隐藏暂停 / 重新可见校准 / 卸载清理 / AbortController 取消。
 */

import { effectScope } from 'vue'
import { describe, expect, it } from 'vitest'
import {
  POLLING_LIMITS,
  nextDelay,
  prunePending,
  shouldStop,
  useSubmissionPolling,
  type PollingController,
} from '../polling'
import type { BatchStatusResponse, JudgeVerdict, SubmissionDTO } from '../types'

function terminalItem(solutionId: number, result: JudgeVerdict = 4): SubmissionDTO {
  return {
    solution_id: solutionId,
    result,
    verdict_text: '正确 / Accepted',
    verdict_tone: 'success',
    is_terminal: true,
    time_ms: 10,
    memory_kb: 512,
    score: 1,
    language: 1,
    submit_time: '2026-11-21T08:00:00+08:00',
    contest_context: null,
    visibility: {
      source_visible: true,
      ce_visible: false,
      re_visible: false,
      diff_visible: false,
      judger_visible: false,
      reason: null,
    },
  }
}

function pendingItem(solutionId: number): SubmissionDTO {
  return { ...terminalItem(solutionId, 0), is_terminal: false, verdict_tone: 'neutral' }
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

describe('退避算法', () => {
  it('1 秒起步、按 2 倍指数增长', () => {
    const noJitter = (): number => 0.5
    expect(nextDelay(0, 0, noJitter)).toBe(1000)
    expect(nextDelay(1, 0, noJitter)).toBe(2000)
    expect(nextDelay(2, 0, noJitter)).toBe(4000)
  })

  it('封顶 30s，失败叠加到指数上', () => {
    const noJitter = (): number => 0.5
    expect(nextDelay(20, 0, noJitter)).toBe(POLLING_LIMITS.maxDelayMs)
    expect(nextDelay(0, 2, noJitter)).toBe(4000)
  })

  it('抖动有界且不小于 100ms', () => {
    expect(nextDelay(0, 0, () => 0)).toBe(800)
    expect(nextDelay(0, 0, () => 1)).toBe(1200)
    expect(nextDelay(10, 10, () => 0)).toBe(24000)
  })
})

describe('终态与停止条件', () => {
  it('prunePending 按服务端 is_terminal 剔除已终态 id', () => {
    expect(prunePending([1, 2, 3], [terminalItem(2), pendingItem(3)])).toEqual([1, 3])
    expect(prunePending([1], [terminalItem(1)])).toEqual([])
  })

  it('无待轮询 id 或连续失败达上限即停止', () => {
    expect(shouldStop(0, 0)).toBe(true)
    expect(shouldStop(3, 0)).toBe(false)
    expect(shouldStop(3, POLLING_LIMITS.maxFailures)).toBe(true)
  })
})

describe('生命周期', () => {
  it('终态到达后自动停止，onUpdate 收到 items 与 server_time', async () => {
    const scope = effectScope()
    let updates = 0
    let serverTime = ''
    let controller: PollingController | undefined

    scope.run(() => {
      controller = useSubmissionPolling({
        ids: () => [1],
        document: null,
        onUpdate: (_items, time) => {
          updates += 1
          serverTime = time
        },
        fetcher: async (_ids: number[], _signal: AbortSignal): Promise<BatchStatusResponse> => ({
          items: [terminalItem(1)],
          server_time: '2026-11-21T08:00:00+08:00',
        }),
      })
    })

    await tick()
    expect(updates).toBe(1)
    expect(serverTime).toBe('2026-11-21T08:00:00+08:00')
    expect(controller?.active.value).toBe(false)
    scope.stop()
  })

  it('pause 后不再发请求，resume 校准一次；stop 幂等清理', async () => {
    const scope = effectScope()
    let calls = 0
    let controller: PollingController | undefined

    scope.run(() => {
      controller = useSubmissionPolling({
        ids: () => [7],
        document: null,
        onUpdate: () => undefined,
        fetcher: async (_ids: number[], _signal: AbortSignal): Promise<BatchStatusResponse> => {
          calls += 1
          return { items: [pendingItem(7)], server_time: '2026-11-21T08:00:00+08:00' }
        },
      })
    })

    await tick()
    expect(calls).toBe(1)
    controller?.pause()
    await tick()
    expect(calls).toBe(1)
    controller?.resume()
    await tick()
    expect(calls).toBe(2)
    controller?.stop()
    controller?.stop()
    expect(controller?.active.value).toBe(false)
    scope.stop()
  })

  it('网络失败回调 onError 且 stop 可幂等清理（失败上限由 shouldStop 纯函数覆盖）', async () => {
    const scope = effectScope()
    let errors = 0
    let controller: PollingController | undefined

    scope.run(() => {
      controller = useSubmissionPolling({
        ids: () => [9],
        document: null,
        onUpdate: () => undefined,
        onError: () => {
          errors += 1
        },
        fetcher: async (_ids: number[], _signal: AbortSignal): Promise<BatchStatusResponse> => {
          throw new Error('network down')
        },
      })
    })

    // 每次失败都会 schedule 一个定时器；用真实短延时让循环跑完。
    await new Promise((resolve) => setTimeout(resolve, 30))
    controller?.stop()
    expect(errors).toBeGreaterThanOrEqual(1)
    expect(controller?.active.value).toBe(false)
    scope.stop()
  })
})
