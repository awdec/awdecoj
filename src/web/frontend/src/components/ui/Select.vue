<template>
  <div class="oj-c-field" :data-invalid="invalid ? 'true' : undefined">
    <label class="oj-c-label" :for="fieldId">{{ label }}</label>
    <select
      :id="fieldId"
      class="oj-c-select"
      :value="model"
      :required="required"
      :aria-describedby="hint ? hintId : undefined"
      :aria-invalid="invalid ? 'true' : undefined"
      @change="onChange"
    >
      <option
        v-for="option in options"
        :key="option.value"
        :value="option.value"
        :disabled="option.disabled"
      >
        {{ option.label }}
      </option>
    </select>
    <p v-if="hint" :id="hintId" class="oj-c-hint">{{ hint }}</p>
    <p v-if="invalid && error" class="oj-c-error-text" role="alert">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { nextId } from '../../lib/ids'

withDefaults(
  defineProps<{
    label: string
    options: readonly { value: string; label: string; disabled?: boolean }[]
    hint?: string
    error?: string
    invalid?: boolean
    required?: boolean
  }>(),
  { hint: '', error: '', invalid: false, required: false },
)

const model = defineModel<string>({ default: '' })
const fieldId = nextId('oj-select')
const hintId = `${fieldId}-hint`

function onChange(event: Event): void {
  model.value = (event.target as HTMLSelectElement).value
}
</script>
