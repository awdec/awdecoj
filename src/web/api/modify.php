<?php
//$cache_time=10;
$OJ_CACHE_SHARE = false;
//require_once(__DIR__ . '/../include/cache_start.php');
require_once(OJ_ROOT . '/include/db_info.inc.php');
require_once(OJ_ROOT . '/include/setlang.php');
$view_title = "Modify Userinfo";
//require_once(OJ_ROOT . "/include/check_post_key.php");
require_once(OJ_ROOT . "/include/my_func.inc.php");
if (
    (isset($OJ_EXAM_CONTEST_ID) && $OJ_EXAM_CONTEST_ID > 0) ||
    (isset($OJ_ON_SITE_CONTEST_ID) && $OJ_ON_SITE_CONTEST_ID > 0)
) {
    $view_errors = $MSG_MODIFY_NOT_ALLOWED_FOR_EXAM;
    require("theme/error.php");
    exit ();
}
$err_str = "";
$err_cnt = 0;
$len;
$user_id = $_SESSION[$OJ_NAME . '_' . 'user_id'];
$email = trim($_POST['email']);
$employee_num = isset($_POST['employee_num']) ? trim($_POST['employee_num']) : '';
$nick = trim($_POST['nick']);
$len = strlen($nick);
if ($len > 100) {
    $err_str = $err_str . "$MSG_NICK $MSG_TOO_LONG !";
    $err_cnt++;
} else if ($len == 0) $nick = $user_id;
$password = $_POST['opassword'];
$sql = "SELECT `user_id`,`password` FROM `users` WHERE `user_id`=?";
$result = pdo_query($sql, $user_id);
$row = $result[0];
if ($row && pwCheck($password, $row['password'])) $rows_cnt = 1;
else $rows_cnt = 0;

if ($rows_cnt == 0) {
    $err_str = $err_str . "$MSG_OLD $MSG_PASSWORD $MSG_WRONG";
    $err_cnt++;
}
$len = strlen($_POST['npassword']);
if ($len > 0) {
    if (too_simple($_POST['npassword'])) {
        $err_cnt++;
        $err_str = $err_str . "$MSG_PASSWORD $MSG_TOO_SIMPLE !\\n";
    } else if (strcmp($_POST['npassword'], $_POST['rptpassword']) != 0) {
        $err_str = $err_str . "$MSG_REPEAT_PASSWORD $MSG_DIFFERENT !";
        $err_cnt++;
    }
}
$len = mb_strlen($employee_num);
if ($len == 0) {
    $err_str = $err_str . "学号不能为空!";
    $err_cnt++;
} else if ($len > 30) {
    $err_str = $err_str . "学号 $MSG_TOO_LONG!";
    $err_cnt++;
}
$len = strlen($_POST['email']);
if ($len > 100) {
    $err_str = $err_str . "$MSG_EMAIL $MSG_TOO_LONG!";
    $err_cnt++;
}

if (has_bad_words($user_id)) {
    $err_str = $err_str . $MSG_USER_ID . " $MSG_TOO_BAD!\\n";
    $err_cnt++;
}
if (has_bad_words($employee_num)) {
    $err_str = $err_str . "学号 $MSG_TOO_BAD!\\n";
    $err_cnt++;
}
if (has_bad_words($nick)) {
    $err_str = $err_str . $MSG_NICK . " $MSG_TOO_BAD!\\n";
    $err_cnt++;
}
if ($err_cnt > 0) {
    print "<script language='javascript'>\n";
    echo "alert('";
    echo $err_str;
    print "');\n history.go(-1);\n</script>";
    exit(0);

}
if (strlen($_POST['npassword']) == 0) $password = pwGen($_POST['opassword']);
else $password = pwGen($_POST['npassword']);
$nick = htmlentities($nick, ENT_QUOTES, "UTF-8");
$employee_num = (htmlentities($employee_num, ENT_QUOTES, "UTF-8"));
$email = (htmlentities($email, ENT_QUOTES, "UTF-8"));
$sql = "UPDATE `users` SET"
    . "`password`=?,"
    . "`nick`=?,"    //注释此行  +   删除96行的,$nick +  注释97行   ->   禁用昵称修改
    . "`employee_num`=?,"
    . "`email`=?"
    . "WHERE `user_id`=?";
//echo $sql;
//exit(0);
pdo_query($sql, $password, $nick, $employee_num, $email, $user_id);
if ($nick != "") {
    $sql = "update solution set nick=? where user_id=?";
    pdo_query($sql, $nick, $user_id);
}
header("Location: /");
?>
