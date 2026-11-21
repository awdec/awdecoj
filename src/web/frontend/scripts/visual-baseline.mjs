#!/usr/bin/env node
/**
 * W1 / L10 · B2 视觉回归基线（QUA-04 / QUA-05 / DoD 视觉矩阵）。
 *
 * 真实 Chromium 对 Storybook story 截图，覆盖：
 *   浅色/深色（colorScheme）× 桌面 1366×768 / 移动 320×568 × 减少动态效果（reducedMotion）
 *   长内容由 Design System/Catalog story 承担；其余 story 各留一张默认基线。
 * 时间以 addInitScript 固定 Date.now，避免倒计时逐秒变化导致基线不可复现。
 *
 * 用法：
 *   node scripts/visual-baseline.mjs              # 生成/刷新基线
 *   node scripts/visual-baseline.mjs --check      # 重截并与基线逐字节比对（sha256）
 * 浏览器：默认 /snap/bin/chromium，可用 OJ_CHROME_PATH 覆盖。
 */
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = fileURLToPath(new URL('.', import.meta.url))
const siteRoot = join(here, '..', 'storybook-static')
const repoRoot = join(here, '..', '..', '..', '..')
const baselineDir = join(repoRoot, 'docs', 'w0-baseline', 'visual-baseline')
const reportFile = join(
  repoRoot,
  'docs',
  'w0-baseline',
  'baseline-data',
  '2026-11-21-w1-visual-baseline.txt',
)
const checkMode = process.argv.includes('--check')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
}

function serve() {
  const server = createServer((req, res) => {
    let pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname)
    if (pathname === '/' || pathname === '') pathname = '/index.html'
    const target = join(siteRoot, normalize(pathname).replace(/^(\.\.[/\\])+/, ''))
    if (!target.startsWith(siteRoot) || !existsSync(target) || !statSync(target).isFile()) {
      res.writeHead(404)
      res.end('not found')
      return
    }
    res.writeHead(200, {
      'Content-Type': MIME[extname(target)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    res.end(readFileSync(target))
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

const index = JSON.parse(readFileSync(join(siteRoot, 'index.json'), 'utf8'))
const allStories = Object.values(index.entries).filter((e) => e.type === 'story')
const MATRIX_IDS = new Set([
  'design-system-catalog--catalog-story',
  'motion-motionprovider--reduced-motion-story',
])
const THEMES = ['light', 'dark']
const VIEWPORTS = [
  { name: 'desktop', width: 1366, height: 768 },
  { name: 'mobile', width: 320, height: 568 },
]
const MOTIONS = [
  { name: 'full', value: 'no-preference' },
  { name: 'reduced', value: 'reduce' },
]

const jobs = []
for (const story of allStories) {
  if (MATRIX_IDS.has(story.id)) {
    for (const theme of THEMES) {
      for (const viewport of VIEWPORTS) {
        for (const motion of MOTIONS) {
          jobs.push({ story, theme, viewport, motion })
        }
      }
    }
  } else {
    jobs.push({ story, theme: 'light', viewport: VIEWPORTS[0], motion: MOTIONS[0] })
  }
}

mkdirSync(baselineDir, { recursive: true })
mkdirSync(join(reportFile, '..'), { recursive: true })
const manifestPath = join(baselineDir, 'manifest.json')
const existing =
  checkMode && existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {}
const byName = new Map(Object.values(existing).map((entry) => [entry.file, entry]))

const server = await serve()
const base = `http://127.0.0.1:${server.address().port}`
const chromePath =
  process.env.OJ_CHROME_PATH ??
  (existsSync('/snap/bin/chromium') ? '/snap/bin/chromium' : undefined)
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
})

function probeText(probe) {
  return probe.present
    ? `transform=${probe.transform} opacity=${probe.opacity} duration=${probe.transitionDuration}`
    : '无 data-oj-reveal 元素'
}

const lines = []
const manifest = {}
let diffs = 0
let overflowFailures = 0

lines.push(`W1 / L10 · B2 视觉回归基线（${checkMode ? '复测 --check' : '生成'}）`)
lines.push('日期：2026-11-21    浏览器：系统 Chromium（headless）')
lines.push(
  `矩阵：${MATRIX_IDS.size} 个 story × 浅/深 × 桌面(1366×768)/移动(320×568) × 完整/减少动效，其余 story 各 1 张默认基线`,
)
lines.push(`截图总数：${jobs.length}；时间已固定（Date.now 冻结），倒计时文本可复现`)
lines.push(
  '说明：full / reduced 的静态截图可能同 sha（入场动画在截图时已结束），降级是否生效以「动效探针」的 transform / transition-duration 与组件测试 isMotionAllowed 为准。',
)
lines.push('')

try {
  for (const job of jobs) {
    const name = `${job.story.id}__${job.theme}__${job.viewport.name}__${job.motion.name}.png`
    const context = await browser.newContext({
      viewport: { width: job.viewport.width, height: job.viewport.height },
      colorScheme: job.theme,
      reducedMotion: job.motion.value,
      deviceScaleFactor: 1,
    })
    const page = await context.newPage()
    try {
      await page.addInitScript(() => {
        const fixed = new Date('2026-11-21T09:00:00+08:00').getTime()
        Date.now = () => fixed
      })
      await page.goto(`${base}/iframe.html?id=${encodeURIComponent(job.story.id)}&viewMode=story`, {
        waitUntil: 'load',
        timeout: 30000,
      })
      await page.waitForFunction(
        () => {
          const root = document.querySelector('#storybook-root')
          return root !== null && root.children.length > 0
        },
        { timeout: 15000 },
      )
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(120)
      const motionProbe = await page.evaluate(() => {
        const element = document.querySelector('[data-oj-reveal]')
        if (element === null) return { present: false }
        const style = getComputedStyle(element)
        return {
          present: true,
          transform: style.transform,
          opacity: style.opacity,
          transitionDuration: style.transitionDuration,
        }
      })
      const shot = await page.screenshot({ fullPage: true })
      const sha = createHash('sha256').update(shot).digest('hex')
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      const ok = overflow.scrollWidth <= overflow.clientWidth + 1
      if (!ok) overflowFailures += 1

      if (checkMode) {
        const before = byName.get(name)
        const same = before !== undefined && before.sha256 === sha
        if (!same) diffs += 1
        lines.push(
          `[${same ? 'SAME' : 'DIFF'}] ${name}  ${shot.length} B  sha=${sha.slice(0, 16)}  横向溢出=${ok ? '无' : `有(${overflow.scrollWidth}>${overflow.clientWidth})`}  动效探针=${probeText(motionProbe)}`,
        )
      } else {
        writeFileSync(join(baselineDir, name), shot)
        lines.push(
          `[BASE] ${name}  ${shot.length} B  sha=${sha.slice(0, 16)}  横向溢出=${ok ? '无' : `有(${overflow.scrollWidth}>${overflow.clientWidth})`}  动效探针=${probeText(motionProbe)}`,
        )
      }
      manifest[name] = {
        file: name,
        storyId: job.story.id,
        story: `${job.story.title} / ${job.story.name}`,
        theme: job.theme,
        viewport: `${job.viewport.width}x${job.viewport.height}`,
        motion: job.motion.name,
        sha256: sha,
        bytes: shot.length,
        noHorizontalOverflow: ok,
        motionProbe,
      }
    } catch (error) {
      diffs += 1
      lines.push(`[ERROR] ${name}: ${String(error).slice(0, 200)}`)
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
  await new Promise((resolve) => server.close(resolve))
}

if (!checkMode) {
  mkdirSync(baselineDir, { recursive: true })
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
}

const gatePass = checkMode ? diffs === 0 && overflowFailures === 0 : overflowFailures === 0
lines.push('')
lines.push(
  checkMode
    ? `汇总：比对 ${jobs.length} 张，差异 ${diffs} 张，横向溢出 ${overflowFailures} 项；门禁：${gatePass ? 'PASS' : 'FAIL'}`
    : `汇总：生成 ${jobs.length} 张基线，横向溢出 ${overflowFailures} 项；门禁：${gatePass ? 'PASS' : 'FAIL'}`,
)
writeFileSync(reportFile, lines.join('\n') + '\n', 'utf8')
console.log(lines.join('\n'))
console.log(`\n基线目录：${baselineDir}\n报告：${reportFile}`)
process.exit(gatePass ? 0 : 1)
