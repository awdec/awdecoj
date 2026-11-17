# 后台首页右侧导航增加问题-导入/导出

时间：2026-11-17 21:55

## 任务

用户要求在 admin 管理首页右侧（main 框架导航页 help.php）加上「问题-导入」「问题-导出」入口。

## 改动

- `src/web/admin/help.php`：在问题列表/新增行之后新增两行导航按钮（btn-success，与问题区块同色），权限判断 administrator||problem_importer（与 menu2.php 一致），链接 `problem/problem_import.php`、`problem/problem_export.php`，target="main"，说明文字用现有语言键 $MSG_HELP_IMPORT_PROBLEM / $MSG_HELP_EXPORT_PROBLEM。

## 验证

- `php -l` 通过；`pkexec rsync -a --no-owner --no-group --inplace` 同步实例。
- 浏览器（管理员）打开 `/admin/` 框架集，main 框架内两行按钮文本、href、target 正确；点击「问题-导入」后 main 框架加载导入页（h3=问题-导入）。

## 遗留

- cn.php/cnt.php 的 $MSG_HELP_IMPORT_PROBLEM 文案仍为旧版「导入从官方群共享或tk.hustoj.com下载到的fps.xml文件。」，与本部署无关（en.php 同类）。如需可改为中性描述（如「导入 FPS 标准 fps.xml 或含 xml 的 zip」），本次未动语言文件。