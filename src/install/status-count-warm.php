<?php
// CLI 预热 status 宽视图计数 SWR 缓存（cron 每 5 分钟）。
// 宽视图有两种签名：游客+OJ_PUBLIC_STATUS 开（rank-hidden 版）与管理员/登录用户（contest 过滤版）。
$_SERVER['REQUEST_URI'] = '/cli-status-count-warm';
require_once __DIR__ . '/../web/include/db_info.inc.php';
require_once OJ_ROOT . '/include/my_func.inc.php';
require_once OJ_ROOT . '/include/const.inc.php';

// 防 cron 重叠：上一轮未结束则跳过本轮
$lock = fopen(OJ_ROOT . '/cache/status-count-warm.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
    exit(0);
}

$join = "from solution inner join users on solution.user_id=users.user_id and users.defunct='N'";
$sqls = array(
    "WHERE solution.user_id not in ($OJ_RANK_HIDDEN) and  problem_id>0 and (contest_id=0 or contest_id is null) ",
    "WHERE (contest_id=0 or contest_id is null)  ",
    "WHERE problem_id>0  ",
);
foreach ($sqls as $sql) {
    $count_sql = "select count(1) $join $sql";
    $file = OJ_ROOT . '/cache/status_count_' . md5($count_sql . '|' . serialize(array())) . '.json';
    $r = status_count_chunked($count_sql);
    $c = intval($r);
    file_put_contents($file . '.tmp', json_encode(array('t' => time(), 'c' => $c)));
    rename($file . '.tmp', $file);
    echo "warmed $c -> " . basename($file) . "\n";
}

// jresult（判题结果）过滤无高选择性索引，首访会同步分块计数 ~7s；
// 预热常见结果 4–12 × 三种视角，CLI 用 10ms 块间隔控制总时长（<300s cron 周期）。
foreach ($sqls as $sql) {
    for ($j = 4; $j <= 12; $j++) {
        $count_sql = "select count(1) $join $sql" . "AND `result`=? ";
        $param = array($j);
        $file = OJ_ROOT . '/cache/status_count_' . md5($count_sql . '|' . serialize($param)) . '.json';
        $c = intval(status_count_chunked($count_sql, $param, 10000));
        file_put_contents($file . '.tmp', json_encode(array('t' => time(), 'c' => $c)));
        rename($file . '.tmp', $file);
        echo "warmed jresult=$j $c -> " . basename($file) . "\n";
    }
}