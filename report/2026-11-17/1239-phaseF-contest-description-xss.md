# Phase F：contest description 接入 bbcode + DOMPurify 闭环

日期：2026-11-17 12:39
范围：用户批准"做 Phase F"。修复 Phase E 回归时发现的 stored-XSS 面：contest description 原始 echo、无任何过滤。
前置：Phase B(1036) 已建立 `[md]` 服务端转义 + 客户端 marked+DOMPurify 闭环；Phase E(1231) 留下比赛 fixture 1000。

## 〇、洞回顾

`include/contest-check.php:30`、`theme/conteststatistics.php:49`、`pages/submission/status.php:47` 均 `$view_description = $row['description'];`，由 `theme/contest.php:71`、`theme/conteststatistics.php:62` 直接 echo——不经 bbcode_to_html/RemoveXSS，比公告更裸；contest 的 `[md]` 客户端闭环也因此不触发。

## 一、所做改动

- `include/contest-check.php`：引入 `bbcode.php`；`:30` 赋值改 `bbcode_to_html($row['description'])`。
- `theme/conteststatistics.php`：头部引入 `bbcode.php`；`:49` 赋值改 `bbcode_to_html(...)`；**补客户端 md 渲染**（加载 marked+purify，`$(".md").each → DOMPurify.sanitize(marked.parse(.text()))`），使统计页描述也走闭环并正常渲染 markdown。
- `pages/submission/status.php`：引入 `bbcode.php`；`:47` 赋值改 `bbcode_to_html(...)`（conteststatus 不 echo 描述，包裹以防其它消费点）。
- 复用 Phase B 机制：`[md]` 块服务端转义、客户端白名单消毒；非 md 部分走既有 RemoveXSS+bbcode。

## 二、验证方式与结果

- `php -l` 三文件通过；同步实例。
- 将 fixture 1000 描述临时置为 XSS payload（`<script>`/`<img onerror>`/`[click](javascript:)` + 表格/内联样式/粗体）：
  - `contest.php?cid=1000`：`.md` 存在、`window.__xss` undefined、无 `<script>`/`onerror`/`javascript:`、表格/粗体保留、DOMPurify 加载、无控制台错误。
  - `conteststatistics.php?cid=1000`：同上消毒生效；且 5 个 `ui buttons` 按钮、条纹表格仍正常（Phase E 转换无回归）。
- 验证后**恢复 fixture 为干净 md**。
- 冒烟：/、problemset、status、contest?cid、conteststatistics?cid、viewnews 均 200，无 fatal/parse error。

## 三、遗留 / 说明

- 非 md 的裸 HTML（contest/公告 bbcode 路径）仍依赖既有 RemoveXSS 黑名单；如需更强保证可后续服务端 HTMLPurifier（另行评估）。
- conteststatus 不显示描述，其赋值包裹为防御性；若将来显示描述需 likewise 补客户端 md 渲染。
- fixture contest 1000 保留（干净 md），供后续回归。
- 第 2 条 Fomantic-UI 升级仍按用户指示留后。