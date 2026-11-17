<?php
$cache_time = 90;
$OJ_CACHE_SHARE = false;
require_once(__DIR__ . '/../../include/cache_start.php');
require_once(OJ_ROOT . '/include/db_info.inc.php');
require_once(OJ_ROOT . '/include/setlang.php');
$view_title = "Source Code";

require_once(OJ_ROOT . "/include/const.inc.php");

// 检查是否提供了left参数，如果没有则显示错误信息并退出
if (!isset($_GET['left'])) {
    $view_errors = "No such code!\n";
    require("theme/error.php");
    exit(0);
}

$ok = false;
$id = intval($_GET['left']);

// 查询solution表获取提交信息
$sql = "SELECT * FROM `solution` WHERE `solution_id`=?";
$result = pdo_query($sql, $id);
$row = $result[0];
$slanguage = $row['language'];
$sresult = $row['result'];
$stime = $row['time'];
$smemory = $row['memory'];
$sproblem_id = $row['problem_id'];
$view_user_id = $suser_id = $row['user_id'];

// 初始化源代码内容
$view_source = "No source code available!";

// 检查用户是否有权限查看源代码
if (isset($_SESSION[$OJ_NAME . '_' . 'user_id']) && $row && $row['user_id'] == $_SESSION[$OJ_NAME . '_' . 'user_id']) $ok = true;
if (isset($_SESSION[$OJ_NAME . '_' . 'source_browser'])) $ok = true;

// 查询source_code表获取源代码
$sql = "SELECT `source` FROM `source_code` WHERE `solution_id`=?";
$result = pdo_query($sql, $id);
$row = $result[0];
if ($row)
    $view_source = $row['source'];

/////////////////////////Template
require("theme/submission/comparesource.php");
/////////////////////////Common foot
if (file_exists(OJ_ROOT . '/include/cache_end.php'))
    require_once(OJ_ROOT . '/include/cache_end.php');
