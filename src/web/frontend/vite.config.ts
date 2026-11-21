import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * W0 / B1 工程底座。
 *
 * - 多入口：每页一个入口，产物写入 src/web/static/app/（内容 hash + manifest.json）。
 * - manifest 用非隐藏文件名，避免 nginx 的 `location ~ /\.(?!well-known).*` 拒绝访问。
 * - 生产机不安装 Node、不执行构建（D2）；本配置只在 CI 与开发机运行。
 * - 三个入口均为占位：不渲染组件、不修改 DOM、不引入运行时依赖（B1 Out 范围）。
 */
export default defineConfig(({ command }) => ({
  plugins: [vue()],
  // 生产构建全部采用 <script setup> 组合式 API，关闭 Options API 以削减混合期运行时体积（守住 98 KiB 预算）。
  // serve/test（vitest / storybook）保持默认，不影响 @vue/test-utils。
  define: command === 'build' ? { __VUE_OPTIONS_API__: false } : {},
  build: {
    target: 'es2022',
    outDir: '../static/app',
    // 不清空产物目录：内容 hash 文件名天然不冲突，保留上一版资源以支持「切回上一稳定版本」回滚。
    // 清空还会破坏回滚所需的旧产物，且在受限环境触发批量删除保护。
    emptyOutDir: false,
    manifest: 'manifest.json',
    sourcemap: false,
    rollupOptions: {
      input: {
        home: 'src/app/home.ts',
        problemset: 'src/app/problemset.ts',
        problem: 'src/app/problem.ts',
      },
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
}))
