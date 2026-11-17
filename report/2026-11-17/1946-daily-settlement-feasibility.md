# 定时结算改造可行性分析（每日 00:00 + 月度计数字段）

时间：2026-11-17 19:46
性质：**只读分析，未改任何代码/配置/数据**（仅执行 SELECT 与系统信息查询）。

## 用户提出的目标

1. cron 由每小时改为**每天 00:00 一次**。
2. 结算「截止时间在前一天」的比赛：例 11.25 00:00 结算 end_time 在 11.24 00:01 ~ 11.25 00:00 的比赛，为前三用户写成就。
3. 用户页成就从数据库读取。
4. `users` 增加「当月完成题数」字段，相同题号仅第一次计数。
5. 每月 1 日 00:00 结算上月月度之星，随后清空该字段。

## 结论

**可行，且不需要修改判题核心（C/C++）。** 首次 AC 判定已由 DB 触发器完成，月度计数可用纯 SQL 派生。但原始描述中有 4 处会导致漏发牌/重复计数的缺陷需修正，另有 1 处存储位置需澄清、3 处口径需用户确认。

## 已核实事实（含证据）

| 事实 | 证据 |
|---|---|
| 首次 AC 由 `firstAC` BEFORE UPDATE 触发器维护，判题回写即触发 | `src/install/db.sql` 触发器段；`src/core/judge_client/judge_client.cc:1136/1140` `UPDATE %s SET result=...`（tbname=solution） |
| 触发器只置 `first_time=1`，**从不归零** | 触发器体仅在 `new.result=4` 且该用户该题无 `result=4 and first_time=1` 行时置 1 |
| rejudge 先 `SET result=1`，再判成 4 时 `first_time` 仍为 1 | `src/web/admin/problem/rejudge.php:15/28/45/48` |
| `judged` 启动会把在判提交重置为 1 | `src/core/judged/judged.cc:734` |
| 系统时区 = DB 时区 = Asia/Shanghai，cron 00:00 即北京 00:00 | `timedatectl`；MariaDB `10.6.23`，`@@global.time_zone=SYSTEM`，`now()` 与本地一致 |
| `users` 无月度计数列（18 列） | information_schema 查询：user_id/email/submit/solved/defunct/ip/accesstime/volume/language/password/reg_time/expiry_date/nick/school/employee_num/group_name/activecode/starred |
| MariaDB 10.6 支持 `ADD COLUMN IF NOT EXISTS` → 可幂等自动迁移 | 版本核实；注意这是 MariaDB 扩展，MySQL 需手工迁移 |
| 非终态结果码：0/1/2/3 与 15/16/17；≥4 为终态 | `src/web/include/const.inc.php:9` `$judge_result` |
| 备份 00:01，`mysqldump` 未加 `--single-transaction`（锁表） | `src/install/bak.sh:33`；另 `bak.sh:13` journalctl vacuum |
| 封榜延迟默认 3600s，比例默认 0 | `db_info.inc.php.example` `$OJ_RANK_LOCK_DELAY=3600`、`$OJ_RANK_LOCK_PERCENT=0` |
| 现结算已按「赛后完整榜单」计算，不受封榜期影响 | `src/install/settle.php` 直接用真实 result，无 lock 分支 |
| 现成就已从 DB 读取（带 5s memcached/apcu 缓存） | `pages/user/userinfo.php` 成就查询走 `mysql_query_cache` |
| `userinfo.php` 每次访问重写 `users.solved/submit`，不涉及其他列 | `pages/user/userinfo.php:92` |

## 四个必须修正的缺陷

1. **窗口缝隙**：`昨日 00:01 → 今日 00:00` 漏掉 `00:00:00~00:01:00` 结束的比赛，且今日 00:00:00 整点结束者归属不明。→ 改半开区间 `[昨日 00:00:00, 今日 00:00:00)`。
2. **漏跑永久漏发**：只扫「前一天」时，关机/维护/cron 失败当天结束的比赛再也拿不到牌。→ 条件改为 `end_time < 今日 00:00 且未结算`，正常日与用户窗口等价，漏跑次日自动补，并保留已确认的「首次运行补发全部历史」。
3. **榜单未定即发牌**：23:59 结束的比赛在 00:00 可能仍有非终态提交或正在 rejudge；幂等唯一键会让错误结果无法纠正。→ 前置条件「该比赛不存在非终态提交（result<4 或 15/16/17）」，否则本次跳过、次日重试。
4. **增量计数重复计数**：触发器式「result 变 4 且 first_time=1 就 +1」在 rejudge 旧 AC 时会再次满足（first_time 不归零），删提交/改判也不回退。→ `month_ac` 做**每日重算的派生字段**（`UPDATE users LEFT JOIN (当月首次AC聚合)`），幂等、抗 rejudge、抗删数据、不进判题热路径。代价：两次运行之间不实时。若坚持实时增量，需额外 `(user_id,problem_id,ym)` 唯一键明细表去重，复杂度显著上升，不推荐。

## 存储位置澄清

- 现状：成就在独立 `achievement` 表（唯一键 `(kind,ref_id,place)` 保证幂等），用户信息页查库渲染 → **已满足「写库 + 从库读」**。
- 若指把成就写进 `users` 的一个 TEXT/JSON 列：不推荐。读改写有并发覆盖风险、无法用唯一键保证幂等、无法按比赛/月份索引、记录增多导致行膨胀、MyISAM 表锁下写放大。
- `users` 只新增 `month_ac INT NOT NULL DEFAULT 0`。
- 「用户首页」若指站点首页 `index.php` 也展示成就，属新增需求（当前成就只在用户信息页），需另行确认。

## 推荐实现（每天 00:00 单脚本三步）

1. 比赛结算：`end_time < 今日00:00`、公开且允许看榜（`defunct='N' and private=0 and password='' and (contest_type&20)=0`、标题不含 NOIP 关键词）、无非终态提交、未结算 → ACM 口径前三（排除隐藏用户、solved>0）→ `achievement(kind=1,ref_id=cid)`。
2. 月度结算（仅每月 1 日）：先把 `month_ac` 重算为**上月完整窗口**值（补最后一天）→ 按 `month_ac` 降序取前三（排除隐藏用户、`month_ac>0`）→ `achievement(kind=2,ref_id=YYYYMM)`。
3. 清零：把 `month_ac` 重算为**当月窗口**值；月初当月刚开始 → 自然为 0，等价「清空」，且当天即开始累计新月计数。

非月初日子跑第 1、3 步。cron 改 `0 0 * * *`，与 00:01 备份错开（结算通常亚秒级；用户量极大时留意 `UPDATE users` 全表锁与备份锁表重叠）。

## 需用户确认的三点

1. 「相同题号仅第一次计数」= **历史首次**（现 `first_time` 语义，跨月只计一次，与首页本月之星一致）还是**本月首次**（每月重新计数）？推荐沿用历史首次。
2. `month_ac` 是否排除比赛/NOIP 提交？现月度之星排除 NOIP 与禁榜比赛提交；字段口径必须与结算一致。推荐同口径排除。
3. 成就存储保留独立 `achievement` 表（推荐）还是写进 `users` 列？

## 工作量与风险

- 改动面：`src/install/settle.php`（窗口/顺序/字段重算）、`src/install/db.sql` + `users.month_ac` 幂等迁移、`install.sh` cron 表达式、实例 `/etc/cron.d/hustoj`、文档。
- 不变：`achievement` 表结构与已有数据、共用排名库 `include/contest_rank_lib.php`、用户页渲染层（除非口径变化影响文案）。
- 风险低：不碰判题核心与沙箱；主要风险是结算口径/边界，可用 fixture 闭环验证。
- 验证计划：窗口边界（00:00:00 整点结束）、漏跑补发、非终态跳过与次日重试、rejudge 后不重复计数、月初三步顺序与清零、隐藏用户/0 题不发牌、历史回溯仍可用、备份时段无锁冲突。

## 遗留 / 关联

- 本分析未实施任何改动，等待用户对上述三点确认后再动手（遵循 evaluate → approve → implement）。
- 关联既有待办：首页本月之星用 `solution_id` 月边界、结算用 `in_date` 区间，建议统一为 `in_date`（1920 报告已标记，仍未做）。
- 关联既有缺陷：用户信息页昵称列未转义（1841 报告标记）。