<?php
$cache_time = 30;
$OJ_CACHE_SHARE = false;
$debug = false;
require_once(__DIR__ . '/../../include/cache_start.php');
require_once(OJ_ROOT . '/include/db_info.inc.php');
ini_set("display_errors", "Off");
require_once(OJ_ROOT . '/include/setlang.php');
require_once(OJ_ROOT . '/include/online.php');
$on = new online();
$view_title = "Welcome To Online Judge";
require_once(OJ_ROOT . '/include/iplocation.php');
$location = new IpLocation();
$users = $on->getAll();

$view_online = array();

if (isset($_SESSION[$OJ_NAME . '_' . 'administrator'])) {

    $sql = "SELECT user_id,ip,time FROM `loginlog`";
    $search = $_GET['search'] ?? '';
    if ($search != '') {
        $sql = $sql . " WHERE ip like ? ";
        $search = "%$search%";
    } else {
        $sql = $sql . " where user_id<>? ";
        $search = $_SESSION[$OJ_NAME . '_' . 'user_id'];
    }
    $sql = $sql . "  order by `log_id` desc LIMIT 0,50";

    $result = pdo_query($sql, $search);
    $i = 0;
    foreach ($result as $row) {

        $view_online[$i][0] = "<a href='/pages/user/userinfo.php?user=" . htmlentities($row[0], ENT_QUOTES, "UTF-8") . "'>" . htmlentities($row[0], ENT_QUOTES, "UTF-8") . "</a>";
        $view_online[$i][1] = htmlentities($row[1], ENT_QUOTES, "UTF-8");
        $view_online[$i][2] = htmlentities($row[2], ENT_QUOTES, "UTF-8");

        $i++;
    }
}

/////////////////////////Template
require("theme/user/online.php");
/////////////////////////Common foot
if (file_exists(OJ_ROOT . '/include/cache_end.php'))
    require_once(OJ_ROOT . '/include/cache_end.php');
?>
