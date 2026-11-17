<?php
// 成就结算：每天 00:00 由 /etc/cron.d/hustoj 调用。幂等，漏跑次日自动补，首次运行补发全部历史。
// 1) 比赛前三：结算 end_time 在今日 00:00 之前、尚未结算、公开且允许看榜、且已无非终态提交的比赛（ACM 口径）。
// 2) 月度之星：每月 1 日先把 users.month_ac 重算为上月完整值，按该字段取前三发牌。
// 3) 当月计数：把 users.month_ac 重算为当月窗口值；月初当月刚开始，等价于清零。
if (php_sapi_name() !== 'cli') {
    http_response_code(404);
    exit;
}
$_SERVER['HTTP_HOST'] = 'localhost';
$_SERVER['REQUEST_URI'] = '/settle.php';

require_once dirname(__DIR__) . '/web/include/db_info.inc.php';
require_once OJ_ROOT . '/include/contest_rank_lib.php';

pdo_query(
    "CREATE TABLE IF NOT EXISTS `achievement` (
      `achievement_id` int(11) NOT NULL AUTO_INCREMENT,
      `user_id` varchar(48) NOT NULL,
      `kind` tinyint(4) NOT NULL COMMENT '1=比赛前三, 2=月度之星',
      `ref_id` int(11) NOT NULL COMMENT 'kind=1 时为 contest_id, kind=2 时为 YYYYMM',
      `place` tinyint(4) NOT NULL COMMENT '名次 1/2/3',
      `awarded_at` datetime NOT NULL,
      PRIMARY KEY (`achievement_id`),
      UNIQUE KEY `award_slot` (`kind`,`ref_id`,`place`),
      KEY `award_user` (`user_id`)
    ) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4"
);
// 已有部署的幂等迁移（install.sh 对已存在数据库跳过 db.sql 导入）
pdo_query("ALTER TABLE `users` ADD COLUMN IF NOT EXISTS `month_ac` int(11) NOT NULL DEFAULT 0 COMMENT '当月首次AC去重题数，每日00:00重算，月初结算上月之星后清零'");

$hidden_users = array_map(function ($name) {
    return trim($name, " \t'\"");
}, explode(',', $OJ_RANK_HIDDEN));
$noip_like = '%' . $OJ_NOIP_KEYWORD . '%';
// 月度口径：NOIP 关键词与禁榜比赛的提交不计入（与首页本月之星一致）
$exclude_noip = "contest_id not in (select contest_id from contest where title like ? or (contest_type & 20)>0)";
$awarded_total = 0;

$today_start = date('Y-m-d 00:00:00');
$this_month_start = date('Y-m-01 00:00:00');
$next_month_start = date('Y-m-01 00:00:00', strtotime('first day of next month'));
$prev_month_start = date('Y-m-01 00:00:00', strtotime('first day of previous month'));
$this_month = intval(date('Ym'));
$prev_month = intval(date('Ym', strtotime($prev_month_start)));
$is_month_start = intval(date('j')) === 1;

function award_top3($kind, $ref_id, $rows)
{
    global $awarded_total;
    $place = 0;
    foreach ($rows as $row) {
        $place++;
        pdo_query(
            "insert ignore into achievement (user_id,kind,ref_id,place,awarded_at) values (?,?,?,?,now())",
            $row['user_id'],
            $kind,
            $ref_id,
            $place
        );
        $awarded_total++;
        echo ($kind == 1 ? "contest $ref_id" : "month $ref_id") . " place $place: {$row['user_id']}\n";
    }
}

function is_settled($kind, $ref_id)
{
    return !empty(pdo_query("select 1 from achievement where kind=? and ref_id=? limit 1", $kind, $ref_id));
}

// month_ac 是派生字段：每次按窗口重算，天然抗 rejudge / 删提交 / 改判，不做增量累加
function recompute_month_ac($begin, $end)
{
    global $noip_like, $exclude_noip;
    pdo_query(
        "update users u left join (
            select user_id, count(distinct problem_id) ac from solution
            where in_date>=? and in_date<? and problem_id>0 and result=4 and first_time=1 and $exclude_noip
            group by user_id
        ) m on m.user_id=u.user_id
        set u.month_ac = coalesce(m.ac, 0)",
        $begin,
        $end,
        $noip_like
    );
}

function month_top3($begin, $end)
{
    global $OJ_RANK_HIDDEN, $noip_like, $exclude_noip;
    return pdo_query(
        "select user_id, count(distinct problem_id) ac from solution
          where in_date>=? and in_date<? and problem_id>0 and result=4 and first_time=1
            and user_id not in ($OJ_RANK_HIDDEN) and $exclude_noip
          group by user_id order by ac desc, user_id asc limit 3",
        $begin,
        $end,
        $noip_like
    );
}

// ---- 1. 比赛前三 ----
$contests = pdo_query(
    "select contest_id,start_time from contest
      where defunct='N' and private=0 and password='' and end_time<?
        and (title is null or title not like ?) and (contest_type & 20)=0
        and not exists (
            select 1 from solution s where s.contest_id=contest.contest_id
              and (s.result<4 or s.result in (15,16,17))
        )
        and contest_id not in (select ref_id from achievement where kind=1)
      order by contest_id",
    $today_start,
    $noip_like
);
foreach ($contests as $contest) {
    $cid = intval($contest['contest_id']);
    $start_time = strtotime($contest['start_time']);
    $solutions = pdo_query(
        "select user_id,nick,result,num,in_date from solution
          where contest_id=? and num>=0 and problem_id>0 order by user_id,solution_id",
        $cid
    );
    $users = array();
    $rank_list = array();
    foreach ($solutions as $s) {
        $uid = $s['user_id'];
        if (!isset($users[$uid])) {
            $users[$uid] = new TM();
            $users[$uid]->user_id = $uid;
            $users[$uid]->nick = $s['nick'];
            $rank_list[] = $users[$uid];
        }
        $users[$uid]->Add($s['num'], strtotime($s['in_date']) - $start_time, intval($s['result']));
    }
    usort($rank_list, 's_cmp');
    $top3 = array();
    foreach ($rank_list as $tm) {
        if ($tm->solved <= 0 || in_array($tm->user_id, $hidden_users)) continue;
        $top3[] = array('user_id' => $tm->user_id);
        if (count($top3) >= 3) break;
    }
    award_top3(1, $cid, $top3);
}

// ---- 2. 月度之星：每月 1 日结算上月，依据 users.month_ac ----
if ($is_month_start && !is_settled(2, $prev_month)) {
    recompute_month_ac($prev_month_start, $this_month_start);
    $top3 = pdo_query(
        "select user_id, month_ac ac from users
          where month_ac>0 and defunct='N' and user_id not in ($OJ_RANK_HIDDEN)
          order by month_ac desc, user_id asc limit 3"
    );
    award_top3(2, $prev_month, $top3);
}

// 历史月份补发（上月已在上面按字段结算时跳过）
$months = pdo_query("select distinct date_format(in_date,'%Y%m') ym from solution where problem_id>0 order by ym");
foreach ($months as $month) {
    $ref_id = intval($month['ym']);
    if ($ref_id >= $this_month) continue;
    if ($is_month_start && $ref_id === $prev_month) continue;
    if (is_settled(2, $ref_id)) continue;
    $begin = substr($month['ym'], 0, 4) . '-' . substr($month['ym'], 4, 2) . '-01 00:00:00';
    $end = date('Y-m-01 00:00:00', strtotime($begin . ' +1 month'));
    award_top3(2, $ref_id, month_top3($begin, $end));
}

// ---- 3. 当月计数重算（月初即清零）----
recompute_month_ac($this_month_start, $next_month_start);

echo "done, awarded $awarded_total\n";