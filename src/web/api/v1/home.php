<?php
/**
 * GET /api/v1/home
 * 物理映射（D1）：src/web/api/v1/home.php
 *
 * W1 / B3 首页 DTO 端点。把 theme/index.php 原先直连 SQL 的
 * 「本月之星 / 近期比赛 / 轮播图探测」收回服务端，模板不再拼 SQL。
 * 不引入 include/cache_start.php（D5），响应 private, no-store。
 *
 * 不改变：现场比赛重定向、NOIP 排除、长期登录刷新、30 秒页面缓存语义
 * （这些仍在 src/web/index.php 与公共壳中，本端点只提供数据）。
 */
ini_set('display_errors', 'Off');

$webRoot = dirname(__DIR__, 2);
require_once $webRoot . '/include/db_info.inc.php';
require_once $webRoot . '/include/memcache.php';
require_once $webRoot . '/include/submission_dto.php';
require_once $webRoot . '/include/home_dto.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    submission_v1_error(400, 'INVALID_PARAMETER', '仅支持 GET 请求');
}

try {
    $dto = home_v1_build();
} catch (Throwable $e) {
    // 响应体不含堆栈 / SQL / 源码 / 凭据。
    submission_v1_error(500, 'INTERNAL_ERROR', '服务暂时不可用');
}

submission_v1_send(200, $dto);
