<template>
  <button
    class="oj-c-icon-button"
    :type="type"
    :aria-label="label"
    :aria-pressed="pressed === undefined ? undefined : pressed ? 'true' : 'false'"
    :disabled="disabled"
  >
    <span aria-hidden="true"><slot /></span>
  </button>
</template>

<script setup lang="ts">
/** 纯图标按钮：可读名称必填，避免 axe「按钮无名称」。 */
withDefaults(
  defineProps<{
    label: string
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    pressed?: boolean
  }>(),
  { type: 'button', disabled: false },
)
</script>
