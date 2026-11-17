# 前端动态动画改造可行性评估

## 任务目标

评估在现有前端架构（PHP 服务端渲染 + jQuery/Bootstrap，无构建体系）上引入前沿动态动画效果的可行性。纯咨询分析，未改动代码。

## 核查依据

- 主题纯 `<script>` 标签加载，无打包链；`$OJ_CDN_URL` 默认为空（本地资源）。
- `template/syzoj/auto_refresh.js`：提交结果轮询为**增量 AJAX/iframe 局部更新**，非整页重载；涉及 status.php、conteststatus.php、submitpage.php、contest.php、index.php。
- AGENTS.md 约束：第三方资源目录（ace/bootstrap/kindeditor 等）不可手工修改；前端改动应在 template/syzoj/ 内进行。

## 结论：完全可行，无需重构

动画层与数据/判题层正交，现有架构对动画库友好。分三档：

1. **纯 CSS 原生（零依赖零风险）**：transition/微交互、scroll-driven animations、View Transitions API。跨文档视图转换对 PHP 多页应用尤其合适，可获得接近 SPA 的页面切换体验，旧浏览器自动降级。
2. **即插即用 UMD 库（推荐主力）**：GSAP + ScrollTrigger（现已全部免费，前沿网页动画事实标准）；AutoAnimate（一行代码给列表/表格增删加过渡，适合提交列表与排行榜）；Lottie（设计导出矢量动画）；Motion（轻量 WAAPI 方案）。
3. **重型效果（可选）**：Three.js/WebGL、Rive。现代浏览器原生 ES modules + importmap 可直接使用 ESM 库，同样无需构建链；但只建议用于首页/登录页等展示页。

## OJ 特有约束

- 轮询页面（status/conteststatus/submitpage）禁用入场动画重放；局部 DOM 更新用 AutoAnimate 这类 diff 感知方案。
- 比赛场景保持克制，全站尊重 `prefers-reduced-motion`。
- 新库放独立 vendor 目录，不改第三方资源原目录。
- 学生机器性能参差，WebGL 不进核心功能页。

## 建议试点

loginpage.php / index.php / contestrank.php（视觉收益高、无轮询干扰）。

## 验证方式与结果

只读核查（grep/Read），无系统改动。

## 遗留问题 / 后续建议

待用户确认目标页面与效果风格后，再出具体实施方案（遵循先评估后实施流程）。