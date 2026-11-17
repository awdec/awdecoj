<?php

require_once(__DIR__ . "/../include/db_info.inc.php");
require_once(OJ_ROOT . "/include/my_func.inc.php");

if (isset($OJ_SaaS_ENABLE) && $OJ_SaaS_ENABLE) {
    if ($_SERVER['HTTP_HOST'] == $DOMAIN && isset($_SESSION[$OJ_NAME . '_user_id'])) {
        $friendly = 0;

        if (isset($_POST['friendly'])) $friendly = intval($_POST['friendly']);
        $user_id = $_SESSION[$OJ_NAME . '_user_id'];
        create_subdomain($user_id, $friendly);
        header("location:http://$user_id.$DOMAIN");
        exit();
    }
    header("location:/pages/auth/modifypage.php");
} else {

    header("Location: /");

}
