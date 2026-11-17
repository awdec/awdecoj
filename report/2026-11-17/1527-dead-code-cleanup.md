# 死引用与死文件复核清理

时间：2026-11-17 15:27
任务：对上一轮整理（1521-admin-subdirectory-reorg.md）遗留三项「疑似无用」逐一复核，确认明确无用后删除。

## 复核结论与处理

### 1. `oj-footer.php` 死引用 —— 确认删除

- 复核：仓库全文件 grep、实例 `/home/judge/src/web` find、`git log --all -- "*oj-footer*"` 三路均无此文件（从未存在）。
- 处理：
  - `src/web/pages/submission/reinfo.php:16`：删除 `require_once 'oj-footer.php';`（缺 sid 错误分支，原必然 fatal）。
  - `src/web/pages/contest/contestrank.xls.php`：删除 2 行注释态同类死引用（184/190 行）。
- 至此全站 `oj-footer` 引用归零。

### 2. `admin/admin.css`、`admin/msg.txt` —— 确认删除（git rm）

- admin.css（361 行）：仓库与实例全文件 grep 零代码引用；其 `@import ../bootstrap/css/bootstrap.css` 与在用的 `static/css/hoj.css` 第 1 行导入完全重复，删除不影响 bootstrap/ 目录的存留理由。
- msg.txt（内容 `<center>Hello World!</center>`）：仅被 `saestor://web/msg.txt`（SAE 云存储分支）引用，`db_info.inc.php.example` 中 `$OJ_SAE=false` 静态写死，本地跑马灯实际走 `admin/msg/$domain.txt`，该文件为历史遗留样本。
- 文档同步：`docs/web-directory-reorganization.md` bootstrap/ 行更新（移除 admin.css 引用说明，hoj.css 路径更正为 `static/css/hoj.css`）。

### 3. 实例测试公告 news_id=1006 —— 确认删除

- 复核：SELECT 确认 user_id=admin、title=目录整理回归测试-已编辑、defunct=Y、time=2026-11-17 15:16:58，与本次回归创建记录一致。
- 处理：`DELETE FROM news WHERE news_id=1006 AND title=... AND defunct='Y'`（带条件防误删）。删除后仅剩原始公告 1004 HelloWorld!。

## 验证方式与结果

- `php -l`：reinfo.php、contestrank.xls.php 通过。
- 实例同步：`pkexec rsync -a --no-owner --no-group` 同步两个修改文件（吸取上轮属主教训），`pkexec rm` 删除实例上两个死文件，新文件 chown www-data 保持属主一致。
- curl 实测（admin 会话）：
  - `reinfo.php`（无 sid）→ 干净输出 "No such code!"（修复前该分支 fatal）；
  - `reinfo.php?sid=1003` → 200、12689B、零 PHP 报错（正常渲染路径不受影响）；
  - `contestrank.xls.php`（无比赛）→ "No Such Contest!" 干净输出；
  - `admin/`、news/problem/user 列表页 → 全部 200；公告列表仅剩 1004。

## 遗留问题

- 无新增。上轮报告中「比赛管理无编辑/删除界面」为既有功能缺口，不在本次范围。