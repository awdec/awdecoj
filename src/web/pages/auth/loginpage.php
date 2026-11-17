<?php
$cache_time = 1;
require_once(__DIR__ . '/../../include/cache_start.php');
require_once(OJ_ROOT . '/include/db_info.inc.php');
require_once(OJ_ROOT . '/include/memcache.php');
require_once(OJ_ROOT . '/include/setlang.php');
require_once(OJ_ROOT . '/include/bbcode.php');

require_once(OJ_ROOT . "/include/db_info.inc.php");
require_once(OJ_ROOT . "/include/setlang.php");
$view_title = "LOGIN";

if (isset($_SESSION[$OJ_NAME . '_' . 'user_id'])) {
    header("Location: /");
    echo "<a href=/api/logout.php>Please logout First!</a>";
    exit(1);
}

/////////////////////////Template
if ($OJ_LONG_LOGIN == true && isset($_COOKIE[$OJ_NAME . "_user"]) && isset($_COOKIE[$OJ_NAME . "_check"])) {
    ?>
    <script>
        let xhr = new XMLHttpRequest();
        xhr.open('GET', '/api/login.php', true);
        xhr.send();
        setTimeout("location.href='/'", 1500);
    </script>
    <?php
} else {
    require("theme/auth/loginpage.php");
}
/////////////////////////Common foot
if (file_exists(OJ_ROOT . '/include/cache_end.php'))
    require_once(OJ_ROOT . '/include/cache_end.php');
?>
