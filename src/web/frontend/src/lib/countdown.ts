/**
 * W1 / B2 倒计时格式化纯函数。
 * 输出定长字符串供 ContestCountdown 用等宽 + tabular-nums 渲染，避免 CLS。
 * 只更新文本，不做整卡闪烁；aria-live 不播报每次倒计时。
 */

export interface CountdownParts {
  days: number
  hours: number
  minutes: number
  seconds: number
  expired: boolean
}

/** 把 number / ISO 字符串 / Date 归一为毫秒时间戳，非法输入返回 0。 */
export function toTimestamp(value: number | string | Date): number {
  if (value instanceof Date) {
    return value.getTime()
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0
  }
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

export function splitDuration(remainingMs: number): CountdownParts {
  const safe = Number.isFinite(remainingMs) ? Math.max(0, remainingMs) : 0
  const totalSeconds = Math.floor(safe / 1000)
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    expired: remainingMs <= 0,
  }
}

export function pad2(value: number): string {
  const normalized = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0))
  return String(normalized).padStart(2, '0')
}

/** 固定格式 DD:HH:MM:SS；过期时全零，由组件改显「已结束」。 */
export function formatCountdown(remainingMs: number): string {
  const { days, hours, minutes, seconds } = splitDuration(remainingMs)
  return `${pad2(days)}:${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
}
