<?php
/**
 * GET /api/v1/session
 * 物理映射（D1）：src/web/api/v1/session.php
 *
 * W1 / B3 会话摘要端点。只返回页面呈现所需最小字段，不返回完整 SESSION；
 * 不替代 api/session.php 的保活 iframe（D6：B10 才迁移）。
 * 不引入 include/cache_start.php（D5），响应 private, no-store。
 */
ini_set('display_errors', 'Off');

$webRoot = dirname(__DIR__, 2);
require_once $webRoot . '/include/db_info.inc.php';
require_once $webRoot . '/include/submission_dto.php';
require_once $webRoot . '/include/home_dto.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    submission_v1_error(400, 'INVALID_PARAMETER', '仅支持 GET 请求');
}

submission_v1_send(200, home_v1_session_dto(home_v1_session_context()));
