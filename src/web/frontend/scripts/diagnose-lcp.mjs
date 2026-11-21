#!/usr/bin/env node
/**
 * G2 · Web Vitals LCP 归因诊断（配合 measure-web-vitals.mjs 使用）。
 *
 * 当 LCP 超预算时，用于区分「现代入口引入的回归」与「遗留公共壳基线问题」：
 * 在相同 Slow 4G + CPU 4× 节流下，输出 navigation 时序、全部 LCP 候选元素的
 * 标签/尺寸/资源地址、按 responseEnd 排序的最慢资源与外部域名清单。
 *
 * 用法：node scripts/diagnose-lcp.mjs > <evidence.json>
 * 浏览器：默认 /snap/bin/chromium，可用 OJ_CHROME_PATH 覆盖。
 * 参考：docs/w0-baseline/03-baseline-measurement.md §8「服务端基线问题单独治理」。
 */
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const chromePath =
  process.env.OJ_CHROME_PATH ??
  (existsSync('/snap/bin/chromium') ? '/snap/bin/chromium' : undefined)
const BASE = process.env.OJ_BASE_URL ?? 'http://127.0.0.1:8080/'
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
})
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
const page = await context.newPage()

await page.addInitScript(() => {
  window.__lcpEntries = []
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const el = e.element
        window.__lcpEntries.push({
          startTime: Math.round(e.startTime),
          size: e.size,
          tag: el?.tagName ?? null,
          id: el?.id ?? null,
          cls: el?.className ?? null,
          src: el?.currentSrc ?? el?.src ?? null,
          text: (el?.textContent ?? '').trim().slice(0, 80),
        })
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true })
  } catch (err) {
    window.__lcpErr = String(err)
  }
})

const cdp = await context.newCDPSession(page)
await cdp.send('Network.enable')
await cdp.send('Network.emulateNetworkConditions', {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
})
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })

await page.goto(BASE, { waitUntil: 'load', timeout: 90000 })
await page.waitForTimeout(2000)

const data = await page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0]
  const res = performance
    .getEntriesByType('resource')
    .map((r) => ({
      name: r.name.replace(/^https?:\/\/[^/]+/, ''),
      dur: Math.round(r.duration),
      start: Math.round(r.startTime),
      end: Math.round(r.responseEnd),
      size: r.transferSize,
      type: r.initiatorType,
    }))
    .sort((a, b) => b.end - a.end)
  return {
    nav: {
      ttfb: Math.round(nav.responseStart),
      responseEnd: Math.round(nav.responseEnd),
      dcl: Math.round(nav.domContentLoadedEventEnd),
      load: Math.round(nav.loadEventEnd),
    },
    lcp: window.__lcpEntries,
    lcpErr: window.__lcpErr ?? null,
    slowest: res.slice(0, 15),
    resourceCount: res.length,
    externalHosts: [
      ...new Set(
        performance
          .getEntriesByType('resource')
          .map((r) => {
            try {
              return new URL(r.name).host
            } catch {
              return ''
            }
          })
          .filter((h) => h && h !== new URL(window.location.href).host),
      ),
    ],
  }
})
console.log(JSON.stringify(data, null, 2))
await browser.close()
