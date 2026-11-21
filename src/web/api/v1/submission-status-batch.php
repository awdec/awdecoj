<?php
/**
 * POST /api/v1/submissions/status:batch
 * 物理映射（D1）：src/web/api/v1/submission-status-batch.php
 * 请求体：{"solution_ids":[1,2,3]}（最多 200 项，只传可见且未终态的记录）
 *
 * W1 / B4 批量判题状态端点。只读，不引入 include/cache_start.php（D5），
 * 响应 private, no-store + application/json；按角色逐条过滤，无权或不存在的 id
 * 直接跳过（不报错、不泄露存在性）。旧 api/status-ajax.php 协议零改动。
 *
 * 关于 CSRF：本端点 POST 仅用于承载 id 列表，**无任何写副作用**，按 D6 不提前引入
 * B10 的一次性 CSRF 适配器（否则 1 秒级轮询会被一次性 token 消费打断）。
 * 契约中的 403 / CSRF_FAILED 保留给 B10 的提交与写请求端点；若本端点将来产生写操作，
 * 必须先补 include/csrf_check.php 并单独评审。
 */
ini_set('display_errors', 'Off');

$webRoot = dirname(__DIR__, 2);
require_once $webRoot . '/include/db_info.inc.php';
require_once $webRoot . '/include/my_func.inc.php';
require_once $webRoot . '/include/submission_dto.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    submission_v1_error(400, 'INVALID_PARAMETER', '仅支持 POST 请求');
}

$ctx = submission_v1_context();

// 401：站点开启全站登录门槛时，游客不得查询状态。
if (!empty($ctx['need_login']) && $ctx['user_id'] === '') {
    submission_v1_error(401, 'UNAUTHENTICATED', '请先登录');
}

// 429：宽松滑动窗口限流（120 次 / 60 秒），防止轮询失控放大服务端压力。
$bucketKey = $ctx['oj_name'] . '_v1_status_batch_bucket';
if (!isset($_SESSION[$bucketKey]) || !is_array($_SESSION[$bucketKey])) {
    $_SESSION[$bucketKey] = [];
}
$bucket = $_SESSION[$bucketKey];
if (!submission_v1_rate_check($bucket, time())) {
    $_SESSION[$bucketKey] = $bucket;
    submission_v1_error(429, 'RATE_LIMITED', '请求过于频繁', ['retry_after' => 60]);
}
$_SESSION[$bucketKey] = $bucket;

$rawBody = file_get_contents('php://input');
$body = json_decode(is_string($rawBody) ? $rawBody : '', true);
if (!is_array($body)) {
    submission_v1_error(400, 'INVALID_PARAMETER', '请求体必须是 JSON 对象');
}

$normalized = submission_v1_normalize_ids($body['solution_ids'] ?? null);
if ($normalized['error'] !== null) {
    submission_v1_error(400, 'INVALID_PARAMETER', $normalized['error'], ['solution_ids' => $normalized['error']]);
}

$ids = $normalized['ids'];
if ($ids === []) {
    submission_v1_send(200, ['items' => [], 'server_time' => submission_v1_server_time()]);
}

// 参数化 IN 列表；pdo_query 支持把参数数组作为第二个实参传入。
$placeholders = implode(',', array_fill(0, count($ids), '?'));
$rows = pdo_query("select * from solution where solution_id in ($placeholders)", $ids);
if (!is_array($rows)) {
    submission_v1_error(500, 'INTERNAL_ERROR', '服务暂时不可用');
}

$byId = [];
foreach ($rows as $candidate) {
    $byId[(int) ($candidate['solution_id'] ?? 0)] = $candidate;
}

$items = [];
foreach ($ids as $id) {
    if (!isset($byId[$id])) {
        continue;
    }
    $row = $byId[$id];
    // 同 cid 的锁定结果在 submission_v1_contest_locks() 内缓存，避免逐条查库。
    $row['_locks'] = submission_v1_contest_locks((int) ($row['contest_id'] ?? 0));
    if (!submission_v1_can_view($row, $ctx)) {
        continue;
    }
    $items[] = submission_v1_dto($row, $ctx);
}

submission_v1_send(200, [
    'items' => $items,
    'server_time' => submission_v1_server_time(),
]);
