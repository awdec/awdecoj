# 精简“题目不存在”报错文本

## 任务目标

从题目不可用的报错中去掉解释句：“它可能被用于未来的比赛、过去的私有比赛，或者管理员由于尚未测试通过等其他原因暂时停止了该题目用于练习。”

## 所做改动

- `src/web/lang/cn.php`：`$MSG_NO_SUCH_PROBLEM` 精简为 `'题目当前不可用!'`（连同 `<br>` 一并去掉）。
- `src/web/lang/cnt.php`：繁体同句同步精简为 `"題目目前無法使用!"`。

该消息的使用方 `pages/problem/problem.php`、`pages/problem/problemstatus.php` 无需改动，自动生效。其余语言（en/fa/ko/th/ug）本就是短句；`ru.php` 仍含俄语对应解释句，未在本次中文文本范围内，保留。

## 验证方式与结果

1. 两文件 `php -l` 通过。
2. `pkexec rsync -a --no-owner --no-group --inplace` 同步至实例 `/home/judge/src/web/lang/`。
3. 浏览器访问 `problem.php?id=99999`：报错仅显示“题目当前不可用!”，长解释句不再出现（页面模板自带一个追加 `!`，故显示为双叹号，属既有行为）。

## 遗留问题 / 后续建议

- 如需多语言一致，可再精简 `ru.php` 的对应长句（待确认）。
- 模板追加 `!` 导致的双叹号为既有小瑕疵，如介意可另行处理。