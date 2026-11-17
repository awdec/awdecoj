# 导入页移除底部三行说明文本

时间：2026-11-17 21:30

## 任务

用户要求去掉导入页底部三行说明：upload_max_filesize/post_max_size 限制提示、memory_limit 调大提示、导入默认公开/标程自动判题/SPJ 手动编译提示。

## 改动

- `src/web/admin/problem/problem_import.php`：删除底部三个 `<p>` 及其前的 `<br>`。页面保留：标题、可写性检查（异常时仍显示）、FPS 格式说明、上传表单、FreeProblemSet 示例链接。

## 验证

- `php -l` 通过；`pkexec rsync -a --no-owner --no-group --inplace` 同步实例。
- 浏览器（管理员）打开实例导入页，正文仅余「导入 FPS 标准题目…」说明、导入按钮与示例链接；三行文本关键词（upload_max_filesize/memory_limit/默认公开）均不再出现。

## 遗留

无。注意：上传限制与 SPJ 编译提示移除后，超大文件上传失败仍会显示错误码，SPJ 编译提示仍在导入结果页输出，功能不受影响。