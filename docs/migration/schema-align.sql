-- ============================================================================
-- 迁移 schema 对齐脚本（R0 产出 v3，2026-11-18；待 R1 演练与签认后执行）
-- 目标：结构以 lite db.sql 为准；保留表行数据零删改；数据文件不动。
-- 政策（审查偏差 D9，已记录）：
--   * 表/列增删、触发器/过程：严格 lite。
--   * 索引：补 lite 缺失（实测 prod 已全含，无需 ADD）；prod 额外索引保留
--     （contest_problem UNIQUE contest_pro 为完整性约束；contest/problem 的
--     defunct/end_time 索引为性能）；无依赖被清列的索引，故无 DROP KEY。
--   * MODIFY 白名单：仅语义必要且无数据改写者（见下）；其余差异跳过（原因见尾注）。
--   * 字符集：prod utf8mb3 的 7 张保留表转 utf8mb4（安全超集转换），与同表其他
--     操作合并为单条 ALTER，控制 MyISAM 重建次数。
--   * users.nick/school 不收缩：lite db.sql 已修订为 varchar(100)（prod 实测
--     896 用户超 20 字符，最长 nick 74 / school 94）。
-- 严禁整份 db.sql 直接执行（含 DROP TABLE）。执行须在停机窗口内（锁写）。
-- 前提：起点为纯生产 schema（预迁移状态）。本机演练须先恢复生产 dump 再执行本脚本。
-- ============================================================================
USE jol;

-- 1) 清理 prod 独有表（R0 复核均 0 行；lite 代码零引用；预迁移 dump 即归档）
DROP TABLE IF EXISTS balloon;
DROP TABLE IF EXISTS mail;
DROP TABLE IF EXISTS printer;
DROP TABLE IF EXISTS reply;
DROP TABLE IF EXISTS share_code;
DROP TABLE IF EXISTS solution_ai_answer;
DROP TABLE IF EXISTS topic;

-- 2) 成就系统已下线（2026-11-18）：achievement 不再是 lite 表；迁移后 schema 若存在则清除
DROP TABLE IF EXISTS achievement;

-- 3) users：补 lite 列 + ip 扩 IPv6 + 清 starred/month_ac + 转 utf8mb4（单 ALTER，11MB 快）
ALTER TABLE users
  ADD COLUMN employee_num varchar(30) NOT NULL DEFAULT '',
  MODIFY COLUMN ip varchar(46) NOT NULL DEFAULT '',
  DROP COLUMN starred,
  DROP COLUMN IF EXISTS month_ac,
  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

-- 4) solution：补 lint_error + 语义 MODIFY + 转 utf8mb4（单 ALTER，1G 重建≈本机实测 51s）
ALTER TABLE solution
  ADD COLUMN lint_error int UNSIGNED NOT NULL DEFAULT 0,
  MODIFY COLUMN solution_id int(11) UNSIGNED NOT NULL AUTO_INCREMENT,
  MODIFY COLUMN language INT UNSIGNED NOT NULL DEFAULT '0',
  MODIFY COLUMN first_time tinyint(1) NOT NULL DEFAULT 0,
  MODIFY COLUMN pass_rate DECIMAL(4,3) UNSIGNED NOT NULL DEFAULT 0,
  MODIFY COLUMN contest_id int(11) DEFAULT 0,
  MODIFY COLUMN in_date datetime NOT NULL DEFAULT '2016-05-13 19:24:00',
  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

-- 5) source_code / source_code_user：仅转 utf8mb4（各 2.6G 重建，窗口主要耗时）
ALTER TABLE source_code CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
ALTER TABLE source_code_user CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

-- 6) problem：清遗留列 + 转 utf8mb4（单 ALTER，7.5MB 快）
ALTER TABLE problem
  DROP COLUMN contest_id,
  DROP COLUMN input_path,
  DROP COLUMN output_path,
  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

-- 7) contest：langmask 扩 int（tinyint 容纳不了 lite 位掩码）+ contest_type NOT NULL
--    （R0 复核 0 NULL）+ 转 utf8mb4（单 ALTER，小表）
ALTER TABLE contest
  MODIFY COLUMN langmask int NOT NULL DEFAULT '0' COMMENT 'bits for LANG to mask',
  MODIFY COLUMN contest_type smallint unsigned NOT NULL DEFAULT '0',
  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

-- 8) contest_problem / news：转 utf8mb4 / 清 menu
ALTER TABLE contest_problem CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
ALTER TABLE news DROP COLUMN menu;

-- 9) 触发器/过程按 lite db.sql 重建（definer 变为执行账户 root@localhost）
DELIMITER //
drop trigger if exists firstAC//
create trigger firstAC
before update on solution
for each row
begin
 declare acTimes int;
 if new.result=4 then
    select count(1) from solution where problem_id=new.problem_id and result=4 and first_time=1 and  user_id=new.user_id into acTimes;
    if acTimes=0 then
        set new.first_time=1;
    end if;
 end if;
end;//
drop trigger if exists simfilter//
create trigger simfilter
before insert on sim
for each row
begin
 declare new_user_id varchar(64);
 declare old_user_id varchar(64);
 select user_id from solution where solution_id=new.s_id into new_user_id;
 select user_id from solution where solution_id=new.sim_s_id into old_user_id;
 if old_user_id=new_user_id then
	set new.s_id=0;
 end if;
 
end//
DROP PROCEDURE IF EXISTS DEFAULT_ADMINISTRATOR//
CREATE PROCEDURE DEFAULT_ADMINISTRATOR(user_name VARCHAR(48))
BEGIN
    DECLARE privileged_count INT DEFAULT 0;
    SET privileged_count=(SELECT COUNT(1) FROM `privilege`);
    IF privileged_count=0 THEN
        INSERT INTO privilege values(user_name, 'administrator', 'true', 'N');
    end if;
end//
DELIMITER ;

-- ============================================================================
-- 跳过差异尾注（审查留痕）：
-- * users.nick/school varchar(100)→20：禁止收缩（896 用户超长）；改 lite db.sql 为 100。
-- * users.password NOT NULL→NULL、source_code.source NULL→NOT NULL、problem.*
--   mediumtext NOT NULL→NULL、各 text DEFAULT NULL→text：nullability 变更会改写
--   NULL 行或无行为收益，跳过（行数据零删改原则）。
-- * solution.judgetime datetime→timestamp：时区语义变化，无收益，跳过。
-- * solution.ip 去掉 DEFAULT ''：存在省略 ip 的插入路径风险，跳过。
-- * problem.spj tinyint→char(1)、contest.user_id char→varchar、contest.password
--   大小写、各 int 默认值引号/显示宽度、decimal 大小写： cosmetic，PHP 松散比较
--   与 MySQL 语义等价，跳过以避免无谓重建。
-- * solution.nick char(20)：提交时截断副本，prod/lite 一致，不动。
-- * ROW_FORMAT=FIXED（contest_problem）：存储细节，CONVERT 后随 lite 默认，不单独处理。
-- ============================================================================