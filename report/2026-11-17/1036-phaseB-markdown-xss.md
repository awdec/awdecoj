# Phase B：Markdown 渲染 XSS 闭环加固

日期：2026-11-17 10:36
范围：用户批准"继续 Phase B"。目标：修掉用户可控内容（题面/公告/比赛描述）经 markdown 渲染的 XSS 面。
前置：Phase A 已完成（见 `1018-phaseA-frontend-cleanup.md`）；死资产判定以 `0952-…-corrections.md` 为准。

## 〇、关键发现（改变了做法）

1. **客户端 marked 路径部分是遗留**：当前 syzoj 主题题面走 PDF iframe（`theme/problem.php`），`[md]` 渲染块虽在但题面未必含 `.md`；真正承载用户 markdown 的是 bbcode 的 `[md]…[/md]` 标签。
2. **真正的 stored-XSS 洞在服务端**：`include/bbcode.php` 原 md 分支把缓冲区**原始 HTML** 直接拼进 `<div class="md">`（旧 :284），浏览器解析即执行，客户端消毒来不及；上游仅靠 `RemoveXSS()` 上下文盲黑名单。
3. **RemoveXSS 会搅乱输入导致 md 识别失败**：含 `javascript:` 等触发词时 RemoveXSS 插入 `<x>` 搅乱字符串，使 `[md]` 不被 bbcode 识别 → 整段原始落 DOM（实测 harness 复现）。故"先 RemoveXSS 再 bbcode"的顺序本身不安全。

结论：单纯"客户端加 DOMPurify"不够；必须**服务端转义 [md] 缓冲区 + 客户端白名单消毒**形成闭环。

## 一、所做改动

### 服务端 `include/bbcode.php`
- `bbcode_to_html()`：先用 `preg_split` 剥离 `[md]…[/md]` 块；md 缓冲区 `htmlspecialchars(ENT_QUOTES,'UTF-8')` 转义后输出 `<div class="md">`，**不经 RemoveXSS**（交客户端 marked+DOMPurify 白名单）；其余部分维持 `BBCode::bbcode_to_html(RemoveXSS(...))` 不变。
- BBCode 内部 md 分支 likewise 转义缓冲区（双保险）。

### 客户端（4 个渲染点统一闭环）
- 新增 `theme/js/purify.min.js`（**DOMPurify 3.2.6** UMD，22KB，无构建链）。
- `theme/problem.php`、`contest.php`、`viewnews.php`、`reinfo.php`：加载 purify；渲染统一 `$(this).html(DOMPurify.sanitize(marked.parse($(this).text())))`；problem 的 markdown-it 分支 likewise `DOMPurify.sanitize(md.render(...))`。
- problem/contest 由 `.html()` 改 `.text()`（配合服务端转义后取原始 markdown 源码）。
- **保留 marked 引擎**，不强制换 markdown-it（其默认 `html:false` 会转义题面 HTML 破坏排版）。

### 顺带清理
- `theme/ceinfo.php`：移除只加载不调用的死 marked `<script>`。
- `theme/reinfo.php`：移除重复的 marked 加载（保留渲染前那份）。

### 文档
- `docs/frontend-deps.md`：新增 DOMPurify 行、更新 marked/markdown-it 备注、记录 md XSS 闭环做法。

## 二、验证方式与结果

- `php -l`：bbcode.php 与 4 个主题页全过。
- 同步实例后**端到端**验证：插入测试公告 `XSS-PROBE`（id=1005），内容 `[md]` 含 `<script>`、`<img onerror>`、`[click](javascript:…)`、`<table><td style>`、`<b style>`：
  - `window.__xss` **undefined**（无脚本执行）；
  - 渲染结果 **无 `<script>`、无 `onerror`、无 `javascript:` href**（`<a>click</a>` 无 href）；
  - **排版保留**：`<table>`+td 内联 style、`<b style=color:green>`、`<h1>` 正常（截图确认表格边框/绿粗体）。
  - 无控制台错误。验证后**已删除**该测试公告。
- 回归：正常公告 1004（bbcode 列表/链接）渲染与改动前一致；problem.php（marked/MathJax/DOMPurify 均在）、contest.php 列表无控制台错误。
- harness（root php -r 调 `bbcode_to_html`）确认：简单 `[md]` 输出转义 div.md；含 `javascript:` 的旧顺序会识别失败（复现洞），新顺序正确剥离转义。

## 三、遗留 / 边界说明

- **非 md 的原始 HTML**（`[md]` 之外的 bbcode/裸 HTML）仍依赖既有 `RemoveXSS` 黑名单，本次未改（维持原行为）；如需更强保证可后续引入服务端 HTMLPurifier（新 PHP 依赖，另行评估）。
- contest 详情 md 路径与已验证管线共享，但实例无比赛 fixture 未能单独走查；列表页不加载 marked 属条件加载预期。
- DOMPurify 默认策略保留内联 `style` 属性与表格/图片/链接；`<style>` 块级标签默认不允许（题面极少用，未单独回归）。
- Phase C（框架收敛/初始化入口/内联外置）仍暂缓；MathJax 字体不全等既有遗留不变。