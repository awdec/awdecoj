<template>
  <nav class="oj-c-pagination" :aria-label="label">
    <button
      class="oj-c-page"
      type="button"
      :disabled="model <= 1"
      aria-label="上一页"
      @click="go(model - 1)"
    >
      ‹
    </button>
    <template v-for="(item, index) in items" :key="`${String(item)}-${index}`">
      <span v-if="item === 'ellipsis'" class="oj-c-page-ellipsis" aria-hidden="true">…</span>
      <button
        v-else
        class="oj-c-page"
        type="button"
        :aria-current="item === model ? 'page' : undefined"
        :aria-label="`第 ${item} 页`"
        @click="go(item)"
      >
        {{ item }}
      </button>
    </template>
    <button
      class="oj-c-page"
      type="button"
      :disabled="model >= pageCount"
      aria-label="下一页"
      @click="go(model + 1)"
    >
      ›
    </button>
  </nav>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { buildPageItems, type PageItem } from '../../lib/pagination'

const props = withDefaults(defineProps<{ pageCount: number; label?: string; span?: number }>(), {
  label: '分页导航',
  span: 1,
})
const model = defineModel<number>({ default: 1 })
const items = computed(() => buildPageItems(model.value, props.pageCount, props.span))

function go(item: PageItem): void {
  if (typeof item !== 'number' || item < 1 || item > props.pageCount) {
    return
  }
  model.value = item
}
</script>
