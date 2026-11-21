<template>
  <div class="oj-c-empty">
    <span v-if="icon" class="oj-c-empty-icon" aria-hidden="true">{{ icon }}</span>
    <h3 class="oj-c-empty-title">{{ title }}</h3>
    <p v-if="description" class="oj-c-empty-desc">{{ description }}</p>
    <div class="oj-ds-row"><slot name="actions" /></div>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ title: string; description?: string; icon?: string }>(), {
  description: '',
  icon: '◇',
})
</script>
