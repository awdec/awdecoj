/**
 * W1 / B2 焦点陷阱工具，供 OjDialog / OjDrawer 复用。
 * 职责：进入时聚焦、Tab 循环、Esc 关闭、卸载时焦点归还。
 * 只在 .oj-v2 组件内使用，不注册全局监听，不改动旧表单脚本。
 */

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

export function getFocusable(container: HTMLElement | null): HTMLElement[] {
  if (!container) {
    return []
  }
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute('disabled') && element.getAttribute('aria-hidden') !== 'true',
  )
}

export interface FocusTrapOptions {
  onEscape?: () => void
}

export interface FocusTrap {
  activate(): void
  deactivate(): void
  handleKeydown(event: KeyboardEvent): void
}

/**
 * 创建焦点陷阱。container 用 getter 传入，避免打开前节点尚不存在。
 * deactivate 会把焦点归还到打开前元素；重复调用安全。
 */
export function createFocusTrap(
  container: () => HTMLElement | null,
  options: FocusTrapOptions = {},
): FocusTrap {
  let previouslyFocused: HTMLElement | null = null
  let active = false

  return {
    activate(): void {
      if (active) {
        return
      }
      active = true
      previouslyFocused = document.activeElement as HTMLElement | null
      const focusable = getFocusable(container())
      const target = focusable[0] ?? container()
      target?.focus()
    },
    deactivate(): void {
      if (!active) {
        return
      }
      active = false
      previouslyFocused?.focus()
      previouslyFocused = null
    },
    handleKeydown(event: KeyboardEvent): void {
      if (!active) {
        return
      }
      if (event.key === 'Escape') {
        options.onEscape?.()
        return
      }
      if (event.key !== 'Tab') {
        return
      }
      const root = container()
      const focusable = getFocusable(root)
      if (focusable.length === 0) {
        event.preventDefault()
        root?.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const current = document.activeElement
      if (event.shiftKey && (current === first || current === root)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && current === last) {
        event.preventDefault()
        first.focus()
      }
    },
  }
}
