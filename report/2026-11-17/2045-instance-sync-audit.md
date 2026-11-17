# 实例同步状态核对（只读审计，暂缓补齐）

## 任务目标

回答“本机部署环境是否同步”：比对仓库 `src/web` 与实例 `/home/judge/src/web`。

## 核对方式

`pkexec rsync -rlptin --checksum --no-owner --no-group --exclude='include/db_info.inc.php'`（只读 dry-run，按内容校验和）+ 差异文件 diff/stat + 实例 db_info 关键字段 grep。

## 结论

- **本会话改动全部已同步**：problem_list/contest_list 添加按钮移除、news 四页与 menu-news 全链路（header/viewnews/lang×8）、contest_edit.php 新增与 contest_list.php 修改（含 private 显示修复），均已在实例实测。
- **4 个文件仓库新于实例**（今天早些时候工作轮的改动未落实例）：
  1. `include/db_info.inc.php.example`：12 字段清理 + menu-news 两字段删除（安装期模板，无运行时影响）。
  2. `include/init.php`：case 8 的 `$OJ_DOWNLOAD=true` 强制行已删（实例仍有，但 OJ_DOWNLOAD 已无读取方，无害）。
  3. `theme/submission/submitpage.php`：Blockly UI 已删（实例残留代码受 `OJ_BLOCKLY=false` 守护，不会激活）。
  4. `pages/problem/problemstatus.php`：SQL 参数化 + 题目存在性校验；仓库 mtime 20:38，疑似并行会话进行中。
- `pages/problem/problem.php` 内容一致，仅 mtime 差异。
- 实例 `db_info.inc.php` 残留 `OJ_MENU_NEWS=true`、`OJ_DOWNLOAD=false`、`OJ_BLOCKLY=false` 等旧字段，现均无读取方/守护关闭，无害。

## 用户决定

**暂缓同步**（“先等一下”）。未执行任何覆盖。后续如补齐，用单文件 `rsync -a --no-owner --no-group --inplace`；problemstatus.php 需先确认并行会话是否收尾。