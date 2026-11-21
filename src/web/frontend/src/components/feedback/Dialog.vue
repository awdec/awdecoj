<template>
  <div v-if="open" class="oj-c-overlay" @click.self="requestClose">
    <div
      ref="panel"
      class="oj-c-dialog"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      tabindex="-1"
      @keydown="onKeydown"
    >
      <h2 :id="titleId" class="oj-c-dialog-head">{{ title }}</h2>
      <div class="oj-c-dialog-body"><slot /></div>
      <div class="oj-c-dialog-foot">
        <slot name="footer">
          <button class="oj-c-button" type="button" @click="requestClose">关闭</button>
        </slot>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
/** 焦点陷阱 / Esc / 焦点归还复用 lib/focusTrap.ts，不注册全局监听。 */
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { createFocusTrap, type FocusTrap } from '../../lib/focusTrap'
import { nextId } from '../../lib/ids'

const props = defineProps<{ open: boolean; title: string }>()
const emit = defineEmits<{ 'update:open': [value: boolean]; close: [] }>()

const panel = ref<HTMLElement | null>(null)
const titleId = nextId('oj-dialog-title')
let trap: FocusTrap | null = null

function requestClose(): void {
  emit('update:open', false)
  emit('close')
}

function onKeydown(event: KeyboardEvent): void {
  trap?.handleKeydown(event)
}

async function activate(): Promise<void> {
  deactivate()
  await nextTick()
  trap = createFocusTrap(() => panel.value, { onEscape: requestClose })
  trap.activate()
}

function deactivate(): void {
  trap?.deactivate()
  trap = null
}

onMounted(() => {
  if (props.open) {
    void activate()
  }
})
watch(
  () => props.open,
  (open) => {
    if (open) {
      void activate()
    } else {
      deactivate()
    }
  },
)
onUnmounted(deactivate)
</script>
