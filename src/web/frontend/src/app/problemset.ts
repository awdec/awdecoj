/**
 * W2 / B5 · 题目列表渐进增强入口（`frontend_v2.problemset` 命中时由 frontend_v2_head() 注入）
 *
 * 设计要点：
 *  - server-first：首屏由 theme/problem/problemset_v2.php 完整输出表格 / 分页 / 筛选栏；
 *    本入口只拦截筛选与分页为无刷新更新，无 JavaScript 时表单与链接仍走真实 GET（D4）。
 *  - 纯原生 DOM，不引入 Vue / 新依赖，不新增 CSS 文件：避免挤压 98 KiB 混合期产物预算。
 *  - 所有动态内容用 createElement + textContent / setAttribute 构建，绝不 innerHTML（B5 XSS 回归）。
 *  - 请求可取消（AbortController）+ 请求序号忽略迟到响应；失败保留旧数据并显示错误态。
 *  - URL 同步（pushState / popstate）、滚动位置恢复、筛选深链可刷新。
 *  - telemetry 只在确认挂载容器存在后才安装：本模块可能被其他入口作为共享 chunk 加载，
 *    绝不能在顶层安装，否则会给错误页面伪造 page_view。
 */
import '../styles/tokens.css'
import { createEntryMarker, FRONTEND_V2_VERSION } from './bootstrap'
import { installTelemetry } from './telemetry'

export const problemsetEntry = createEntryMarker('problemset')

interface PageMeta {
  page: number
  page_size: number
  total: number
  total_unknown: boolean
}

interface ProblemItem {
  problem_id: number
  title: string
  source: string | null
  tags: string[]
  submit: number
  accepted: number
  pass_rate: number
  user_status: 'none' | 'attempted' | 'accepted'
  hidden_in_contest: boolean
}

interface ProblemListDTO {
  items: ProblemItem[]
  page: PageMeta
  contest_context: unknown
}

interface PlState {
  ojPlScroll?: number
  params?: string
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className !== undefined) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function percentText(item: ProblemItem): string {
  const sub = Number(item.submit) || 0
  const acc = Number(item.accepted) || 0
  const tenths = sub > 0 ? Math.floor((acc * 1000) / sub) : 0
  return Math.floor(tenths / 10) + '.' + (tenths % 10)
}

function statusText(status: ProblemItem['user_status']): { text: string; cls: string } {
  if (status === 'accepted') return { text: '✓ 已通过', cls: 'oj-pl-state-accepted' }
  if (status === 'attempted') return { text: '✗ 已尝试', cls: 'oj-pl-state-attempted' }
  return { text: '— 未尝试', cls: 'oj-pl-state-none' }
}

function buildRow(item: ProblemItem, columns: string[]): HTMLTableRowElement {
  const tr = el('tr')
  tr.dataset.problemId = String(item.problem_id)
  for (const col of columns) {
    const td = el('td')
    td.dataset.col = col
    switch (col) {
      case 'status': {
        const state = statusText(item.user_status)
        td.dataset.label = '状态'
        td.appendChild(el('span', 'oj-pl-state ' + state.cls, state.text))
        break
      }
      case 'problem_id':
        td.dataset.label = '题号'
        td.textContent = String(item.problem_id)
        break
      case 'title': {
        td.dataset.label = '标题'
        const link = el('a')
        link.href = '/pages/problem/problem.php?id=' + encodeURIComponent(String(item.problem_id))
        link.textContent = item.title
        td.appendChild(link)
        if (Array.isArray(item.tags) && item.tags.length > 0) {
          const tags = el('span', 'oj-pl-tags')
          for (const tag of item.tags) {
            const short = String(tag).slice(0, 10)
            const tagLink = el('a', 'oj-pl-tag', short)
            tagLink.href = '/pages/problem/problemset.php?search=' + encodeURIComponent(String(tag))
            tags.appendChild(tagLink)
          }
          td.appendChild(tags)
        }
        break
      }
      case 'accepted': {
        td.dataset.label = '通过/提交'
        const accLink = el('a', '', String(item.accepted))
        accLink.href =
          '/pages/submission/status.php?problem_id=' +
          encodeURIComponent(String(item.problem_id)) +
          '&jresult=4'
        const subLink = el('a', '', String(item.submit))
        subLink.href =
          '/pages/submission/status.php?problem_id=' + encodeURIComponent(String(item.problem_id))
        td.appendChild(accLink)
        td.appendChild(document.createTextNode(' / '))
        td.appendChild(subLink)
        break
      }
      case 'pass_rate': {
        td.dataset.label = '通过率'
        const pct = percentText(item)
        const bar = el('div', 'oj-pl-bar')
        bar.setAttribute('role', 'img')
        bar.setAttribute('aria-label', '通过率 ' + pct + '%')
        const fill = el('div', 'oj-pl-bar-fill')
        fill.style.width = pct + '%'
        bar.appendChild(fill)
        td.appendChild(bar)
        td.appendChild(el('span', 'oj-pl-pct', pct + '%'))
        break
      }
      default:
        break
    }
    tr.appendChild(td)
  }
  return tr
}

function pageNumbers(pageNow: number, totalPages: number): number[] {
  const candidates = [
    1,
    2,
    totalPages - 1,
    totalPages,
    pageNow - 2,
    pageNow - 1,
    pageNow,
    pageNow + 1,
    pageNow + 2,
  ]
  const set = new Set<number>()
  for (const n of candidates) {
    if (n >= 1 && n <= totalPages) set.add(n)
  }
  return Array.from(set).sort((a, b) => a - b)
}

function mountProblemset(): void {
  const app = document.getElementById('oj-v2-problemset-app')
  if (app === null || app.dataset.page !== 'problemset') return

  const telemetry = installTelemetry({
    page: 'problemset',
    version: FRONTEND_V2_VERSION,
  })

  const appNode: HTMLElement = app
  const form = app.querySelector<HTMLFormElement>('[data-oj-pl-form]')
  const clear = app.querySelector<HTMLAnchorElement>('[data-oj-pl-clear]')
  const tagToggle = app.querySelector<HTMLInputElement>('[data-oj-pl-show-tags]')
  const statusEl = app.querySelector<HTMLElement>('[data-oj-pl-status]')
  const updateEl = app.querySelector<HTMLElement>('[data-oj-pl-update]')
  const table = app.querySelector<HTMLTableElement>('[data-oj-pl-table]')
  const tbody = app.querySelector<HTMLTableSectionElement>('[data-oj-pl-tbody]')
  const emptyEl = app.querySelector<HTMLElement>('[data-oj-pl-empty]')
  const emptyClear = app.querySelector<HTMLAnchorElement>('[data-oj-pl-empty-clear]')
  const errorEl = app.querySelector<HTMLElement>('[data-oj-pl-error]')
  const retry = app.querySelector<HTMLButtonElement>('[data-oj-pl-retry]')
  const pagination = app.querySelector<HTMLElement>('[data-oj-pl-pagination]')
  const thead = table?.querySelector('thead')

  if (!table || !tbody || !statusEl || !pagination) {
    telemetry.reportMountError('problemset: 结构缺失')
    return
  }

  // 绑定到声明类型即非 nullable 的常量：嵌套函数内控制流窄化不会保留，避免 possibly-null。
  const tableNode: HTMLTableElement = table
  const tbodyNode: HTMLTableSectionElement = tbody
  const statusNode: HTMLElement = statusEl
  const paginationNode: HTMLElement = pagination

  const columns = thead
    ? Array.from(thead.querySelectorAll('th'))
        .map((th) => th.dataset.col ?? '')
        .filter((col) => col !== '')
    : ['problem_id', 'title', 'accepted', 'pass_rate']

  const api = app.dataset.api || '/api/v1/problems.php'
  let seq = 0
  let controller: AbortController | null = null
  let currentParams = new URLSearchParams(window.location.search)

  function applyShowTags(show: boolean): void {
    if (show) {
      delete appNode.dataset.hideTags
    } else {
      appNode.dataset.hideTags = '1'
    }
    if (tagToggle) tagToggle.checked = show
  }

  try {
    applyShowTags(window.localStorage.getItem('show_tag') !== '0')
  } catch {
    applyShowTags(true)
  }

  if (tagToggle !== null) {
    const toggle: HTMLInputElement = tagToggle
    toggle.addEventListener('change', () => {
      const show = toggle.checked
      applyShowTags(show)
      try {
        window.localStorage.setItem('show_tag', show ? '1' : '0')
      } catch {
        // 隐私模式 / 配额不足时静默
      }
    })
  }

  function syncForm(params: URLSearchParams): void {
    if (!form) return
    for (const name of ['title', 'algorithm', 'source']) {
      const input = form.elements.namedItem(name)
      if (input instanceof HTMLInputElement) input.value = params.get(name) ?? ''
    }
  }

  function renderPagination(dto: ProblemListDTO, params: URLSearchParams): void {
    const pageNow = Math.max(1, Number(dto.page.page) || 1)
    const pageSize = Math.max(1, Number(dto.page.page_size) || 50)
    const totalPages = Math.max(1, Math.ceil((Number(dto.page.total) || 0) / pageSize))
    paginationNode.replaceChildren()
    const make = (n: number, label: string): HTMLAnchorElement => {
      const p = new URLSearchParams(params)
      p.set('page', String(n))
      const a = el('a', '', label)
      a.href = '/pages/problem/problemset.php?' + p.toString()
      a.dataset.page = String(n)
      if (n === pageNow) a.setAttribute('aria-current', 'page')
      return a
    }
    if (pageNow > 1) paginationNode.appendChild(make(pageNow - 1, '‹ 上一页'))
    for (const n of pageNumbers(pageNow, totalPages)) paginationNode.appendChild(make(n, String(n)))
    if (pageNow < totalPages) paginationNode.appendChild(make(pageNow + 1, '下一页 ›'))
  }

  function render(dto: ProblemListDTO, params: URLSearchParams): void {
    const items = Array.isArray(dto.items) ? dto.items : []
    const rows = items.map((item) => buildRow(item, columns))
    tbodyNode.replaceChildren(...rows)
    const pageNow = Math.max(1, Number(dto.page.page) || 1)
    const pageSize = Math.max(1, Number(dto.page.page_size) || 50)
    const totalPages = Math.max(1, Math.ceil((Number(dto.page.total) || 0) / pageSize))
    statusNode.textContent =
      '共 ' + (Number(dto.page.total) || 0) + ' 题 · 第 ' + pageNow + ' / ' + totalPages + ' 页'
    if (emptyEl) {
      emptyEl.hidden = items.length > 0
      if (emptyClear) emptyClear.hidden = params.toString() === ''
    }
    renderPagination(dto, params)
  }

  async function load(params: URLSearchParams, push: boolean): Promise<void> {
    const mySeq = ++seq
    const prevParams = currentParams.toString()
    controller?.abort()
    controller = new AbortController()
    currentParams = new URLSearchParams(params)
    const url = api + '?' + currentParams.toString()
    if (updateEl) updateEl.hidden = false
    tableNode.setAttribute('aria-busy', 'true')
    const start = performance.now()
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
      telemetry.reportApiResult(url, response.status, performance.now() - start)
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const dto = (await response.json()) as ProblemListDTO
      if (mySeq !== seq) return // 迟到响应忽略
      render(dto, currentParams)
      if (errorEl) errorEl.hidden = true
      if (push) {
        // 先把离开前的滚动位置写回当前历史条目，再 pushState 新页面（返回时才能恢复）。
        const prevState: PlState = { ojPlScroll: window.scrollY, params: prevParams }
        history.replaceState(prevState, '', window.location.href)
        const nextQuery = currentParams.toString()
        const nextUrl = '/pages/problem/problemset.php' + (nextQuery !== '' ? '?' + nextQuery : '')
        const nextState: PlState = { ojPlScroll: 0, params: nextQuery }
        history.pushState(nextState, '', nextUrl)
        window.scrollTo(0, 0)
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return
      if (mySeq !== seq) return
      if (errorEl) errorEl.hidden = false // 保留旧数据
      telemetry.reportMountError(
        'problemset: ' + (error instanceof Error ? error.message : 'load failed'),
      )
    } finally {
      if (mySeq === seq) {
        if (updateEl) updateEl.hidden = true
        tableNode.removeAttribute('aria-busy')
      }
    }
  }

  function paramsFromForm(): URLSearchParams {
    const params = new URLSearchParams()
    if (form) {
      for (const name of ['title', 'algorithm', 'source']) {
        const input = form.elements.namedItem(name)
        if (input instanceof HTMLInputElement) {
          const value = input.value.trim()
          if (value !== '') params.set(name, value)
        }
      }
    }
    return params
  }

  form?.addEventListener('submit', (event) => {
    event.preventDefault()
    const params = paramsFromForm()
    void load(params, true)
  })

  const onClear = (event: Event): void => {
    event.preventDefault()
    const empty = new URLSearchParams()
    syncForm(empty)
    void load(empty, true)
  }
  clear?.addEventListener('click', onClear)
  emptyClear?.addEventListener('click', onClear)

  pagination.addEventListener('click', (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const anchor = target.closest<HTMLAnchorElement>('a[data-page]')
    if (anchor === null || anchor.target === '_blank') return
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
      return
    event.preventDefault()
    try {
      const params = new URLSearchParams(new URL(anchor.href, window.location.origin).search)
      void load(params, true)
    } catch {
      window.location.href = anchor.href
    }
  })

  retry?.addEventListener('click', () => {
    void load(new URLSearchParams(currentParams), false)
  })

  window.addEventListener('popstate', () => {
    const params = new URLSearchParams(window.location.search)
    syncForm(params)
    void load(params, false).then(() => {
      const state = history.state as PlState | null
      if (state && typeof state.ojPlScroll === 'number') window.scrollTo(0, state.ojPlScroll)
    })
  })

  // 首次进入时把当前 URL 写入 history state，保证「返回」能恢复滚动位置。
  if ((history.state as PlState | null)?.ojPlScroll === undefined) {
    history.replaceState(
      { ojPlScroll: window.scrollY, params: currentParams.toString() } satisfies PlState,
      '',
      window.location.href,
    )
  }

  window.addEventListener('pagehide', () => telemetry.dispose(), { once: true })
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountProblemset, { once: true })
} else {
  mountProblemset()
}
