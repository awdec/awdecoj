<template>
  <div class="oj-c-table-wrap">
    <table class="oj-c-table">
      <caption class="oj-c-table-caption">
        {{
          caption
        }}
      </caption>
      <thead>
        <tr>
          <th v-for="column in columns" :key="column.key" scope="col">{{ column.label }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="rows.length === 0">
          <td :colspan="columns.length">{{ emptyText }}</td>
        </tr>
        <tr v-for="(row, index) in rows" :key="index">
          <td v-for="column in columns" :key="column.key">{{ row[column.key] }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
/** 语义表格：caption + th[scope=col]，窄屏由 .oj-c-table-wrap 横向滚动，不隐藏列。 */
withDefaults(
  defineProps<{
    caption: string
    columns: readonly { key: string; label: string }[]
    rows: readonly Record<string, string | number>[]
    emptyText?: string
  }>(),
  { emptyText: '暂无数据' },
)
</script>
