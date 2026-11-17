<?php
////////////////////////////Common head
$cache_time = 30;
$OJ_CACHE_SHARE = true;
$news_id = intval($_GET["id"]);
require_once(__DIR__ . '/../../include/cache_start.php');
require_once(OJ_ROOT . '/include/db_info.inc.php');
require_once(OJ_ROOT . '/include/bbcode.php');
require_once(OJ_ROOT . '/include/memcache.php');
require_once(OJ_ROOT . '/include/setlang.php');
$view_title = "Welcome To Online Judge";
$result = false;
if (isset($OJ_ON_SITE_CONTEST_ID)) {
    header("location:/pages/contest/contest.php?cid=" . $OJ_ON_SITE_CONTEST_ID);
    exit();
}
///////////////////////////MAIN	

$view_news = "";
$sql = "select * "
    . "FROM `news` "
    . "WHERE `defunct`!='Y' && `news_id`= ? "
    . "ORDER BY `importance` ASC,`time` DESC "
    . "LIMIT 50";
$result = mysql_query_cache($sql, $news_id); //mysql_escape_string($sql));
if (!$result) {
    $new_title = $news_content = "公告不存在!";
} else {
    foreach ($result as $row) {
        $news_title = $row['title'];
        $news_content = $row['content'];
        $news_writer = $row['user_id'];
        $news_date = $row['time'];
    }
}

/////////////////////////Template
require("theme/misc/viewnews.php");
/////////////////////////Common foot
if (file_exists(OJ_ROOT . '/include/cache_end.php'))
    require_once(OJ_ROOT . '/include/cache_end.php');
?>
