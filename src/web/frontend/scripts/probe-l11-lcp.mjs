#!/usr/bin/env node
/**
 * G2 / L11 · 遗留公共壳 LCP 治理可行性探针（不落盘公共壳）。
 *
 * 目的：回答「L11 治理能否把首页 LCP 压进 §10.2 的 2.5s 绝对预算」，
 * 为分批计划 §5 B3 验收标准路径 2「与经批准的服务端基线偏差有整改项」
 * 提供量化依据，而不是只给一个待决策问题。
 *
 * 方法：Playwright 只拦截**首页 HTML 文档**，在 Node 侧改写 <head> 后 fulfill：
 *   - preloadLcp   : 注入 <link rel="preload" as="image" href="/image/slide0.jpg" fetchpriority="high">
 *   - asyncSemantic: 把 semantic.min.css 的 rel=stylesheet 改为 rel=preload + onload 切换
 * 其余资源、真实文件、Slow 4G + CPU 4× 节流全部保持不变；**不修改 theme/css.php、
 * theme/header.php、任何第三方资源或公共壳文件**，D6/D7 不触发，实验结束无残留。
 *
 * 对照设计：control 组同样走「route.fetch → fulfill」但 body 原样返回，
 * 因此 route 机制本身引入的偏差对四组一致，组间差值可信。
 *
 * 口径声明（重要）：
 *   1. 本脚本的**绝对值**受 route 机制影响，不能替代 measure-web-vitals.mjs 的
 *      绝对预算判定；仅用于组间相对比较与治理幅度估计。
 *   2. asyncSemantic 组会出现 FOUC，属**上界估计**，不可直接上线；真实治理须
 *      配套内联 critical CSS 或退场 Semantic UI（B11）。
 *   3. dev 空库 / 单机 Chromium，按 03 §3/§8 仍须 V5 造数 + 生产只读观测复核。
 *
 * 用法：node scripts/probe-l11-lcp.mjs [--runs 5]
 * 浏览器：默认 /snap/bin/chromium，可用 OJ_CHROME_PATH 覆盖。
 * 开关：脚本自行写入 frontend_v2.inc.php，finally 一定恢复为显式全关。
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
const LCP_LIMIT_MS = 2500

const hadConfig = existsSync(configPath)
const configBackup = hadConfig ? readFileSync(configPath) : null

async function writeGrayConfig(enabled) {
  // PHP opcache 以秒级 mtime 判定 include 文件是否变更；先跨过 1 秒边界。
  await new Promise((resolve) => setTimeout(resolve, 1100))
  const pages = enabled ? "['home' => true]" : '[]'
  writeFileSync(
    configPath,
    `<?php\nreturn [\n    'enabled' => false,\n    'pages' => ${pages},\n    'groups' => [],\n    'users' => [],\n    'telemetry' => true,\n];\n`,
    'utf8',
  )
}

async function restoreConfig() {
  // 不调用 rmSync：沙箱批量删除守卫会直接终止进程并留下灰度开启的脏配置。
  await new Promise((resolve) => setTimeout(resolve, 1100))
  const fallback =
    "<?php\nreturn [\n    'enabled' => false,\n    'pages' => [],\n" +
    "    'groups' => [],\n    'users' => [],\n    'telemetry' => false,\n];\n"
  writeFileSync(configPath, hadConfig && configBackup !== null ? configBackup : fallback, 'utf8')
}

/** nearest-rank p75，与 measure-web-vitals.mjs / monitor-dashboard.py 一致。 */
function p75(values) {
  if (values.length === 0) return null
  const ordered = [...values].sort((a, b) => a - b)
  return ordered[Math.max(0, Math.ceil(0.75 * ordered.length) - 1)]
}

const VITALS_INIT = () => {
  window.__ojProbe = {
    lcp: 0,
    cls: 0,
    inp: 0,
    lcpTag: null,
    lcpCls: null,
    lcpSrc: null,
    lcpSize: 0,
  }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const el = entry.element
        window.__ojProbe.lcp = entry.startTime
        window.__ojProbe.lcpTag = el?.tagName ?? null
        window.__ojProbe.lcpCls = typeof el?.className === 'string' ? el.className : null
        window.__ojProbe.lcpSrc = el?.currentSrc ?? el?.src ?? null
        window.__ojProbe.lcpSize = entry.size
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true })
  } catch {
    /* 浏览器不支持时保持 0 */
  }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.__ojProbe.cls += entry.value
      }
    }).observe({ type: 'layout-shift', buffered: true })
  } catch {
    /* 同上 */
  }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.duration > window.__ojProbe.inp) window.__ojProbe.inp = entry.duration
      }
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 })
  } catch {
    /* 同上 */
  }
}

/** 仅改写 HTML 文档 <head>，不改磁盘上的任何文件。 */
function rewriteHead(html, opts) {
  let out = html
  if (opts.preloadLcp) {
    out = out.replace(
      /<head([^>]*)>/i,
      (match) =>
        `${match}\n<link rel="preload" as="image" href="/image/slide0.jpg" fetchpriority="high">`,
    )
  }
  if (opts.asyncSemantic) {
    out = out.replace(
      /<link\s+rel="stylesheet"\s+href="([^"]*semantic\.min\.css[^"]*)"\s*>/i,
      (match, href) =>
        `<link rel="preload" as="style" href="${href}" onload="this.onload=null;this.rel='stylesheet'"><noscript>${match}</noscript>`,
    )
  }
  return out
}

const GROUPS = [
  { variant: 'legacy', name: 'control', preloadLcp: false, asyncSemantic: false },
  { variant: 'legacy', name: 'combined', preloadLcp: true, asyncSemantic: true },
  { variant: 'gray', name: 'control', preloadLcp: false, asyncSemantic: false },
  { variant: 'gray', name: 'preload-lcp', preloadLcp: true, asyncSemantic: false },
  { variant: 'gray', name: 'async-semantic', preloadLcp: false, asyncSemantic: true },
  { variant: 'gray', name: 'combined', preloadLcp: true, asyncSemantic: true },
]

const chromePath =
  process.env.OJ_CHROME_PATH ??
  (existsSync('/snap/bin/chromium') ? '/snap/bin/chromium' : undefined)
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
})

const lines = []
const results = []
let configRestored = false
let currentVariant = null

lines.push('G2 / L11 · 遗留公共壳 LCP 治理可行性探针（不落盘公共壳）')
lines.push('日期：2026-11-21    环境：dev 127.0.0.1:8080 / myoj_dev / 当前空库')
lines.push('节流：Slow 4G（下行 1.6 Mbps / 上行 750 Kbps / RTT 150ms）+ CPU 4× 降速（CDP）')
lines.push(`每组有效运行 ${RUNS} 次，p75 = nearest-rank；control 组同样经 route 原样 fulfill`)
lines.push('')
lines.push(
  '口径：绝对值受 route 机制影响，仅用于组间比较；绝对预算判定以 measure-web-vitals.mjs 为准。',
)
lines.push(
  '      asyncSemantic 组伴随 FOUC，属上界估计，不可直接上线（须内联 critical CSS 或 B11 退场）。',
)
lines.push('')

try {
  for (const group of GROUPS) {
    if (group.variant !== currentVariant) {
      await writeGrayConfig(group.variant === 'gray')
      await new Promise((resolve) => setTimeout(resolve, 2500)) // 等待 PHP opcache 生效
      currentVariant = group.variant
    }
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
        // 只拦截首页 HTML 文档；control 组也走同样链路但 body 原样返回。
        await page.route(
          (url) => url.href === BASE || (url.pathname === '/' && url.search === ''),
          async (route) => {
            const response = await route.fetch()
            let body = await response.text()
            const rewritten =
              group.preloadLcp || group.asyncSemantic ? rewriteHead(body, group) : body
            body = rewritten
            const headers = { ...response.headers() }
            delete headers['content-length']
            delete headers['content-encoding']
            await route.fulfill({ response, body, headers })
          },
        )
        await page.addInitScript(VITALS_INIT)
        const cdp = await context.newCDPSession(page)
        await cdp.send('Network.enable')
        await cdp.send('Network.emulateNetworkConditions', SLOW_4G)
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })

        await page.goto(BASE, { waitUntil: 'load', timeout: 90000 })
        const servedGray = await page.evaluate(() =>
          document.documentElement.outerHTML.includes('/static/app/assets/'),
        )
        const variantMatch = group.variant === 'gray' ? servedGray : !servedGray
        await page.waitForTimeout(2000)
        for (let i = 0; i < 3; i += 1) {
          await page.keyboard.press('Tab')
        }
        await page.waitForTimeout(400)
        const probe = await page.evaluate(() => window.__ojProbe)
        const record = {
          variant: group.variant,
          group: group.name,
          run,
          lcp: Math.round(probe.lcp * 10) / 10,
          inp: Math.round(probe.inp * 10) / 10,
          cls: Math.round(probe.cls * 10000) / 10000,
          lcpTag: probe.lcpTag,
          lcpCls: probe.lcpCls,
          lcpSrc: probe.lcpSrc,
          lcpSize: probe.lcpSize,
          variantMatch,
          consoleErrors,
          pageErrors,
          failedResources,
        }
        results.push(record)
        lines.push(
          `[${group.variant}/${group.name} #${run}] ${variantMatch ? 'MATCH' : 'MISMATCH'} ` +
            `LCP=${record.lcp}ms INP=${record.inp}ms CLS=${record.cls} ` +
            `lcpEl=${record.lcpTag}.${record.lcpCls ?? ''} size=${record.lcpSize} ` +
            `consoleErr=${consoleErrors.length} pageErr=${pageErrors.length} 4xx/5xx=${failedResources.length}`,
        )
      } catch (error) {
        lines.push(
          `[${group.variant}/${group.name} #${run}] RUN_FAIL ${String(error).slice(0, 200)}`,
        )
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

const summaries = GROUPS.map((group) => {
  const list = results.filter((r) => r.variant === group.variant && r.group === group.name)
  return {
    variant: group.variant,
    group: group.name,
    runs: list.length,
    variantMatches: list.every((r) => r.variantMatch === true),
    lcpP75: p75(list.map((r) => r.lcp)),
    inpP75: p75(list.map((r) => r.inp)),
    clsP75: p75(list.map((r) => r.cls)),
    lcpValues: list.map((r) => r.lcp),
    consoleErrors: list.reduce((n, r) => n + r.consoleErrors.length, 0),
    pageErrors: list.reduce((n, r) => n + r.pageErrors.length, 0),
    failedResources: list.reduce((n, r) => n + r.failedResources.length, 0),
    lcpElements: [...new Set(list.map((r) => `${r.lcpTag}.${r.lcpCls ?? ''}`))],
  }
})

lines.push('')
lines.push('=== p75 汇总（LCP 预算 ≤ 2500ms）===')
for (const s of summaries) {
  lines.push(
    `[${s.lcpP75 !== null && s.lcpP75 <= LCP_LIMIT_MS ? 'BUDGET_OK' : 'OVER'}] ` +
      `${s.variant}/${s.group}: runs=${s.runs}/${RUNS} LCP p75=${s.lcpP75}ms ` +
      `INP p75=${s.inpP75}ms CLS p75=${s.clsP75} ` +
      `variantMatch=${s.variantMatches} err=${s.consoleErrors + s.pageErrors} ` +
      `lcpEl=${s.lcpElements.join(',')}`,
  )
}
lines.push('')
lines.push('=== 相对 control 的改善幅度（组内对照，消除 route 机制偏差）===')
for (const variant of ['legacy', 'gray']) {
  const control = summaries.find((s) => s.variant === variant && s.group === 'control')
  for (const s of summaries.filter((x) => x.variant === variant && x.group !== 'control')) {
    if (control?.lcpP75 && s.lcpP75 !== null) {
      const delta = Math.round((control.lcpP75 - s.lcpP75) * 10) / 10
      const pct = Math.round((delta / control.lcpP75) * 1000) / 10
      lines.push(
        `  ${variant}/${s.group}: ${control.lcpP75}ms → ${s.lcpP75}ms  ` +
          `改善 ${delta}ms (${pct}%)  ${s.lcpP75 <= LCP_LIMIT_MS ? '达到 2.5s 预算' : '仍未达 2.5s 预算'}`,
      )
    }
  }
}
lines.push('')
lines.push('=== 局限（必须随结论引用）===')
lines.push('1. route 机制使绝对路径不可直接当生产结论；组间差值与改善幅度才是本探针的有效输出。')
lines.push(
  '2. asyncSemantic 组有 FOUC，是上界估计；可上线方案须补 critical CSS 内联并跑 D7 视觉回归。',
)
lines.push('3. dev 空库、单机 Chromium；V5 造数与生产只读观测复核仍为 G2 放行前置。')
lines.push(`4. 开关配置已恢复为显式全关：${configRestored}`)

mkdirSync(outDir, { recursive: true })
const txtPath = join(outDir, '2026-11-21-w1-l11-probe.txt')
const jsonPath = join(outDir, '2026-11-21-w1-l11-probe.json')
writeFileSync(txtPath, lines.join('\n') + '\n', 'utf8')
writeFileSync(
  jsonPath,
  JSON.stringify(
    {
      environment: 'dev / myoj_dev / empty data / single Chromium',
      throttling: 'Slow 4G + CPU 4x',
      runs: RUNS,
      lcpLimitMs: LCP_LIMIT_MS,
      caveat: 'absolute values affected by route interception; only inter-group deltas are valid',
      configRestored,
      summaries,
      raw: results,
    },
    null,
    2,
  ) + '\n',
  'utf8',
)
console.log(lines.join('\n'))
console.log(`\n报告：${txtPath}\n数据：${jsonPath}`)
