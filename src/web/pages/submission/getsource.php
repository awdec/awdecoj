<?php
$cache_time = 90;
$OJ_CACHE_SHARE = false;
require_once(__DIR__ . '/../../include/cache_start.php');
require_once(OJ_ROOT . '/include/db_info.inc.php');
require_once(OJ_ROOT . '/include/setlang.php');
$view_title = "Source Code";

require_once(OJ_ROOT . "/include/const.inc.php");
if (!isset($_GET['id']) || intval($_GET['id']) <= 0) {
    $view_errors = "No such code!\n";
    require("theme/error.php");
    exit(0);
}
$ok = false;
$id = intval($_GET['id']);
$sql = "SELECT * FROM `solution` WHERE `solution_id`=?";
$result = pdo_query($sql, $id);
$row = $result[0];
$slanguage = $row['language'];
$sresult = $row['result'];
$stime = $row['time'];
$nick = $row['nick'];
$smemory = $row['memory'];
$sproblem_id = $row['problem_id'];
$view_user_id = $suser_id = $row['user_id'];

$view_source = "No source code available!";
if (isset($_SESSION[$OJ_NAME . '_' . 'user_id']) && $row && $row['user_id'] == $_SESSION[$OJ_NAME . '_' . 'user_id']) $ok = true;
if (isset($_SESSION[$OJ_NAME . '_' . 'source_browser'])) $ok = true;

$sql = "SELECT `source` FROM `source_code_user` WHERE `solution_id`=?";
$result = pdo_query($sql, $id);
$row = $result[0];
if ($row)
    $view_source = $row['source'];

if ($ok == true) {
    $brush = strtolower($language_name[$slanguage]);
    if ($brush == 'pascal') $brush = 'delphi';
    if ($brush == 'obj-c') $brush = 'c';
    if ($brush == 'freebasic') $brush = 'vb';
    ob_start();
    echo "/**************************************************************\n";
    echo "\tProblem: $sproblem_id\n\tUser: $suser_id\n\tNick:$nick\n";
    echo "\tLanguage: " . $language_name[$slanguage] . "\n\tResult: " . $judge_result[$sresult] . "\n";
    if ($sresult == 4) {
        echo "\tTime:" . $stime . " ms\n";
        echo "\tMemory:" . $smemory . " kb\n";
    }
    echo "****************************************************************/\n\n";
    $auth = ob_get_contents();
    ob_end_clean();

    echo (str_replace("\n\r", "\n", $view_source)) . "\n" . $auth;

} else {

    echo "I am sorry, You could not view this code!";
}
if (file_exists(OJ_ROOT . '/include/cache_end.php'))
    require_once(OJ_ROOT . '/include/cache_end.php');
?>

