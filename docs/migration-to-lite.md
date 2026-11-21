# 迁移计划：lite 版替换远程旧 HUSTOJ

状态：**草案，待审批**（配套审查计划见 `migration-review-plan.md`）
日期：2026-11-18
目标环境：10.11.252.252（经堡垒机 baoleiji.zstu.edu.cn:60022，资产「浙理工编程OJ系统」）

## 1. 目标与范围（2026-11-18 用户定案）

- **数据文件完全保留**远程现有数据：`/home/judge/data`（3.9G/3970 题）、`upload/` 附件、日志备份等原样不动。
- **前端+后端完全按 lite 迁移**：web root 成为 lite 代码（单主题 theme/、pages/ 路由），旧模块/旧主题不保留。
- **数据库结构以 lite 为准**：保留表的全部行数据不动；lite 有而远程缺的字段/表按 db.sql 补齐并取 0/默认值；远程独有的旧字段/旧表清理（清理前经 R0 审计确认空表/无引用，并由预迁移全量 dump 归档）。
- 保留生产域名/入口不变，用户密码与会话兼容。

不在范围：训练队/打卡/画像/推荐/AI 辅助/外部平台同步/Docker 判题（lite 已移除，见 AGENTS.md）；旧站附加内容处置见决策 D1。

## 2. 基线事实（2026-11-18 勘察）

| 项 | 远程旧站 | 本地 lite / 仓库 |
|---|---|---|
| OS/PHP/MariaDB | Ubuntu 22.04.5 / PHP 8.1.2 / 10.6.22 | 相同 |
| PHP 扩展 | apcu、memcache(d)、gd、mbstring、pdo_mysql 齐全 | 相同 |
| Web root | `/home/judge/src/web`（多主题 template/，含 hello/ 教程站 67M） | 同路径，单主题 theme/，页面在 pages/ |
| nginx | 单 server，`try_files … =404`，无 SSL，server_name _ | install.sh 写 hustoj.conf：`try_files … /index.php?$query_string`（缺失静态回退首页），删除 sites-enabled/default |
| judged | `/usr/bin/judged` 裸进程，**rc.local 启动**，无 systemd 单元 | systemd `hustoj-judged` |
| cron | root crontab：bak.sh 每日 0:01、oomsaver.sh 每小时 | install.sh 写 /etc/cron.d/hustoj（bak+oomsaver+settle.php） |
| 编译器 | gcc/g++/python3 有；**javac/fpc 缺失**（但 judge.conf 启用语言 0-20） | 本机齐全；SUPPORTED_LANG_SET=0-10,12-22 |
| judge.conf | OJ_RUNNING=8、OJ_OI_MODE=1、OJ_CPU_COMPENSATION=0.60、OJ_LANG_SET=0-20、OJ_USE_DOCKER=1（无容器运行）、UDP 开 | install.sh **覆盖**为示例+sed（OJ_RUNNING=nproc=32 等） |
| db_info | OJ_NAME=ZSTUOJ、OJ_LANGMASK=33554356、OJ_MEMCACHE/UDP=true、OJ_MARKDOWN 等 | mirror 保护不覆盖；但 configure_web_config 会 sed 轮换 DB_PASS |
| schema | 22 表；多 users.starred、problem.contest_id/input_path/output_path、news.menu；缺 achievement、users.employee_num/month_ac、solution.lint_error | 17 表；含 first_time 列与 firstAC/simfilter 触发器（db.sql 内，无 DEFINER 子句） |
| 触发器 | firstAC（DEFINER hustoj@%，BEFORE UPDATE solution 维护 first_time） | 同逻辑；**db.sql 含 DROP TABLE，严禁对生产库整份执行** |
| 密码 | 90321 用户全部 32 位旧 md5 | pwCheck 兼容旧 md5 → 登录无缝 |
| 数据量 | jol 6.4G（source_code/source_code_user 各 2.6G、solution 1G，全 MyISAM）；data 3.9G/3970 题 | 本地已导入同份数据演练通过 |
| URL 流量 | /status.php 13.1 万、/contestrank.php 1.7 万、/problem.php 1.4 万、/contest.php 0.8 万、/session.php、/csrf.php、大量 /template/syzoj/* 静态 | 新路径 /pages/…；旧根路径 404 → **必须兼容重定向** |
| 备份 | 已有双份（远程 /root/oj-backup-2026-11-17/ + 本地 zstuoj-backup/） | 回退基线另备（见步骤 1） |

install.sh 覆盖部署行为（已源码核实）：db.sql 仅库不存在时导入；`ALTER USER hustoj@localhost` 总会执行（须传现密码）；admin 账户仅当 `OJ_ADMIN_PASS` 为空且已存在时保留原密码（**deploy.sh 会自动生成 admin 密码→必重置**，故迁移直接调 install.sh 并留空 OJ_ADMIN_PASS）；judge.conf 被覆盖；不清理 rc.local 与 root crontab；mirror --delete 保护清单含 upload/、admin/msg/、db_info、problem_pdf/、data/ 等，**不含 hello/ 与 template/**（后者将被删除）。

## 3. 策略选择

**原位接管**（推荐）：数据与 DB 不动 → schema 增量 ALTER → install.sh 覆盖部署代码/服务 → 配置回merge → 兼容重定向 → 切换流量。
理由：停机最短（数据零搬运）；install.sh 覆盖路径已在本机两轮 cycle 测试验证；回滚=代码树/配置还原，schema 类故障叠加 dump 恢复（已实测计时）。
否决备选「全新安装+dump 恢复」：6.4G 导入耗时长、密码/会话/URL 全断、风险面大。

## 4. 待决策点（默认推荐，审批时确认）

| # | 决策 | 推荐 |
|---|---|---|
| D1 | 旧附加内容处置：hello/ 教程站、template/ 旧主题、bbs/balloon/printer/mail/topic/reply/aiapi 模块 | 模块随 mirror 删除（生产库中对应表基本为空、db_info OJ_BBS=false、aiapi key 为占位符，判定未启用；勘察复核见审查 R0）；**hello/ 内容按「数据保留」原则保留**：迁移前移出 web root 至 /home/judge/hello-site，nginx 加 `location /hello/ { alias …; }`，web root 本身完全 lite |
| D2 | 语言集合（**已定案 2026-11-18**） | 启用 C(0)/C++(1)/Python(6)/Java(3)：补装 openjdk-17-jdk-headless（Java 最近提交 2026-11-05，本学期活跃）；裁剪 Pascal/PHP/C#/JS/Go 等一年以上无提交语言（历史提交仍可查看）；judge.conf OJ_LANG_SET 与 web langmask 同步；R1 含本机装 javac + Java 判题矩阵 |
| D3 | 旧 URL 兼容 | 页面级 301 映射必做（status/problem/problemset/contest/contestrank/submitpage/login/register/userinfo/modifypage/lostpassword 等→/pages/…）；/session.php、/csrf.php 映射到 lite 对应 /api/ 端点（勘察确认等价物）；/template/* 静态不做全量映射，仅 top 流量文件 best-effort，旧缓存页面刷新后即新 UI |
| D4 | judge.conf 合并（**OJ_RUNNING 已定案=16**） | 安装后回merge生产值：OJ_OI_MODE=1、OJ_CPU_COMPENSATION=0.60、OJ_LANG_SET=0,1,3,6（D2）、OJ_UDP_*、OJ_SHM_RUN=0、OJ_USE_DOCKER=0（纠正生产配置与实际不符）；**OJ_RUNNING=16**（本机验证配置、生产 8 的翻倍余量；run 目录 install.sh 按 nproc 自动创建）；迁移后按监控可调 |
| D5 | db_info | 保留生产现值（mirror 保护）；仅 DB_PASS 经 --db-pass/OJ_DB_PASS 传入生产现值保持一致；OJ_NAME=ZSTUOJ 不变 → 会话 cookie 前缀不变 |
| D6 | 凭据 | OJ_DB_PASS=生产现值（变量传递不落地明文）；OJ_ADMIN_PASS 留空直调 install.sh 保留生产 admin 密码；迁移前后比对 admin 密码 hash 一致作为门禁 |
| D7 | 触发器/存储过程 | 以 lite db.sql 为准重建 firstAC/simfilter 触发器与 DEFAULT_ADMINISTRATOR 过程（definer 为执行账户 root@localhost）；重建后 firstAC 的每次 AC COUNT 查询在 673 万行上的开销列入压测 |
| D8 | 停机窗口（**已定案 2026-11-18：准备完成后立即执行**） | 不绑日历窗口：R0/R1/R4 完成并签认后即刻进入 G3；预计实际停机 15–25 分钟（本机实测 solution 1G 重建 51s/次，远程磁盘按 2–4 倍估）；公告随执行发布（站内新闻+维护页，用户豁免 48h 提前量）；超预估 2 倍触发回滚评估 |
| D9 | schema 对齐细则（R0 产出，审查偏差留痕） | 表/列增删与触发器/过程严格 lite；**索引**补 lite 缺失（实测 prod 已全含）、保留 prod 额外（contest_pro UNIQUE 完整性约束等）、无依赖被清列索引故无 DROP KEY；**MODIFY 白名单**仅语义必要且零数据改写（contest.langmask tinyint→int 必需、users.ip 扩 46、solution 语义列、contest_type NOT NULL 复核 0 NULL）；**字符集** 7 张 utf8mb3 保留表转 utf8mb4 并与同表操作合并单 ALTER；**禁止收缩** users.nick/school（896 用户超 20 字符）→ lite db.sql 已改 varchar(100)；跳过项逐条留痕于脚本尾注。产出：`docs/migration/schema-align.sql`、`docs/migration/legacy-redirects.conf` |

## 5. Schema 迁移（对齐 lite，严禁整份 db.sql 直接执行）

原则：**保留表行数据零删改**；结构差异双向对齐；db.sql 含 DROP TABLE，只能提取所需语句组成对齐脚本，经 R0 审计、R1 演练后执行。

**补（lite 有、远程缺，取默认值）**：
```sql
ALTER TABLE solution ADD COLUMN lint_error int UNSIGNED NOT NULL DEFAULT 0;   -- 1G MyISAM 重建，窗口主要耗时
ALTER TABLE users ADD COLUMN employee_num varchar(30) NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN month_ac int(11) NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS achievement (…同 db.sql…);
```
**清（远程有、lite 无；R0 复核空表/无引用后执行，预迁移 dump 即归档）**：
```sql
ALTER TABLE users DROP COLUMN starred;
ALTER TABLE problem DROP COLUMN contest_id, DROP COLUMN input_path, DROP COLUMN output_path;
ALTER TABLE news DROP COLUMN menu;
DROP TABLE balloon, mail, printer, reply, topic, solution_ai_answer;   -- 勘察均 0 行
```
引用核实（2026-11-18）：lite 代码对上述列/表零引用（唯一匹配为 privilege 权限名字符串 'printer'，非表引用）；problem.input_path/output_path 为遗留 Windows 路径（D:\data\…），contest_id 旧关联由 contest_problem 表承担。
**索引/触发器/过程对齐**：以 lite db.sql 为基准比对 SHOW INDEX / SHOW TRIGGERS / SHOW PROCEDURE STATUS，差异项按 db.sql 调整（含 first_time 的 fst 索引、firstAC/simfilter 重建、DEFAULT_ADMINISTRATOR 重建）。
**耗时预估**：重操作仅 solution 加列（1G 重建）；users/problem/news 均 ≤11MB，DROP 空表瞬时。本机同数据量实测计时后×2 作为窗口依据（R1）。
对齐完成后自动化比对：表/列/索引集合 == lite db.sql 定义（G4 判据）。

## 6. 执行步骤（门禁 G 见审查计划）

1. **G0 审批通过**：本计划+审查计划签认；D1–D8 定案。
2. **备份**：新全量 dump + /home/judge tar + /etc/nginx、root crontab、/etc/rc.local、etc/judge.conf、web/include/db_info.inc.php 快照 + **全库 SHOW CREATE TABLE/TRIGGER/PROCEDURE 结构快照** → 远程 /root/pre-migration-<ts>/ 并拉一份本地；记录 solution/problem/users/contest 计数与 admin hash、privilege 清单（G1）。
3. **预备**：创建迁移冒烟账号 `migr-smoke`（旧 md5 方案已知密码）；核实 admin user_id 与 definer 账户；hello/ 移出+alias 配置 prepared；旧代码树整份 cp 保留 `/home/judge/src-old-<ts>`；旧 judged/judge_client 二进制 cp 保留（G2）。
4. **停服**：nginx 切维护页（503+静态说明）；`kill` rc.local 起的 judged（记录 PID）；停 php-fpm 写入入口（维护页期间 PHP 不执行动态页）（G3）。
5. **Schema 对齐脚本**（§5，计时记录）+ 自动化结构比对 == lite db.sql + 保留表计数与 G1 一致（G4）。
6. **覆盖部署**：仓库打包上传（或 oj-remote put 分卷）→ 解包至 /root/zstuoj-lite-<ts> → `OJ_DB_PASS=<现值> OJ_ADMIN_PASS= bash install.sh`（日志留存）；含 mirror 同步、core 编译（make.sh 前自动停服务）、systemd 单元、cron.d、nginx hustoj.conf（G5）。
7. **配置回merge**：judge.conf 按 D4（OJ_LANG_SET=0,1,3,6、OJ_RUNNING=16）；db_info 核对（DB_PASS/OJ_NAME/业务开关）并设 `$OJ_LANGMASK=67108788`（**bit=1 为禁止**；仅允许 0,1,3,6 的 26 语言表掩码）；nginx 引入 legacy-redirects.conf（D3）+ hello alias（**hello-site 放 /var/www，不可放 /root（700）或 /home/judge（mirror 会删）**）；删除 /etc/rc.local 的 judged 行；删除 root crontab 的 bak/oomsaver 两行（cron.d 已接管）；mkdir problem_pdf 并 chown；upload/ 属主核对 www-data（G6）。
8. **启动与冒烟**：systemctl start hustoj-judged nginx php-fpm；维护页撤除前内网冒烟：首页/题库/题目（description 回退）/登录 migr-smoke/提交 AC+WA+CE/比赛页/后台登录（admin hash 未变证明）/旧 URL 301 抽查/settle.php 手动跑一次核对 month_ac（G7）。
9. **放行**：撤维护页；观察 30 分钟错误日志与判题队列（G8）。
10. **收尾**：48h 监控；备份轮转确认；src-old 与旧二进制冷存 14 天后经审批清理；docs/ 与 README 同步更新；工作报告。

## 7. 回滚计划

触发条件（任一）：G7 冒烟失败且 15 分钟内无法定位；判题核心异常（沙箱/语言编译失败面>单语言）；数据完整性核对不符；停机超窗口 2 倍。
步骤（目标 <20 分钟，含 DB 恢复实测计时）：
1. nginx 恢复维护页；停 hustoj-judged。
2. 代码树还原：`rsync -a --delete /home/judge/src-old-<ts>/ /home/judge/src/`（旧树即原生产状态，直接还原）；nginx/crontab/rc.local/judge.conf/db_info 用步骤 2 快照还原。
3. 旧二进制 cp 回 /usr/bin；rc.local 方式拉起 judged（或临时 systemd 指向旧二进制）。
4. **DB 回滚**：schema 对齐含 DROP 列/表，旧代码依赖被清对象（如 news.menu、problem.contest_id）→ 结构类故障须用步骤 2 全量 dump 恢复（本机实测导入约 8 分钟）；仅代码/配置类故障且 schema 未执行时可跳过。R4 演练两条路径并计时。
5. 撤维护页，冒烟旧站 AC/WA，公告回滚。
回滚演练必须在审查 R4 于本机副本完成一次并计时。

## 8. 风险登记

| 风险 | 等级 | 缓解 |
|---|---|---|
| 旧 URL/书签/外链 404 | 高 | D3 301 映射 + 日志 top 覆盖核对 |
| judge.conf/db_info 被覆盖丢生产调优 | 高 | 步骤 7 回merge + G6 逐值比对 |
| admin/DB 密码被轮换锁死 | 高 | D6 + hash 比对门禁 |
| MyISAM ALTER 超窗口 | 中 | 重操作仅 solution 加列；本机实测计时；窗口留倍余量；超时回滚 |
| schema 清理误删旧对象致旧代码回滚后不可用 | 中 | R0 空表/零引用审计 + 结构快照归档 + 回滚含 dump 恢复路径（R4 演练） |
| 判题沙箱差异（okcalls/编译选项）致某语言误判 | 中 | R1 全语言矩阵演练；G7 冒烟含各启用语言 |
| iptables/安全加固误伤堡垒机回连 | 中 | R5 审查：确认规则不阻断 101.68.71.53 与 SSH；迁移后堡垒机连通复测 |
| mirror --delete 误删生产独有文件 | 中 | 保护清单核对 + hello 移出 + src-old 全量保留 |
| firstAC 触发器 definer/性能 | 低 | D7 核实 + 压测 |
| 双 cron/双 judged 启动 | 低 | 步骤 7 清理 rc.local/crontab；G6 检查进程唯一 |