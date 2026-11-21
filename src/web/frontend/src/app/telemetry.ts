/**
 * W1 / G2 · 前端遥测采集（主方案 §10.1 / §12.2，规格见 13-monitoring-dashboard.md）。
 *
 * 职责：匿名 Web Vitals（web-vitals 官方实现）+ 错误 / 资源失败 / 挂载异常上报。
 * 硬约束：不记录源码、stack、token、密码、cookie、POST body、表单内容；
 * URL 只保留 path；上报失败静默，绝不影响页面渲染或产生新的未处理异常。
 */
import { onCLS, onINP, onLCP, type Metric } from 'web-vitals'

export interface TelemetryOptions {
  page: string
  version: string
  endpoint?: string
  enabled?: boolean
}

export interface TelemetryHandle {
  flush(): void
  dispose(): void
  reportMountError(message: string): void
  reportApiResult(path: string, status: number, durationMs: number): void
}

const DEFAULT_ENDPOINT = '/api/v1/telemetry.php'
const MAX_MESSAGE_LENGTH = 200

/** 纯函数：脱敏 + 截断，便于单测验证不泄露凭据。 */
export function sanitizeMessage(value: string): string {
  return (
    value
      // 从第一个敏感字段名起吞掉后续内容：避免 "authorization: Bearer xxx" 只脱敏 Bearer、留下凭据
      .replace(
        /\b(?:token|password|passwd|secret|key|csrf|auth|session|authorization)\b.*/gi,
        '[redacted]',
      )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_MESSAGE_LENGTH)
  )
}

/** 纯函数：URL 只留 path，剥离 query / fragment，避免把 token 带进日志。 */
export function stripUrl(value: string): string {
  try {
    return new URL(value, 'http://localhost').pathname.slice(0, MAX_MESSAGE_LENGTH)
  } catch {
    return value.split(/[?#]/)[0].slice(0, MAX_MESSAGE_LENGTH)
  }
}

function createRequestId(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  }
}

export function installTelemetry(options: TelemetryOptions): TelemetryHandle {
  const disabled: TelemetryHandle = {
    flush() {},
    dispose() {},
    reportMountError() {},
    reportApiResult() {},
  }
  if (options.enabled === false || typeof window === 'undefined') {
    return disabled
  }

  const endpoint = options.endpoint ?? DEFAULT_ENDPOINT
  const requestId = createRequestId()
  const queue: Record<string, unknown>[] = []
  let disposed = false

  function flush(): void {
    if (disposed || queue.length === 0) {
      return
    }
    const pending = queue.splice(0, queue.length)
    const payload = JSON.stringify({ events: pending })
    try {
      if (typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' })
        if (navigator.sendBeacon(endpoint, blob)) {
          return
        }
      }
    } catch {
      // sendBeacon 不可用时降级到 fetch keepalive
    }
    void fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Request-Id': requestId },
      body: payload,
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => {
      // 上报失败不影响页面，也不重试放大
    })
  }

  function enqueue(event: string, data: Record<string, unknown> = {}): void {
    if (disposed) {
      return
    }
    queue.push({
      ts: new Date().toISOString(),
      event,
      page: options.page,
      version: options.version,
      request_id: requestId,
      ...data,
    })
    flush()
  }

  function onError(event: ErrorEvent): void {
    const target = event.target
    if (target !== null && target !== window) {
      const element = target as HTMLElement
      const source = (element as HTMLScriptElement).src || (element as HTMLLinkElement).href || ''
      enqueue('resource_error', {
        resource: source ? stripUrl(source) : element.tagName.toLowerCase(),
      })
    } else {
      enqueue('js_error', {
        message: sanitizeMessage(event.message || 'unknown error'),
        source: event.filename ? stripUrl(event.filename) : '',
      })
    }
  }

  function onRejection(event: PromiseRejectionEvent): void {
    const reason = event.reason as string | { message?: string } | undefined
    const raw = typeof reason === 'string' ? reason : (reason?.message ?? 'unknown rejection')
    enqueue('unhandled_rejection', { message: sanitizeMessage(raw) })
  }

  function onPageHide(): void {
    flush()
  }

  function onMetric(metric: Metric): void {
    enqueue('web_vital', {
      name: metric.name,
      value: Math.round(metric.value * 1000) / 1000,
      rating: metric.rating,
      id: metric.id,
    })
  }

  window.addEventListener('error', onError, true)
  window.addEventListener('unhandledrejection', onRejection)
  window.addEventListener('pagehide', onPageHide)
  enqueue('page_view')
  onLCP(onMetric)
  onINP(onMetric)
  onCLS(onMetric)

  return {
    flush,
    dispose(): void {
      if (disposed) {
        return
      }
      flush()
      disposed = true
      window.removeEventListener('error', onError, true)
      window.removeEventListener('unhandledrejection', onRejection)
      window.removeEventListener('pagehide', onPageHide)
    },
    reportMountError(message: string): void {
      enqueue('mount_error', { message: sanitizeMessage(message) })
    },
    reportApiResult(path: string, status: number, durationMs: number): void {
      enqueue('api_result', {
        path: stripUrl(path),
        status,
        duration_ms: Math.round(durationMs),
      })
    },
  }
}
