/**
 * W2 / B6 · 题目详情渐进增强入口（`frontend_v2.problem` 命中时由 frontend_v2_head() 注入）
 *
 * 设计要点：
 *  - server-first：首屏由 theme/problem/problem_v2.php 把 sections 以 htmlspecialchars 纯文本输出，
 *    无 JavaScript、manifest 缺失或挂载失败时题面 / 样例仍完整可读（D4）。
 *  - 统一渲染生命周期：markdown 源码 → marked/markdown-it → DOMPurify.sanitize → DOMParser 导入节点；
 *    html_sanitized 亦经 DOMPurify 二次消毒。**绝不把服务端返回的 content 直接 v-html / innerHTML**。
 *    任一环节（解析器 / DOMPurify / DOMParser）缺失即保留纯文本，不注入任何 HTML。
 *  - 复用 theme 目录既有全局脚本（marked / markdown-it / purify / SyntaxHighlighter / MathJax），
 *    不打包进 Vite 产物、不新增依赖，避开 98 KiB 混合期预算。
 *  - 样例复制、章节目录高亮、MathJax 排版、B9 上下文与滚动恢复。
 *  - telemetry 只在确认挂载容器存在后才安装：本模块被 home / problemset 作为共享 chunk 引用，
 *    绝不能在顶层安装，否则会给错误页面伪造 page_view。
 */
import '../styles/tokens.css'
import { createEntryMarker, FRONTEND_V2_VERSION } from './bootstrap'
import { installTelemetry } from './telemetry'

export const problemEntry = createEntryMarker('problem')

interface ProblemSection {
  key: string
  format: string
  content: string
  sanitized: boolean
}

interface ProblemDTO {
  problem_id: number
  title: string
  sections?: ProblemSection[]
  samples?: { input: string; output: string }[]
  pdf?: { available: boolean; url: string } | null
  contest_context?: { cid: number; pid: number; langmask: number } | null
}

/** theme 目录既有全局脚本的只读视图；不 import、不打包。 */
interface ContentGlobals {
  marked?: { parse: (src: string) => string | Promise<string> }
  markdownit?: () => { render: (src: string) => string }
  DOMPurify?: { sanitize: (dirty: string) => string }
  SyntaxHighlighter?: { all: () => void }
  MathJax?: { typesetPromise?: (els?: Element[]) => Promise<unknown> }
}

/** DOMPurify 输出 → inert DocumentFragment；全程不调用 innerHTML。 */
function sanitizedFragment(clean: string): DocumentFragment | null {
  try {
    const doc = new DOMParser().parseFromString('<div>' + clean + '</div>', 'text/html')
    const host = doc.body.firstElementChild
    if (host === null) return null
    const frag = document.createDocumentFragment()
    while (host.firstChild !== null) frag.appendChild(host.firstChild)
    return frag
  } catch {
    return null
  }
}

/**
 * markdown 源码 → 解析器 → 消毒后的 DocumentFragment。
 * 返回 null 表示任一环节不可用，调用方必须保留服务端纯文本。
 */
async function markdownFragment(
  source: string,
  engine: string,
  g: ContentGlobals,
): Promise<DocumentFragment | null> {
  if (g.DOMPurify === undefined || typeof g.DOMPurify.sanitize !== 'function') return null
  let html: unknown
  try {
    if (engine === 'markdown-it' && typeof g.markdownit === 'function') {
      html = g.markdownit().render(source)
    } else if (g.marked !== undefined && typeof g.marked.parse === 'function') {
      html = await g.marked.parse(source)
    } else if (typeof g.markdownit === 'function') {
      html = g.markdownit().render(source)
    } else {
      return null
    }
  } catch {
    return null
  }
  if (typeof html !== 'string') return null
  return sanitizedFragment(g.DOMPurify.sanitize(html))
}

function htmlFragment(source: string, g: ContentGlobals): DocumentFragment | null {
  if (g.DOMPurify === undefined || typeof g.DOMPurify.sanitize !== 'function') return null
  try {
    return sanitizedFragment(g.DOMPurify.sanitize(source))
  } catch {
    return null
  }
}

function selectPre(pre: HTMLElement): void {
  try {
    const range = document.createRange()
    range.selectNodeContents(pre)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  } catch {
    // 选中失败时保留可选中文本即可
  }
}

function mountProblem(): void {
  const app = document.getElementById('oj-v2-problem-app')
  if (app === null || app.dataset.page !== 'problem') return

  const telemetry = installTelemetry({
    page: 'problem',
    version: FRONTEND_V2_VERSION,
    endpoint: '/api/v1/telemetry.php',
  })

  // 绑定到非 nullable 常量：嵌套函数内控制流窄化不会保留。
  const root: HTMLElement = app
  const g = window as unknown as ContentGlobals
  const engine = root.dataset.markdownEngine ?? ''
  const dataNode = document.getElementById('oj-v2-problem-data')
  let dto: ProblemDTO | null = null
  if (dataNode !== null) {
    try {
      dto = JSON.parse(dataNode.textContent ?? '{}') as ProblemDTO
    } catch {
      dto = null
    }
  }
  const sections: ProblemSection[] = Array.isArray(dto?.sections) ? (dto?.sections ?? []) : []
  const contentByKey = new Map<string, string>()
  for (const section of sections) {
    if (section && typeof section.key === 'string' && typeof section.content === 'string') {
      contentByKey.set(section.key, section.content)
    }
  }

  /** 逐 section 渲染；成功才替换 .oj-pd-raw，失败一律保留纯文本。 */
  async function enhanceSections(): Promise<void> {
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('.oj-pd-section[data-format]'))
    let changed = false
    for (const section of nodes) {
      const format = section.dataset.format ?? ''
      if (format !== 'markdown' && format !== 'html_sanitized' && format !== 'bbcode') continue
      const key = section.dataset.key ?? ''
      const raw = section.querySelector<HTMLElement>('[data-oj-pd-raw]')
      if (raw === null) continue
      const source = contentByKey.get(key)
      if (source === undefined) continue
      let frag: DocumentFragment | null = null
      if (format === 'markdown') {
        frag = await markdownFragment(source, engine, g)
      } else if (format === 'html_sanitized') {
        frag = htmlFragment(source, g)
      }
      // bbcode：保持服务端纯文本，避免绕过消毒链注入。
      if (frag === null) continue
      const host = document.createElement('div')
      host.className = 'oj-pd-md'
      host.appendChild(frag)
      raw.replaceWith(host)
      changed = true
    }
    if (changed) {
      try {
        g.SyntaxHighlighter?.all?.()
      } catch {
        // 高亮失败不影响题面可读性
      }
      try {
        void g.MathJax?.typesetPromise?.()?.catch?.(() => undefined)
      } catch {
        // MathJax 未就绪时由首屏公式文本兜底
      }
    }
  }

  // MathJax 为 async 加载：若在增强完成后才就绪，补一次 typeset。
  if (app.dataset.mathjax === '1') {
    const mathScript = document.getElementById('MathJax-script')
    mathScript?.addEventListener(
      'load',
      () => {
        try {
          void g.MathJax?.typesetPromise?.()?.catch?.(() => undefined)
        } catch {
          // 静默
        }
      },
      { once: true },
    )
  }

  void enhanceSections().catch((error: unknown) => {
    telemetry.reportMountError(
      'problem: ' + (error instanceof Error ? error.message : 'enhance failed'),
    )
  })

  // 样例常驻复制按钮：优先 Clipboard API，失败时选中可选中文本并给出反馈。
  app.addEventListener('click', (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const button = target.closest<HTMLButtonElement>('[data-oj-pd-copy]')
    if (button === null) return
    const column = button.closest('.oj-pd-sample-col')
    const pre = column?.querySelector('pre')
    if (pre === null || pre === undefined) return
    const original = button.textContent ?? '复制'
    const text = pre.textContent ?? ''
    const feedback = (ok: boolean): void => {
      button.textContent = ok ? '已复制' : '请手动复制'
      window.setTimeout(() => {
        button.textContent = original
      }, 1500)
    }
    if (navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === 'function') {
      void navigator.clipboard.writeText(text).then(
        () => feedback(true),
        () => {
          selectPre(pre)
          feedback(false)
        },
      )
    } else {
      selectPre(pre)
      feedback(false)
    }
  })

  // 章节目录当前项高亮：只加 class，不改变任何锚点行为（B6 验收）。
  const tocLinks = Array.from(app.querySelectorAll<HTMLAnchorElement>('[data-oj-pd-toc]'))
  if (tocLinks.length > 0 && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const id = entry.target.id
          for (const link of tocLinks) {
            link.classList.toggle('is-current', link.dataset.ojPdToc === id)
          }
        }
      },
      { rootMargin: '-64px 0px -70% 0px' },
    )
    for (const section of app.querySelectorAll('.oj-pd-section[id]')) observer.observe(section)
  }

  // B9 铺路：保留题目上下文与滚动位置，供详情 ↔ 提交工作区切换时恢复。
  const context = {
    problem_id: Number(app.dataset.problemId ?? 0),
    cid: Number(app.dataset.cid ?? 0),
    pid: Number(app.dataset.pid ?? -1),
    langmask: Number(app.dataset.langmask ?? 0),
    title: app.querySelector('h1')?.textContent?.trim() ?? '',
  }
  try {
    sessionStorage.setItem('oj-v2-problem-context', JSON.stringify(context))
  } catch {
    // 隐私模式 / 配额不足时静默
  }

  let scrollTimer: number | undefined
  window.addEventListener(
    'scroll',
    () => {
      if (scrollTimer !== undefined) window.clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(() => {
        try {
          sessionStorage.setItem(
            'oj-v2-problem-scroll',
            JSON.stringify({ problem_id: context.problem_id, y: window.scrollY }),
          )
        } catch {
          // 静默
        }
      }, 200)
    },
    { passive: true },
  )

  const nav = performance.getEntriesByType('navigation')[0] as
    PerformanceNavigationTiming | undefined
  if (nav?.type === 'back_forward') {
    try {
      const saved = JSON.parse(sessionStorage.getItem('oj-v2-problem-scroll') ?? '{}') as {
        problem_id?: number
        y?: number
      }
      if (saved.problem_id === context.problem_id && typeof saved.y === 'number') {
        window.scrollTo(0, saved.y)
      }
    } catch {
      // 静默
    }
  }

  window.addEventListener('pagehide', () => telemetry.dispose(), { once: true })
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountProblem, { once: true })
} else {
  mountProblem()
}
