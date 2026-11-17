<?php

require_once('include/db_info.inc.php');
require_once('include/setlang.php');
require_once("include/const.inc.php");
require_once("include/my_func.inc.php");
require_once("include/memcache.php");
require_once("include/iplocation.php");
// check user
$user = $_GET['user'];
if (!is_valid_user_name($user)) {
    echo "No such User!";
    exit(0);
}
$iplocation = new IpLocation();


function runPlatformSpider($scriptDir, $scriptFile, $lookupId)
{
    $safe_dir = escapeshellarg($scriptDir);
    $safe_script_file = escapeshellarg($scriptFile);
    $safe_lookup_id = escapeshellarg($lookupId);
    $command = "cd $safe_dir && python3 $safe_script_file $safe_lookup_id 2>&1";

    $output_lines = array();
    $exit_code = 0;
    exec($command, $output_lines, $exit_code);
    $raw_output = trim(implode("\n", $output_lines));

    return array(
        'exit_code' => $exit_code,
        'raw_output' => $raw_output,
        'decoded_output' => json_decode($raw_output, true)
    );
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
$school = $row['school'];
$group_name = $row['group_name'];
if (empty($group_name)) $group_name = "[" . getMappedSpecial($user) . "]";
$email = $row['email'];
$nick = $row['nick'];
$starred = $row['starred'];
if (!$starred && starred($user)) {
    mysql_query_cache("update users set starred=1 where user_id=?", $user);
    $starred = 1;
}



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
$result = mysql_query_cache($sql, $user);
$sql = "select count(*) as `Rank` FROM `users` WHERE `solved`>? and defunct='N' and user_id not in (" . $OJ_RANK_HIDDEN . ") ";
$result = mysql_query_cache($sql, $AC);
$row = $result[0];
$Rank = intval($row[0]) + 1;

if (isset($_SESSION[$OJ_NAME . '_' . 'administrator'])) {
    $sql = "select user_id,password,ip,`time` FROM `loginlog` WHERE `user_id`=? order by `time` desc LIMIT 0,50";
    $view_userinfo = mysql_query_cache($sql, $user);
}
$sql = "select result,count(1) FROM solution WHERE `user_id`=? AND result>=4 $not_in_noip group by result order by result";
$result = mysql_query_cache($sql, $user);
$view_userstat = array();
$i = 0;
foreach ($result as $row) {
    $view_userstat[$i++] = $row;
}


$sql = "select UNIX_TIMESTAMP(date(in_date))*1000 md,count(1) c FROM `solution` where  `user_id`=? $not_in_noip group by md order by md desc ";
$result = mysql_query_cache($sql, $user);//mysql_escape_string($sql));
$chart_data_all = array();
//echo $sql;

foreach ($result as $row) {
    $chart_data_all[$row['md']] = $row['c'];
}

$sql = "select UNIX_TIMESTAMP(date(in_date))*1000 md,count(1) c FROM `solution` where  `user_id`=? and result=4 $not_in_noip group by md order by md desc ";
$result = mysql_query_cache($sql, $user);//mysql_escape_string($sql));
$chart_data_ac = array();
//echo $sql;

foreach ($result as $row) {
    $chart_data_ac[$row['md']] = $row['c'];
}

$acc_arr = array();
if (isset($_SESSION[$OJ_NAME . '_' . 'user_id'])) {
    $sql = "select distinct `problem_id` FROM `solution` WHERE `user_id`=? AND `result`=4 $not_in_noip";
    $result = mysql_query_cache($sql, $_SESSION[$OJ_NAME . '_' . 'user_id']);
    foreach ($result as $row)
        $acc_arr[$row[0]] = true;
}


/////////////////////////Template
require("theme/userinfo.php");
/////////////////////////Common foot

// if (!$is_sync_request && file_exists('./include/cache_end.php'))
//     require_once('./include/cache_end.php');
// ?>
