<template>
  <span
    class="oj-c-tooltip"
    @mouseenter="visible = true"
    @mouseleave="visible = false"
    @focusin="visible = true"
    @focusout="visible = false"
  >
    <button class="oj-c-button" type="button" :aria-describedby="bubbleId">{{ label }}</button>
    <span v-show="visible" :id="bubbleId" class="oj-c-tooltip-bubble" role="tooltip">{{
      text
    }}</span>
  </span>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { nextId } from '../../lib/ids'

/** 触发器可用键盘聚焦；描述元素常驻 DOM（v-show），避免 aria-describedby 悬空引用。 */
defineProps<{ label: string; text: string }>()
const visible = ref(false)
const bubbleId = nextId('oj-tooltip')
</script>
