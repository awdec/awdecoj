<template>
  <button
    class="oj-c-button"
    :data-variant="variant"
    :data-size="size"
    :type="type"
    :disabled="disabled || loading"
    :aria-busy="loading ? 'true' : undefined"
  >
    <span v-if="loading" class="oj-c-button-spinner" aria-hidden="true"></span>
    <slot />
  </button>
</template>

<script setup lang="ts">
/** B2 基础组件：只消费令牌，样式集中在 styles/components.css。 */
withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    size?: 'sm' | 'md' | 'lg'
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    loading?: boolean
  }>(),
  { variant: 'secondary', size: 'md', type: 'button', disabled: false, loading: false },
)
</script>
