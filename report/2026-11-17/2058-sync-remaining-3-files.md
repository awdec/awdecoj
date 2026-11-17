# 补齐 3 个待同步文件

## 任务目标

按用户指示，将此前暂缓的 3 个“仓库新于实例”文件同步到本机实例（见 2045/2052 审计报告）。

## 所做改动

仅实例同步，无仓库代码改动：

- `include/db_info.inc.php.example` → `/home/judge/src/web/include/`
- `include/init.php` → 同上（移除 case 8 的 `$OJ_DOWNLOAD=true` 强制行）
- `theme/submission/submitpage.php` → `/home/judge/src/web/theme/submission/`（Blockly UI 移除版）

方式：`pkexec rsync -a --no-owner --no-group --inplace`（绝对路径，保留目标属主）。

## 验证方式与结果

1. 复查整树校验和 dry-run：**内容差异清零**，仅剩 5 个 mtime-only 条目（problem.php、problemstatus.php、getsource/showsource/showsource2.php，内容一致）。
2. 浏览器验证 `init.php`（全站公共引入）与提交页：
   - 首页：正常渲染，导航齐全，无 PHP 告警。
   - `problem.php?id=1001` → `submitpage.php?id=1001`：无 Blockly 元素/代码残留，语言选择与代码编辑器正常，无告警。

## 遗留问题

无。仓库与实例现已完全同步（除各自独有的运行时文件 `db_info.inc.php`，按约定不覆盖）。