<?php
include(__DIR__ . "/../include/db_info.inc.php");
session_start();
unset($_SESSION[$OJ_NAME . '_' . 'user_id']);
setcookie($OJ_NAME . "_user", "");
setcookie($OJ_NAME . "_check", "");
session_destroy();
header("Location: /");
?>
