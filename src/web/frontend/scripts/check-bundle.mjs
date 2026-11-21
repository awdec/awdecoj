import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

/**
 * B1 产物门禁：manifest 完整性、内容 hash、文件存在性、体积预算。
 * 由 CI 在 npm run build 之后执行；失败返回非零退出码。
 */
const here = dirname(fileURLToPath(import.meta.url))
const outDir = join(here, '..', '..', 'static', 'app')
const manifestFile = join(outDir, 'manifest.json')

const ENTRIES = ['home', 'problemset', 'problem']
const MAX_INITIAL_JS_GZIP = 170 * 1024 // 主方案 §10.2：单页 gzip <= 170 KiB
const MAX_TOTAL_RAW = 98 * 1024 // 基线 983 KiB 的 +10% = 1,081 KiB，新增资源上限 98 KiB
const HASHED = /^assets\/[a-z][a-z0-9-]*-[A-Za-z0-9_-]{8,}\.(js|css)$/

const errors = []
const pass = (msg) => console.log(`  PASS  ${msg}`)
const fail = (msg) => errors.push(msg)

if (!existsSync(manifestFile)) {
  console.error(`  FAIL  manifest 不存在: ${manifestFile}`)
  process.exit(1)
}

let manifest
try {
  manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
} catch (error) {
  console.error(`  FAIL  manifest 解析失败: ${error.message}`)
  process.exit(1)
}
pass('manifest.json 存在且可解析')

const files = new Set()
for (const page of ENTRIES) {
  const key = `src/app/${page}.ts`
  const entry = manifest[key]
  if (!entry) {
    fail(`缺少入口 ${key}`)
    continue
  }
  if (entry.isEntry !== true) fail(`入口 ${key} 的 isEntry 不为 true`)
  if (!entry.file || !HASHED.test(entry.file)) {
    fail(`入口 ${key} 产物非 hash 命名: ${entry.file}`)
  } else {
    files.add(entry.file)
    pass(`入口 ${page} -> ${entry.file}`)
  }
  // Vite 把共享 JS/CSS 拆成独立 chunk，其余入口经 imports 间接引用；沿链递归收集。
  const seen = new Set()
  let entryCss = 0
  const collect = (nodeKey) => {
    if (seen.has(nodeKey)) return
    seen.add(nodeKey)
    const node = manifest[nodeKey]
    if (!node || typeof node !== 'object') return
    if (nodeKey !== key && node.file) {
      if (!HASHED.test(node.file)) fail(`入口 ${page} 依赖 chunk 非 hash 命名: ${node.file}`)
      else files.add(node.file)
    }
    for (const css of node.css ?? []) {
      if (!HASHED.test(css)) fail(`入口 ${page} 的 CSS 非 hash 命名: ${css}`)
      else {
        files.add(css)
        entryCss += 1
      }
    }
    for (const asset of node.assets ?? []) {
      if (!HASHED.test(asset)) fail(`入口 ${page} 的静态资源非 hash 命名: ${asset}`)
      else files.add(asset)
    }
    for (const imp of node.imports ?? []) {
      if (typeof imp === 'string') collect(imp)
    }
  }
  collect(key)
  if (entryCss === 0) fail(`入口 ${page} 沿 imports 链未找到任何 CSS`)
}

for (const rel of files) {
  if (!existsSync(join(outDir, rel))) fail(`产物缺失: ${rel}`)
}
if (files.size > 0) pass(`${files.size} 个产物文件全部存在`)

let jsRaw = 0
let jsGzip = 0
let cssRaw = 0
for (const rel of files) {
  if (!existsSync(join(outDir, rel))) continue
  const buf = readFileSync(join(outDir, rel))
  if (rel.endsWith('.js')) {
    jsRaw += buf.length
    jsGzip += gzipSync(buf).length
  } else if (rel.endsWith('.css')) {
    cssRaw += buf.length
  }
}
const totalRaw = jsRaw + cssRaw

console.log(`\n  初始 JS: raw ${jsRaw} B / gzip ${jsGzip} B (上限 ${MAX_INITIAL_JS_GZIP} B)`)
console.log(`  新增资源: raw ${totalRaw} B (上限 ${MAX_TOTAL_RAW} B)`)

if (jsGzip > MAX_INITIAL_JS_GZIP) fail('初始 JS gzip 超出 170 KiB 预算')
if (totalRaw > MAX_TOTAL_RAW) fail('混合期新增资源超出 98 KiB 预算')
if (jsRaw === 0) fail('未找到任何 JS 产物')

if (errors.length > 0) {
  for (const error of errors) console.error(`  FAIL  ${error}`)
  console.error(`\n  B1 产物门禁未通过（${errors.length} 项）`)
  process.exit(1)
}

console.log('\n  B1 产物门禁通过')
