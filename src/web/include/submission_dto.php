<?php
/**
 * W1 / B4 · /api/v1 判题状态 DTO 与权限判定（纯函数层）
 *
 * 约束来源：docs/w0-baseline/05-api-v1-openapi.yaml、02-permission-matrix.md、
 *           09-decision-record.md D1/D5、分批计划 §5 B4。
 *
 *  - 本文件不连接数据库、不引入 include/cache_start.php、不产生任何输出，
 *    可被端点与独立单测安全 require_once（单测不依赖 MySQL）。
 *  - DTO 只暴露 SubmissionDTO 声明字段，不返回 solution 整行（收口 P2 / P8）。
 *  - 所有 *_visible 由服务端判定，前端不得自行推断（P1 / P4）。
 *  - 结果编号 0–17 语义不变；is_terminal 为单一权威判定，取代旧三套阈值（P3）。
 *  - 统一错误结构 {code, message, request_id, fields}，响应体不含堆栈/SQL/源码/token。
 */

/** 结果码 → 稳定枚举文案 / 语义 tone / 等价图标。不读取语言包，避免 4/1 彩蛋与语言差异。 */
function submission_v1_verdict_map(): array
{
    static $map = null;
    if ($map !== null) {
        return $map;
    }
    $map = [
        0  => ['text' => '等待中 / Pending',            'tone' => 'neutral', 'icon' => '◌'],
        1  => ['text' => '等待重判 / Pending Rejudge',  'tone' => 'neutral', 'icon' => '◌'],
        2  => ['text' => '编译中 / Compiling',          'tone' => 'info',    'icon' => '⟳'],
        3  => ['text' => '判题中 / Running & Judging',  'tone' => 'info',    'icon' => '⟳'],
        4  => ['text' => '正确 / Accepted',             'tone' => 'success', 'icon' => '✓'],
        5  => ['text' => '格式错误 / Presentation Error', 'tone' => 'danger', 'icon' => '✗'],
        6  => ['text' => '答案错误 / Wrong Answer',     'tone' => 'danger',  'icon' => '✗'],
        7  => ['text' => '时间超限 / Time Limit Exceed', 'tone' => 'warning', 'icon' => '⏱'],
        8  => ['text' => '内存超限 / Memory Limit Exceed', 'tone' => 'warning', 'icon' => '⏱'],
        9  => ['text' => '输出超限 / Output Limit Exceed', 'tone' => 'warning', 'icon' => '⏱'],
        10 => ['text' => '运行错误 / Runtime Error',    'tone' => 'warning', 'icon' => '⚠'],
        11 => ['text' => '编译错误 / Compile Error',    'tone' => 'warning', 'icon' => '⚠'],
        12 => ['text' => '编译成功 / Compile OK',      'tone' => 'neutral', 'icon' => '·'],
        13 => ['text' => '测试运行 / Test Run',        'tone' => 'neutral', 'icon' => '·'],
        14 => ['text' => '等待中 / Pending',           'tone' => 'neutral', 'icon' => '◌'],
        15 => ['text' => '提交中 / Submitting',        'tone' => 'neutral', 'icon' => '◌'],
        16 => ['text' => '等待中 / Remote Pending',    'tone' => 'neutral', 'icon' => '◌'],
        17 => ['text' => '判题中 / Remote Judging',    'tone' => 'info',    'icon' => '⟳'],
    ];
    return $map;
}

/**
 * 单一权威终态判定：4–13 为终态，0–3 与 14–17 为非终态。
 * 取代 theme/js/auto_refresh.js 的 `result<4||result>14`、submitpage.php 的
 * `ra[0]<4||ra[0]>15`、pages/submission/status.php 的 `result<4`/`result>15`。
 * 依据 02-permission-matrix.md §2「是否终态」列（12/13 标为「是（中间态）」）。
 */
function submission_v1_is_terminal(int $result): bool
{
    return $result >= 4 && $result <= 13;
}

/** 返回 {text, tone, icon}；越界结果一律按 Pending 处理，不抛异常。 */
function submission_v1_verdict(int $result): array
{
    $map = submission_v1_verdict_map();
    return $map[$result] ?? $map[0];
}

/**
 * 构造判定上下文。会话键一律以 $OJ_NAME 为前缀（D8：dev 为 MYOJ-DEV，不可硬编码丢失）。
 * $overrides 供单测注入角色与配置，生产调用不传或只传运行时已查好的锁定信息。
 */
function submission_v1_context(array $overrides = []): array
{
    global $OJ_NAME, $OJ_PUBLIC_STATUS, $OJ_SHOW_DIFF, $OJ_NOIP_KEYWORD, $OJ_NEED_LOGIN;
    $ojName = (string) ($overrides['oj_name'] ?? ($OJ_NAME ?? ''));
    $ctx = [
        'oj_name' => $ojName,
        'user_id' => (string) ($_SESSION[$ojName . '_user_id'] ?? ''),
        'is_admin' => isset($_SESSION[$ojName . '_administrator']),
        'is_source_browser' => isset($_SESSION[$ojName . '_source_browser']),
        'public_status' => (bool) ($OJ_PUBLIC_STATUS ?? true),
        'show_diff' => (bool) ($OJ_SHOW_DIFF ?? true),
        'noip_keyword' => (string) ($OJ_NOIP_KEYWORD ?? 'noip'),
        'need_login' => (bool) ($OJ_NEED_LOGIN ?? false),
    ];
    return array_merge($ctx, $overrides);
}

/**
 * 读取某场比赛的锁定状态，按 cid 缓存，避免批量端点对每个 id 重复查库。
 * 仅端点（已 require my_func.inc.php）会走到这里；单测通过 $row['_locks'] 注入。
 */
function submission_v1_contest_locks(int $cid): array
{
    static $cache = [];
    $defaults = ['noip' => false, 'source' => false, 'others' => false, 'diff' => false, 'detail' => false];
    if ($cid <= 0 || !function_exists('contest_locked')) {
        return $defaults;
    }
    if (isset($cache[$cid])) {
        return $cache[$cid];
    }
    $cache[$cid] = [
        'noip' => (bool) contest_locked($cid, 16),
        'source' => (bool) contest_locked($cid, 1),
        'others' => (bool) contest_locked($cid, 8),
        'diff' => (bool) contest_locked($cid, 32),
        // 位 256 文案与实现不一致（P4）：实现上按「比赛期间禁止查看 CE/RE 详情」处理。
        'detail' => (bool) contest_locked($cid, 256),
    ];
    return $cache[$cid];
}

/** 取该行对应的锁定集合；优先用端点注入的 _locks（单测友好），否则查库。 */
function submission_v1_locks_for_row(array $row): array
{
    $defaults = ['noip' => false, 'source' => false, 'others' => false, 'diff' => false, 'detail' => false];
    if (isset($row['_locks']) && is_array($row['_locks'])) {
        return array_merge($defaults, $row['_locks']);
    }
    return submission_v1_contest_locks((int) ($row['contest_id'] ?? 0));
}

/**
 * 该条状态是否对当前角色可见。不可见时端点统一返回 404（不泄露资源存在性）。
 * 复用 $OJ_PUBLIC_STATUS、提交所有者、source_browser、administrator、NOIP 与登录门槛。
 */
function submission_v1_can_view(array $row, array $ctx): bool
{
    if (!empty($ctx['is_admin']) || !empty($ctx['is_source_browser'])) {
        return true;
    }
    $owner = (string) ($row['user_id'] ?? '');
    $viewer = (string) ($ctx['user_id'] ?? '');
    if ($owner !== '' && $owner === $viewer) {
        return true;
    }
    $locks = submission_v1_locks_for_row($row);
    if (!empty($locks['noip'])) {
        return false;
    }
    if (!empty($locks['others'])) {
        return false;
    }
    if (!empty($ctx['need_login']) && $viewer === '') {
        return false;
    }
    return !empty($ctx['public_status']);
}

/**
 * 可见性字段，全部由服务端判定。DTO 不返回 judger / ip / source 原值，只给布尔标记。
 */
function submission_v1_visibility(array $row, array $ctx): array
{
    $locks = submission_v1_locks_for_row($row);
    $privileged = !empty($ctx['is_admin']) || !empty($ctx['is_source_browser']);
    $owner = (string) ($row['user_id'] ?? '');
    $viewer = (string) ($ctx['user_id'] ?? '');
    $isOwner = $owner !== '' && $owner === $viewer;
    $result = (int) ($row['result'] ?? 0);

    $blockedByContest = !empty($locks['noip']) || !empty($locks['source']);
    $base = ($privileged || $isOwner) && !$blockedByContest;

    if (!empty($locks['noip'])) {
        $reason = '比赛期间结果不可见（NOIP）';
    } elseif (!empty($locks['source'])) {
        $reason = '比赛期间禁止查阅提交';
    } elseif (!($privileged || $isOwner)) {
        $reason = '仅提交者本人或授权角色可见';
    } elseif (!empty($ctx['need_login']) && $viewer === '') {
        $reason = '请先登录';
    } else {
        $reason = null;
    }

    $detailBlocked = !empty($locks['detail']);
    $diffAllowed = !empty($ctx['show_diff']) && empty($locks['diff']) && !$detailBlocked;

    return [
        'source_visible' => $base,
        'ce_visible' => $base && $result === 11 && !$detailBlocked,
        're_visible' => $base && $result === 10 && $diffAllowed,
        'diff_visible' => $base && $result === 6 && $diffAllowed,
        'judger_visible' => $privileged,
        'reason' => $base ? null : $reason,
    ];
}

/**
 * 构造 SubmissionDTO：严格白名单，不返回 solution 整行。
 * $row 为 solution 表一行（端点查询得到），$ctx 为 submission_v1_context() 结果。
 */
function submission_v1_dto(array $row, array $ctx): array
{
    $result = (int) ($row['result'] ?? 0);
    $verdict = submission_v1_verdict($result);
    $cid = (int) ($row['contest_id'] ?? 0);
    $inDate = (string) ($row['in_date'] ?? '');
    $ts = $inDate !== '' ? strtotime($inDate) : false;
    $submitTime = $ts !== false ? date('c', $ts) : null;

    $contestContext = null;
    if ($cid > 0) {
        $contestContext = [
            'cid' => $cid,
            'problem_id' => isset($row['problem_id']) ? (int) $row['problem_id'] : null,
            'num' => isset($row['num']) ? (int) $row['num'] : null,
        ];
    }

    return [
        'solution_id' => (int) ($row['solution_id'] ?? 0),
        'result' => $result,
        'verdict_text' => $verdict['text'],
        'verdict_tone' => $verdict['tone'],
        'is_terminal' => submission_v1_is_terminal($result),
        'time_ms' => isset($row['time']) ? (int) $row['time'] : null,
        'memory_kb' => isset($row['memory']) ? (int) $row['memory'] : null,
        // AC 时服务端强制 1，避免 pass_rate 浮点造成「AC 不是 100」疑问（与旧 status-ajax 一致）。
        'score' => $result === 4 ? 1.0 : (float) ($row['pass_rate'] ?? 0),
        'language' => (int) ($row['language'] ?? 0),
        'submit_time' => $submitTime,
        'contest_context' => $contestContext,
        'visibility' => submission_v1_visibility($row, $ctx),
    ];
}

/** 关联 ID：优先取请求头，否则用请求时间，绝不含源码/token/密码。 */
function submission_v1_request_id(): string
{
    $seed = (string) ($_SERVER['HTTP_X_REQUEST_ID'] ?? $_SERVER['REQUEST_TIME_FLOAT'] ?? '');
    return 'req_' . substr(md5($seed . '|' . microtime(true)), 0, 20);
}

/** 统一 JSON 响应。所有 /api/v1 端点必须经此函数输出，保证 D5 缓存隔离与错误结构一致。 */
function submission_v1_send(int $status, array $payload): void
{
    if (!headers_sent()) {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: private, no-store, max-age=0');
        header('Pragma: no-cache');
        header('X-Content-Type-Options: nosniff');
    }
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** 统一错误结构；$fields 为空时不输出该键。 */
function submission_v1_error(int $status, string $code, string $message, array $fields = []): void
{
    $payload = [
        'code' => $code,
        'message' => $message,
        'request_id' => submission_v1_request_id(),
    ];
    if ($fields !== []) {
        $payload['fields'] = $fields;
    }
    submission_v1_send($status, $payload);
}

/**
 * 校验并归一化批量 id 列表。返回 ['ids' => int[], 'error' => ?string]。
 * 上限 200（契约 BatchStatusRequest.maxItems），去重，越界或类型错误给稳定错误文案。
 */
function submission_v1_normalize_ids($raw): array
{
    if (!is_array($raw)) {
        return ['ids' => [], 'error' => 'solution_ids 必须是数组'];
    }
    $ids = [];
    foreach ($raw as $value) {
        if (is_int($value)) {
            $n = $value;
        } elseif (is_string($value) && preg_match('/^[1-9][0-9]*$/', $value)) {
            $n = (int) $value;
        } else {
            return ['ids' => [], 'error' => 'solution_ids 只能包含正整数'];
        }
        if ($n <= 0) {
            return ['ids' => [], 'error' => 'solution_ids 只能包含正整数'];
        }
        $ids[$n] = $n;
    }
    $ids = array_values($ids);
    if (count($ids) > 200) {
        return ['ids' => [], 'error' => 'solution_ids 最多 200 项'];
    }
    return ['ids' => $ids, 'error' => null];
}

/**
 * 宽松滑动窗口限流（默认 120 次 / 60 秒），超阈值由端点返回 429。
 * 纯函数，便于单测；端点把 bucket 存在 $_SESSION 中。
 */
function submission_v1_rate_check(array &$bucket, int $now, int $limit = 120, int $window = 60): bool
{
    if (!isset($bucket['window_start']) || $now - (int) $bucket['window_start'] >= $window) {
        $bucket = ['window_start' => $now, 'count' => 0];
    }
    $bucket['count'] = (int) ($bucket['count'] ?? 0) + 1;
    return $bucket['count'] <= $limit;
}

/** ISO 8601 服务器时间，供前端重新可见时校准一次。 */
function submission_v1_server_time(): string
{
    return date('c');
}
