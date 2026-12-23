# 标签三分类配色 + 移除编辑器提示小字（Dev 开发计划）

- 日期：2026-12-22
- 环境：Dev（develop 分支，`make dev` 热更新）
- 用户确认：分类方案 A（前端规则）+ 默认配色范围

## 背景

Stable 数据整理后，ECNU 系列题目带有 `ECNU`（来源）、`2020`–`2026`（年份）与原有算法标签。标签目前全部以灰色 secondary 样式展示，无法区分类别。

## 验收标准

1. **分类规则（前端）**：
   - 年份：标签名匹配 `/^\d{4}$`（如 `2025`）
   - 来源：前端维护的来源标签列表，当前仅 `ECNU`（`tag-category.ts` 中 `SOURCE_TAGS`，新增来源只需改该列表）
   - 算法：其余全部标签（兜底）
2. **配色**：来源=黄色（`warning`）、年份=蓝色（`primary`）、算法=绿色（`success`），复用现有设计令牌。
3. **应用范围**（用户确认的默认计划）：
   - 题库列表每一行的标签胶囊
   - 做题页标题区的标签胶囊
   - 题库页标签筛选器芯片：未选中态按分类着色；选中态改为实心主色（与浅色分类底区分明显）
   - 已选筛选条件行、后台出题页、命令面板保持现状
4. **可感知性**：分类不以颜色为唯一手段——胶囊与芯片带分类 `title` 提示，胶囊带 `data-category` 属性。
5. **移除小字**：做题页编辑器状态栏的「Tab 缩进 · Shift+Tab 反缩进 · Esc 后按 Tab 移出焦点」整段移除；状态栏在各容器宽度下布局稳定（草稿状态文字变化不引起跳动，E2E `d4-journey` 现有布局稳定性断言保持通过）。编辑器本身的 Tab/Shift+Tab/Esc 键盘行为不变。
6. **测试与检查**：
   - 新增 `tag-category` 单测（年份/来源/算法及边界）
   - 新增 `tag-badge` 单测（三类配色与 data-category）
   - 筛选器芯片分类着色与选中态测试
   - `pnpm --dir apps/web lint && typecheck && test && build && bundle:budget` 全通过
   - Dev 环境浏览器实测页面效果

## 改动文件

- 新增 `apps/web/src/features/problems/tag-category.ts`（分类规则）
- 新增 `apps/web/src/features/problems/tag-badge.tsx`（分类胶囊组件）
- 新增对应单测 `tag-category.test.ts`、`tag-badge.test.tsx`
- 修改 `problem-row.tsx`、`problem-heading.tsx`（改用 TagBadge）
- 修改 `tag-filter.tsx`（芯片分类着色 + 选中态实心主色）及单测
- 修改 `features/editor/editor-panel.tsx`（移除提示小字，栅格去掉 `@min-[40rem]:grid-cols-[auto_1fr_auto]` 三列模板，保持 `1fr_auto` 两列）

## 不涉及

- 后端 API、数据库、OpenAPI 契约均不改动（分类完全在前端）
- Stable 环境不部署，待验收后另行授权发布
