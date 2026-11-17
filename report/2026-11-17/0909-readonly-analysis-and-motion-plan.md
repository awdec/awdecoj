# 只读分析 + 前端动效方案（工作报告）

日期：2026-11-17 09:09
类型：只读分析 / 方案设计（无代码改动）

## 任务目标

1. 对项目进行只读分析，总结技术栈、目录结构、核心功能模块，说明系统性质。
2. 以大学学院在线评测系统（OJ）为目标场景，输出一份前端优化方案，重点为现代动态动画效果（页面过渡、组件微交互、加载动效）与页面跳转/切换的丝滑化；说明具体优化点、涉及位置与预期视觉效果，不修改代码。

## 所做改动

**未修改任何源代码、配置、数据库或部署环境。**

新增交付文档：

- `report/2026-11-17/frontend-motion-optimization-plan.md` —— 主交付物：项目现状总结 + 前端动效与丝滑跳转优化方案（8 节，含 A–F 共 30+ 条具体优化点、文件清单、P0/P1/P2 落地路径、风险与验收）。

## 主要结论（摘要）

- 系统定位：HUSTOJ-lite，PHP 服务端渲染的传统单体 OJ（Nginx + PHP-FPM + MariaDB + C/C++ 本机判题），面向高校教学与院赛；非 SPA、无构建链，前端为 jQuery 3.6.1 / Semantic UI 2.4.2 / Bootstrap 4.5.0 + ACE / KaTeX / MathJax / ECharts 等标签式引入。
- 目录要点：根目录 PHP 为兼容壳 → `pages/<功能域>/` 取数与权限 → `template/syzoj/` 视图（`header.php` / `footer.php` / `css.php` / `js.php` 构成公共外壳）；`api/` 为表单与 AJAX 端点，`admin/` 为后台，`include/` 为公共库，`src/core/` 为判题核心，`src/install/` 为部署资源。
- 跳转不流畅的根因：整页 MPA 刷新、每次导航重复加载执行大量前端资源（semantic、Chart.js、tex-chtml、katex、echarts 等）、无骨架屏/进度条、无页面过渡；`js.php` 每页一次性注入 CSRF 与初始化，局部刷新必须处理。
- 关键发现：`header.php:125` 已有 `?spa` 分支（跳过页面外壳），且 `api/submit.php` 会向 `statusURI` 追加 `&spa`，可作为 PJAX 片段化的基础；但 `footer.php` 无条件输出闭合标签，片段 DOM 不完整，且 `?spa` 被 problem/submitpage/contestrank-oi 复用于其他语义，需规范化为独立片段契约。
- 方案主线：L1 原生跨文档 View Transitions（零依赖，MPA 尤佳）→ L2 Speculation Rules + PJAX 片段切换 → L3 进度条/骨架屏 → L4 组件微交互（FLIP/AutoAnimate/GSAP/Motion One 可选）→ L5 性能与降级底座；轮询页面（status/conteststatus/submitpage）禁用入场动画重放；全程尊重 `prefers-reduced-motion`、保留 CSRF、不改第三方资源目录与判题核心。

## 验证方式与结果

全部为 Read / Grep / Glob / `ls` 只读操作，未运行构建、部署或任何写命令（文档写入除外）。核查范围覆盖 README/AGENTS/docs、根目录入口与 `pages/**`、`api/**`、`include/`、`template/syzoj/` 关键视图与 CSS/JS、`src/install/db.sql`（15 张表）与 `judge.conf`、当日已有三份前端/架构报告。结论与 `frontend-stack-inventory.md`、`frontend-animation-feasibility.md`、`tech-stack-assessment.md` 一致，并在其基础上补齐了"具体优化点 + 位置 + 预期视觉效果"的落地层。

## 遗留问题 / 后续建议

- 待用户确认视觉风格（学院蓝 / 科技感 / 极简）与是否允许引入 GSAP / AutoAnimate 等 UMD 库，再按 P0 → P1 → P2 实施。
- 实施 P2 前须先解决 `?spa` 语义混杂、CSRF 重注入、ACE/MathJax/ECharts/Semantic 组件重初始化三项前置问题。
- 建议顺带处理已有盘点指出的技术债：marked 0.7.0 → markdown-it 14.1.0（XSS/ReDoS）、Chart.js/morris/jsmind 等疑似死资产清理（清理前实例复核）。
