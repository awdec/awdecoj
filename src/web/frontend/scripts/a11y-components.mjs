#!/usr/bin/env node
/**
 * W1 / L10 · B2 组件级 axe 门禁（QUA-02）。
 *
 * 对 Storybook 静态站点的每一个 story 单独打开 iframe，在真实 Chromium 中执行
 * axe-core（WCAG 2.0/2.1/2.2 A/AA），按组件输出违规清单。
 * 判定：serious + critical = 0（分批计划 §5 B2 验收标准）。
 *
 * 用法：node scripts/a11y-components.mjs [--out <报告路径>]
 * 依赖：先执行 npx storybook build -o storybook-static
 * 浏览器：默认 /snap/bin/chromium，可用 OJ_CHROME_PATH 覆盖。
 */
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = fileURLToPath(new URL('.', import.meta.url))
const siteRoot = join(here, '..', 'storybook-static')
const repoRoot = join(here, '..', '..', '..', '..')
const axeSource = readFileSync(join(here, '..', 'node_modules', 'axe-core', 'axe.min.js'), 'utf8')

const outArg = process.argv.indexOf('--out')
const outFile =
  outArg > -1 && process.argv[outArg + 1]
    ? process.argv[outArg + 1]
    : join(repoRoot, 'docs', 'w0-baseline', 'baseline-data', '2026-11-21-w1-component-axe.txt')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
}

function serve() {
  const server = createServer((req, res) => {
    let pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname)
    if (pathname === '/' || pathname === '') pathname = '/index.html'
    const target = join(siteRoot, normalize(pathname).replace(/^(\.\.[/\\])+/, ''))
    if (!target.startsWith(siteRoot) || !existsSync(target) || !statSync(target).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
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

const indexFile = join(siteRoot, 'index.json')
if (!existsSync(indexFile)) {
  console.error('缺少 storybook-static/index.json，请先执行 storybook build')
  process.exit(2)
}
const index = JSON.parse(readFileSync(indexFile, 'utf8'))
const stories = Object.values(index.entries).filter((entry) => entry.type === 'story')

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
const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })

const lines = []
const records = []
let seriousCount = 0
let criticalCount = 0
let minorModerate = 0
let renderFailures = 0

lines.push('W1 / L10 · B2 组件级 axe 报告（真实 Chromium + Storybook 静态站点）')
lines.push('日期：2026-11-21')
lines.push(
  `规则集：WCAG 2.0/2.1/2.2 A + AA（serious/critical 必须为 0）；story 数：${stories.length}`,
)
lines.push('')

try {
  for (const story of stories) {
    const page = await context.newPage()
    let rendered = true
    try {
      await page.goto(`${base}/iframe.html?id=${encodeURIComponent(story.id)}&viewMode=story`, {
        waitUntil: 'load',
        timeout: 30000,
      })
      rendered = await page
        .waitForFunction(
          () => {
            const root = document.querySelector('#storybook-root')
            return root !== null && root.children.length > 0
          },
          { timeout: 15000 },
        )
        .then(() => true)
        .catch(() => false)
      await page.evaluate(() => document.fonts.ready)
      await page.addScriptTag({ content: axeSource })
      const result = await page.evaluate(async () => {
        const run = await window.axe.run(document, {
          runOnly: {
            type: 'tag',
            values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
          },
        })
        return {
          violations: run.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            help: v.help,
            nodes: v.nodes.length,
            targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
          })),
          passes: run.passes.length,
          incomplete: run.incomplete.length,
          incompleteRules: run.incomplete.map((v) => v.id),
        }
      })
      const serious = result.violations.filter((v) => v.impact === 'serious').length
      const critical = result.violations.filter((v) => v.impact === 'critical').length
      minorModerate += result.violations.filter(
        (v) => v.impact === 'minor' || v.impact === 'moderate',
      ).length
      seriousCount += serious
      criticalCount += critical
      if (!rendered) renderFailures += 1
      const status = !rendered ? 'RENDER_FAIL' : serious + critical === 0 ? 'PASS' : 'FAIL'
      const summary = `[${status}] ${story.title} / ${story.name}  violations=${result.violations.length} serious=${serious} critical=${critical} passes=${result.passes} incomplete=${result.incomplete} [${result.incompleteRules.join(',')}]`
      lines.push(summary)
      for (const violation of result.violations) {
        lines.push(
          `    - ${violation.impact} ${violation.id}: ${violation.help} (${violation.nodes} 节点) ${violation.targets.join(' | ')}`,
        )
      }
      records.push({
        id: story.id,
        title: story.title,
        name: story.name,
        status,
        rendered,
        ...result,
      })
    } catch (error) {
      renderFailures += 1
      lines.push(`[ERROR] ${story.title} / ${story.name}: ${String(error).slice(0, 200)}`)
      records.push({ id: story.id, title: story.title, name: story.name, status: 'ERROR' })
    } finally {
      await page.close()
    }
  }
} finally {
  await context.close()
  await browser.close()
  await new Promise((resolve) => server.close(resolve))
}

const gatePass = seriousCount === 0 && criticalCount === 0 && renderFailures === 0
lines.push('')
lines.push(
  `汇总：story=${stories.length}  serious=${seriousCount}  critical=${criticalCount}  minor/moderate=${minorModerate}  渲染失败=${renderFailures}`,
)
lines.push(`门禁（axe 严重/致命 = 0 且全部 story 渲染成功）：${gatePass ? 'PASS' : 'FAIL'}`)

mkdirSync(join(outFile, '..'), { recursive: true })
writeFileSync(outFile, lines.join('\n') + '\n', 'utf8')
writeFileSync(
  outFile.replace(/\.txt$/, '.json'),
  JSON.stringify({ gatePass, serious: seriousCount, critical: criticalCount, records }, null, 2) +
    '\n',
  'utf8',
)
console.log(lines.join('\n'))
console.log(`\n报告：${outFile}`)
process.exit(gatePass ? 0 : 1)
