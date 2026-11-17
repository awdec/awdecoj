# problem.php 页面布局错误排查与修复

时间：2026-11-17 15:44
任务：用户报告 problem.php 页面布局错误，检查并修复。

## 现象（浏览器截图确认）

- 题目标题与元信息徽章（文件提交/内存/时间/评测方式/命题人/提交/解决）相互重叠；
- 操作按钮行与题面/样例卡片重叠挤在同一行；
- 页脚下方有一个 `"` 状小符号；
- 页面下方大片空白（经核实为视口高度，内容本身较短，**非 bug**）。

## 根因

1. **Semantic grid 子元素缺 column 类**（主因）：`theme/problem.php` 的两个 `ui grid`（头部 `ui center aligned grid` 与内容 `ui grid`）的子 div 全部是裸 div。Semantic 的 grid 为 flex 布局，裸 div 成为按内容宽度的 flex item 横排挤压；头部还叠加 `margin-top:-15px/-23px` 负 margin hack，造成行重叠。该markup 自前端一体化提交 17657e3 起即如此（`git show 17657e3:src/web/theme/problem.php` 复核），属遗留问题，非本轮目录整理引入。
2. **零尺寸 iframe 残留边框**：`theme/footer.php` 与 `admin/admin-header.php` 的 session 保活 iframe 用 `height=0px width=0px`，默认边框仍占 4×4 像素，即页面上的小符号。
3. 资源加载全部正常（21 个 css/js 请求 MIME 均正确）、控制台零报错，排除资源缺失因素。

## 改动

- `src/web/theme/problem.php`：
  - 头部 grid：标题与三组元信息 div 均加 `sixteen wide column`，删除全部负 margin hack；
  - 内容 grid：`#submit-buttons`、题面、提示、来源加 `sixteen wide column`；样例输入/输出加 `eight wide column`（双栏并排）。
- `src/web/theme/footer.php`、`src/web/admin/admin-header.php`：session iframe 改 `style="display:none"`（隐藏后仍加载执行，保活不受影响）。

## 验证方式与结果

- `php -l` 三个改动文件通过；`rsync -a --no-owner --no-group --inplace` 同步实例（属主保持 www-data）。
- 浏览器截图 `problem.php?id=1001`：标题居中、元信息三行独立、按钮行左右分布、题面整行、样例双栏、小符号消失，无重叠。
- 新建带 hint/source 的临时题 1003 验证：提示整行卡片、来源分类彩色 label 正常渲染（截图确认）；验证后经 getkey 流程删除，列表与 `problem_data.php` 均确认「题目不存在」。
- 隐藏 iframe 实测：`display:none`、0×0、`contentWindow.location` 仍为 session.php（保活脚本正常加载）。
- 后台抽查 `admin/` 200 正常（admin-header iframe 同步修改）。

## 遗留问题与后续建议

- **同类疑似问题（本次范围外）**：`theme/contest.php`、`theme/problemstatus.php`、`theme/userinfo.php` 的 grid 附近也存在裸 div 子元素，可能有同样的重叠问题，建议逐页截图确认后按相同方式补 column 类。
- 比赛视角（`problem.php?cid=..&pid=..`）未实测：实例无比赛 fixture；column 改动为两种视角共用结构，风险低。
- 题面区对无 PDF 的题目显示「请上传题面 PDF」占位，属现行 PDF 题面设计（1001 未上传 PDF），非布局 bug；如希望回退渲染 description 文本需另行决策。
- 元信息三行间距为 Semantic grid 默认行距，视觉偏松但整齐；如需紧凑可后续调 row 间距，不影响正确性。