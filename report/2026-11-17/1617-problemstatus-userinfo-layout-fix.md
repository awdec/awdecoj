# problemstatus.php / userinfo.php 同类布局问题检查与修复

时间：2026-11-17 16:17
任务：继续检查 problemstatus.php 与 userinfo.php 的同类布局问题（Semantic grid column 类失效族）。

## 检查结论（DOM 几何测量确认；本轮内置浏览器面板被收起，截图不可用，改用 boundingRect 测量 + 控制台 + 功能探针验证）

两页比前几页**多嵌套一层**：`five wide column` / `eleven wide column` 被包在裸 div 里，不是 grid 直接子元素，宽度类完全失效；内层 grid 子元素 likewise 裸 div。

1. **problemstatus.php**：左右 5/11 分栏失效 → 饼图卡与排行榜全宽竖堆（饼图卡 678px 宽、内嵌 260px 画布偏左）。
2. **userinfo.php**：外层 5/11 失效 → 头像卡全宽（654px）；内层 `ui grid` 的六个裸 div 子项（提交统计/统计/通过题目/未通过题目/比赛/登录日志）被 flex 挤成一行各约 100px 宽——提交热力图仅 97px 宽；最内层饼图 legend(six)/canvas(ten) 也因裸 div 包裹失效。

## 改动

- `src/web/theme/problemstatus.php`：
  - 删除外层裸 div 包裹，使 five/eleven column 成为 grid 直接子元素；
  - 内层 grid 裸 div 子项加 `sixteen wide column`；
  - 饼图容器改 `width:100%; max-width:260px; margin:0 auto`（原固定 260px 在窄视口溢出 5/16 栏），移除 canvas 固定尺寸；
  - `aspectRatio:1` 从 Chart.js 配置顶层移入 `options`（顶层写法被 v2 忽略，原靠固定容器撑正方；改响应式后需正确配置才保持 1:1）；
  - 排行榜 segment 加 `overflow-x:auto`（8 列表格自然宽 629px，窄视口超右栏 469px，改为段内横向滚动）。
- `src/web/theme/userinfo.php`：
  - 删除外层裸 div 包裹；内层六个区块 div 加 `sixteen wide column`；
  - 删除最内层裸 div 包裹，使 `six wide column`(legend) / `ten wide column`(canvas) 成为 grid 直接子元素。

## 验证方式与结果

- `php -l` 两文件通过；`rsync -a --no-owner --no-group --inplace` 同步实例（属主保持 www-data）。
- problemstatus 几何：five=213px / eleven=469px 同 top 并排 ✓；饼图容器 149px 收敛于 185px 卡内、canvas 149×149 正方 ✓；图例 4 项 ✓；排行榜 segment clientW=428 / scrollW=665（段内滚动，不再溢出卡片）✓；控制台零 error/warn。
- userinfo 几何：five=213 / eleven=469 并排 ✓；头像卡 185px ✓；右栏六区块各 436px 宽纵向堆叠（top 63/407/670/739/809/878）✓；提交热力图 372×210（修复前 97px 宽）✓；legend 145px 与 canvas 300px 并排 ✓；控制台零 error/warn。
- 面板内容探针：比赛表 2 行、登录日志 6 行等内容正常生成（document.write 在隐藏面板内执行不受影响）。
- 说明：userinfo 导航两次超时系环境无外网、gravatar/qlogo 头像图拖住 load 事件所致（服务端 0.6s 响应、readyState=complete），非代码问题。

## 遗留问题与后续建议（均为既有缺陷，非本次引入，未扩范围修改）

- **userinfo 四个「展开」按钮全死**：`passed-problems-toggle` / `failed-problems-toggle` / `contest-homework-toggle` / `login-log-toggle` 全站无任何绑定 JS，四个面板永久 `display:none`，内容不可达。建议补一段统一的 toggle 绑定（约 10 行）。
- **userinfo 饼图为死markup**：`pie_chart` canvas 与 `pie_chart_legend` 无任何 Chart.js 引入或初始化（全站 grep 确认），仅占位。建议删除或补初始化。
- userinfo 头像依赖外网 gravatar/QQ 头像服务，离线环境显示破图（环境限制，既有设计）。
- 本轮及前几轮布局修复均经 DOM/截图验证；内置浏览器面板当前收起，如需视觉复核请打开面板后重看 problemstatus.php?id=1001 与 userinfo.php?user=admin。
- 至此 problem / problemset / contest / problemstatus / userinfo 五页同类 grid 问题已全部检查处理完毕。