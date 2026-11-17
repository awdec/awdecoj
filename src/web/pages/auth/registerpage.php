<?php
////////////////////////////Common head
$cache_time = 10;
$OJ_CACHE_SHARE = false;
require_once(__DIR__ . '/../../include/cache_start.php');
require_once(OJ_ROOT . '/include/db_info.inc.php');
require_once(OJ_ROOT . '/include/memcache.php');
require_once(OJ_ROOT . '/include/setlang.php');
require_once(OJ_ROOT . '/include/bbcode.php');

if (isset($OJ_REGISTER) && !$OJ_REGISTER) exit(0);
require_once(OJ_ROOT . '/include/setlang.php');
$view_title = "Registe a new account";

///////////////////////////MAIN	

/////////////////////////Template
require("theme/auth/registerpage.php");
/////////////////////////Common foot
if (file_exists(OJ_ROOT . '/include/cache_end.php'))
    require_once(OJ_ROOT . '/include/cache_end.php');
?>
