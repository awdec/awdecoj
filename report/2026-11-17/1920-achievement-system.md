# 成就系统（比赛前三 + 月度之星）

时间：2026-11-17 19:20

## 任务目标

在用户信息页头像下方增加成就展示：

1. 每场比赛结束后的前三名，用 🥇🥈🥉 + 比赛编号表示一条记录，超链接到 `contestrank.php?cid=`。
2. 每月结算时的本月之星（三位），用「XXXX年X月之星」+ 🥇🥈🥉 表示一条记录。

## 方案决策（已获用户确认）

| 决策点 | 选择 |
|---|---|
| 实现机制 | 持久化 `achievement` 表 + cron 定时结算（非用户页实时计算） |
| 比赛计分口径 | ACM（解题数降序、罚时升序，与 `contestrank.php` 一致） |
| 历史回溯 | 首次运行补发全部历史比赛与历史月份 |

默认安全口径（分析阶段已声明、用户未反对）：私有/带密码/禁榜（`contest_type & 20`）/NOIP 关键词比赛不发牌；`$OJ_RANK_HIDDEN` 用户不发牌；解题数为 0 不发牌；并列按榜单排序取前三。

## 改动文件

**新增**

- `src/web/include/contest_rank_lib.php`：从 `contestrank.php` 逐字抽出的 `TM` 类与 `s_cmp`，供排行榜与结算共用，避免口径分叉。
- `src/install/settle.php`：CLI 结算脚本。
  - 启动即 `CREATE TABLE IF NOT EXISTS achievement`，**已有部署自动建表**（`install.sh` 对已存在数据库跳过 `db.sql` 导入，故必须自带迁移）。
  - 比赛：扫描已结束、公开、允许看榜且未结算的比赛，用共用库按赛后完整榜单口径计算前三（`solved>0`、排除隐藏用户）。
  - 月度：`select distinct date_format(in_date,'%Y%m')` 取有提交的月份，跳过当月与已结算月份，按首页本月之星口径（`result=4 and first_time=1` 去重题数、排除隐藏用户与 NOIP/禁榜比赛提交）取前三，`ref_id=YYYYMM`。
  - 幂等：唯一键 `(kind,ref_id,place)` + `insert ignore`；非 CLI 访问返回 404。

**修改**

- `src/install/db.sql`：新增 `achievement` 表（`achievement_id`、`user_id`、`kind`、`ref_id`、`place`、`awarded_at`；唯一键 `award_slot(kind,ref_id,place)`、索引 `award_user(user_id)`）。名次列用 `place` 而非 `rank`，避开 MariaDB 窗口函数保留字。
- `src/web/pages/contest/contestrank.php`：删除内联 `TM`/`s_cmp`，改为 `require_once include/contest_rank_lib.php`。
- `src/web/pages/user/userinfo.php`：新增成就查询（`achievement` LEFT JOIN `contest` 取标题），传入 `$view_achievements`。
- `src/web/theme/user/userinfo.php`：在 `#avatar_container` 之后、昵称卡片之前插入「成就」区块。比赛记录为可点击 label（`🥇1000`，`title` 为比赛标题，`target=_blank`），月度记录为 `2026年10月之星 🥇`；容器 `max-height:200px; overflow-y:auto`，无成就时整块不渲染。标题经 `htmlentities(ENT_QUOTES)`，cid 经 `intval`。
- `install.sh`：`configure_cron()` 增加 `5 * * * * root /usr/bin/php ${INSTALL_HOME}/src/install/settle.php`。
- `AGENTS.md`、`README.md`、`docs/deployment.md`（新增「成就结算」小节）、`docs/technology-architecture.md`、`docs/web-php-files.md`：同步结构、功能与运维说明。

## 验证

全部在本机实例（`http://127.0.0.1/`，web 根 `/home/judge/src/web`）完成。

1. **语法**：6 个改动/新增 PHP 文件 `php -l` 全部通过；`bash -n install.sh` 通过。
2. **抽取等价性**：`git show HEAD:src/web/pages/contest/contestrank.php | sed -n '13,87p'` 与新库正文 `diff` → 仅末尾换行差异（sed 截取产物），代码逐字一致。
3. **建表与脚本可运行**：`pkexec php /home/judge/src/install/settle.php` → `done, awarded 0`，`achievement` 表成功创建（证明 `pdo_query` 的 create 分支可用）。当时实例无比赛提交（4 条均为 `contest_id=0, num=-1` 的练习提交）、且全部提交都在当月，故 0 条属正确结果。
4. **端到端 fixture**：临时插入 3 个用户（achvtest2/3/4）、1 场 NOIP 标题比赛（cid 1001）、15 条 `judger='ACHVTEST'` 提交，覆盖比赛与 2026-10 月份：
   - 比赛 1000（11:29:52 开始）：admin 2 题 180s（隐藏）、testuser 2 题 1920s、achvtest2 1 题 360s、achvtest3 1 题 1860s+1200s 罚时、achvtest4 仅 WA。
   - 2026-10：achvtest2 首 AC 2 题、testuser 1 题、achvtest3 1 题、admin 1 题（隐藏）、achvtest4 的 2 题 AC 全在 NOIP 比赛内。
   - 结算实际输出与预期完全一致：
     ```
     contest 1000 place 1: testuser      place 2: achvtest2   place 3: achvtest3
     month 202610 place 1: achvtest2     place 2: achvtest3   place 3: testuser
     done, awarded 6
     ```
     即：隐藏用户 admin（尽管比赛成绩第一）未发牌、0 题的 achvtest4 未发牌、NOIP 比赛 1001 未发牌、NOIP 比赛内的 AC 未计入月度之星、WA 罚时正确影响名次。
5. **幂等**：再次运行 → `done, awarded 0`，表仍 6 行。
6. **页面展示**（浏览器 DOM + curl 双通道）：
   - `userinfo.php?user=testuser`：`#avatar_container` 的**下一个兄弟节点**即成就区块，内容 `成就 🥇1000 2026年10月之星 🥉`；`🥇1000` 的 `href=/pages/contest/contestrank.php?cid=1000`、`title=测试比赛`。
   - achvtest2 → `🥈1000` + `2026年10月之星 🥇`；achvtest3 → `🥉1000` + `2026年10月之星 🥈`。
   - achvtest4、admin → 无成就区块（`grep -c 成就` = 0）。
7. **排行榜回归**：`contestrank.php?cid=1000` 榜单为 admin 2/00:05:00、testuser 2/00:32:00、achvtest2 1/00:06:00、achvtest3 1/00:51:00（含 +1 罚时）、achvtest4 0/00:00:00，首杀 ※ 标记正常，与结算口径一致（仅差隐藏用户过滤）。
8. **cron**：实例 `/etc/cron.d/hustoj` 已追加同款条目（root 644、末尾换行正确、`cron` 服务 active）；以 cron 方式从 `/` 目录调用 `/usr/bin/php /home/judge/src/install/settle.php` 成功（脚本用 `dirname(__DIR__)`，与 cwd 无关）。
9. **db.sql DDL 校验**：把 `achievement` 建表语句导入临时库 `achv_ddl_check` 成功、结构正确，随后 `drop database`，已确认该库不存在。
10. **站点冒烟**：首页、比赛列表、ACM 榜、OI 榜、用户信息、题库、状态页均 200 且无 `Fatal/Parse error/Warning`（OI 榜自带独立 `TM`，未受抽取影响）。
11. **清理复原**：条件限定 DELETE 清除 `judger='ACHVTEST'` 提交、3 个临时用户、NOIP 临时比赛、6 条 fixture 成就；`AUTO_INCREMENT` 复原 solution=1005 / contest=1001 / achievement=1；`flush_all`。核对：solution 4 行、users 2 行、contest 1 行、achievement 0 行；访问 userinfo 触发计数重算后 testuser/admin 的 `submit,solved` 均回到 1,1；首页恢复单行 `🥇testuser`，无 achvtest 残留。

未做截图视觉确认：in-app Browser 面板隐藏时 `take_screenshot` 返回 `NATIVE_BROWSER_VIEWPORT_UNAVAILABLE`；DOM 与 curl 已确认结构与文案，emoji 字形依赖系统字体（与首页 🥇 同一依赖）。

## 遗留问题 / 后续建议

- **未跑完整安装/卸载闭环**：本次只验证了 `db.sql` 新表 DDL、`settle.php` 自带建表、cron 条目语法与从 `/` 调用；未重新执行 `deploy.sh`/`uninstall-full.sh` 全量闭环（会重装实例、重生成管理员密码）。如需可另行安排。
- **首页本月之星与结算口径的边界差异**：首页用「上月最后一条 `solution_id`」作月份边界，结算用 `in_date` 区间。正常数据下等价，但补交/回填历史提交时首页会把旧月份提交算进当月（本次 fixture 已复现该现象，清理后消失）。建议后续把首页也改成 `in_date` 区间，属独立小修，未在本次范围内改动。
- **空比赛/空月份会重复扫描**：无获奖记录即视为未结算，每次运行都会重扫（各一条索引查询）。量级可忽略；若将来比赛/月份极多，可加结算标记表。
- **月度结算延迟**：当月不结算，次月首次 cron 运行（每月 1 日 00:05）才发上月牌；比赛牌在结束后最近一次整点第 5 分发出，最长约 1 小时延迟。
- **并列名次**：同题数同罚时按榜单排序取前三（PHP 8 稳定排序 → 实际按 `user_id` 升序），不产生并列同牌。
- 上一轮报告（`1841-month-star-medals.md`）提到的昵称列未转义问题仍未修；本次新增区块的标题/编号均已转义。
- 与并行会话的 `db_info` 字段清理无冲突：结算脚本只读取 `$OJ_RANK_HIDDEN`、`$OJ_NOIP_KEYWORD`、`$OJ_CE_PENALTY` 与数据库凭据，均在实例上实测可用。