<?php
////////////////////////////Common head
$cache_time = 30;
$OJ_CACHE_SHARE = true;
require_once __DIR__ . '/../../include/cache_start.php';
require_once OJ_ROOT . '/include/db_info.inc.php';
require_once OJ_ROOT . '/include/memcache.php';
require_once OJ_ROOT . '/include/setlang.php';
if (isset($OJ_ON_SITE_CONTEST_ID)) {
    header('location:/pages/contest/contest.php?cid=' . $OJ_ON_SITE_CONTEST_ID);
    exit();
}
///////////////////////////MAIN

//公告翻页
$sql = "SELECT COUNT('news_id') AS ids FROM `news` where `defunct`!='Y' ";
$result = pdo_query($sql);
$row = $result[0];
$ids = intval($row['ids']);
$idsperpage = 15;
$pages = intval(ceil($ids / $idsperpage));
if (isset($_GET['page'])) {
    $page = max(1, intval($_GET['page']));
} else {
    $page = 1;
}
$pagesperframe = 5;
$frame = intval(ceil($page / $pagesperframe));
$spage = ($frame - 1) * $pagesperframe + 1;
$epage = min($spage + $pagesperframe - 1, $pages);
$sid = ($page - 1) * $idsperpage;

/////////////////////////Template
require 'theme/misc/news.php';
/////////////////////////Common foot
if (file_exists(OJ_ROOT . '/include/cache_end.php')) {
    require_once OJ_ROOT . '/include/cache_end.php';
}