# 前端技术栈盘点与能力评估

## 任务目标

回答"当前项目的前端技术栈可以支持哪些"：实测盘点 `src/web/` 与 `template/syzoj/` 中实际引入的前端库、版本与使用位置，评估其能力边界。纯只读分析，未改动代码。

## 实测清单

| 能力 | 库与版本 | 使用位置 |
|---|---|---|
| 基础框架 | jQuery 3.6.1（vendor/jquery-latest.js 实为 3.6.1）、Bootstrap 4.5.0、Semantic UI 2.4.2 | 全站（header.php / css.php / footer.php） |
| 代码编辑 | ACE Editor（含 language_tools、emmet、beautify 等扩展） | submitpage.php |
| 富文本 | KindEditor | 后台公告/题目编辑 |
| Markdown | marked 0.7.0；markdown-it 14.1.0 | marked：problem/contest/viewnews/ceinfo/reinfo 共 5 页；markdown-it 仅 problem.php |
| 数学公式 | KaTeX 0.13.13 + auto-render；MathJax 3.2.0（tex-chtml） | problem/reinfo/viewnews 等 |
| 图表 | ECharts 5.1.1 | conteststatistics.php、userinfo.php |
| 遗留图表 | Chart.js 2.7.2（footer.php 全站加载）、morris.css（css.php 加载） | 未见实际绑定使用 |
| 代码对比 | Mergely + CodeMirror | comparesource.php |
| 工具 | clipboard.min.js、textFit、html5shiv/respond（IE 兼容 shim） | 主题内 |
| 死资产 | jsmind 0.4.6（含 draggable 插件） | 无任何 PHP 引用 |

## 结论

1. 现有栈已覆盖 OJ 全部核心前端需求：在线代码编辑提交、Markdown 题面 + 公式、比赛统计图表、响应式布局、源码对比、富文本公告。
2. 无构建体系、纯 script 标签加载，任何浏览器即用（UMD）库可直接放入使用；适合渐进增强（如 CDN 版 Vue3/petite-vue 做局部交互），不适合组件化工程/复杂 SPA。
3. 风险点：marked 0.7.0（2019 年）存在已知 XSS/ReDoS 问题且用于渲染用户内容，建议统一迁移到已在库中的 markdown-it 14.1.0。
4. 可清理：jsmind（无引用）、Chart.js/morris（全站加载但未见使用）、IE shim；KaTeX 0.13.13 可升级到 0.16.x。

## 验证方式与结果

只读核查（grep/ls 版本号与引用位置），未运行构建或部署，无系统改动。

## 遗留问题 / 后续建议

- marked → markdown-it 统一（涉及 5 个页面的渲染与 XSS 过滤逻辑，需逐页验证）。
- 清理死资产前先在实例上确认无动态加载路径。