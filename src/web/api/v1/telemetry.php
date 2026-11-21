<?php
/**
 * W1 / G2 · 前端遥测接收端点（规格见 docs/w0-baseline/13-monitoring-dashboard.md）。
 *
 * D5：不引入 include/cache_start.php；响应 private, no-store；只接受 POST JSON。
 * 安全：同源 Origin 校验、事件/字段白名单、体积上限、字符串脱敏截断；
 *      不记录源码、token、密码、cookie、POST body 原文、表单内容；
 *      客户端 IP 只取 REMOTE_ADDR（不采信 X-Forwarded-For，与 P7 评审一致）。
 * 本端点只追加写 JSONL 日志，不改数据库、不参与授权判断、不返回用户数据。
 */
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store, max-age=0');
header('X-Content-Type-Options: nosniff');

function telemetry_respond(int $status, array $payload): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    telemetry_respond(405, ['ok' => false, 'error' => 'method_not_allowed']);
}

/* 同源校验：存在 Origin 时必须与 Host 一致，避免第三方站点灌入日志。 */
$origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
$host = (string) ($_SERVER['HTTP_HOST'] ?? '');
if ($origin !== '' && $host !== '') {
    $originHost = parse_url($origin, PHP_URL_HOST);
    $selfHost = parse_url('//' . $host, PHP_URL_HOST);
    if (!is_string($originHost) || !is_string($selfHost) || $originHost !== $selfHost) {
        telemetry_respond(403, ['ok' => false, 'error' => 'cross_origin_forbidden']);
    }
}

/* 体积上限：单次请求最多 16 KiB，避免日志被撑爆。 */
$raw = file_get_contents('php://input', false, null, 0, 16384);
if (!is_string($raw) || $raw === '') {
    telemetry_respond(400, ['ok' => false, 'error' => 'empty_body']);
}
$decoded = json_decode($raw, true);
if (!is_array($decoded) || !isset($decoded['events']) || !is_array($decoded['events'])) {
    telemetry_respond(400, ['ok' => false, 'error' => 'invalid_json']);
}

$EVENTS = [
    'page_view',
    'web_vital',
    'js_error',
    'resource_error',
    'unhandled_rejection',
    'mount_error',
    'api_result',
    'rollback',
];
$FIELDS = [
    'ts',
    'event',
    'page',
    'version',
    'request_id',
    'name',
    'value',
    'rating',
    'id',
    'message',
    'source',
    'resource',
    'path',
    'status',
    'duration_ms',
    'from_version',
    'reason',
];

/** 字符串清洗：去控制字符、剥离凭据样式片段、截断。 */
function telemetry_clean_string(string $value, int $limit = 200): string
{
    $value = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $value) ?? '';
    // 从第一个敏感字段名起吞掉后续内容，避免 "authorization: Bearer xxx" 只脱敏 Bearer
    $value = preg_replace(
        '/\b(?:token|password|passwd|secret|key|csrf|auth|session|authorization)\b.*/i',
        '[redacted]',
        $value,
    ) ?? $value;
    $value = preg_replace('/\s+/', ' ', $value) ?? $value;
    return mb_substr(trim($value), 0, $limit);
}

$requestId = (string) ($_SERVER['HTTP_X_REQUEST_ID'] ?? '');
if ($requestId === '' && isset($decoded['events'][0]['request_id'])) {
    $requestId = (string) $decoded['events'][0]['request_id'];
}
if ($requestId === '') {
    $requestId = bin2hex(random_bytes(8));
}
$requestId = substr(preg_replace('/[^A-Za-z0-9._-]/', '', $requestId) ?? '', 0, 64);
if ($requestId === '') {
    $requestId = bin2hex(random_bytes(8));
}
header('X-Request-Id: ' . $requestId);

$ua = telemetry_clean_string((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 120);
$remoteAddr = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
$ipHash = substr(hash('sha256', $remoteAddr), 0, 16);
$serverTs = gmdate('c');

$records = [];
foreach ($decoded['events'] as $event) {
    if (!is_array($event)) {
        continue;
    }
    $name = (string) ($event['event'] ?? '');
    if (!in_array($name, $EVENTS, true)) {
        continue;
    }
    if (count($records) >= 50) {
        break; // 单次最多 50 条
    }
    $record = [
        'ts' => telemetry_clean_string((string) ($event['ts'] ?? $serverTs), 40),
        'event' => $name,
        'page' => telemetry_clean_string((string) ($event['page'] ?? ''), 40),
        'version' => telemetry_clean_string((string) ($event['version'] ?? ''), 20),
        'request_id' => $requestId,
        'ua' => $ua,
        'ip_hash' => $ipHash,
    ];
    foreach ($FIELDS as $field) {
        if (in_array($field, ['ts', 'event', 'page', 'version', 'request_id'], true)) {
            continue;
        }
        if (!array_key_exists($field, $event)) {
            continue;
        }
        $value = $event[$field];
        if (is_string($value)) {
            $record[$field] = telemetry_clean_string($value);
        } elseif (is_int($value) || is_float($value)) {
            $record[$field] = $value;
        } elseif (is_bool($value)) {
            $record[$field] = $value;
        }
    }
    $records[] = $record;
}

if ($records === []) {
    telemetry_respond(200, ['ok' => true, 'accepted' => 0, 'request_id' => $requestId]);
}

$dir = __DIR__ . '/../../var/telemetry';
if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
    telemetry_respond(503, ['ok' => false, 'error' => 'storage_unavailable']);
}
$file = $dir . '/' . gmdate('Y-m-d') . '.jsonl';
$lines = '';
foreach ($records as $record) {
    $lines .= json_encode($record, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
}
if (@file_put_contents($file, $lines, FILE_APPEND | LOCK_EX) === false) {
    telemetry_respond(503, ['ok' => false, 'error' => 'write_failed']);
}

telemetry_respond(200, [
    'ok' => true,
    'accepted' => count($records),
    'request_id' => $requestId,
]);
