# 编辑器格式化性能与光标保持修复计划

## 背景

1. 用户反馈：约 70 行代码格式化耗时 10s 以上。
2. Ctrl/⌘+S 格式化保存后，光标跳到编辑器开头。

## 定位结论

- WASM 格式化本身很快：Node 中 68 行 C++ 首次 27ms、之后约 7.5ms；Chromium 访问本机构建产物，首次（含 WASM 下载编译）154ms，之后 7ms。
- 慢在**首次格式化时才下载 2.7 MB 的 clang-format WASM**（ruff 2.5 MB），且生产 Nginx 未压缩静态资源。应用机带宽为 5 Mbps，单 WASM 下载约 4–5s，再加 TLS/拥塞等因素可达 10s。临时 8443 自签证书模式下浏览器不写磁盘缓存，每次打开页面都要重新下载。
- 光标问题：`view.dispatch` 用整篇替换（`from: 0, to: length`），CodeMirror 把原选区映射到替换区间端点，导致跳到开头。

## 验收标准

- 格式化后光标/选区停留在“同一代码位置”（以非空白字符为锚点映射），不跳到文档开头；多选区同样映射。
- 格式化只提交首尾公共部分以外的最小差异，撤销一次即可恢复格式化前文本。
- 编辑器获得焦点或指针悬停/聚焦格式化按钮时，在后台预取当前语言的格式化 WASM；预取失败不报错、不影响后续重试；切换语言后对新语言同样预取。
- 生产镜像为 `/assets/` 下 js/css/wasm/svg 预生成 gzip，Nginx `gzip_static on` + `gzip_vary on`，API 响应不压缩（避免 BREACH 类问题）。
- `make check` 子集（web lint/typecheck/test/build/bundle:budget、Go 配置测试）通过。

## 实施步骤

1. 新增 `format-selection.ts`：`formatChange`（最小差异）与 `mapFormattedOffset`（光标映射），补 Vitest。
2. `code-editor.tsx`：格式化结果以最小差异 + 映射后选区 dispatch；新增 `warmFormatter` 句柄与焦点预取。
3. `formatter.ts`：新增 `preloadFormatter(language)`。
4. `editor-panel.tsx`：格式化按钮 `pointerenter` / `focus` 时预取。
5. `infra/Dockerfile.web` 预压缩，`infra/nginx/modern-oj.conf` 启用 `gzip_static`；配置测试断言。
6. 补 E2E：Ctrl+S 后光标位置保持。
