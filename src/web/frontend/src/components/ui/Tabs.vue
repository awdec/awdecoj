<template>
  <div>
    <div class="oj-c-tabs" role="tablist" :aria-label="label" @keydown="onKeydown">
      <button
        v-for="tab in tabs"
        :id="tabElementId(tab.id)"
        :key="tab.id"
        class="oj-c-tab"
        type="button"
        role="tab"
        :aria-selected="activeId === tab.id ? 'true' : 'false'"
        :aria-controls="panelElementId(tab.id)"
        :tabindex="activeId === tab.id ? 0 : -1"
        :disabled="tab.disabled"
        @click="select(tab)"
      >
        {{ tab.label }}
      </button>
    </div>
    <div
      v-for="tab in tabs"
      v-show="activeId === tab.id"
      :id="panelElementId(tab.id)"
      :key="`panel-${tab.id}`"
      class="oj-c-tabpanel"
      role="tabpanel"
      :aria-labelledby="tabElementId(tab.id)"
    >
      <slot :name="`panel-${tab.id}`" :active-id="activeId">{{ tab.label }} 内容</slot>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { nextId } from '../../lib/ids'

const props = withDefaults(
  defineProps<{
    tabs: readonly { id: string; label: string; disabled?: boolean }[]
    label?: string
    initialId?: string
  }>(),
  { label: '标签页', initialId: '' },
)
const emit = defineEmits<{ change: [id: string] }>()

const scope = nextId('oj-tabs')
const activeId = ref(props.initialId || props.tabs[0]?.id || '')

function tabElementId(id: string): string {
  return `${scope}-tab-${id}`
}

function panelElementId(id: string): string {
  return `${scope}-panel-${id}`
}

function select(tab: { id: string; disabled?: boolean }): void {
  if (tab.disabled) {
    return
  }
  activeId.value = tab.id
  emit('change', tab.id)
}

/** 方向键 / Home / End 在可用标签间移动并同步焦点（WAI-ARIA Tabs Pattern）。 */
function onKeydown(event: KeyboardEvent): void {
  const enabled = props.tabs.filter((tab) => !tab.disabled)
  if (enabled.length === 0) {
    return
  }
  const current = enabled.findIndex((tab) => tab.id === activeId.value)
  let next = current
  if (event.key === 'ArrowRight') {
    next = (current + 1) % enabled.length
  } else if (event.key === 'ArrowLeft') {
    next = (current - 1 + enabled.length) % enabled.length
  } else if (event.key === 'Home') {
    next = 0
  } else if (event.key === 'End') {
    next = enabled.length - 1
  } else {
    return
  }
  event.preventDefault()
  const target = enabled[next]
  activeId.value = target.id
  emit('change', target.id)
  document.getElementById(tabElementId(target.id))?.focus()
}
</script>
