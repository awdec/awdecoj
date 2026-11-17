# problemset 通过率列改为截断 1 位小数

## 任务目标

`http://127.0.0.1/pages/problem/problemset.php` 的「通过率」列原本精确到 3 位小数，改为保留 1 位小数，且直接截断、不四舍五入。

## 改动

- [src/web/theme/problem/problemset.php:113-118](file:///home/awdec/zstuoj/src/web/theme/problem/problemset.php#L113-L118)（唯一渲染处，`pages/problem/problemset.php` 通过 `require("theme/problem/problemset.php")` 输出该列）
  - 原：`$percentage = round(100 * $row['accepted'] / $row['submit'], 3);`，`submit=0` 分支硬编码 `0.000%`。
  - 新：用整数运算截断——`$tenths = intdiv(accepted * 1000, submit)`，显示 `intdiv($tenths,10) . '.' . ($tenths % 10)`；进度条宽度与文本标签同值；`submit=0` 分支改为 `0.0%`。
  - 选择整数运算而非 `floor($x * 10) / 10`：后者受二进制浮点表示影响，本应 62.5 的比例可能被算成 624.9999… 而截成 62.4。
  - 效果示例：1/3 → `33.3%`，7/8 → `87.5%`，1/16 → `6.2%`，999/1000 → `99.9%`（原为 `99.9%` 与 `6.25%`），12/12 → `100.0%`。

## 验证方式与结果

- `php -l src/web/theme/problem/problemset.php`：无语法错误。
- 独立跑截断公式，7 组样例（含 0、整除、恰好 .5、需要截断的 .25/.999）输出均符合「截断到 1 位」预期。
- 全仓 grep `round(100 *` 确认无其它通过率 3 位小数渲染点需要同步。
- 实例比对：`/home/judge/src/web/theme/problem/problemset.php` 与改动前的仓库版本逐字节一致，说明本次改动是唯一待同步项。
- 改动前实例页面标签实测为 `100%`（1/1）与 `0.000%`（无提交），即「3 位小数」现状。

## 遗留 / 后续

- **浏览器端验证未完成**：本会话的 shell 带 `no new privileges` 标志，`pkexec` 报 `pkexec must be setuid root`、`sudo` 直接拒绝提权，因此无法把文件写入 root 所有的 `/home/judge/src/web`。请在终端手动执行同步后再看页面：

  ```sh
  sudo rsync -a --no-owner --no-group --inplace \
    /home/awdec/zstuoj/src/web/theme/problem/problemset.php \
    /home/judge/src/web/theme/problem/problemset.php
  ```

  页面查询走 memcached 查询缓存，如列表数值未变化可 `printf 'flush_all\r\n' | nc 127.0.0.1 11211`。
- 同步后预期：`0/0` 的题目显示 `0.0%`，`1/1` 显示 `100.0%`。
