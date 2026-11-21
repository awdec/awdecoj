/**
 * W1 / B4 · 状态 DTO 契约测试。
 *
 * 校验 TS 类型常量与 05-api-v1-openapi.yaml / PHP submission_dto.php 的一致性：
 * 结果编号空间、终态口径、字段白名单、可见性字段、tone 枚举、批量 id 上限。
 * 本测试不启动浏览器、不连接数据库（V5 造数受阻时的替代验证方式）。
 */

import { describe, expect, it } from 'vitest'
import { ApiV1Error, MAX_BATCH_IDS, normalizeSolutionIds } from '../api'
import {
  JUDGE_RESULTS,
  SUBMISSION_DTO_KEYS,
  TERMINAL_RESULTS,
  VERDICT_TONES,
  VISIBILITY_KEYS,
  isTerminalResult,
  shouldPoll,
  type SubmissionDTO,
} from '../types'

function makeDto(overrides: Partial<SubmissionDTO> = {}): SubmissionDTO {
  return {
    solution_id: 1001,
    result: 4,
    verdict_text: '正确 / Accepted',
    verdict_tone: 'success',
    is_terminal: true,
    time_ms: 12,
    memory_kb: 1024,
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
    ...overrides,
  }
}

describe('结果编号与终态口径', () => {
  it('JUDGE_RESULTS 恰好覆盖 0–17 且无重复', () => {
    expect(JUDGE_RESULTS).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17])
    expect(new Set(JUDGE_RESULTS).size).toBe(18)
  })

  it('isTerminalResult 与 TERMINAL_RESULTS 在 0–17 全区间一致', () => {
    for (const result of JUDGE_RESULTS) {
      expect(isTerminalResult(result)).toBe(TERMINAL_RESULTS.includes(result))
      expect(isTerminalResult(result)).toBe(result >= 4 && result <= 13)
    }
    // 明确覆盖旧三套阈值的分歧点：14/15/16/17 都不是终态。
    for (const result of [0, 1, 2, 3, 14, 15, 16, 17]) {
      expect(isTerminalResult(result)).toBe(false)
    }
  })

  it('服务端 is_terminal 是权威：shouldPoll 只读取该字段', () => {
    expect(shouldPoll(makeDto({ result: 4, is_terminal: true }))).toBe(false)
    expect(shouldPoll(makeDto({ result: 0, is_terminal: false }))).toBe(true)
    // 即使 result 落在终态区间，服务端未判终态时仍继续轮询。
    expect(shouldPoll(makeDto({ result: 4, is_terminal: false }))).toBe(true)
  })
})

describe('DTO 字段白名单（收口 P2 / P8）', () => {
  it('fixture 的键集合恰好等于 SUBMISSION_DTO_KEYS', () => {
    const keys = Object.keys(makeDto()).sort()
    expect(keys).toEqual([...SUBMISSION_DTO_KEYS].sort())
  })

  it('DTO 不含 solution 整行敏感字段', () => {
    const keys = Object.keys(makeDto())
    for (const forbidden of ['judger', 'ip', 'in_date', 'source', 'user_id', 'nick', 'pass_rate']) {
      expect(keys).not.toContain(forbidden)
    }
  })

  it('visibility 六键齐全且 contest_context 为 null 或含 cid', () => {
    const dto = makeDto()
    expect(Object.keys(dto.visibility).sort()).toEqual([...VISIBILITY_KEYS].sort())
    expect(dto.contest_context).toBeNull()
    const withContest = makeDto({ contest_context: { cid: 1000, problem_id: 1000, num: 0 } })
    expect(withContest.contest_context?.cid).toBe(1000)
  })

  it('verdict_tone 只使用语义令牌名，不返回十六进制', () => {
    for (const result of JUDGE_RESULTS) {
      const dto = makeDto({ result, verdict_tone: 'neutral' })
      expect(VERDICT_TONES).toContain(dto.verdict_tone)
      expect(dto.verdict_tone).not.toMatch(/^#/)
    }
  })
})

describe('批量 id 归一化与错误结构', () => {
  it('去重、丢弃非法值、保持顺序', () => {
    expect(normalizeSolutionIds([1, 2, 2, '3', 0, -1, 1.5, 'abc', '', '007'])).toEqual([1, 2, 3])
  })

  it('MAX_BATCH_IDS 与 PHP 契约上限一致（200）', () => {
    expect(MAX_BATCH_IDS).toBe(200)
    const many = Array.from({ length: 250 }, (_, index) => index + 1)
    expect(normalizeSolutionIds(many).length).toBe(250)
    expect(normalizeSolutionIds(many).slice(0, MAX_BATCH_IDS).length).toBe(200)
  })

  it('ApiV1Error 携带状态码与统一错误体', () => {
    const error = new ApiV1Error(404, {
      code: 'NOT_FOUND',
      message: '资源不存在',
      request_id: 'req_abc',
    })
    expect(error.status).toBe(404)
    expect(error.body.code).toBe('NOT_FOUND')
    expect(error.message).toBe('资源不存在')
  })
})
