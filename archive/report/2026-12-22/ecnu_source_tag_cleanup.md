# ECNU 系列题目「题目来源」清理报告

- 日期：2026-12-22
- 环境：Stable（`v1.0.5`，数据库 `oj_stable`）
- 执行脚本：`archive/report/2026-12-22/ecnu_source_tag_cleanup.sql`（单事务，断言失败整体回滚）
- 操作前备份：`/home/awdec/myoj-runtime/stable/backups/1797919749652228760`（`make stable-backup`，含 `db.dump`、`testsets.tar`、`SHA256SUMS`）

## 需求

1. 将 ECNU 前缀系列题目「题目来源」中的年份提取为年份标签（如 `2025`、`2026`）。
2. 追加 `ECNU` 标签。
3. 移除题面中的「题目来源」段落。

## 实施方案

数据现状（操作前核对）：

- 共 51 道 `ECNU%` 题目，全部 `PUBLIC` 且已发布；题面末尾均为 `## 题目来源\n\n<来源行>`，且仅出现一次。
- 来源行格式不统一（`华东师范大学 2025 年机试题`、`华东师范大学2020机试题`、`华东师范大学-软工 2026 年机试题 1` 等），年份区间 2020–2026，每题恰好匹配一个年份。
- `problems.statement_md` 与激活版本 `problem_versions.statement_md` 全部一致；显示题面取激活版本（`COALESCE(pv.statement_md, p.statement_md)`）。

方案：单事务内逐题镜像后台「更新题目」流程（`UpdateAdminProblem`）的存储层写入——

1. 以当前激活版本题面为准，正则移除末尾「题目来源」段落，提取年份。
2. 新建不可变版本（版本号 = 原最大 + 1，时空限制原样复制自激活版本，`created_by` = admin），旧版本历史保留不动。
3. 更新 `problems`：题面镜像、标签（原标签 + 年份 + `ECNU`，去重保序）、`active_version_id` 指向新版本。
4. `problem_tags` 注册表 upsert `ECNU` 与 7 个年份标签。
5. 写入 51 条 `audit_logs`（action=`admin.problem_updated`，`request_id='manual-sql-ecnu-source-cleanup'`，metadata 含新版本 id 与原因，标注 `manual: true`）。

事务内置多道断言（51 行、年份非空、清洗后不含「题目来源」、更新后标签/版本指针一致），任一失败整体回滚。

## 结果

- `UPDATE 51`、新建版本 51 个（ECNU 题版本总数 53 → 104）、标签注册 `INSERT 8`、审计日志 `INSERT 51`，`COMMIT` 成功。
- 年份分布：2020=9、2021=7、2022=6、2023=9、2024=8、2025=8、2026=4，`ECNU`=51。

## 验证

- 数据库：ECNU 题 `problems.statement_md` 与激活版本均 0 处残留「题目来源」；51 题全部带年份标签与 `ECNU` 标签；抽样 ECNU001/033/041/051 标签正确。
- 公开 API（登录后实测）：
  - `GET /api/v1/problems/ecnu-count-valid-character-pairs` 返回 `"tags":["简单模拟","2025","ECNU"]`，题面无「题目来源」，末尾干净收在输出描述。
  - `GET /api/v1/problems/ecnu-forest-delivery` 返回 `"tags":["图论","2026","ECNU"]`。
  - 列表筛选 `tag=ECNU` 共 51 道（分页 50+1）；`tag=2026` 命中 ECNU033/041/046/047（软工 2026 四题）；`tag=2020` 命中 9 道。
  - 列表响应 `tagCounts` 含 `ECNU:51` 及各年份计数，与数据库一致。
- 服务健康：`readyz` 正常；验证用管理员会话已登出并吊销，cookie 文件已删除。

## 备注

- 旧版本（历史版本）中的「题目来源」段落按不可变版本设计保留未动；仅当前激活题面已清理。如需连历史版本一并清除，需另行评估（会改写历史提交所对应的题面快照）。
- 本次为数据运维操作，未改动代码、迁移与契约；Dev 环境无 ECNU 数据，未涉及。
