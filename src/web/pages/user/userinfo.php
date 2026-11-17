<?php

require_once(__DIR__ . '/../../include/db_info.inc.php');
require_once(OJ_ROOT . '/include/setlang.php');
require_once(OJ_ROOT . "/include/const.inc.php");
require_once(OJ_ROOT . "/include/my_func.inc.php");
require_once(OJ_ROOT . "/include/memcache.php");
// check user
$user = $_GET['user'];
if (!is_valid_user_name($user)) {
    echo "No such User!";
    exit(0);
}
$now = date('Y-m-d H:i', time());
$exceptions = array();
if (isset($OJ_NOIP_KEYWORD) && $OJ_NOIP_KEYWORD && !isset($_SESSION[$OJ_NAME . "_administrator"])) {  // && !isset($_SESSION[$OJ_NAME."_administrator"])   管理员不受限

    $sql = "select contest_id from contest c where  c.start_time<'$now' and c.end_time>'$now' and ( c.title like '%$OJ_NOIP_KEYWORD%' or ((c.contest_type & 20) >0 and end_time>now() ) )";
    $row = pdo_query($sql);
    if (count($row) > 0) {
        $exceptions = array_column($row, 'contest_id');
    }
}
if (!empty($exceptions)) {
    $not_in_noip = " and contest_id not in (" . implode(",", $exceptions) . ") ";
} else {
    $not_in_noip = "";
}
$view_title = $user . "@" . $OJ_NAME;
if (isset($_SESSION[$OJ_NAME . '_' . 'administrator']))
    $sql = "select * FROM `users` WHERE `user_id`=? ";
else
    $sql = "select * FROM `users` WHERE `user_id`=? and user_id not in ($OJ_RANK_HIDDEN) ";
$result = mysql_query_cache($sql, $user);
$row_cnt = count($result);
if ($row_cnt == 0) {
    $view_errors = "No such User!";
    require("theme/error.php");
    exit(0);
}

$row = $result[0];
$email = $row['email'];
$nick = $row['nick'];



// count solved
$sql = "select count(DISTINCT problem_id) as `ac` FROM `solution` WHERE `user_id`=? AND `result`=4 and problem_id>0 $not_in_noip ";
$result = mysql_query_cache($sql, $user);
$row = $result[0];
$AC = $row['ac'];

// count submission
$sql = "select count(DISTINCT problem_id) as `Submit` FROM `solution` WHERE `user_id`=? and  problem_id>0  $not_in_noip ";
$result = mysql_query_cache($sql, $user);
$row = $result[0];
$Submit = $row['Submit'];

// update solved 
$sql = "UPDATE `users` SET `solved`='" . strval($AC) . "',`submit`='" . strval($Submit) . "' WHERE `user_id`=?";
pdo_query($sql, $user);
$sql = "select count(*) as `Rank` FROM `users` WHERE `solved`>? and defunct='N' and user_id not in (" . $OJ_RANK_HIDDEN . ") ";
$result = mysql_query_cache($sql, $AC);
$row = $result[0];
$Rank = intval($row[0]) + 1;

if (isset($_SESSION[$OJ_NAME . '_' . 'administrator'])) {
    $sql = "select user_id,ip,`time` FROM `loginlog` WHERE `user_id`=? order by `time` desc LIMIT 0,10";
    $view_userinfo = mysql_query_cache($sql, $user);
}
$sql = "select a.kind,a.ref_id,a.place,c.title from achievement a left join contest c on a.kind=1 and c.contest_id=a.ref_id where a.user_id=? order by a.kind,a.ref_id desc,a.place";
$view_achievements = mysql_query_cache($sql, $user);

/////////////////////////Template
require("theme/user/userinfo.php");
/////////////////////////Common foot

// if (!$is_sync_request && file_exists(__DIR__ . '/../../include/cache_end.php'))
//     require_once(OJ_ROOT . '/include/cache_end.php');
// ?>
