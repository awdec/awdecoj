<?php
require '../admin-header.php';
require_once '../../include/check_get_key.php';

$cid = intval($_GET['cid'] ?? 0);
$page = max(1, intval($_GET['page'] ?? 1));
$keyword = trim($_GET['keyword'] ?? '');

$is_owner = $cid > 0 && isset($_SESSION[$OJ_NAME . '_m' . $cid]);
if (!(isset($_SESSION[$OJ_NAME . '_administrator']) || isset($_SESSION[$OJ_NAME . '_contest_creator']) || $is_owner)) {
    echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
    exit(1);
}

$row = pdo_query('SELECT `private` FROM `contest` WHERE `contest_id`=?', $cid);
if (count($row) != 1) {
    echo 'No such Contest!';
    exit(0);
}

$private = (int) $row[0]['private'] === 0 ? 1 : 0;
pdo_query('UPDATE `contest` SET `private`=? WHERE `contest_id`=?', $private, $cid);

$back = 'contest_list.php?page=' . $page;
if ($keyword !== '') {
    $back .= '&keyword=' . urlencode($keyword);
}
echo "<script>window.location.href=\"$back\";</script>";