<?php
/**
 * GET /api/v1/problems
 * 物理映射（D1）：src/web/api/v1/problems.php
 *
 * W2 / B5 题目列表 DTO 端点。字段 DTO + 服务端筛选/分页，不再返回拼好的 HTML 行。
 * 搜索 / 分页 / 隐藏题规则与 pages/problem/problemset.php 基线一致；
 * 用户 AC / 尝试状态按当前会话判定。
 *
 * 不引入 include/cache_start.php（D5），响应统一经 submission_v1_send() 输出 private, no-store。
 * `?ajax` 分支保留给旧模板，本端点不消费；端点不产生 users.volume 写副作用。
 */
ini_set('display_errors', 'Off');

$webRoot = dirname(__DIR__, 2);
require_once $webRoot . '/include/db_info.inc.php';
require_once $webRoot . '/include/memcache.php';
require_once $webRoot . '/include/submission_dto.php';
require_once $webRoot . '/include/problem_list_dto.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    submission_v1_error(400, 'INVALID_PARAMETER', '仅支持 GET 请求');
}

try {
    $dto = problem_v1_build_list();
} catch (Throwable $e) {
    // 响应体不含堆栈 / SQL / 源码 / 凭据。
    submission_v1_error(500, 'INTERNAL_ERROR', '服务暂时不可用');
}

submission_v1_send(200, $dto);
