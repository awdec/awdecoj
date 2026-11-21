#!/usr/bin/env node
/**
 * W1 / G2 · Web Vitals 真实采集（QUA-06 / 03-baseline-measurement.md §8）。
 *
 * 真实 Chromium + CDP 节流：Slow 4G（1.6 Mbps / 750 Kbps / RTT 150ms）+ CPU 4× 降速，
 * 对「开关全关的旧首页」与「frontend_v2.home 开启的灰度首页」各跑 ≥5 次有效运行取 p75。
 * 同时采集控制台错误、资源失败、未处理异常，供 G2「无 P0 缺陷」判定。
 *
 * 口径声明（重要）：dev 实例（127.0.0.1:8080 / myoj_dev / 当前空库）、单机 Chromium。
 * 本结果是 dev 预演值，用于验证采集链路与阈值判定；按 03 §3 冻结的数据规模口径与
 * §8「生产复核项」，正式线上 p75 结论仍需 V5 造数与生产只读观测复核。
 *
 * 用法：node scripts/measure-web-vitals.mjs [--runs 5]
 * 浏览器：默认 /snap/bin/chromium，可用 OJ_CHROME_PATH 覆盖。
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = fileURLToPath(new URL('.', import.meta.url))
const repoRoot = join(here, '..', '..', '..', '..')
const configPath = join(repoRoot, 'src/web/include/frontend_v2.inc.php')
const outDir = join(repoRoot, 'docs/w0-baseline/baseline-data')
const BASE = process.env.OJ_BASE_URL ?? 'http://127.0.0.1:8080/'

const runsArg = process.argv.indexOf('--runs')
const RUNS = Math.max(5, Number(process.argv[runsArg + 1] ?? 5) || 5)
const SLOW_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
}
const LIMITS = { lcp: 2500, inp: 200, cls: 0.1 }

const hadConfig = existsSync(configPath)
const configBackup = hadConfig ? readFileSync(configPath) : null

async function writeGrayConfig(enabled) {
  // PHP opcache 以秒级 mtime 判定 include 文件是否变更；先跨过 1 秒边界，
  // 避免同一秒内覆写被 opcache 判为未变更，导致采样到旧版页面。
  await new Promise((resolve) => setTimeout(resolve, 1100))
  const pages = enabled ? "['home' => true]" : '[]'
  writeFileSync(
    configPath,
    `<?php\nreturn [\n    'enabled' => false,\n    'pages' => ${pages},\n    'groups' => [],\n    'users' => [],\n    'telemetry' => true,\n];\n`,
    'utf8',
  )
}

async function restoreConfig() {
  if (hadConfig && configBackup !== null) {
    await new Promise((resolve) => setTimeout(resolve, 1100))
    writeFileSync(configPath, configBackup)
  } else {
    // 不调用 rmSync：沙箱批量删除守卫可能直接终止进程，导致灰度配置残留。
    // 写入显式全关配置与「文件不存在」在 frontend_v2_config() 中等价。
    await writeGrayConfig(false)
  }
}

/** nearest-rank p75，与 monitor-dashboard.py 一致。 */
function p75(values) {
  if (values.length === 0) return null
  const ordered = [...values].sort((a, b) => a - b)
  return ordered[Math.max(0, Math.ceil(0.75 * ordered.length) - 1)]
}

const VITALS_INIT = () => {
  window.__ojVitals = { lcp: 0, cls: 0, inp: 0, events: 0, longtasks: 0 }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__ojVitals.lcp = entry.startTime
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true })
  } catch {
    /* 浏览器不支持时保持 0 */
  }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.__ojVitals.cls += entry.value
      }
    }).observe({ type: 'layout-shift', buffered: true })
  } catch {
    /* 同上 */
  }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__ojVitals.events += 1
        if (entry.duration > window.__ojVitals.inp) window.__ojVitals.inp = entry.duration
      }
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 })
  } catch {
    /* event timing 不可用时 INP 记 0 并标注 */
  }
  try {
    new PerformanceObserver((list) => {
      window.__ojVitals.longtasks += list.getEntries().length
    }).observe({ type: 'longtask', buffered: true })
  } catch {
    /* 同上 */
  }
}

const chromePath =
  process.env.OJ_CHROME_PATH ??
  (existsSync('/snap/bin/chromium') ? '/snap/bin/chromium' : undefined)
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
})

const lines = []
const results = { legacy: [], gray: [] }
let configRestored = false

lines.push('W1 / G2 · Web Vitals 真实采集（QUA-06）')
lines.push('日期：2026-11-21    环境：dev 127.0.0.1:8080 / myoj_dev / 当前空库')
lines.push(`节流：Slow 4G（下行 1.6 Mbps / 上行 750 Kbps / RTT 150ms）+ CPU 4× 降速（CDP）`)
lines.push(`浏览器：系统 Chromium headless；每版有效运行 ${RUNS} 次，p75 = nearest-rank`)
lines.push(
  '口径：dev 预演值，不代表生产 p75（03 §3 数据规模 / §8 生产复核项）；INP 为原生 event timing 最大值近似。',
)
lines.push('')

try {
  for (const variant of ['legacy', 'gray']) {
    await writeGrayConfig(variant === 'gray')
    await new Promise((resolve) => setTimeout(resolve, 2500)) // 等待 PHP opcache 生效
    for (let run = 1; run <= RUNS; run += 1) {
      const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
      const page = await context.newPage()
      const consoleErrors = []
      const pageErrors = []
      const failedResources = []
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 200))
      })
      page.on('pageerror', (error) => pageErrors.push(error.message.slice(0, 200)))
      page.on('response', (response) => {
        if (response.status() >= 400) {
          try {
            failedResources.push(`${response.status()} ${new URL(response.url()).pathname}`)
          } catch {
            failedResources.push(`${response.status()} (unknown path)`)
          }
        }
      })
      try {
        await page.addInitScript(VITALS_INIT)
        const cdp = await context.newCDPSession(page)
        await cdp.send('Network.enable')
        await cdp.send('Network.emulateNetworkConditions', SLOW_4G)
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })

        await page.goto(BASE, { waitUntil: 'load', timeout: 90000 })
        // 断言本次确实命中目标版本：防止 opcache 未重验证时把旧版页面计入灰度样本。
        const servedGray = await page.evaluate(() =>
          document.documentElement.outerHTML.includes('/static/app/assets/'),
        )
        const variantMatch = variant === 'gray' ? servedGray : !servedGray
        await page.waitForTimeout(2000)
        // 真实键盘交互用于产生 event timing（INP），不触发导航
        for (let i = 0; i < 3; i += 1) {
          await page.keyboard.press('Tab')
        }
        await page.waitForTimeout(400)
        const vitals = await page.evaluate(() => window.__ojVitals)
        const record = {
          run,
          lcp: Math.round(vitals.lcp * 10) / 10,
          inp: Math.round(vitals.inp * 10) / 10,
          cls: Math.round(vitals.cls * 10000) / 10000,
          events: vitals.events,
          longtasks: vitals.longtasks,
          variantMatch,
          consoleErrors,
          pageErrors,
          failedResources,
        }
        results[variant].push(record)
        lines.push(
          `[${variant} #${run}] ${variantMatch ? 'MATCH' : 'MISMATCH'} LCP=${record.lcp}ms  INP=${record.inp}ms  CLS=${record.cls}  event=${record.events}  longtask=${record.longtasks}  consoleErr=${consoleErrors.length}  pageErr=${pageErrors.length}  4xx/5xx=${failedResources.length}`,
        )
        if (failedResources.length > 0) {
          lines.push(`    ${failedResources.join(' | ')}`)
        }
      } catch (error) {
        lines.push(`[${variant} #${run}] RUN_FAIL ${String(error).slice(0, 200)}`)
      } finally {
        await context.close()
      }
    }
  }
} finally {
  await restoreConfig()
  configRestored = true
  await browser.close()
}

function summarize(variant) {
  const list = results[variant]
  const all = (key) => list.map((r) => r[key])
  const p = { lcp: p75(all('lcp')), inp: p75(all('inp')), cls: p75(all('cls')) }
  const consoleErrors = list.reduce((n, r) => n + r.consoleErrors.length, 0)
  const pageErrors = list.reduce((n, r) => n + r.pageErrors.length, 0)
  const failedResources = list.reduce((n, r) => n + r.failedResources.length, 0)
  const variantMatches = list.every((r) => r.variantMatch === true)
  const pass =
    list.length >= RUNS &&
    variantMatches &&
    p.lcp !== null &&
    p.lcp <= LIMITS.lcp &&
    p.inp <= LIMITS.inp &&
    p.cls <= LIMITS.cls &&
    consoleErrors === 0 &&
    pageErrors === 0 &&
    failedResources === 0
  return {
    variant,
    runs: list.length,
    variantMatches,
    p75: p,
    consoleErrors,
    pageErrors,
    failedResources,
    pass,
  }
}

const summaries = [summarize('legacy'), summarize('gray')]
lines.push('')
lines.push('=== p75 汇总与预算判定（LCP ≤ 2500ms / INP ≤ 200ms / CLS ≤ 0.1）===')
for (const s of summaries) {
  lines.push(
    `[${s.pass ? 'PASS' : 'FAIL'}] ${s.variant}: 有效运行 ${s.runs}/${RUNS}  LCP p75=${s.p75.lcp}ms  INP p75=${s.p75.inp}ms  CLS p75=${s.p75.cls}  consoleErr=${s.consoleErrors}  pageErr=${s.pageErrors}  资源失败=${s.failedResources}`,
  )
}
const gatePass = summaries.every((s) => s.pass) && configRestored
lines.push('')
lines.push(`G2 Web Vitals / P0 缺陷（dev 预演口径）：${gatePass ? 'PASS' : 'FAIL'}`)
lines.push('')
lines.push('=== 局限（必须随结论引用）===')
lines.push(
  '1. dev 空库、单机 Chromium；按 03 §3/§8，正式 p75 需 V5 造数后重采 + 生产只读观测复核。',
)
lines.push('2. 真实灰度指标（错误率/回退率）需真实用户灰度窗口；回退率本轮 N/A。')
lines.push(
  '3. INP 用原生 Event Timing 最大 duration 近似，与 web-vitals 库口径可能有差异；两端均如实记录。',
)

mkdirSync(outDir, { recursive: true })
const reportPath = join(outDir, '2026-11-21-w1-web-vitals.txt')
const jsonPath = join(outDir, '2026-11-21-w1-web-vitals.json')
writeFileSync(reportPath, lines.join('\n') + '\n', 'utf8')
writeFileSync(
  jsonPath,
  JSON.stringify(
    {
      gatePass,
      configRestored,
      environment: 'dev / myoj_dev / empty data / single Chromium',
      throttling: 'Slow 4G + CPU 4x',
      runs: RUNS,
      limits: LIMITS,
      summaries,
      raw: results,
    },
    null,
    2,
  ) + '\n',
  'utf8',
)
console.log(lines.join('\n'))
console.log(`\n报告：${reportPath}\n数据：${jsonPath}`)
process.exit(gatePass ? 0 : 1)
