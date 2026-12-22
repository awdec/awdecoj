# 题目页编辑器补全、格式化与自定义模板验证报告

- 日期：2026-12-22
- 分支：`develop`
- 范围：仅本机 Dev 开发与验证；未部署 Stable、未推送远程、未修改生产环境。

## 交付内容

1. **竞赛补全**：C++20 与 Python 3 提供常用语法、STL/内置函数及算法片段，保留文档词补全；支持自动联想和 `Ctrl+Space`，片段占位符使用 `Tab` / `Shift+Tab`，未展开片段时保留原缩进行为。
2. **格式化与保存**：工具栏按钮及 `Ctrl/⌘+S` 调用浏览器本机 WASM 格式化器（C++ 为 clang-format，Python 为 Ruff），随后立即保存当前题目的既有本机草稿，不触发提交或样例运行。重复快捷键先保存最新文本再串行格式化；队列绑定语言和代次，排队后切换语言会取消旧队列，避免旧请求改写新语言草稿。格式化期间禁用提交、样例运行、模板入口和提交快捷键；失败时保留并保存原文，区分加载网络错误与语法错误，并尊重公用设备模式。
3. **自定义模板**：支持新增、编辑、删除、按语言筛选及插入到光标/选区，禁止跨语言插入，关闭或插入后恢复焦点。模板按用户隔离并保存在当前浏览器 `localStorage`；名称最长 40 字符、单个代码最长 64 KiB、每用户最多 50 个。存储读取失败或整份 JSON 损坏时拒绝写回，避免覆盖现有数据。
4. **工程同步**：新增依赖及锁文件、单元测试、Playwright 覆盖、实施计划、E2E 说明和双环境 runbook；无后端 API、数据库迁移或判题链路变更。

## 验证结果

- 最终 Web 门禁命令：`pnpm --dir apps/web format:check && pnpm --dir apps/web lint && pnpm --dir apps/web typecheck && pnpm --dir apps/web test && pnpm --dir apps/web build && pnpm --dir apps/web bundle:budget`，全部退出 0。
- 仓库级 `make check` 退出 0：OpenAPI 契约检查、Go vet/test/build、18 项 Python 测试、Web lint/format/typecheck/test/build 及 bundle budget 全部通过。
- 单元测试：**28 个文件、108/108 项通过**。
- 体积门禁：最重常规页 **157.7 KiB gzip / 250 KiB**，`BUNDLE_BUDGET_OK`；编辑器 chunk **132.37 KiB gzip**。clang-format / Ruff WASM 约 **2698.95 / 2554.24 kB raw**，仅在首次主动格式化时懒加载。
- 最终三浏览器全量 Playwright E2E：**96/96 通过，耗时 5.6 分钟，退出码 0**。编辑器专项为每浏览器 11 项、合计 33 项，覆盖 snippet、C++/Python 格式化、立即保存、重复快捷键、跨语言队列取消、失败保留原文、网络重试、懒加载就绪、格式化期间锁定、格式化后的真实判题及模板流程。
- 三浏览器 Core Web Vitals 均在预算内；本次最大值分别为 **LCP 1305 ms、INP 96 ms、CLS 0.0036**（预算 LCP≤2500 ms、INP≤200 ms、CLS≤0.1）。
- 独立静态复审曾发现格式化竞态、快捷键优先级、模板入口及跨语言队列等问题，均已修复并加回归；最终复审结论：**无 Blocker、无 Major**，未发现旧队列跨语言格式化/保存路径或重复 `Mod-s` 回归。

## 已知边界

- 格式化器没有独立超时；WASM 加载或格式化长时间无响应时，相关操作会保持等待。格式化在浏览器主线程执行，接近 64 KiB 的源码可能造成短暂卡顿。
- 模板仅属于当前浏览器和当前账号，不跨浏览器/设备同步，也不会上传服务器；清除浏览器数据会同时清除模板。
- 仅支持现有 C++20 / Python 3 编辑器，不自动格式化提交历史中的旧代码。
- 大体积 WASM 仍需首次使用时下载；它们不进入题库首屏或编辑器初始 chunk。

## Dev 清理与提交前状态

- 验收后仅对 Dev 执行 `make dev-prune`，退出 0：题目 **34→9**、P1001 提交 **194→99**、总提交 **220→114**、用户 **49→1**，并清理 107 个孤立对象文件及 25 个旧缓存目录。
- 随后 `make dev-status` 退出 0：judge、worker、api、web 均 `running`，PostgreSQL 与 Redis 均 `healthy`。
- HTTP 复核：Web readyz 返回 `{"database":"up","status":"ok"}`，`/problems` 返回 200，API health 返回 `status=ok`、`version=1.0.5`。未对 Stable 执行清理、重启或部署。

## 结论

最终代码的仓库检查、单元测试、三浏览器全量 E2E、真实判题回归、性能预算及独立复审均通过，验收结论为 **PASS**。自定义模板采用与现有草稿一致的浏览器本机存储策略，不提供跨设备同步。
