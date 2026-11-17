# 恢复题目 FPS 导入/导出功能

时间：2026-11-17 21:10
任务来源：用户要求参照 `/home/awdec/zstuoj-old`（旧版完整 HUSTOJ 生产参考副本）恢复题目导入、导出功能。经确认，范围定为**仅 FPS xml/zip 导入 + FPS xml 导出**（旧版另有 QDUOJ/SYZOJ/Hydro/HOJ/TYVJ/Markdown 六种导入器，本次不移植）。

## 改动文件

新增（`src/web/admin/problem/`）：

- `problem_import.php`：导入入口页。权限 administrator/problem_importer；检查 `$OJ_DATA` 与 `upload/` 可写性；单表单上传 .xml/.zip；提示 php.ini 上传限制。
- `problem_import_xml.php`：FPS 导入处理。解析 `/fps/item`，写入题目、样例/测试数据、图片（base64 解码存 `upload/image/Ymd/`，题面内 src 重写为 `/upload/...` 绝对路径）、SPJ/TPJ 源码、prepend/template/append；标准程序以 result=14 占位插入、源码写完后置 result=1 提交判题，结束后 `trigger_judge()` 唤醒 judged；同名题目自动加 `_N` 后缀去重；授予导入者 `p<pid>` 权限。
- `problem_export.php`：导出表单页（连续题号区间 / 离散题号，离散优先）。
- `problem_export_xml.php`：FPS 1.5 xml 生成。含题面、图片 base64 内嵌、测试数据（跳过 sample.in）、各语言首份 AC 标程、prepend/template/append、SPJ/TPJ 源码；支持 POST 题号与 `?cid=` 比赛导出（getkey 校验）。

修改：

- `src/web/admin/menu2.php`：填充原 `problem_importer` 空 if 块，恢复「题目-导入/导出」菜单项。
- `src/web/admin/contest/contest_list.php`：新增「导出」列，按比赛一键导出 FPS（`../problem/problem_export_xml.php?cid=...&getkey=...`）。
- `src/web/include/problem.php`：`addproblem()` 回显链接由不存在的 `/admin/problem/problem.php` 修正为 `/pages/problem/problem.php`。
- `docs/web-php-files.md`、`docs/deployment.md`：同步功能说明与验收步骤。

## 相对旧版的关键适配与修正

1. 路径适配 admin/problem/ 子目录（`../admin-header.php`、`../../include/...`）；CSRF 沿用 lite 的 set_post_key/check_post_key、set_get_key/check_get_key。
2. 去除 SAE、Redis 队列、远程判题（`OJ_REMOTE_JUDGE`、导出表单 remote_name）分支；判题通知改用 lite 现有 `trigger_judge()`。导出仍原样输出库中 remote_oj/remote_id 字段值以保持 FPS 兼容。
3. **导入题目默认公开（defunct='N'）**：旧版 addproblem 写入 'Y'，但 lite 尚无题目启用/停用界面（df_change 缺口），'Y' 会导致导入题目不可见且无法启用，故导入后立即置 'N'。此为有意偏离，已在导入页说明。
4. 安全加固：zip 改用 ZipArchive 且仅处理根目录 .xml（旧版会把 zip 内任意文件当 xml 解析，且 `$path` 未定义）；测试数据 name 属性做白名单校验防路径穿越；XML 解析加 `LIBXML_NONET`；图片扩展名白名单（jpeg/jpg/png/gif/bmp/svg，与旧版一致）；导出文件名净化。
5. 修旧版 bug：tpj.c 误写 spj 源码→改写 tpj 源码；删除坏死的 getTestFileIn/Out；未知语言回落 0 而非越界下标；导出认证/CSRF 前置于任何输出（旧版先吐 xml 头再鉴权）。
6. 导出图片优先读本地 `upload/` 文件（realpath 限定在 upload 目录内），避免 HTTP 回环依赖；外部 http(s) 图片保留旧版 5 秒超时抓取。
7. 时限/内存按 problem_add.php 同范围钳制（0.001–300s、1–2048MB）；ms/kb 单位换算保留。

## 验证（本机实例 http://127.0.0.1）

- `php -l` 全部 7 个改动文件通过。
- 文件经 `pkexec rsync -a --no-owner --no-group --inplace` 同步实例。
- 导入 `/tmp/ojtest/fps_test.xml`（2 题，含图片、命名测试数据、C++ 标程）：题目 1003/1004 创建、defunct=N、数据文件齐全（0640 www-data）、图片存 `upload/image/20261117/` 且题面 src 重写正确、HTTP 可访问（PNG 1x1）、标程自动判题 **AC（result=4）**、p1003/p1004 权限授予。
- 导出 in=1003,1004：Content-Disposition 附件 `fps-admin-1003,1004.xml`，2 item、3 组测试数据、2 份 C++ 标程、1 个 img base64；DOMDocument 校验 well-formed。
- zip 回环：导出 xml 打包（含 sub/nested.xml 与 readme.txt 干扰项）再导入→1005/1006 标题自动 `_1` 去重、标程 AC、图片重新落地并重写 src；子目录 xml 正确跳过。
- 连续区间导出 start=1003&end=1004：2 item，well-formed。
- 比赛导出 cid=1000：`fps-admin-c1000.xml`，2 item（A+B 测试、A+B SPJ 测试）。SPJ 题未含 `<spj>` 源码——fixture 数据目录只有编译好的 spj 二进制无源码，导出仅含源码文件，与旧版行为一致。
- 未登录访问导出接口 403；导入页输出 Please Login First；menu2.php 两个新链接渲染正常。
- 清理：删除测试题目 1003–1006、提交 1005–1008（含 source_code/source_code_user）、p1003–p1006 权限、数据目录与 2 张测试图片；AUTO_INCREMENT 还原（problem=1003、solution=1005）；memcached flush_all。实例恢复题目 2 / 提交 4 的原状。

## 遗留与建议

- **problem_importer 权限实际仍不可用**：admin-header.php 的公共门禁不含 problem_importer（旧版同样如此），仅持该权限者会被公共头拦截。如需启用，须在 admin-header 门禁中追加该权限并审计仅依赖公共头的页面，本次未动。
- 普通新增题目流程仍写 defunct='Y' 且无启用界面（df_change 既有缺口），与导入的 'N' 行为不一致；建议后续补题目启用/停用开关统一两者。
- SPJ/TPJ 导入后需按页面提示手工编译（本机判题不自动编译 spj 源码），编译后重判。
- 其余六种导入格式未恢复；如需要可另行移植。
- svg 图片沿用旧版白名单允许导入，存在存储型 XSS 理论面（仅管理员/导入者可上传）；如需收紧可去掉 svg。
- 测试样例与响应留存于 `/tmp/ojtest/fps_test.xml`、`fps_exported.xml`、`fps_roundtrip.zip`、`fps_contest.xml`、`fps_range.xml` 等，可作回归素材。