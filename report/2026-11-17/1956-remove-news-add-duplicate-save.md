# 移除公告添加页标题旁的“保存”按钮

## 任务目标

去掉 `admin/news/news_add_page.php` 页面中标题输入框旁的“保存”按钮，只保留表单底部那一个“保存”按钮。

## 所做改动

- `src/web/admin/news/news_add_page.php`：删除标题 `<p>` 内指向同一表单提交按钮（`name=submit`，`btn btn-success`）的 `<input type=submit>`（原第 32 行）。表单底部 `<center>` 中的保存按钮保留不变。

## 验证方式与结果

1. `php -l` 无语法错误。
2. `pkexec rsync -a --no-owner --no-group --inplace`（绝对路径、单文件）同步到本机实例 `/home/judge/src/web/admin/news/news_add_page.php`。
3. 浏览器（管理员会话）访问 `http://127.0.0.1/admin/news/news_add_page.php`，脚本断言页面 `input[type=submit]` 数量为 1，值为“保存”（即底部按钮），页面标题「公告-添加」正常渲染。

## 遗留问题 / 后续建议

- 无。`news_edit.php` 未在本次范围内，如编辑页存在类似重复按钮可另行处理。