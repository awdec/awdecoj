<template>
  <div class="oj-c-error" role="alert">
    <h3 class="oj-c-error-title">{{ title }}</h3>
    <p v-if="description" class="oj-c-error-desc">{{ description }}</p>
    <div class="oj-ds-row">
      <button v-if="retryLabel" class="oj-c-button" type="button" @click="emit('retry')">
        {{ retryLabel }}
      </button>
      <slot name="actions" />
    </div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ title: string; description?: string; retryLabel?: string }>(), {
  description: '',
  retryLabel: '重试',
})
const emit = defineEmits<{ retry: [] }>()
</script>
