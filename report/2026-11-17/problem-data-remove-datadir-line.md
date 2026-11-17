# 测试数据管理页去掉「数据目录」文案

## 任务目标

`/admin/problem/problem_data.php` 页面顶部说明中去掉「数据目录：/home/judge/data/xxxx」一行。

## 改动

- `src/web/admin/problem/problem_data.php`：删除第 196 行 `数据目录：<code>…</code><br>`，保留其余上传规则说明（同名 .in/.out 成组、覆盖、小写后缀、sample 参与评测）。`$data_dir` 变量仍用于目录可写性检查等逻辑，未动。

## 验证

- `php -l` 通过。
- 实例同步：本会话 pkexec 失败（no new privileges，"pkexec must be setuid root"），无法提权同步。已把命令交给用户自行执行：

  ```bash
  sudo rsync -a --no-owner --no-group --inplace \
    /home/awdec/zstuoj/src/web/admin/problem/problem_data.php \
    /home/judge/src/web/admin/problem/problem_data.php
  ```

## 遗留

- 待用户执行上述同步后，浏览器确认页面顶部不再显示数据目录。
- 另有此前遗留的 userinfo 两个文件待同步（见之前报告），本次未涉及。