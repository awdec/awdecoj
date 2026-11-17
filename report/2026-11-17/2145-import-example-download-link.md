# 导入页示例链接改为本地 A+B Problem 示例下载

时间：2026-11-17 21:45

## 任务

用户要求将导入页「免费题目示例：FreeProblemSet fps-examples」（外链）改为「题目示例：Example」，Example 为下载一份示例题目文件的链接，例题用 A+B Problem。

## 改动

- 新增 `src/web/static/fps-example.xml`：FPS 1.5 格式示例题「A+B Problem」。多组输入（EOF 终止）、含负数与边界（±1000）的两组命名测试数据、样例、提示、C++ 标程（while scanf != EOF）。
- `src/web/admin/problem/problem_import.php`：示例行改为 `<p>题目示例：<a href="/static/fps-example.xml" download="fps-example.xml">Example</a></p>`，`download` 属性确保浏览器下载而非内联打开 XML；不再依赖外链。

## 验证

- `php -l` 通过；DOMDocument 校验示例 XML well-formed，xpath 确认 1 个 item、1 份标程。
- 两文件经 `pkexec rsync -a --no-owner --no-group --inplace` 同步实例。
- curl 实例 `/static/fps-example.xml`：200、Content-Type text/xml、与仓库文件逐字节一致。
- 浏览器（管理员）导入页：链接文本「题目示例：Example」、href 与 download 属性正确。
- 端到端：用下载的示例文件实际导入→题目 1003「A+B Problem」创建（defunct=N）、标程自动判题 AC（result=4），多组数据判题正常。
- 清理：删除题目 1003、提交 1005（含 source_code/source_code_user）、p1003 权限、数据目录；AUTO_INCREMENT 还原（problem=1003、solution=1005）；memcached flush_all。实例恢复题目 2/提交 4 原状。

## 遗留

无。