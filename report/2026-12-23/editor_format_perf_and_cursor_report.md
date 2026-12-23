# 编辑器格式化效率与光标保持修复报告

日期：2026-12-23
对应计划：[editor_format_perf_and_cursor_plan.md](file:///home/awdec/myoj/ToDoList/2026-12-23/editor_format_perf_and_cursor_plan.md)

## 问题定位

1. **70 行代码格式化约 10s+**：
   - WASM 格式化计算本身非常快：Node 中 68 行 C++ 首次 27ms、后续 7.5ms；Chromium 访问本机构建产物首次（含下载与编译）154ms、后续 7ms。
   - 慢点在于首次按下 `Ctrl/⌘+S` 时才触发拉取 **2.7 MB `clang-format.wasm`**（`ruff_fmt_bg.wasm` 为 2.5 MB），且生产 `infra/nginx/modern-oj.conf` 未开启静态资源压缩。应用机带宽 5 Mbps，单次未压缩 WASM 下载约 4–5s，叠加网络抖动/TLS 或临时 8443 自签证书下浏览器不写磁盘缓存，即可达 10s 以上。
2. **Ctrl/⌘+S 格式化后光标跳到开头**：
   - 原实现通过 `changes: { from: 0, to: original.length, insert: formatted }` 做整篇替换，CodeMirror 将原选区映射到替换区间起点，导致光标跳至文档开头。

## 改动摘要

- **静默预热 WASM 格式化器**：
  - [formatter.ts](file:///home/awdec/myoj/apps/web/src/features/editor/formatter.ts)：新增 `preloadFormatter(language)`，复用 `cachedLoader`，失败时吞掉异常并允许后续显式格式化重试。
  - [code-editor.tsx](file:///home/awdec/myoj/apps/web/src/features/editor/code-editor.tsx)：暴露 `warmFormatter()` 句柄；仅在提供 `onSaveShortcut` 的编辑器获得焦点或随后切换语言时触发预热（避免只读/管理页拉取多 MiB WASM）。
  - [editor-panel.tsx](file:///home/awdec/myoj/apps/web/src/features/editor/editor-panel.tsx)：格式化按钮 `onPointerEnter` / `onFocus` 时提前预热。
- **生产静态资源预压缩**：
  - [Dockerfile.web](file:///home/awdec/myoj/infra/Dockerfile.web)：构建后为 `dist/assets/` 下大于 1 KiB 的 `.js`/`.css`/`.wasm`/`.svg` 生成 `.gz`（`gzip -9 -n`）。`clang-format.wasm` 由 2,698,951 B 降至 1,083,507 B（约 -60%），`ruff_fmt_bg.wasm` 由 2,554,240 B 降至约 988 KB。
  - [modern-oj.conf](file:///home/awdec/myoj/infra/nginx/modern-oj.conf)：仅在 `location /assets/` 启用 `gzip_static on;` 与 `gzip_vary on;`，不开启全局动态 gzip（避免 API 响应触发 BREACH 类侧信道）。
  - [prod_release_config_test.go](file:///home/awdec/myoj/tests/prod_release_config_test.go)：新增配置守护断言，确保 `gzip_static` 仅限 `/assets/` 且 `Dockerfile.web` 预压缩 `.wasm`。
- **最小差异替换、光标映射与单步撤销**：
  - [format-selection.ts](file:///home/awdec/myoj/apps/web/src/features/editor/format-selection.ts)：新增 `formatChange`（首尾公共前缀/后缀裁剪的最小单区间替换）和 `mapFormattedOffset`（以非空白字符为锚点映射偏移，支持 `assoc` 控制相邻 token 归属与纯空白区行列保持）。
  - [code-editor.tsx](file:///home/awdec/myoj/apps/web/src/features/editor/code-editor.tsx)：格式化 dispatch 改用最小差异 + 映射后的全部选区（非空选区自动收缩包裹 token，不吞入新增空白），并附加 `isolateHistory.of("full")` 确保一次撤销即可恢复格式化前代码。
- **测试覆盖**：
  - [format-selection.test.ts](file:///home/awdec/myoj/apps/web/src/features/editor/format-selection.test.ts)（12 条单测）
  - [code-editor.test.tsx](file:///home/awdec/myoj/apps/web/src/features/editor/code-editor.test.tsx)（新增多选区光标保持 + 单步撤销、焦点预热门控 2 条单测）
  - [editor-enhancements.spec.ts](file:///home/awdec/myoj/tests/e2e/editor-enhancements.spec.ts)（新增 Ctrl+S 格式化后光标位置保持 E2E）

## 验证结果

- `pnpm --dir apps/web lint && typecheck && test && build && bundle:budget`：全部通过（140/140 单测通过，最重常规页 `158.1 KiB / 250 KiB`）。
- `pnpm --dir apps/web format:check`：通过。
- `go vet ./tests/ && go test ./tests/`（宿主机 Go 1.27.4）：`ok github.com/awdec/modern-oj/tests 0.005s`。
- `bash tests/test_lighthouse_start.sh`：通过。
- 本机 Nginx 1.18 临时站点验证（去除 `http2 on;` 后）：`nginx -t` 通过，`Accept-Encoding: gzip, br` 返回 `Content-Encoding: gzip`、`Vary: Accept-Encoding`、`Content-Length: 1083507`；无压缩头返回 `2698951`。
- `E2E_BROWSERS=chromium,firefox,webkit pnpm exec playwright test editor-enhancements.spec.ts`：**39/39 通过（2.1m）**。

## 说明与边界

- **关于 `include` 自动重排**：若启用 `SortIncludes`，被重排行的精确字符锚点可能因 token 顺序变化而偏移，当前样式（`LLVM` + `IndentWidth: 4`）已通过实测大部分正文位置精确对齐，且用户反馈的“跳到文档开头”问题已彻底解决。
- **线上生效**：本机 Dev（Vite）已即时生效；生产/Lighthouse 应用机需重建 `web` 镜像并部署后才能享受 `gzip_static` 预压缩加速。
- **未执行项**：本地无 `nginx:1.27-alpine` 镜像，未在 Docker 内实测 `docker build -f infra/Dockerfile.web`；部署前建议执行一次镜像构建并确认 `Content-Type: application/wasm`。
