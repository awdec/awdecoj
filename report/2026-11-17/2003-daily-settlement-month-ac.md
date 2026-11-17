# 结算改造：每日 00:00 + users.month_ac 派生字段

时间：2026-11-17 20:03
前置分析：`1946-daily-settlement-feasibility.md`（只读分析）。本轮为用户确认后的实施。

## 任务目标

1. cron 由每小时改为**每天 00:00 一次**。
2. 结算截止时间在前一天的比赛（例：11.25 00:00 结算 11.24 结束的比赛），为前三用户写成就。
3. 用户页成就从数据库读取。
4. `users` 增加「当月完成题数」字段，相同题号仅第一次计数。
5. 每月 1 日 00:00 结算上月月度之星，随后清空该字段。

## 用户确认的决策

| 决策点 | 选择 |
|---|---|
| 「仅第一次计数」语义 | **历史首次**（沿用现有 `first_time`，跨月同题只计一次） |
| `month_ac` 口径 | **排除** NOIP 关键词与禁榜（`contest_type & 20`）比赛提交，与月度之星同口径 |
| 成就存储 | **保留独立 `achievement` 表**（不塞进 users 列） |
| 分析中的其余建议 | 全部采纳（半开窗口、未结算扫描补漏、非终态提交跳过、派生字段重算、月初三步、cron 00:00） |

## 改动文件

- `src/install/settle.php`（重写结算逻辑）
  - 窗口：`end_time < 今日 00:00:00` **且未结算**（替代「恰好前一天」，正常日等价、漏跑次日自动补、首次运行补发全部历史）。
  - 前置守卫：`not exists (select 1 from solution s where s.contest_id=contest.contest_id and (s.result<4 or s.result in (15,16,17)))` → 仍有待判/重判/编译/运行/提交中/远程待判提交的比赛本次跳过，次日重试。
  - 月初三步：`recompute_month_ac(上月窗口)` → 按 `users.month_ac desc, user_id asc` 取前三（排除隐藏用户、`month_ac=0`、`defunct='Y'`）发 `kind=2` 牌 → `recompute_month_ac(当月窗口)`（月初即清零）。
  - 历史月份补发：除当月外的未结算月份用同口径聚合 `month_top3()` 补发；每月 1 日的上月已由字段路径处理，跳过不重复。
  - `recompute_month_ac()`：`UPDATE users u LEFT JOIN (当月首次AC去重聚合) m ON ... SET u.month_ac=COALESCE(m.ac,0)` —— **派生重算，不做增量累加**，抗 rejudge/删提交/改判。
  - 并列tie-break 统一为 `user_id asc`（字段路径与聚合路径一致，结果确定）。
  - 幂等迁移：启动执行 `CREATE TABLE IF NOT EXISTS achievement` 与 `ALTER TABLE users ADD COLUMN IF NOT EXISTS month_ac`（MariaDB 语法）。
- `src/install/db.sql`：`users` 末尾新增 `month_ac int(11) NOT NULL DEFAULT '0'`（追加在列尾，保持既有列序不变，与 ALTER 默认行为一致）。
- `install.sh`：`configure_cron()` 的结算条目 `5 * * * *` → `0 0 * * *`。
- 实例 `/etc/cron.d/hustoj`：同步改为 `0 0 * * * root /usr/bin/php /home/judge/src/install/settle.php`（精确 sed 替换该行，其余条目不动）。
- `docs/deployment.md`：「成就结算」小节重写（每日 00:00、三步顺序、窗口与守卫、派生字段口径、迁移、手工触发、与 00:01 备份锁表的注意事项）。
- `docs/technology-architecture.md`、`README.md`：cron 频率与结算说明同步。

未改动：`achievement` 表结构与既有数据、`include/contest_rank_lib.php`、用户页查询与渲染层（成就展示形态不变）。

## 验证（本机实例，全部 fixture 已清理）

`php -l src/install/settle.php`、`bash -n install.sh` 通过；`cmp` 确认 settle.php / db.sql / install.sh 仓库与实例一致。

### A. 迁移与基线
- 首次运行自动 `ALTER TABLE users ADD COLUMN IF NOT EXISTS month_ac` 成功（`show columns` 确认 int(11) NOT NULL default 0）；重复运行无副作用。
- 真实数据基线：testuser/admin `month_ac=1`（各自 11 月 problem 1001 首次 AC）；真实比赛 1000 今日 13:29 结束 → **今日不结算**（`end_time < 今日00:00` 为假），符合新窗口语义。

### B. 比赛窗口与排除矩阵
fixture：4 个临时用户 stest1~4 + 10 场比赛（cid 1010~1019）+ 16 条比赛提交。

| cid | 场景 | 预期 | 实际 |
|---|---|---|---|
| 1010 | end_time = 今日 00:00:00 整 | 不结算 | ✅ 未发牌 |
| 1011 | end_time = 昨日 23:59:59 | 结算前三 | ✅ stest1/stest2/stest3（admin 隐藏排除、stest4 仅 WA 排除） |
| 1012 | end_time = 昨日 00:00:00 整（半开区间起点） | 结算 | ✅ stest2/stest1（按罚时/时间排序，仅 2 人合格） |
| 1013 | end_time = 3 天前（模拟漏跑） | 补发 | ✅ stest3 |
| 1014 | 昨日结束但有非终态提交 | 跳过 | ✅ 见 C |
| 1015 | private=1 | 不结算 | ✅ |
| 1016 | 标题含 noip | 不结算 | ✅ |
| 1017 | contest_type=4（禁榜） | 不结算 | ✅ |
| 1018 | password 非空 | 不结算 | ✅ |
| 1019 | defunct='Y' | 不结算 | ✅ |

### C. 非终态守卫（含一次真实干扰的修正）
- 初次用 `result=0` 造「未判完」时，**运行中的 `judged` 自动把该提交判成 11（CE）**，导致比赛变合格并被发牌。这不是守卫失效：`judged` 只捞 `result<2`（`judged.cc:259`）。
- 改用 `result=3`（运行中，daemon 不会捞）重测：删除 1014 已有牌 → 运行 → **0 新增、1014 无牌**（守卫生效）。
- 再改 `result=16`（远程待判）→ 运行 → 仍跳过（覆盖 15/16/17 分支）。
- 最后改 `result=4` → 运行 → 1014 发牌 stest1(09:30)/stest2(09:40)，时间排序正确。
- 直接 SQL 复核 `not exists` 条件：无待判提交时 1014 被选中，逻辑正确。

### D. month_ac 口径（当月 202611）
fixture 覆盖：同题多次 AC、不同题累加、NOIP 比赛内首次 AC、禁榜比赛内首次 AC、`first_time=0`（上月已 AC 过）。
重算结果：`stest1=2`（1001 首次 + 1002 首次；同题第二次 first_time=0 不计）、`stest2=1`（NOIP 比赛 1016 内的 1002 首次 AC 被排除）、`stest3=0`（first_time=0 不计）、`stest4=0`（禁榜比赛 1017 内首次 AC 被排除）、`testuser=1`、`admin=1`。**全部符合预期**。

### E. 抗 rejudge 重复计数
把 stest1 的 11-02 首次 AC 行 `result 4→2→4`（触发器 `firstAC` 只置 1 不归零，`first_time` 仍为 1，已 SELECT 确认）→ 重算后 `month_ac` 仍为 **2**（增量累加方案会变成 3）。派生重算方案抗重复计数成立。

### F. 月初三步顺序与清零（强制 day-1 分支）
测试手法：由仓库原版生成临时副本 `/tmp/settle_day1.php`，仅把 `$is_month_start` 强制为 true 并在两次重算后各加一行 `month_ac` 快照 echo，rsync 到实例运行；**验证后立即用仓库原版覆盖**，`cmp` 确认一致、`grep` 确认无 SNAP/强制标志残留。
先删除 202610 已有牌，运行输出：
```
SNAP prev admin=1 stest1=1 stest2=2 stest3=1 stest4=0 testuser=0   ← 第1步：上月完整窗口
month 202610 place 1: stest2  place 2: stest1  place 3: stest3      ← 第2步：按字段发牌
SNAP cur  admin=1 stest1=2 stest2=1 stest3=0 stest4=0 testuser=1   ← 第3步：当月窗口（清零语义）
done, awarded 3
```
- 上月值正确（stest4 的 NOIP 提交排除→0；testuser 10 月无提交→0）。
- 发牌正确：stest2(2)🥇、stest1(1)🥈、stest3(1)🥉；admin 虽 `month_ac=1` 但隐藏排除；stest4 `month_ac=0` 不发牌；并列按 user_id 升序确定。
- 第 3 步把字段覆盖为当月值 → 真实月初当月无提交时即为全 0（「清空」），本轮因 fixture 有 11 月数据故为 11 月计数；无当月提交的用户（stest3/stest4）归 0 已直接证明清零行为。

### G. 历史月份补发与幂等
- 非 day-1 运行即补发 202609（stest1 2 题🥇、stest2 1 题🥈），走聚合同口径路径。
- 上月 202610 在漏跑场景下也由补发路径正确结算（stest2/stest1/stest3），与 day-1 字段路径结果一致。
- 原版脚本重复运行 → `done, awarded 0`，13 条牌不增不减。

### H. 清理复原
- 删除前先 SELECT 核对身份：33 条 fixture 提交（id 1005~1037，其中 1015 的 `judger` 已被 daemon 清空，故按 `solution_id>=1005` 精确删除）、4 个临时用户、10 场临时比赛、13 条 fixture 成就、`compileinfo` 中 daemon 产生的 1 行；`source_code`/`source_code_user`/`sim`/`custominput` 查无残留。
- 条件限定 DELETE 后复原自增：solution=1005、contest=1001、achievement=1；`flush_all`。
- 复原核对：solution 4 行、users 2 行、contest 1 行、achievement 0 行、compileinfo 0 行；再跑结算 → testuser/admin `month_ac=1`、`solved/submit` 仍 1/1；用户页无成就区块、无 stest 残留、仍「通过 1 题」；首页恢复单行 `🥇testuser`。
- 实例脚本与仓库 `cmp` 一致，测试副本已彻底移除。

## 遗留问题 / 后续建议

- **发牌延迟变长**：白天结束的比赛最长约 24h（次日 00:00）才发牌，为用户明确选择的节奏。若某比赛结束时仍有提交在判，则再顺延一天。
- **`month_ac` 非实时**：每日 00:00 重算，当天新 AC 次日才反映到字段。用户页当前未展示该字段（未要求）；若将来要实时展示「本月已 AC N 题」，需改为读时实时聚合或缩短重算周期。
- **月度结算双路径**：每月 1 日走字段路径，漏跑时由历史补发路径兜底，两者口径与 tie-break 已统一，结果一致（本轮已交叉验证）。
- **空比赛/空月份仍会每次重扫**（无记录即视为未结算），各一条索引查询，开销可忽略。
- **MariaDB 专有语法**：`ADD COLUMN IF NOT EXISTS` 在 MySQL 上不成立；本项目部署目标为 Ubuntu + MariaDB，若将来迁 MySQL 需改手工迁移。
- **未跑 deploy/uninstall 全量闭环**：本轮验证了 db.sql 新列、脚本自带迁移、cron 条目与每日逻辑；未重新执行安装/卸载脚本（会重装实例、重生成管理员密码）。
- 既有待办未动：首页本月之星 `solution_id` 月边界建议统一为 `in_date`（1920 报告标记）；用户页昵称列未转义（1841 报告标记）。
- 与并行会话无冲突：本轮只改 `src/install/*`、`install.sh` 与文档，未触碰 `db_info` 配置与前端主题。