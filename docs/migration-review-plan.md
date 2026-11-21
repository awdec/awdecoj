# 审查计划：lite 替换远程旧 HUSTOJ

状态：**草案，待审批**（配套 `migration-to-lite.md`，门禁 G0–G8 与其步骤对应）
日期：2026-11-18
原则：每个门禁给出**可执行核对项 + 通过判据 + 证据留存**；任一门禁不通过即停止推进；执行阶段双人复核（操作者+审查者，审查者由用户担任或指定）。

## R0 就绪审计（迁移前，只读）

目的：确认基线事实与决策前提成立。证据：勘察输出存档 report/<日期>/。

1. **旧功能使用度**（支撑 D1）：
   - `SELECT COUNT(*) FROM topic/reply/mail/balloon/printer/share_code/solution_ai_answer;` 判据：均≈0 或最后活动>1 年 → 可删；若有活跃数据 → D1 重议。
   - db_info：OJ_BBS/OJ_REMOTE_JUDGE/OJ_AI_API_URL 实际值；aiapi key 是否占位。
   - hello/ 访问流量：nginx 日志 `grep '/hello/'` 占比 → 保留 alias 的依据。
2. **语言使用分布**（支撑 D2）：`SELECT language, COUNT(*) FROM solution GROUP BY language ORDER BY 2 DESC;` 判据：启用集合覆盖≥99.5% 历史提交；缺失编译器语言的历史提交量决定补装或关闭。
3. **schema 全量差异审计**（支撑「结构以 lite 为准」）：导出远程全库 SHOW CREATE TABLE/INDEX/TRIGGER/PROCEDURE，与 lite db.sql 逐对象比对，产出**对齐脚本**（补列取默认值 / 清旧列旧表 / 索引与触发器过程对齐）；核对清理对象：balloon/mail/printer/reply/topic/solution_ai_answer 行数=0、users.starred/problem.contest_id/input_path/output_path/news.menu 无 lite 代码引用（2026-11-18 已初核：零引用，唯一匹配为 privilege 权限名 'printer'）；判据：对齐脚本经人工审查签认，保留表清单与行数据零删改承诺一致。
4. **admin 与权限基线**：`SELECT user_id FROM privilege WHERE rightstr='administrator';` 记录 admin user_id、password hash、privilege 全量快照（G1 比对基线）。
5. **URL 清单**：nginx 近 30 天日志 top 100 路径 → 逐条落入 D3 映射表或标记「静态/已废弃」；判据：top 100 动态路径 100% 有映射或明确废弃结论。
6. **上传与附件 inventory**：upload/ 大小与子目录、problem 引用 upload 路径抽样（description/news 中 `grep -o 'upload/[^"]*'` 抽样）→ 确认 mirror 保护覆盖所有被引用目录。
7. **install.sh 行为复核**：源码确认 db.sql 条件导入、ALTER USER、admin 保留条件、judge.conf 覆盖、保护清单（本计划基线已核，执行前再 diff 一次仓库版本）。
8. **备份可恢复性**：对现有双份备份做恢复演练（本地临时库导入 dump 头部+计数核对；tar 抽查）→ 判据：md5 一致、可导入。

## R1 演练验收（本机实例，已部分完成）

本机已导入生产数据并验证注册/登录/题库/题面/AC/WA/比赛页（report 2026-11-18/0040、0110）。迁移前补齐：

1. **对齐脚本演练+计时**：本机（当前=生产 schema+lite 增量）执行完整对齐脚本（含 DROP 旧列/旧表、触发器/过程重建），达到与 lite db.sql 完全一致；记录 solution 加列等重操作耗时 → 停机窗口估算依据（判据：总耗时×2 < 窗口）；演练后本机功能回归（AC/WA/后台/settle）。
2. **全语言判题矩阵**：按 D2 定案集合逐语言提交 AC/WA/CE/TLE/RE 样例（含 Java 若补装）；判据：结果与预期一致，无沙箱误杀（对照 okcalls 白名单架构 x86_64）。
3. **旧 URL 重定向表实测**：legacy-redirects.conf 在本机 nginx 加载，top 动态路径逐条 curl 断言 301+目标 200。
4. **后台全链路**：admin 登录、题目编辑/FPS 导入导出、比赛管理、用户管理、新闻；判据：无 500、CSRF 校验生效。
5. **settle.php 与触发器共存**：手动跑 settle.php，核对 month_ac/achievement 与 firstAC 的 first_time 语义不冲突（重复计数检查：同一用户同月多次 AC 只计一次）。
6. **性能基线**：全局 status 首屏（冷/暖）、problemset、contestrank 等价页 P95；判据：暖≤1s；冷超标项（status 6.4s）须有决策（优化或遮罩兜底+公告）。
7. **回滚演练（R4 前置）**：见下。
8. **安全复核（R5 清单）**在本机先过一遍。

## R2 执行门禁（对应迁移步骤）

| 门禁 | 核对项 | 通过判据 | 证据 |
|---|---|---|---|
| G1 备份完成 | 新 dump+tar+配置快照存在；计数/admin hash/privilege 基线记录 | md5 双份一致；基线文件入库 report | 校验输出 |
| G2 预备完成 | migr-smoke 可登录旧站；src-old 全量 cp 完成（du 对比）；旧二进制保留；hello 移出方案就绪 | 旧站冒烟 AC 通过；src-old 与 src 文件数一致 | 清单+计数 |
| G3 停服 | 维护页生效（外网 curl 503）；judged 进程已止；无写入 | curl 判据；pgrep 空 | 截图/输出 |
| G4 schema | 自动化比对：表/列集合 == lite db.sql（含 nick/school=100 修订）；7 张保留表 charset=utf8mb4；firstAC/simfilter/DEFAULT_ADMINISTRATOR 按 lite 定义存在；清理对象 absent；索引 ⊇ lite 且无依赖被清列索引（D9）；保留表计数与 G1 一致 | 比对脚本零差异 + COUNT 比对 | SQL 输出+比对报告 |
| G5 部署 | install.sh rc=0；mirror 后保护目录仍在（upload/msg/db_info/problem_pdf）；hello 未被删（已移出）；systemd 单元 active；cron.d 存在 | 日志 rc + ls 核对 | 安装日志 |
| G6 配置 | judge.conf 逐值比对 D4 表；db_info 业务开关与 G1 快照 diff 仅 DB_PASS 预期项；nginx 含 redirects+hello alias；rc.local 无 judged；root crontab 无 bak/oomsaver；judged 进程唯一 | diff 输出白名单化 | diff 文件 |
| G7 冒烟 | 首页/题库/题面回退/登录 migr-smoke/AC+WA+CE/启用语言各一/比赛页/后台 admin hash 未变/旧 URL 301 抽查/settle 手动 | 全项通过 | 浏览器+SQL 记录 |
| G8 放行 | 撤维护页后 30 分钟：nginx error 无新增 5xx 模式、判题队列清零趋势、堡垒机连通复测 | 监控输出 | 日志摘录 |

执行纪律：每门禁操作者提交证据、审查者签认后才进入下一步；G4/G5/G6 为不可跳过硬门禁；任何步骤实际耗时超预估 2 倍 → 暂停评估回滚。

## R3 上线后验收（放行后 48h）

1. **数据完整性**：保留表 solution/problem/users/contest 计数与 G1 基线+增量预期一致；清理对象确认 absent；抽样 10 题测试数据 md5 与备份 tar 内一致；upload 抽样可下载；data/ 目录文件数与迁移前一致（3970）。
2. **功能矩阵**（角色×功能）：游客/学生/教师/admin × 浏览/提交/比赛/后台/上传/FPS；判据：无回归（对照 R1 清单）。
3. **判题质量**：24h 内结果分布与迁移前同期对比（AC 率异常偏移>5% 触发调查）；CE 信息可读；沙箱无逃逸告警（log/judged 与 dmesg）。
4. **性能**：status/problemset/contestrank P95 对照 R1 基线；慢查询日志抽样。
5. **兼容**：旧 URL 301 命中率日志统计；用户报障渠道（新闻/公告）48h 零重大投诉。
6. **运维**：bak.sh 新 cron 产出备份且轮转正常；settle.php 00:00 产出 achievement/month_ac 正确；oomsaver 无触发异常；systemd 开机自启验证（窗口内 reboot 一次可选）。
7. **收尾审查**：src-old/旧二进制/预迁移备份保留 14 天清单登记；docs/README 更新核对；凭据文件权限 600 且未入 git；工作报告归档。

## R4 回滚演练（R1 内必做）

在本机副本模拟两类故障：①代码/配置类（schema 未执行）→ 仅还原代码树/配置；②结构类（对齐脚本已执行）→ 还原代码树/配置 + 全量 dump 恢复。分别执行迁移计划 §7 全流程并计时，验证旧站功能恢复（AC/WA 通过）。判据：路径①≤10 分钟、路径②≤20 分钟（dump 导入实测约 8 分钟）；演练报告归档。未演练不得进入 G3。

## R5 安全审查清单

1. CSRF：后台/状态变更 GET/POST 校验保留（check_get_key/check_post_key），抽查 3 处无绕过。
2. nginx：dotfile deny 生效；upload/ 目录 PHP 执行禁止（location 规则或目录无 .php）；维护页不泄露路径。
3. 判题沙箱：okcalls 白名单与生产架构 x86_64 一致；java0.policy 同步；OJ_COMPILE_CHROOT 决策记录；judge_client 权限降权运行核对。
4. 网络：install.sh 若含 iptables 加固 → 规则审查确认不阻断堡垒机出口 101.68.71.53 回连与 SSH 22；迁移后堡垒机 exec 复测（G8）。
5. 凭据：db_info/judge.conf 权限；迁移脚本与日志不含明文密码（变量传递）；凭据快照文件 600 root；report 不附密码。
6. 输入面：旧 URL 重定向参数透传无开放重定向（映射目标固定白名单）；description 回退渲染经 DOMPurify（已验证）。
7. 会话：OJ_NAME 不变 → cookie 前缀不变；session 存储路径权限；登录失败限制开关保留生产值。

## 签认与归档

- 每阶段产出 report/<日期>/<序号>-migration-<阶段>.md，附证据文件路径。
- G0/R0/R1/R4 完成 → 用户签认进入执行；G8/R3 完成 → 用户签认迁移关闭。
- 任一审查项不通过：记录缺陷 → 修复 → 复审；不允许「带病过门禁」。