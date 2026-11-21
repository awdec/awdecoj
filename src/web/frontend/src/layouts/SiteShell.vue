<template>
  <div class="oj-c-shell">
    <a class="oj-c-shell-skip" href="#oj-shell-main">跳到主要内容</a>
    <header class="oj-c-shell-header">
      <slot name="header">{{ siteName }}</slot>
    </header>
    <main id="oj-shell-main" class="oj-c-shell-main">
      <slot />
    </main>
    <footer class="oj-c-shell-footer">
      <slot name="footer">{{ footerText }}</slot>
    </footer>
  </div>
</template>

<script setup lang="ts">
/** 公共壳：skip link + 唯一 main；不改 theme/header.php 或 footer.php（B2 不接管线上页面）。 */
withDefaults(defineProps<{ siteName?: string; footerText?: string }>(), {
  siteName: 'HUSTOJ-lite',
  footerText: 'Online Judge',
})
</script>
