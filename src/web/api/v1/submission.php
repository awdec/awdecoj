<?php
/**
 * GET /api/v1/submissions/{id}
 * 物理映射（D1）：src/web/api/v1/submission.php?sid=<solution_id>
 *
 * W1 / B4 首个状态 DTO 端点。只读，不引入 include/cache_start.php（D5），
 * 响应 private, no-store + application/json；错误结构统一走 submission_v1_error()。
 * 旧 api/status-ajax.php 的默认文本协议与 ?t=json 行为完全不变，本端点不复用其分支。
 */
ini_set('display_errors', 'Off');

$webRoot = dirname(__DIR__, 2);
require_once $webRoot . '/include/db_info.inc.php';
require_once $webRoot . '/include/my_func.inc.php';
require_once $webRoot . '/include/submission_dto.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    submission_v1_error(400, 'INVALID_PARAMETER', '仅支持 GET 请求');
}

$sidRaw = $_GET['sid'] ?? null;
if (!is_scalar($sidRaw) || !preg_match('/^[1-9][0-9]*$/', (string) $sidRaw)) {
    submission_v1_error(400, 'INVALID_PARAMETER', 'sid 必须为正整数', ['sid' => 'must be a positive integer']);
}
$sid = (int) $sidRaw;

$rows = pdo_query("select * from solution where solution_id=? LIMIT 1", $sid);
if (!is_array($rows)) {
    // pdo_query 失败返回 -1；响应体不含 SQL / 堆栈 / 凭据。
    submission_v1_error(500, 'INTERNAL_ERROR', '服务暂时不可用');
}
if ($rows === []) {
    submission_v1_error(404, 'NOT_FOUND', '资源不存在');
}

$row = $rows[0];
$row['_locks'] = submission_v1_contest_locks((int) ($row['contest_id'] ?? 0));
$ctx = submission_v1_context();

// 不可见统一返回 404，避免通过状态码差异探测他人提交是否存在。
if (!submission_v1_can_view($row, $ctx)) {
    submission_v1_error(404, 'NOT_FOUND', '资源不存在');
}

submission_v1_send(200, submission_v1_dto($row, $ctx));
