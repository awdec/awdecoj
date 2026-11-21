// @vitest-environment happy-dom
/**
 * W1 / L10 · B2 组件行为测试（Vitest + Vue Test Utils + happy-dom）。
 * 只在本文件启用 DOM 环境，其余纯逻辑单测仍跑默认 node 环境。
 * 组件级 axe（含对比度）由 scripts/a11y-components.mjs 在真实 Chromium + Storybook 中执行。
 */
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, afterEach } from 'vitest'
import { mount, type VueWrapper } from '@vue/test-utils'

import Button from '../ui/Button.vue'
import IconButton from '../ui/IconButton.vue'
import Field from '../ui/Field.vue'
import Tabs from '../ui/Tabs.vue'
import Pagination from '../ui/Pagination.vue'
import Dialog from '../feedback/Dialog.vue'
import Drawer from '../feedback/Drawer.vue'
import JudgeVerdictBadge from '../data/JudgeVerdictBadge.vue'
import MotionProvider from '../motion/MotionProvider.vue'
import { COMPONENT_MANIFEST, COMPONENT_GROUPS } from '../../lib/componentManifest'
import { VERDICT_CODES, getVerdict } from '../../lib/verdicts'
import { isMotionAllowed, resolveTransition } from '../../lib/motion'

const mounted: VueWrapper[] = []

function track(wrapper: VueWrapper): VueWrapper {
  mounted.push(wrapper)
  return wrapper
}

afterEach(() => {
  for (const wrapper of mounted) {
    wrapper.unmount()
  }
  mounted.length = 0
  document.body.innerHTML = ''
})

describe('B2 组件清单完整性', () => {
  it('共 22 个组件，分组齐全且每个文件真实存在', () => {
    expect(COMPONENT_MANIFEST).toHaveLength(22)
    expect(new Set(COMPONENT_MANIFEST.map((s) => s.group))).toEqual(new Set(COMPONENT_GROUPS))
    for (const spec of COMPONENT_MANIFEST) {
      const path =
        spec.group === 'layout'
          ? resolve(process.cwd(), 'src/layouts/SiteShell.vue')
          : resolve(process.cwd(), 'src/components', spec.file)
      expect(existsSync(path), `缺少组件文件：${path}`).toBe(true)
    }
  })

  it('每个组件都有 Storybook 示例（stories 源码可检索到组件名）', () => {
    const stories = [
      'src/components/ui/Ui.stories.ts',
      'src/components/feedback/Overlays.stories.ts',
      'src/components/feedback/States.stories.ts',
      'src/components/data/Verdicts.stories.ts',
      'src/components/motion/MotionProvider.stories.ts',
      'src/layouts/SiteShell.stories.ts',
      'src/components/Catalog.stories.ts',
    ]
      .map((p) => readFileSync(resolve(process.cwd(), p), 'utf8'))
      .join('\n')
    for (const spec of COMPONENT_MANIFEST) {
      expect(stories.includes(spec.name), `Storybook 缺少 ${spec.name} 示例`).toBe(true)
    }
  })

  it('components.css 不出现十六进制语义色，且颜色/间距/层级均走 var()', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/components.css'), 'utf8')
    // 只看真实声明，注释中的说明文字不参与判定
    const declarations = css.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(declarations).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(declarations).not.toContain('!important')
    expect(css.match(/var\(--oj-/g)?.length ?? 0).toBeGreaterThan(80)
  })
})

describe('基础组件可访问性行为', () => {
  it('Button：disabled 与 loading 的 aria-busy', () => {
    const wrapper = track(mount(Button, { props: { loading: true }, slots: { default: '提交' } }))
    expect(wrapper.attributes('aria-busy')).toBe('true')
    expect(wrapper.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('提交')
  })

  it('IconButton：可读名称必填，pressed 为合法 Booleanish', () => {
    const wrapper = track(
      mount(IconButton, { props: { label: '收藏', pressed: true }, slots: { default: '★' } }),
    )
    expect(wrapper.attributes('aria-label')).toBe('收藏')
    expect(wrapper.attributes('aria-pressed')).toBe('true')
  })

  it('Field：label 关联、aria-describedby、错误 role=alert', () => {
    const wrapper = track(
      mount(Field, { props: { label: '题号', hint: '输入整数', invalid: true, error: '必填' } }),
    )
    const input = wrapper.get('input')
    const id = input.attributes('id')
    expect(wrapper.get('label').attributes('for')).toBe(id)
    expect(input.attributes('aria-describedby')).toContain(`${id}-hint`)
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('[role="alert"]').text()).toBe('必填')
  })

  it('Tabs：方向键切换选中态并同步焦点', async () => {
    const wrapper = track(
      mount(Tabs, {
        props: {
          tabs: [
            { id: 'a', label: 'A' },
            { id: 'b', label: 'B' },
          ],
        },
        attachTo: document.body,
      }),
    )
    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs[0].attributes('aria-selected')).toBe('true')
    expect(tabs[0].attributes('tabindex')).toBe('0')
    expect(tabs[1].attributes('tabindex')).toBe('-1')
    await wrapper.get('[role="tablist"]').trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.findAll('[role="tab"]')[1].attributes('aria-selected')).toBe('true')
  })

  it('Pagination：当前页 aria-current=page，省略号不可聚焦', () => {
    const wrapper = track(mount(Pagination, { props: { pageCount: 20, modelValue: 5 } }))
    expect(wrapper.get('[aria-current="page"]').text()).toBe('5')
    expect(wrapper.findAll('.oj-c-page-ellipsis').length).toBeGreaterThan(0)
    expect(wrapper.findAll('.oj-c-page-ellipsis button')).toHaveLength(0)
  })
})

describe('Dialog / Drawer 焦点管理（QUA-02）', () => {
  for (const [name, component] of [
    ['Dialog', Dialog],
    ['Drawer', Drawer],
  ] as const) {
    it(`${name}：打开时聚焦内部、Esc 关闭、卸载后焦点归还`, async () => {
      const trigger = document.createElement('button')
      document.body.appendChild(trigger)
      trigger.focus()
      const wrapper = track(
        mount(component, { props: { open: true, title: '测试' }, attachTo: document.body }),
      )
      await new Promise((r) => setTimeout(r, 0))
      const panel = wrapper.get('[role="dialog"]')
      expect(panel.attributes('aria-modal')).toBe('true')
      expect(panel.attributes('aria-labelledby')).toBeDefined()
      expect(panel.element.contains(document.activeElement)).toBe(true)

      await panel.trigger('keydown', { key: 'Escape' })
      expect(wrapper.emitted('close')).toHaveLength(1)

      wrapper.unmount()
      mounted.length = 0
      expect(document.activeElement).toBe(trigger)
      trigger.remove()
    })
  }
})

describe('判题语义与动效降级', () => {
  it('结果码 0–17 与越界码都有文字 + 图标 + tone，且 tone 不含色值', () => {
    for (const code of [...VERDICT_CODES, -1, 99, NaN]) {
      const meta = getVerdict(code)
      expect(meta.label.length).toBeGreaterThan(0)
      expect(meta.icon.length).toBeGreaterThan(0)
      expect(meta.colorVar.startsWith('--oj-')).toBe(true)
      expect(['neutral', 'info', 'success', 'warning', 'danger']).toContain(meta.tone)
    }
    const wrapper = track(mount(JudgeVerdictBadge, { props: { code: 4 } }))
    expect(wrapper.text()).toContain('正确')
    expect(wrapper.find('.oj-c-verdict-icon').exists()).toBe(true)
  })

  it('MotionProvider：站内 reduce 写入 .oj-v2 根属性，卸载清理', async () => {
    const scope = document.createElement('div')
    scope.className = 'oj-v2'
    document.body.appendChild(scope)
    const wrapper = track(
      mount(MotionProvider, { props: { preference: 'reduce' }, attachTo: scope }),
    )
    await new Promise((r) => setTimeout(r, 0))
    expect(scope.dataset.ojReducedMotion).toBe('true')
    expect(wrapper.emitted()).toBeDefined()
    wrapper.unmount()
    mounted.length = 0
    expect(scope.dataset.ojReducedMotion).toBeUndefined()
    scope.remove()
  })

  it('降级时所有动效特性禁用，过渡只保留 opacity 且为 instant', () => {
    for (const feature of [
      'reveal',
      'parallax',
      'smoothScroll',
      'enterShift',
      'autoplay',
      'celebrate',
      'viewTransition',
      'flip',
      'stagger',
      'pulse',
      'continuousBackground',
    ] as const) {
      expect(isMotionAllowed(feature, true)).toBe(false)
      expect(isMotionAllowed(feature, false)).toBe(true)
    }
    const transition = resolveTransition(true, 'enter')
    expect(transition.property).toBe('opacity')
    expect(transition.reduced).toBe(true)
  })
})
