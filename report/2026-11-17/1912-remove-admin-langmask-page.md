# 移除后台 Langmask 计算器菜单项与页面

## 任务目标

去掉管理员设置页 http://127.0.0.1/admin/ 中"计算语言掩码Langmask"一项及其页面。

## 所做改动

- `src/web/admin/help.php`：删除指向 `langmask.html` 的菜单表格行（Langmask Calculator / 计算语言掩码Langmask）。
- `src/web/admin/langmask.html`：整页删除（Vue 编写的掩码计算工具）。
- `docs/web-directory-reorganization.md`：admin 目录树移除 langmask.html。
- `docs/web-php-files.md`：后台根目录公共页清单移除 langmask.html 条目。
- `docs/frontend-deps.md`：Vue 行更新为"无消费点"——langmask.html 曾是 vendor/vue/vue2.min.js 的唯一使用者，删除后 Vue 库成为孤儿依赖，标记为可后续清理（本次未动 vendor 文件）。
- 部署实例同步（用户批准）：pkexec rsync 更新 `/home/judge/src/web/admin/help.php`，删除实例上的 langmask.html。

## 验证方式与结果

- `php -l src/web/admin/help.php` 通过。
- 全仓库 grep `langmask.html / Langmask Calculator / 计算语言掩码` 零残留（docs 三处已同步）。
- 实例文件确认：langmask.html 已不存在，help.php 无 langmask 引用。
- 浏览器实测（admin 登录）：`/admin/help.php` 渲染 15 行菜单，无 Langmask 项；`/admin/` 框架集 menu/main 两帧正常，main 帧内容不含 langmask。

## 遗留问题与后续建议

1. `vendor/vue/vue2.min.js` 已无消费点，可在下一轮前端依赖清理中移除（连同 frontend-deps.md 记录）。
2. 掩码数值本身仍由 `OJ_LANGMASK` 控制（默认只放行 C/C++/Java/Python），删除计算器页面不影响语言限制机制；管理员如需改掩码直接编辑 db_info.inc.php。
3. 比赛掩码叠加全局掩码的修复与 language=25 边界修复仍按用户指示保留（见 1905 号报告）。