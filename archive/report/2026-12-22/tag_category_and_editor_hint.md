# 标签三分类配色 + 移除编辑器提示小字（Dev 开发报告）

- 日期：2026-12-22
- 环境：Dev（develop 分支）
- 计划：`archive/ToDoList/2026-12-22/tag_category_and_editor_hint.md`
- 用户确认：分类方案 A（前端规则）+ 默认配色范围

## 交付内容

### 1. 标签三分类配色（纯前端，无后端/数据库改动）

- 新增 `apps/web/src/features/problems/tag-category.ts`：分类规则
  - 年份：`/^\d{4}$/`（如 `2025`）
  - 来源：`SOURCE_TAGS` 列表（当前仅 `ECNU`，新增来源只需改该列表）
  - 算法：其余兜底
- 新增 `apps/web/src/features/problems/tag-badge.tsx`：分类胶囊组件
  - 来源=黄色（`warning`）、年份=蓝色（`primary`）、算法=绿色（`success`）
  - 带 `data-category` 属性与分类 `title` 提示（分类不只依赖颜色感知）
- 应用范围（用户确认的默认计划）：
  - `problem-row.tsx` 题库列表行标签胶囊
  - `problem-heading.tsx` 做题页标题区标签胶囊
  - `tag-filter.tsx` 筛选器芯片：未选中态按分类着色（黄/蓝/绿浅底），选中态改为实心主色（避免年份浅蓝与选中高亮混淆）；芯片 `title`/`aria-description` 附带分类说明
  - 已选筛选条件行、后台页面、命令面板保持现状

### 2. 移除做题页编辑器提示小字

- `features/editor/editor-panel.tsx`：删除状态栏「Tab 缩进 · Shift+Tab 反缩进 · Esc 后按 Tab 移出焦点」整段
- 状态栏栅格去掉 `@min-[40rem]:grid-cols-[auto_1fr_auto]` 三列模板，统一为 `@min-[21rem]:grid-cols-[1fr_auto]` 两列（草稿状态在左、字节计数靠右），各宽度下布局稳定
- 编辑器本身的 Tab/Shift+Tab/Esc 键盘行为未改动

## 测试与验证

- 新增单测：`tag-category.test.ts`（4 用例，含边界）、`tag-badge.test.tsx`（三类配色 + 分类提示）
- 扩充 `tag-filter.test.tsx`：芯片分类着色、选中态实心主色、选中/取消切换
- `pnpm --dir apps/web lint && typecheck && test && build && bundle:budget` 全部通过（88 个单测全绿，首屏体积门禁 BUNDLE_BUDGET_OK）
- 真实浏览器验证（临时 Playwright spec，验证后已删除）：Dev 中临时给 P1001 加 `ECNU`/`2025` 标签后，列表行、筛选器芯片、做题页标题区三类配色全部正确，选中态实心主色正确，状态栏无提示小字且草稿状态与字节计数正常；随后已恢复 P1001 原标签并删除临时 spec
- 全量 `make test-e2e`（Chromium/Firefox/WebKit）回归：63 个测试全部通过（3.9 分钟，退出码 0），含 d4-journey 状态栏布局稳定性与 p0-sticky-editor 吸附布局用例

## 顺带发现并处理：Dev 环境数据故障（非本次改动引入）

- 现象：做题页 500「暂时无法加载题目」，API 日志 `read sample 1 input: object not found`
- 原因：`make dev-prune` 的 `prune_files` 仅保留 `test_sets.storage_key`（archive.zip）与题面图片，会删除 `testsets/<id>/cases/*` 等测试点对象文件；Dev 于今日 13:59:41 被执行过 prune（数据库留存 P1001 恰好 99 条提交、对象存储仅剩 9 个 archive.zip 可佐证），导致所有做题页样例读取失败。**这是 `scripts/local_env.py` dev-prune 的既有缺陷**（`tests/test_local_env.py` 的 prune 测试也未覆盖 cases 文件保留）
- 处理：用存活的 archive.zip 按 `test_case_manifests` 中的 SHA-256 精确匹配内容，恢复了 116 个 cases 文件（58 条 manifest × 输入/输出），写入后逐一哈希校验，零异常；做题页恢复正常
- 建议后续修复 dev-prune：`keep_keys` 应包含 `test_case_manifests` 的 input/output object key，并补充回归测试（本次未改动，待用户确认）

## 备注

- 未改动后端 API、数据库迁移与 OpenAPI 契约；Stable 未部署
- 临时验证数据（P1001 标签）已恢复，临时 spec 与测试产物已清理
