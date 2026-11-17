<?php
////////////////////////////Common head
$cache_time = 30;
$OJ_CACHE_SHARE = true;
require_once(__DIR__ . '/../../include/cache_start.php');
require_once(OJ_ROOT . '/include/db_info.inc.php');
require_once(OJ_ROOT . '/include/memcache.php');
require_once(OJ_ROOT . '/include/setlang.php');
require("theme/contest/recent-contest.php");
/////////////////////////Common foot
if (file_exists(OJ_ROOT . '/include/cache_end.php'))
    require_once(OJ_ROOT . '/include/cache_end.php');
?>
