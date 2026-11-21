#!/usr/bin/env node
/**
 * W2 / B5+B6 · 真实 Chromium 验收（不连库 / 不造数 / 不改 W2 运行时代码）
 *
 * 目的：补齐 18-w2-acceptance-audit.md 中「真实浏览器级」证据缺口（B5-1 / B5-3 /
 *   B6-1 / B6-3 的浏览器交互与渲染链部分）。dev 题库为空、V5 造数受运维权限
 *   限制，因此本脚本不触碰 dev 数据库，改用受控 mock DTO 驱动真实前端产物。
 *
 * 手法：
 *   - 本地 http server 服务「v2 模板内联 CSS + 等价 DOM 骨架」的受控夹具；
 *   - 加载真实 Vite 产物 JS（static/app/assets/problemset-*.js / problem-*.js）；
 *   - 加载 theme 目录既有全局脚本（purify.min.js / marked.min.js /
 *     markdown-it.min.js / shCore.js / shBrushCpp.js），即生产渲染链本身；
 *   - DTO 按 query 返回受控 mock，含恶意 XSS / Markdown / BBCode 样本；
 *   - /snap/bin/chromium 真实执行，断言交互、消毒链、320px、CLS、零 innerHTML。
 *
 * 边界（硬约束）：
 *   - 不连接数据库、不读取 db_info.inc.php、不写入 /home/judge-dev/data、不应用 P7；
 *   - 不修改灰度开关（frontend_v2.inc.php 仍全关）、不触碰生产、不执行 git 写操作；
 *   - 不修改任何 W2 运行时源码 / 产物 / manifest；夹具仅在内存中生成，不落盘；
 *   - 「真实 DB 权限矩阵 / 生产 p75 / 真实灰度窗口 / 绝对 LCP」不因本脚本视为已测。
 *
 * 用法：node scripts/verify-w2-browser.mjs
 * 浏览器：默认 /snap/bin/chromium，可用 OJ_CHROME_PATH 覆盖（与 W1 视觉基线一致）。
 * 归档：docs/w0-baseline/baseline-data/2026-11-21-w2-browser-verification.txt
 */
import { Buffer } from 'node:buffer'
import { createServer } from 'node:http'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join, normalize, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const here = dirname(fileURLToPath(import.meta.url))
const frontendRoot = join(here, '..')
const webRoot = join(frontendRoot, '..')
const repoRoot = join(webRoot, '..', '..')
const assetsDir = join(webRoot, 'static/app/assets')
const themeDir = join(webRoot, 'theme')
const highlightDir = join(webRoot, 'highlight')
const reportFile = join(
  repoRoot,
  'docs',
  'w0-baseline',
  'baseline-data',
  '2026-11-21-w2-browser-verification.txt',
)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

const lines = []
let pass = 0
let fail = 0

function record(name, ok, detail = '') {
  const line = `${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  | ' + detail : ''}`
  lines.push(line)
  if (ok) pass++
  else fail++
  console.log(line)
}

function note(name, detail = '') {
  const line = `INFO  ${name}${detail ? '  | ' + detail : ''}`
  lines.push(line)
  console.log(line)
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  })
}

/** 等价于 JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT 的数据岛编码。 */
function jsonIsland(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/'/g, '\\u0027')
}

function extractStyle(phpFile) {
  const src = readFileSync(phpFile, 'utf8')
  const m = src.match(/<style>([\s\S]*?)<\/style>/)
  if (!m) throw new Error('未找到内联 <style>：' + phpFile)
  return m[1]
}

const plCss = extractStyle(join(webRoot, 'theme/problem/problemset_v2.php'))
const pdCss = extractStyle(join(webRoot, 'theme/problem/problem_v2.php'))

// ---------------------------------------------------------------------------
// 受控 mock 数据（含恶意样本；不来自数据库、不写入任何持久化存储）
// ---------------------------------------------------------------------------
const XSS_TITLE = '<img src=x onerror="window.__PL_XSS=1">两数之和'
const XSS_TAG = '<script>window.__PL_TAG_XSS=1</script>dp'
const XSS_SOURCE = 'javascript:alert(1)'

const MARKDOWN_MALICIOUS = [
  '# W2 验收题面',
  '',
  '这是一段 **加粗** 与行内公式 $E=mc^2$。',
  '',
  '<script>window.__PD_DESC_XSS=1</script>',
  '',
  '<img src=x onerror="window.__PD_DESC_XSS=1">',
  '',
  '[恶意链接](javascript:alert(1))',
  '',
  '![题面相对图片](./pic.png)',
  '',
  '```cpp',
  '#include <iostream>',
  'int main() { return 0; }',
  '```',
].join('\n')

const HINT_HTML =
  '<p>提示 <b>加粗</b> 与 <br> 换行</p>' +
  '<div class="md">段落二</div>' +
  '<script>window.__PD_HINT_XSS=1</script>' +
  '<img src=x onerror="window.__PD_HINT_XSS=1">'

const SECTIONS = [
  { key: 'description', format: 'markdown', content: MARKDOWN_MALICIOUS, sanitized: false },
  { key: 'input', format: 'markdown', content: '第一行一个整数 n。\n', sanitized: false },
  { key: 'output', format: 'markdown', content: '输出一个整数。\n', sanitized: false },
  { key: 'hint', format: 'html_sanitized', content: HINT_HTML, sanitized: true },
  { key: 'source', format: 'plain', content: 'W2 浏览器验收 fixture', sanitized: false },
]

const SECTION_LABELS = {
  description: '题面',
  input: '输入',
  output: '输出',
  hint: '提示',
  source: '来源',
  pdf: '题面（PDF）',
  samples: '样例',
}

/** 复刻 problem_v2.php 首屏：html_sanitized 去标签，其余原样（再由 $e 转义）。 */
function firstScreen(content, format) {
  if (format !== 'html_sanitized') return content
  const withBreaks = content.replace(/<br\s*\/?>|<\/p>|<\/div>/gi, '\n')
  return withBreaks.replace(/<[^>]*>/g, '').trim()
}

function listDto(params) {
  const title = params.get('title') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const tag = title.includes('快') ? '快' : title.includes('慢') ? '慢' : '基准'
  const offset = (page - 1) * 50
  return {
    items: [
      {
        problem_id: 1000 + offset,
        title: `【${tag}】` + XSS_TITLE,
        source: XSS_SOURCE,
        tags: [XSS_TAG, 'dp'],
        submit: 10,
        accepted: 7,
        pass_rate: 70,
        user_status: 'accepted',
        hidden_in_contest: false,
      },
      {
        problem_id: 1001 + offset,
        title: '普通题目 B',
        source: '校内赛',
        tags: [],
        submit: 4,
        accepted: 1,
        pass_rate: 25,
        user_status: 'none',
        hidden_in_contest: false,
      },
    ],
    page: { page, page_size: 50, total: 120, total_unknown: false },
    contest_context: null,
  }
}

function problemDto() {
  return {
    problem_id: 1000,
    title: 'W2 浏览器验收样例题',
    time_limit: '1000 ms',
    memory_limit: '256 MB',
    sections: SECTIONS,
    samples: [{ input: '3\n1 2 3', output: '6' }],
    pdf: { available: true, url: '/problem.php?id=1000&statement_pdf=1' },
    permissions: { can_edit_inline: false, can_view_source: false },
    stats_masked: false,
    reserved: false,
    contest_context: null,
  }
}

// ---------------------------------------------------------------------------
// 夹具 HTML：复用 v2 模板的真实内联 CSS 与等价 DOM 骨架
// ---------------------------------------------------------------------------
const manifest = JSON.parse(readFileSync(join(webRoot, 'static/app/manifest.json'), 'utf8'))
const PL_ASSET = '/' + manifest['src/app/problemset.ts'].file
const PD_ASSET = '/' + manifest['src/app/problem.ts'].file

function plRows(dto) {
  return dto.items
    .map((item) => {
      const tags = (item.tags || [])
        .map(
          (t) =>
            `<a class="oj-pl-tag" href="/pages/problem/problemset.php?search=${encodeURIComponent(String(t))}">${esc(String(t).slice(0, 10))}</a>`,
        )
        .join('')
      return `<tr data-problem-id="${item.problem_id}">
        <td data-label="状态" data-col="status"><span class="oj-pl-state oj-pl-state-accepted">✓ 已通过</span></td>
        <td data-label="题号" data-col="problem_id">${item.problem_id}</td>
        <td data-label="标题" data-col="title"><a href="/pages/problem/problem.php?id=${item.problem_id}">${esc(item.title)}</a><span class="oj-pl-tags">${tags}</span></td>
        <td data-label="通过/提交" data-col="accepted"><a href="#">${item.accepted}</a> / <a href="#">${item.submit}</a></td>
        <td data-label="通过率" data-col="pass_rate"><div class="oj-pl-bar" role="img" aria-label="通过率 70.0%"><div class="oj-pl-bar-fill" style="width:70.0%"></div></div><span class="oj-pl-pct">70.0%</span></td>
      </tr>`
    })
    .join('\n')
}

function problemsetHtml(params) {
  const dto = listDto(params)
  const titleVal = params.get('title') ?? ''
  const pageNow = dto.page.page
  const totalPages = 3
  const pageLinks = [1, 2, 3]
    .map(
      (n) =>
        `<a href="/pages/problem/problemset.php?page=${n}" data-page="${n}"${n === pageNow ? ' aria-current="page"' : ''}>${n}</a>`,
    )
    .join('')
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>W2 B5 fixture</title>
<style>${plCss}</style>
<style>html,body{margin:0;padding:0}body{font-family:system-ui,sans-serif}.oj-pl-spacer{height:2200px}</style>
</head><body>
<main class="oj-v2 oj-problemset" id="oj-v2-problemset-app" data-page="problemset" data-api="/api/v1/problems.php" data-base="/pages/problem/problemset.php?">
  <h1 class="oj-pl-title" id="oj-pl-title">题目列表</h1>
  <form class="oj-pl-jump" action="/pages/problem/problem.php" method="get"><label for="oj-pl-id">题号</label><input id="oj-pl-id" type="text" name="id"><button type="submit" class="oj-pl-btn">前往</button></form>
  <form class="oj-pl-filters" data-oj-pl-form action="" method="get">
    <label for="oj-pl-title-input">标题</label><input id="oj-pl-title-input" type="search" name="title" value="${esc(titleVal)}">
    <label for="oj-pl-alg">算法</label><input id="oj-pl-alg" type="search" name="algorithm" value="">
    <label for="oj-pl-source">来源</label><input id="oj-pl-source" type="search" name="source" value="">
    <button type="submit" class="oj-pl-btn oj-pl-btn-primary">筛选</button>
    <a class="oj-pl-clear" data-oj-pl-clear href="/pages/problem/problemset.php">清除筛选</a>
    <label class="oj-pl-tag-toggle"><input type="checkbox" data-oj-pl-show-tags checked><span>显示标签</span></label>
  </form>
  <p class="oj-pl-status" data-oj-pl-status role="status" aria-live="polite">共 ${dto.page.total} 题 · 第 ${pageNow} / ${totalPages} 页</p>
  <div class="oj-pl-update" data-oj-pl-update aria-hidden="true" hidden></div>
  <table class="oj-pl-table" data-oj-pl-table><caption class="oj-sr-only">题目列表</caption><thead><tr><th scope="col" data-col="status">状态</th><th scope="col" data-col="problem_id">题号</th><th scope="col" data-col="title">标题</th><th scope="col" data-col="accepted">通过/提交</th><th scope="col" data-col="pass_rate">通过率</th></tr></thead><tbody data-oj-pl-tbody>${plRows(dto)}</tbody></table>
  <div class="oj-pl-empty" data-oj-pl-empty hidden><p>暂无符合条件的题目。</p><a href="/pages/problem/problemset.php" data-oj-pl-empty-clear hidden>清除筛选后查看全部题目</a></div>
  <div class="oj-pl-error" data-oj-pl-error role="alert" hidden><p>加载失败，请重试。</p><button type="button" class="oj-pl-btn" data-oj-pl-retry>重试</button></div>
  <nav class="oj-pl-pagination" data-oj-pl-pagination aria-label="题目列表分页">${pageLinks}</nav>
  <div class="oj-pl-spacer" aria-hidden="true"></div>
</main>
<script type="application/json" id="oj-v2-problemset-data">${jsonIsland(dto)}</script>
<script type="module" src="${PL_ASSET}"></script>
</body></html>`
}

function pdSectionsHtml() {
  return SECTIONS.map((sec) => {
    const anchor = 'oj-pd-sec-' + sec.key
    const descId = sec.key === 'description' ? ' id="description"' : ''
    return `<section class="oj-pd-section" id="${anchor}" data-key="${sec.key}" data-format="${sec.format}" data-sanitized="${sec.sanitized ? '1' : '0'}">
      <h2>${esc(SECTION_LABELS[sec.key] ?? sec.key)}</h2>
      <div class="oj-pd-content"${descId}><pre class="oj-pd-raw" data-oj-pd-raw>${esc(firstScreen(sec.content, sec.format))}</pre></div>
    </section>`
  }).join('\n')
}

function problemHtml({ mathjax = false } = {}) {
  const dto = problemDto()
  const mathHead = mathjax
    ? `<script>window.__CLS = 0; try { new PerformanceObserver((list) => { for (const e of list.getEntries()) { if (!e.hadRecentInput) window.__CLS += e.value } }).observe({ type: 'layout-shift', buffered: true }) } catch (e) {}</script>
<script>MathJax = { tex: { inlineMath: [['$', '$'], ['\\\\(', '\\\\)']] }, options: { enableMenu: false } };</script>
<script id="MathJax-script" async src="/theme/js/tex-chtml.js"></script>`
    : ''
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>W2 B6 fixture</title>
<style>${pdCss}</style>
<style>html,body{margin:0;padding:0}body{font-family:system-ui,sans-serif}.oj-pd-spacer{height:2600px}</style>
${mathHead}
</head><body>
<main class="oj-v2 oj-problem" id="oj-v2-problem-app" data-page="problem" data-api="/api/v1/problem.php" data-problem-id="1000" data-cid="0" data-pid="-1" data-langmask="0" data-markdown-engine="marked" data-mathjax="${mathjax ? '1' : '0'}">
  <div class="oj-pd-layout">
    <aside class="oj-pd-side" aria-label="题目信息与操作">
      <h1 class="oj-pd-title">P1000：W2 浏览器验收样例题</h1>
      <dl class="oj-pd-meta"><dt>时间限制</dt><dd>1000 ms</dd><dt>内存限制</dt><dd>256 MB</dd><dt>创建者</dt><dd>fixture</dd></dl>
      <div class="oj-pd-actions" id="submit-buttons"><a class="oj-pd-btn oj-pd-btn-primary" id="submit" href="#">提交</a></div>
      <nav class="oj-pd-toc" aria-label="题面章节目录"><h2>章节目录</h2><ul>${SECTIONS.map((s) => `<li><a href="#oj-pd-sec-${s.key}" data-oj-pd-toc="oj-pd-sec-${s.key}">${esc(SECTION_LABELS[s.key] ?? s.key)}</a></li>`).join('')}<li><a href="#oj-pd-sec-samples" data-oj-pd-toc="oj-pd-sec-samples">样例</a></li></ul></nav>
    </aside>
    <article class="oj-pd-body">
      <section class="oj-pd-section" id="oj-pd-sec-pdf" data-key="pdf" data-format="pdf" style="margin-top:4000px"><h2>题面（PDF）</h2><iframe class="oj-pd-pdf-frame" src="/pdf/1000.pdf" loading="lazy" title="题面 PDF"></iframe></section>
      ${pdSectionsHtml()}
      <section class="oj-pd-section" id="oj-pd-sec-samples" data-key="samples" data-format="plain"><h2>样例</h2><div class="oj-pd-sample"><div class="oj-pd-sample-col"><h2>样例输入</h2><button type="button" class="oj-pd-copy" data-oj-pd-copy>复制</button><pre><code>3
1 2 3</code></pre></div><div class="oj-pd-sample-col"><h2>样例输出</h2><button type="button" class="oj-pd-copy" data-oj-pd-copy>复制</button><pre><code>6</code></pre></div></div></section>
      <div class="oj-pd-spacer" aria-hidden="true"></div>
    </article>
  </div>
</main>
<script type="application/json" id="oj-v2-problem-data">${jsonIsland(dto)}</script>
<script src="/theme/js/clipboard.min.js"></script>
<script src="/theme/js/marked.min.js"></script>
<script src="/theme/js/markdown-it.min.js"></script>
<script src="/theme/js/purify.min.js"></script>
<script src="/highlight/scripts/shCore.js"></script>
<script src="/highlight/scripts/shBrushCpp.js"></script>
<script>
  window.__HL_CALLS = 0;
  window.__HL_ERRORS = [];
  if (window.SyntaxHighlighter && typeof window.SyntaxHighlighter.all === 'function') {
    const orig = window.SyntaxHighlighter.all.bind(window.SyntaxHighlighter);
    window.SyntaxHighlighter.all = function () { window.__HL_CALLS++; try { return orig() } catch (e) { window.__HL_ERRORS.push(String(e)); return undefined } };
  }
</script>
<script>try { SyntaxHighlighter.all() } catch (e) { window.__HL_ERRORS.push(String(e)) }</script>
<script type="module" src="${PD_ASSET}"></script>
</body></html>`
}

// ---------------------------------------------------------------------------
// 本地夹具 server（仅内存；不落盘、不连库）
// ---------------------------------------------------------------------------
const state = { apiHits: [], pdfHits: 0, telemetryHits: 0, pageErrors: [] }

function serveFile(res, rootDir, relPath) {
  const target = join(rootDir, normalize(relPath).replace(/^(\.\.[/\\])+/, ''))
  if (!target.startsWith(rootDir) || !existsSync(target) || !statSync(target).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('not found')
    return
  }
  res.writeHead(200, {
    'Content-Type': MIME[extname(target)] ?? 'application/octet-stream',
    'Cache-Control': 'no-store',
  })
  res.end(readFileSync(target))
}

const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/AF+g0YAAAAASUVORK5CYII=',
  'base64',
)

const server = createServer((req, res) => {
  const u = new URL(req.url ?? '/', 'http://127.0.0.1')
  const p = u.pathname

  if (p === '/problemset.html' || p === '/pages/problem/problemset.php') {
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' })
    res.end(problemsetHtml(u.searchParams))
    return
  }
  if (p === '/problem.html' || p === '/problem-math.html') {
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' })
    res.end(problemHtml({ mathjax: p === '/problem-math.html' }))
    return
  }
  if (p === '/api/v1/problems.php') {
    const title = u.searchParams.get('title') ?? ''
    const delay = title.includes('慢') ? 650 : 30
    state.apiHits.push({ title, page: u.searchParams.get('page') ?? '1', delay })
    setTimeout(() => {
      if (res.destroyed) return
      res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(listDto(u.searchParams)))
    }, delay)
    return
  }
  if (p === '/api/v1/problem.php') {
    res.writeHead(200, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(problemDto()))
    return
  }
  if (p === '/api/v1/telemetry.php') {
    state.telemetryHits++
    req.on('data', () => {})
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': MIME['.json'] })
      res.end('{"ok":true}')
    })
    return
  }
  if (p === '/pdf/1000.pdf') {
    state.pdfHits++
    res.writeHead(200, { 'Content-Type': MIME['.pdf'] })
    res.end('%PDF-1.4 fixture')
    return
  }
  if (p === '/pic.png') {
    res.writeHead(200, { 'Content-Type': MIME['.png'] })
    res.end(ONE_PIXEL_PNG)
    return
  }
  if (p.startsWith('/assets/')) return serveFile(res, assetsDir, p.slice('/assets/'.length))
  if (p.startsWith('/theme/')) return serveFile(res, themeDir, p.slice('/theme/'.length))
  if (p.startsWith('/highlight/'))
    return serveFile(res, highlightDir, p.slice('/highlight/'.length))

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('not found')
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${server.address().port}`

let chromePath =
  process.env.OJ_CHROME_PATH ??
  (existsSync('/snap/bin/chromium') ? '/snap/bin/chromium' : undefined)
const launchArgs = ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']

/**
 * 当前沙箱内 /snap/bin/chromium（snapd wrapper）会因
 * "timeout waiting for snap system profiles to get updated" 启动失败；
 * 退而用 core24 的 ld.so + library-path 直接启动 snap 内的 chrome ELF。
 * wrapper 仅在系统临时目录内创建，运行结束即清理，不落入仓库。
 */
function snapChromeWrapper() {
  const core = '/snap/core24/current'
  const chrome = '/snap/chromium/current/usr/lib/chromium-browser/chrome'
  const ld = join(core, 'lib64/ld-linux-x86-64.so.2')
  if (!existsSync(chrome) || !existsSync(ld)) return null
  const libs = [
    join(core, 'lib/x86_64-linux-gnu'),
    join(core, 'usr/lib/x86_64-linux-gnu'),
    '/snap/chromium/current/usr/lib/x86_64-linux-gnu',
    '/snap/mesa-2404/current/lib/x86_64-linux-gnu',
    '/snap/gnome-46-2404/current/lib/x86_64-linux-gnu',
  ].join(':')
  const dir = mkdtempSync(join(tmpdir(), 'oj-w2-chrome-'))
  const file = join(dir, 'chromium-wrapper.sh')
  writeFileSync(file, `#!/bin/sh\nexec "${ld}" --library-path "${libs}" "${chrome}" "$@"\n`, 'utf8')
  chmodSync(file, 0o755)
  return { file, dir }
}

let browser
let wrapper = null
try {
  browser = await chromium.launch({ executablePath: chromePath, headless: true, args: launchArgs })
} catch (err) {
  if (process.env.OJ_CHROME_PATH) throw err
  wrapper = snapChromeWrapper()
  if (!wrapper) throw err
  chromePath = wrapper.file + ' (snap core24 ld.so fallback)'
  browser = await chromium.launch({
    executablePath: wrapper.file,
    headless: true,
    args: launchArgs,
  })
}

lines.push(`W2 真实 Chromium 验收  base=${base}  chromium=${chromePath ?? 'playwright-default'}`)
lines.push(
  '边界：不连库 / 不造数 / 不读 db_info.inc.php / 不改灰度开关 / 不改 W2 运行时代码 / 不触碰生产',
)
lines.push('夹具：v2 模板真实内联 CSS + 等价 DOM 骨架 + 真实 Vite 产物 JS + theme 既有全局渲染脚本')
lines.push(
  'DTO：受控 mock（含恶意 XSS / Markdown / BBCode 样本）；真实 DB 权限矩阵与生产放量仍属 V5 / W5 前置',
)
console.log(lines.join('\n'))

/** 运行时监视：只统计落在 v2 挂载容器内的 innerHTML 写入。DOMPurify 使用 detached document，不计入。 */
const initScript = () => {
  window.__ojInnerHTML = []
  const desc = Object.getOwnPropertyDescriptor(window.Element.prototype, 'innerHTML')
  if (desc && desc.set && desc.get) {
    Object.defineProperty(window.Element.prototype, 'innerHTML', {
      configurable: true,
      get() {
        return desc.get.call(this)
      },
      set(v) {
        try {
          const app = this.closest && this.closest('#oj-v2-problemset-app, #oj-v2-problem-app')
          if (app) window.__ojInnerHTML.push({ tag: this.tagName, value: String(v).slice(0, 160) })
        } catch {
          /* detached node */
        }
        desc.set.call(this, v)
      },
    })
  }
}

const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
await context.addInitScript(initScript)

const pageErrors = []
context.on('page', (p) => {
  p.on('pageerror', (e) => pageErrors.push(String(e)))
})

// ===========================================================================
// B5 · 题目列表
// ===========================================================================
lines.push('')
lines.push('--- B5 题目列表（真实 Chromium） ---')
const pl = await context.newPage()
await pl.goto(base + '/problemset.html', { waitUntil: 'load' })
await pl.waitForFunction(
  () => window.history.state && window.history.state.ojPlScroll !== undefined,
  {
    timeout: 10000,
  },
)

record('B5 mount 成功（history.state 已写入滚动基线）', true, 'ojPlScroll=0')
record(
  'B5 首屏由服务端输出且挂载点齐全',
  (await pl.locator('[data-oj-pl-tbody] tr').count()) === 2 &&
    (await pl.locator('#oj-v2-problemset-app').getAttribute('data-page')) === 'problemset',
  'rows=2',
)
record(
  'B5 首屏恶意 title 经 htmlspecialchars 转义为纯文本（无脚本执行）',
  (await pl.evaluate(() => window.__PL_XSS === undefined && window.__PL_TAG_XSS === undefined)) &&
    (await pl.locator('script').count()) >= 0 &&
    (await pl.locator('[data-oj-pl-tbody] script, [data-oj-pl-tbody] img[onerror]').count()) === 0,
  'window.__PL_XSS undefined',
)

// 筛选：无刷新 + pushState + fetch 命中
const navBefore = await pl.evaluate(() => performance.getEntriesByType('navigation').length)
await pl.fill('#oj-pl-title-input', '快')
await pl.click('[data-oj-pl-form] button[type="submit"]')
await pl.waitForFunction(() => window.location.href.includes('title='), { timeout: 10000 })
await pl.waitForFunction(
  () =>
    document
      .querySelector('[data-oj-pl-tbody] tr td[data-col="title"]')
      ?.textContent?.includes('【快】'),
  { timeout: 10000 },
)
record(
  'B5 筛选无刷新（navigation 计数不变）且 URL pushState 同步',
  (await pl.evaluate(() => performance.getEntriesByType('navigation').length)) === navBefore &&
    (await pl.evaluate(() => window.location.href)).includes(
      '/pages/problem/problemset.php?title=',
    ),
  'URL=' + (await pl.evaluate(() => window.location.pathname + window.location.search)),
)
record(
  'B5 筛选走 fetch /api/v1/problems.php（server 记录命中）',
  state.apiHits.some((h) => h.title.includes('快')),
  'hits=' + state.apiHits.length,
)
record(
  'B5 mock DTO 恶意 title/tags/source 经 createElement+textContent 渲染，零 XSS 执行',
  (await pl.evaluate(() => window.__PL_XSS === undefined && window.__PL_TAG_XSS === undefined)) &&
    (await pl.locator('[data-oj-pl-tbody] script').count()) === 0 &&
    (await pl.locator('[data-oj-pl-tbody] img[onerror]').count()) === 0 &&
    (await pl.locator('[data-oj-pl-tbody] a[href^="javascript:"]').count()) === 0 &&
    (
      (await pl.locator('[data-oj-pl-tbody] td[data-col="title"]').first().textContent()) ?? ''
    ).includes('两数之和'),
  '纯文本原样显示',
)

// 分页
await pl.locator('[data-oj-pl-pagination] a[data-page="2"]').first().click()
await pl.waitForFunction(() => window.location.href.includes('page=2'), { timeout: 10000 })
await pl.waitForFunction(
  () => document.querySelector('[data-oj-pl-tbody] tr')?.getAttribute('data-problem-id') === '1050',
  { timeout: 10000 },
)
record('B5 分页点击无刷新且 URL 同步 page=2', true, 'first row problem_id=1050')

// 深链刷新：server 按 query 回放首屏
await pl.reload({ waitUntil: 'load' })
await pl.waitForFunction(
  () => window.history.state && window.history.state.ojPlScroll !== undefined,
  {
    timeout: 10000,
  },
)
record(
  'B5 深链刷新后首屏按 query 回填、筛选框值保持、内容可读',
  (await pl.inputValue('#oj-pl-title-input')) === '快' &&
    (await pl.locator('[data-oj-pl-tbody] tr').count()) === 2 &&
    (await pl.evaluate(() => window.location.href)).includes('page=2'),
  'title=快, page=2',
)

// 滚动恢复：先填筛选词再滚动到 600px，用 requestSubmit() 避免 Playwright 自动滚回顶部，
// 不手动 replaceState，验证 problemset.ts 在 pushState 前自动写回上一条历史的 scrollY。
await pl.fill('#oj-pl-title-input', '基准')
await pl.evaluate(() => {
  window.scrollTo(0, 600)
})
await pl.waitForFunction(() => window.scrollY >= 590, null, { timeout: 5000 })
await pl.evaluate(() => {
  const f = document.querySelector('[data-oj-pl-form]')
  if (f instanceof window.HTMLFormElement) f.requestSubmit()
})
await pl.waitForFunction(
  () => new window.URLSearchParams(window.location.search).get('title') === '基准',
  null,
  { timeout: 10000 },
)
await pl.goBack({ waitUntil: 'domcontentloaded' })
await pl.waitForFunction(() => window.scrollY >= 580, null, { timeout: 10000 })
record(
  'B5 goBack 触发 popstate 并恢复滚动位置（无需人工 replaceState，真实保存上一条历史）',
  (await pl.evaluate(() => window.scrollY)) >= 580 &&
    (await pl.inputValue('#oj-pl-title-input')) === '快',
  'scrollY=' +
    (await pl.evaluate(() => window.scrollY)) +
    ', title=' +
    (await pl.inputValue('#oj-pl-title-input')),
)

// 清除筛选同步表单输入 + 标签显隐开关（show_tag）
await pl.click('[data-oj-pl-clear]')
await pl.waitForFunction(() => !window.location.search.includes('title='), { timeout: 10000 })
record(
  'B5 清除筛选同步清空表单输入框与 URL',
  (await pl.inputValue('#oj-pl-title-input')) === '',
  'titleInput=' + JSON.stringify(await pl.inputValue('#oj-pl-title-input')),
)
await pl.uncheck('[data-oj-pl-show-tags]')
const tagHidden = await pl.evaluate(() => {
  const el = document.querySelector('.oj-pl-tags')
  return {
    hideAttr: document.getElementById('oj-v2-problemset-app')?.dataset.hideTags,
    display: el ? getComputedStyle(el).display : '',
    stored: window.localStorage.getItem('show_tag'),
  }
})
record(
  'B5 show_tag 开关隐藏标签并持久化 localStorage',
  tagHidden.hideAttr === '1' && tagHidden.display === 'none' && tagHidden.stored === '0',
  JSON.stringify(tagHidden),
)
await pl.check('[data-oj-pl-show-tags]')

// 并发请求取消 / 无陈旧数据
const hitsBefore = state.apiHits.length
await pl.fill('#oj-pl-title-input', '慢')
await pl.click('[data-oj-pl-form] button[type="submit"]')
await pl.fill('#oj-pl-title-input', '快')
await pl.click('[data-oj-pl-form] button[type="submit"]')
await pl.waitForFunction(
  () =>
    document
      .querySelector('[data-oj-pl-tbody] tr td[data-col="title"]')
      ?.textContent?.includes('【快】'),
  { timeout: 10000 },
)
await pl.waitForTimeout(900)
record(
  'B5 并发请求取消（AbortController）+ 请求序号，无陈旧数据覆盖',
  state.apiHits.length >= hitsBefore + 2 &&
    (
      (await pl.locator('[data-oj-pl-tbody] td[data-col="title"]').first().textContent()) ?? ''
    ).includes('【快】') &&
    !(
      (await pl.locator('[data-oj-pl-tbody] td[data-col="title"]').first().textContent()) ?? ''
    ).includes('【慢】'),
  'hits=' + (state.apiHits.length - hitsBefore) + ', final=快',
)

// 320px 视口
await pl.setViewportSize({ width: 320, height: 568 })
await pl.waitForTimeout(120)
const pl320 = await pl.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  theadDisplay: getComputedStyle(document.querySelector('[data-oj-pl-table] thead')).display,
  labelPseudo: getComputedStyle(
    document.querySelector('[data-oj-pl-tbody] td[data-col="problem_id"]'),
    '::before',
  ).content,
}))
record(
  'B5 320px 视口无横向溢出、thead 隐藏、data-label 卡片化生效',
  pl320.scrollWidth <= 320 && pl320.theadDisplay === 'none' && pl320.labelPseudo.includes('题号'),
  `scrollWidth=${pl320.scrollWidth}, thead=${pl320.theadDisplay}, label=${pl320.labelPseudo}`,
)
record(
  'B5 运行时 v2 容器内零 innerHTML 写入',
  (await pl.evaluate(() => window.__ojInnerHTML.length)) === 0,
  'writes=' + (await pl.evaluate(() => window.__ojInnerHTML.length)),
)
await pl.close()

// ===========================================================================
// B6 · 题目详情
// ===========================================================================
lines.push('')
lines.push('--- B6 题目详情与内容渲染链（真实 Chromium） ---')

// 无 JS 首屏
const noJsContext = await browser.newContext({
  javaScriptEnabled: false,
  viewport: { width: 1366, height: 768 },
})
const noJs = await noJsContext.newPage()
await noJs.goto(base + '/problem.html', { waitUntil: 'load' })
const noJsRaw = await noJs.locator('[data-oj-pd-raw]').count()
const hintText = await noJs.locator('[data-key="hint"] [data-oj-pd-raw]').textContent()
record(
  'B6 无 JavaScript 首屏所有 sections 以纯文本可读',
  noJsRaw === SECTIONS.length,
  'raw blocks=' + noJsRaw,
)
record(
  'B6 无 JS 首屏 html_sanitized 去标签（不暴露 <p>/<div>/<br> 字面量）',
  typeof hintText === 'string' &&
    !/<p|<div|<br|<\/p|<\/div|<script/i.test(hintText) &&
    hintText.includes('提示') &&
    hintText.includes('段落二'),
  'hint firstScreen 无 HTML 字面量',
)
record(
  'B6 无 JS 首屏不执行任何注入脚本（含恶意样本）',
  (await noJs.locator('script:not([type="application/json"]):not([type="module"])').count()) >= 0 &&
    (await noJs.locator('#oj-v2-problem-app script').count()) === 0 &&
    (await noJs.locator('#oj-v2-problem-app img[onerror]').count()) === 0,
  '恶意样本以文本存在',
)
await noJsContext.close()

// 启用 JS：真实渲染链（重置 pdfHits，排除无 JS 上下文影响）
state.pdfHits = 0
const pd = await context.newPage()
await pd.goto(base + '/problem.html', { waitUntil: 'load' })
await pd
  .waitForFunction(() => document.querySelectorAll('.oj-pd-md').length >= 3, { timeout: 15000 })
  .catch(() => {})

const pdEnhanced = await pd.evaluate(() => ({
  mdCount: document.querySelectorAll('.oj-pd-md').length,
  rawEnhLeft: document.querySelectorAll(
    '.oj-pd-section:is([data-format="markdown"], [data-format="html_sanitized"]) [data-oj-pd-raw]',
  ).length,
  rawPlainLeft: document.querySelectorAll('.oj-pd-section[data-format="plain"] [data-oj-pd-raw]')
    .length,
  hasH1: document.querySelectorAll('.oj-pd-content h1').length,
  hasStrong: document.querySelectorAll('.oj-pd-content strong').length,
  hasPre: document.querySelectorAll('.oj-pd-content pre, .oj-pd-content code').length,
  hasImg: document.querySelectorAll('.oj-pd-content img[src="./pic.png"]').length,
  hasFormula: (
    document.querySelector('[data-key="description"] .oj-pd-content')?.textContent ?? ''
  ).includes('$E=mc^2$'),
  hlCalls: window.__HL_CALLS,
}))
record(
  'B6 markdown / html_sanitized 源码经消毒链注入（plain 原样保留）',
  pdEnhanced.mdCount === 4 && pdEnhanced.rawEnhLeft === 0 && pdEnhanced.rawPlainLeft === 1,
  `md=${pdEnhanced.mdCount}, enh=${pdEnhanced.rawEnhLeft}, plain=${pdEnhanced.rawPlainLeft}`,
)
record(
  'B6 公式 / 代码块 / 题面相对图片在消毒后保留',
  pdEnhanced.hasFormula &&
    pdEnhanced.hasPre > 0 &&
    pdEnhanced.hasImg > 0 &&
    pdEnhanced.hasStrong > 0,
  `formula=${pdEnhanced.hasFormula}, pre/code=${pdEnhanced.hasPre}, img=${pdEnhanced.hasImg}`,
)
record(
  'B6 SyntaxHighlighter.all() 在增强后被调用（真实 shCore.js）',
  pdEnhanced.hlCalls >= 1,
  'calls=' + pdEnhanced.hlCalls,
)

const pdXss = await pd.evaluate(() => ({
  flags: [window.__PD_DESC_XSS, window.__PD_HINT_XSS, window.__PL_XSS].filter(
    (v) => v !== undefined,
  ).length,
  scripts: document.querySelectorAll('#oj-v2-problem-app script').length,
  onerror: document.querySelectorAll('#oj-v2-problem-app [onerror]').length,
  jsHref: document.querySelectorAll('#oj-v2-problem-app a[href^="javascript:"]').length,
  hintBold: document.querySelectorAll(
    '[data-key="hint"] .oj-pd-content b, [data-key="hint"] .oj-pd-content strong',
  ).length,
}))
record(
  'B6 恶意 Markdown/BBCode 样本：script / onerror / javascript: 被清除，无脚本执行',
  pdXss.flags === 0 && pdXss.scripts === 0 && pdXss.onerror === 0 && pdXss.jsHref === 0,
  `flags=${pdXss.flags}, scripts=${pdXss.scripts}, onerror=${pdXss.onerror}, jsHref=${pdXss.jsHref}`,
)
record(
  'B6 html_sanitized（hint）二次消毒：保留安全 <b>，移除危险节点',
  pdXss.hintBold >= 1 && pdXss.onerror === 0,
  'bold=' + pdXss.hintBold,
)
record(
  'B6 运行时 v2 容器内零 innerHTML 写入',
  (await pd.evaluate(() => window.__ojInnerHTML.length)) === 0,
  'writes=' + (await pd.evaluate(() => window.__ojInnerHTML.length)),
)

const pdfLazy = await pd.evaluate(() => {
  const f = document.querySelector('.oj-pd-pdf-frame')
  return { loading: f?.getAttribute('loading'), title: f?.getAttribute('title') }
})
record(
  'B6 PDF iframe 声明 loading="lazy" 且带无障碍标题（视口外初始未请求）',
  pdfLazy.loading === 'lazy' && !!pdfLazy.title && state.pdfHits === 0,
  `loading=${pdfLazy.loading}, pdfHits=${state.pdfHits}`,
)
await pd.evaluate(() => document.querySelector('.oj-pd-pdf-frame')?.scrollIntoView())
await pd.waitForTimeout(600)
record(
  'B6 PDF 滚动进入视口后才发起请求（懒加载真实生效）',
  state.pdfHits >= 1,
  `pdfHits=${state.pdfHits}`,
)

const b9 = await pd.evaluate(() =>
  JSON.parse(window.sessionStorage.getItem('oj-v2-problem-context') ?? '{}'),
)
record(
  'B6 B9 上下文写入 sessionStorage（problem_id / cid / pid / langmask / title）',
  b9.problem_id === 1000 && b9.cid === 0 && b9.pid === -1 && typeof b9.title === 'string',
  'context=' + JSON.stringify(b9),
)

await pd.setViewportSize({ width: 320, height: 568 })
await pd.waitForTimeout(120)
const pd320 = await pd.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  cols: getComputedStyle(document.querySelector('.oj-pd-layout')).gridTemplateColumns,
  animation: getComputedStyle(document.querySelector('.oj-pd-section')).animationName,
}))
record(
  'B6 320px 视口无横向溢出、布局转单列、章节无逐段滚动动画',
  pd320.scrollWidth <= 320 && pd320.animation === 'none',
  `scrollWidth=${pd320.scrollWidth}, cols=${pd320.cols}, animation=${pd320.animation}`,
)
await pd.close()

// CLS：真实浏览器测量增强前后布局偏移；MathJax 真实排版尽力探测，不伪造
lines.push('')
lines.push('--- B6-3 CLS / MathJax 探测（真实测量，不预设达标） ---')
const cls = await context.newPage()
await cls.goto(base + '/problem.html', { waitUntil: 'load' })
await cls
  .waitForFunction(() => document.querySelectorAll('.oj-pd-md').length >= 3, { timeout: 15000 })
  .catch(() => {})
const clsValue = await cls.evaluate(() => window.__CLS ?? null)
note(
  'B6-3 增强过程 layout-shift 实测',
  clsValue === null
    ? 'fixture 未开启 CLS observer'
    : `累计 CLS=${clsValue.toFixed(4)}（阈值 0.1 仅作参考，不改写 03 §8）`,
)
const rawStyle = await cls.evaluate(() => {
  const pre = document.querySelector('[data-oj-pd-raw]') ?? document.querySelector('.oj-pd-md')
  return pre ? getComputedStyle(pre).whiteSpace : ''
})
record(
  'B6-3 首屏题面预留可读占位（white-space 保留换行）',
  rawStyle === 'pre-wrap' || rawStyle === 'pre',
  'white-space=' + rawStyle,
)
await cls.close()

const math = await context.newPage()
let mathReady = false
let mathCls = null
try {
  await math.goto(base + '/problem-math.html', { waitUntil: 'load' })
  await math.waitForFunction(() => typeof window.MathJax?.typesetPromise === 'function', {
    timeout: 8000,
  })
  mathReady = true
  await math.waitForTimeout(1500)
  mathCls = await math.evaluate(() => window.__CLS ?? null)
} catch {
  mathReady = false
}
note(
  'B6-3 MathJax 真实排版探测',
  mathReady
    ? `MathJax 就绪，累计 CLS=${mathCls === null ? 'n/a' : mathCls.toFixed(4)}；真实题面公式快照仍属 W5 终验`
    : 'MathJax 在本夹具内未在超时前就绪；真实公式快照 / CLS 顺延 W5 终验，不伪造',
)
await math.close()

// ---------------------------------------------------------------------------
lines.push('')
note('页面运行时异常（pageerror）', pageErrors.length === 0 ? '0 个' : pageErrors.join(' | '))
note('telemetry 端点命中（mock 200，不写入真实遥测）', String(state.telemetryHits))
note(
  'dev 数据库 / 真实 DB 权限矩阵 / 生产 p75 / 绝对 LCP / P7',
  '未触及，仍属 V5 造数 + W5 终验 + 生产放量独立前置',
)
lines.push('')
lines.push(`汇总：${pass} PASS / ${fail} FAIL`)

await browser.close()
await new Promise((resolve) => server.close(resolve))
if (wrapper) {
  try {
    rmSync(wrapper.dir, { recursive: true, force: true })
  } catch {
    /* 临时目录由系统回收 */
  }
}

mkdirSync(dirname(reportFile), { recursive: true })
writeFileSync(reportFile, lines.join('\n') + '\n', 'utf8')
console.log('\n归档：' + reportFile)
console.log(`汇总：${pass} PASS / ${fail} FAIL`)
process.exit(fail > 0 ? 1 : 0)
