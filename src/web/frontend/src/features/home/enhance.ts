/**
 * W1 / B3 · 首页交互岛屿（纯 DOM 增强，不接管首屏内容）
 *
 * 首屏 HTML 全部由 theme/index_v2.php 服务端输出，本模块只绑定交互：
 *  - 轮播：上一张/下一张/暂停按钮、左右方向键、鼠标悬停暂停、页面隐藏暂停、
 *    减少动态效果时不自动播放；卸载时清理定时器与监听器。
 *  - 倒计时：只更新文本（等宽数字，避免 CLS），不用 aria-live 播报每次更新。
 *
 * 纯函数 formatRemaining / nextCarouselIndex 抽出来供单测覆盖。
 */

/** 剩余时间格式化为 HH:MM:SS；无剩余或非法值返回「已结束」。 */
export function formatRemaining(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '已结束'
  }
  const total = Math.floor(ms / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
}

/** 轮播下标循环，delta 为 -1 / +1；total<=0 时安全返回 0。 */
export function nextCarouselIndex(current: number, total: number, delta: number): number {
  if (total <= 0) {
    return 0
  }
  return (((current + delta) % total) + total) % total
}

const AUTOPLAY_MS = 5000

/** 轮播增强，返回卸载清理函数。 */
export function enhanceCarousel(root: HTMLElement, reducedMotion: boolean): () => void {
  const carousel = root.querySelector<HTMLElement>('[data-oj-carousel]')
  if (carousel === null) {
    return () => undefined
  }
  const slides = Array.from(carousel.querySelectorAll<HTMLElement>('.oj-carousel-slide'))
  const total = slides.length
  if (total === 0) {
    return () => undefined
  }

  const status = carousel.querySelector<HTMLElement>('[data-oj-carousel-status]')
  const prevButton = carousel.querySelector<HTMLButtonElement>('[data-oj-carousel-prev]')
  const nextButton = carousel.querySelector<HTMLButtonElement>('[data-oj-carousel-next]')
  const toggleButton = carousel.querySelector<HTMLButtonElement>('[data-oj-carousel-toggle]')

  let index = Math.max(
    0,
    slides.findIndex((slide) => slide.classList.contains('is-active')),
  )
  let timer: ReturnType<typeof setInterval> | null = null
  let userPaused = false

  const render = (): void => {
    slides.forEach((slide, position) => {
      const active = position === index
      slide.classList.toggle('is-active', active)
      slide.setAttribute('aria-hidden', active ? 'false' : 'true')
    })
    if (status !== null) {
      status.textContent = `第 ${index + 1} / ${total} 张`
    }
  }

  const stopAutoPlay = (): void => {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  const canAutoPlay = (): boolean =>
    !reducedMotion &&
    !userPaused &&
    total > 1 &&
    !(typeof document !== 'undefined' && document.hidden)

  const startAutoPlay = (): void => {
    stopAutoPlay()
    if (!canAutoPlay()) {
      return
    }
    timer = setInterval(() => {
      index = nextCarouselIndex(index, total, 1)
      render()
    }, AUTOPLAY_MS)
  }

  const go = (delta: number): void => {
    index = nextCarouselIndex(index, total, delta)
    render()
    startAutoPlay()
  }

  const onPrev = (): void => go(-1)
  const onNext = (): void => go(1)
  const onToggle = (): void => {
    userPaused = !userPaused
    if (toggleButton !== null) {
      toggleButton.setAttribute('aria-pressed', userPaused ? 'true' : 'false')
      toggleButton.setAttribute('aria-label', userPaused ? '恢复自动播放' : '暂停自动播放')
      toggleButton.textContent = userPaused ? '播放' : '暂停'
    }
    startAutoPlay()
  }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      go(-1)
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      go(1)
    }
  }
  const onMouseEnter = (): void => stopAutoPlay()
  const onMouseLeave = (): void => startAutoPlay()
  const onVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.hidden) {
      stopAutoPlay()
    } else {
      startAutoPlay()
    }
  }

  // 让轮播区域可聚焦，左右方向键才可用；按钮本身已是原生 button，天然支持 Tab/Enter/Space。
  carousel.tabIndex = 0
  carousel.addEventListener('keydown', onKeyDown)
  carousel.addEventListener('mouseenter', onMouseEnter)
  carousel.addEventListener('mouseleave', onMouseLeave)
  prevButton?.addEventListener('click', onPrev)
  nextButton?.addEventListener('click', onNext)
  toggleButton?.addEventListener('click', onToggle)
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange)
  }

  render()
  startAutoPlay()

  return () => {
    stopAutoPlay()
    carousel.removeEventListener('keydown', onKeyDown)
    carousel.removeEventListener('mouseenter', onMouseEnter)
    carousel.removeEventListener('mouseleave', onMouseLeave)
    prevButton?.removeEventListener('click', onPrev)
    nextButton?.removeEventListener('click', onNext)
    toggleButton?.removeEventListener('click', onToggle)
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    carousel.removeAttribute('tabindex')
  }
}

/** 倒计时增强，返回卸载清理函数；所有终态后自动停止定时器。 */
export function enhanceCountdowns(root: HTMLElement): () => void {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-oj-countdown]'))
  if (nodes.length === 0) {
    return () => undefined
  }
  const entries = nodes.map((node) => {
    const raw = node.getAttribute('data-oj-countdown') ?? ''
    const parsed = Date.parse(raw)
    return { node, end: Number.isFinite(parsed) ? parsed : null }
  })

  const update = (): boolean => {
    let anyActive = false
    for (const entry of entries) {
      if (entry.end === null) {
        entry.node.textContent = '剩余时间：—'
        continue
      }
      const remaining = entry.end - Date.now()
      entry.node.textContent = remaining <= 0 ? '已结束' : `剩余时间：${formatRemaining(remaining)}`
      if (remaining > 0) {
        anyActive = true
      }
    }
    return anyActive
  }

  if (!update()) {
    return () => undefined
  }
  const timer = setInterval(() => {
    if (!update()) {
      clearInterval(timer)
    }
  }, 1000)
  return () => clearInterval(timer)
}
