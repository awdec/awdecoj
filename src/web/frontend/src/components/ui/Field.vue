<template>
  <div class="oj-c-field" :data-invalid="invalid ? 'true' : undefined">
    <label class="oj-c-label" :for="fieldId"
      ><slot name="label">{{ label }}</slot></label
    >
    <input
      :id="fieldId"
      class="oj-c-input"
      :type="type"
      :value="model"
      :placeholder="placeholder"
      :required="required"
      :aria-describedby="describedBy"
      :aria-invalid="invalid ? 'true' : undefined"
      @input="onInput"
    />
    <p v-if="hint" :id="hintId" class="oj-c-hint">{{ hint }}</p>
    <p v-if="invalid && error" :id="errorId" class="oj-c-error-text" role="alert">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { nextId } from '../../lib/ids'

const props = withDefaults(
  defineProps<{
    label: string
    type?: string
    hint?: string
    error?: string
    invalid?: boolean
    required?: boolean
    placeholder?: string
  }>(),
  { type: 'text', hint: '', error: '', invalid: false, required: false, placeholder: '' },
)

const model = defineModel<string>({ default: '' })
const fieldId = nextId('oj-field')
const hintId = `${fieldId}-hint`
const errorId = `${fieldId}-error`

const describedBy = computed(() => {
  const ids: string[] = []
  if (props.hint) ids.push(hintId)
  if (props.invalid && props.error) ids.push(errorId)
  return ids.length > 0 ? ids.join(' ') : undefined
})

function onInput(event: Event): void {
  model.value = (event.target as HTMLInputElement).value
}
</script>
