# 导出页标题与表单间距调整

时间：2026-11-17 21:25

## 任务

用户要求导出页也加大标题与正文间距（与 2120 导入页调整一致）。

## 改动

- `src/web/admin/problem/problem_export.php`：导出表单 `<form>` 增加 `style="margin-top: 24px;"`（导出页标题后首个元素是表单而非段落，故加在表单上）。

## 验证

- `php -l` 通过；`pkexec rsync -a --no-owner --no-group --inplace` 同步实例。
- 浏览器（管理员）打开 `http://127.0.0.1/admin/problem/problem_export.php`，测得 h3 底边至表单顶边 24px，`margin-top` 计算值 24px，标题「问题-导出」渲染正常。

## 遗留

无。