<?php
/**
 * W1 / B4 · 状态 DTO 契约与权限矩阵单测（独立进程，不连接数据库）
 *
 * 用法：/usr/bin/php docs/w0-baseline/scripts/verify-b4.php
 *
 * V5 造数受阻（见 12-w1-precondition-review.md），因此本测试用 fixture 直接驱动
 * src/web/include/submission_dto.php 的纯函数层，覆盖 DTO 字段白名单、结果枚举、
 * 终态口径、权限矩阵、可见性字段、批量参数与限流；另做旧端点与 D5 缓存隔离的静态核对。
 * 不修改任何运行时代码，不输出源码 / token / 密码。
 */

ini_set('display_errors', 'Off');
error_reporting(E_ALL & ~E_DEPRECATED);

$repoRoot = dirname(__DIR__, 3);
require_once $repoRoot . '/src/web/include/submission_dto.php';

$pass = 0;
$fail = 0;

function check(bool $condition, string $label): void
{
    global $pass, $fail;
    if ($condition) {
        $pass++;
        echo "PASS  " . $label . "\n";
    } else {
        $fail++;
        echo "FAIL  " . $label . "\n";
    }
}

function section(string $title): void
{
    echo "\n--- " . $title . " ---\n";
}

/** 构造一行 solution fixture，可由 $overrides 覆盖。 */
function fixtureRow(array $overrides = []): array
{
    return array_merge([
        'solution_id' => 1001,
        'problem_id' => 1000,
        'contest_id' => 0,
        'user_id' => 'alice',
        'nick' => 'Alice',
        'result' => 4,
        'time' => 12,
        'memory' => 1024,
        'pass_rate' => 0.875,
        'language' => 1,
        'in_date' => '2026-11-21 08:00:00',
        'judger' => 'judge01',
        'ip' => '10.0.0.1',
        'source' => 'int main(){}',
    ], $overrides);
}

/** 构造判定上下文（单测注入，不依赖 $_SESSION / db_info.inc.php）。 */
function fixtureCtx(array $overrides = []): array
{
    return array_merge([
        'oj_name' => 'MYOJ-DEV',
        'user_id' => '',
        'is_admin' => false,
        'is_source_browser' => false,
        'public_status' => true,
        'show_diff' => true,
        'noip_keyword' => 'noip',
        'need_login' => false,
    ], $overrides);
}

$GLOBALS['OJ_NAME'] = 'MYOJ-DEV';
$GLOBALS['OJ_PUBLIC_STATUS'] = true;
$GLOBALS['OJ_SHOW_DIFF'] = true;
$GLOBALS['OJ_NOIP_KEYWORD'] = 'noip';
$GLOBALS['OJ_NEED_LOGIN'] = false;
$_SESSION = [];

section('1. 结果枚举与终态口径');

$map = submission_v1_verdict_map();
check(count($map) === 18, 'verdict map 覆盖 0–17 共 18 项');
check(array_keys($map) === range(0, 17), 'verdict map 索引连续无缺号');
$tones = ['neutral', 'info', 'success', 'warning', 'danger'];
$mapOk = true;
foreach ($map as $result => $entry) {
    if (!in_array($entry['tone'], $tones, true) || $entry['text'] === '' || $entry['icon'] === '') {
        $mapOk = false;
    }
}
check($mapOk, '每项都有稳定文案 / 语义 tone / 等价图标（颜色只作辅助）');
check(submission_v1_verdict(4)['tone'] === 'success', 'AC → success');
check(submission_v1_verdict(6)['tone'] === 'danger', 'WA → danger');
check(submission_v1_verdict(11)['tone'] === 'warning', 'CE → warning');
check(submission_v1_verdict(999)['text'] === $map[0]['text'], '越界结果按 Pending 降级，不抛异常');

$terminalExpected = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
$terminalOk = true;
for ($result = 0; $result <= 17; $result++) {
    if (submission_v1_is_terminal($result) !== in_array($result, $terminalExpected, true)) {
        $terminalOk = false;
    }
}
check($terminalOk, 'is_terminal 在 0–17 全区间与 02 §2 一致（取代三套旧阈值）');

section('2. DTO 字段白名单（收口 P2 / P8）');

$expectedKeys = [
    'solution_id', 'result', 'verdict_text', 'verdict_tone', 'is_terminal',
    'time_ms', 'memory_kb', 'score', 'language', 'submit_time',
    'contest_context', 'visibility',
];
$dto = submission_v1_dto(fixtureRow(), fixtureCtx());
$dtoKeys = array_keys($dto);
sort($dtoKeys);
$sortedExpected = $expectedKeys;
sort($sortedExpected);
check($dtoKeys === $sortedExpected, 'SubmissionDTO 恰好暴露 12 个声明字段');
foreach (['judger', 'ip', 'source', 'nick', 'user_id', 'in_date', 'pass_rate'] as $forbidden) {
    check(!array_key_exists($forbidden, $dto), 'DTO 不含 solution 整行字段：' . $forbidden);
}
check($dto['score'] === 1.0, 'AC 时 score 服务端强制 1');
check($dto['time_ms'] === 12 && $dto['memory_kb'] === 1024, 'time_ms / memory_kb 为数值且无单位后缀');
check($dto['submit_time'] !== null && strtotime($dto['submit_time']) !== false, 'submit_time 为可解析 date-time');
check($dto['contest_context'] === null, '非比赛提交 contest_context 为 null');

$contestDto = submission_v1_dto(fixtureRow(['contest_id' => 1000, 'num' => 2]), fixtureCtx());
check($contestDto['contest_context']['cid'] === 1000, '比赛提交返回 contest_context.cid');
check($contestDto['contest_context']['num'] === 2, '比赛提交返回 contest_context.num');

$visKeys = ['source_visible', 'ce_visible', 're_visible', 'diff_visible', 'judger_visible', 'reason'];
sort($visKeys);
$actualVisKeys = array_keys($dto['visibility']);
sort($actualVisKeys);
check($actualVisKeys === $visKeys, 'visibility 六键齐全');

section('3. 权限矩阵（角色 × 场景，全部服务端判定）');

$row = fixtureRow();
check(submission_v1_can_view($row, fixtureCtx(['user_id' => 'guest'])) === true, '游客 + $OJ_PUBLIC_STATUS=true 可见他人状态');
check(submission_v1_can_view($row, fixtureCtx(['user_id' => 'bob', 'public_status' => false])) === false, '普通用户 + 关闭公开状态不可见他人');
check(submission_v1_can_view($row, fixtureCtx(['user_id' => 'alice', 'public_status' => false])) === true, '提交者本人始终可见');
check(submission_v1_can_view($row, fixtureCtx(['is_source_browser' => true, 'public_status' => false])) === true, 'source_browser 可见');
check(submission_v1_can_view($row, fixtureCtx(['is_admin' => true, 'public_status' => false])) === true, 'administrator 可见');
check(submission_v1_can_view($row, fixtureCtx(['user_id' => '', 'need_login' => true, 'public_status' => false])) === false, '$OJ_NEED_LOGIN 开启时游客被拒');

$noipRow = fixtureRow(['contest_id' => 1000, '_locks' => ['noip' => true]]);
check(submission_v1_can_view($noipRow, fixtureCtx(['user_id' => 'bob'])) === false, 'NOIP 比赛期间普通用户不可见结果');
check(submission_v1_can_view($noipRow, fixtureCtx(['is_admin' => true])) === true, 'NOIP 管理员豁免');
check(submission_v1_can_view($noipRow, fixtureCtx(['is_source_browser' => true])) === true, 'NOIP source_browser 豁免');
$othersRow = fixtureRow(['contest_id' => 1000, '_locks' => ['others' => true]]);
check(submission_v1_can_view($othersRow, fixtureCtx(['user_id' => 'bob'])) === false, '隐藏他人比赛状态（位 8）生效');

section('4. 可见性字段（P4：CE/RE/diff 显式收口）');

$ownerCtx = fixtureCtx(['user_id' => 'alice']);
$publicCtx = fixtureCtx(['user_id' => 'bob']);
check(submission_v1_visibility($row, $ownerCtx)['source_visible'] === true, '本人可见源码');
$otherVis = submission_v1_visibility($row, $publicCtx);
check($otherVis['source_visible'] === false, '他人不可见源码');
check($otherVis['reason'] !== null && $otherVis['reason'] !== '', '不可见时给出原因而非空白');

$ceRow = fixtureRow(['result' => 11]);
check(submission_v1_visibility($ceRow, $ownerCtx)['ce_visible'] === true, 'CE(11) 本人可见编译错误');
$reRow = fixtureRow(['result' => 10]);
check(submission_v1_visibility($reRow, $ownerCtx)['re_visible'] === true, 'RE(10) 本人可见运行错误');
$waRow = fixtureRow(['result' => 6]);
check(submission_v1_visibility($waRow, $ownerCtx)['diff_visible'] === true, 'WA(6) 本人可见对比输出');

$detailRow = fixtureRow(['result' => 11, 'contest_id' => 1000, '_locks' => ['detail' => true]]);
check(submission_v1_visibility($detailRow, $ownerCtx)['ce_visible'] === false, '位 256 锁定期间禁止查看 CE 详情');
$diffRow = fixtureRow(['result' => 6, 'contest_id' => 1000, '_locks' => ['diff' => true]]);
check(submission_v1_visibility($diffRow, $ownerCtx)['diff_visible'] === false, '位 32 锁定期间禁止对比输出');
check(submission_v1_visibility($waRow, fixtureCtx(['user_id' => 'alice', 'show_diff' => false]))['diff_visible'] === false, '$OJ_SHOW_DIFF=false 时关闭 diff');
check(submission_v1_visibility($row, $ownerCtx)['judger_visible'] === false, '普通用户 judger_visible=false');
check(submission_v1_visibility($row, fixtureCtx(['is_admin' => true]))['judger_visible'] === true, 'administrator judger_visible=true');
check(submission_v1_visibility($row, fixtureCtx(['is_source_browser' => true]))['judger_visible'] === true, 'source_browser judger_visible=true');

section('5. 批量参数与限流');

$normalized = submission_v1_normalize_ids([1, 2, 2, '3']);
check($normalized['error'] === null && $normalized['ids'] === [1, 2, 3], '批量 id 去重并接受纯数字字符串');
check(submission_v1_normalize_ids(null)['error'] !== null, '非数组返回稳定错误');
check(submission_v1_normalize_ids([1, 'abc'])['error'] !== null, '非法项返回稳定错误');
check(submission_v1_normalize_ids([0])['error'] !== null, '非正整数返回稳定错误');
check(submission_v1_normalize_ids([])['error'] === null, '空数组合法（返回空 items）');
$tooMany = range(1, 201);
check(submission_v1_normalize_ids($tooMany)['error'] !== null, '超过 200 项返回稳定错误');

$bucket = [];
$allowed = true;
for ($i = 0; $i < 120; $i++) {
    if (!submission_v1_rate_check($bucket, 1000)) {
        $allowed = false;
    }
}
check($allowed, '窗口内 120 次请求全部放行');
check(!submission_v1_rate_check($bucket, 1000), '第 121 次返回 429 限流');
check(submission_v1_rate_check($bucket, 1060), '新窗口重置计数');

$requestId = submission_v1_request_id();
check(strpos($requestId, 'req_') === 0 && strlen($requestId) === 24, 'request_id 格式稳定且不含敏感信息');
check(strtotime(submission_v1_server_time()) !== false, 'server_time 为可解析 date-time');

section('6. 旧端点兼容与 D5 缓存隔离（静态核对）');

$statusAjax = file_get_contents($repoRoot . '/src/web/api/status-ajax.php');
check(strpos($statusAjax, 'echo $row[\'result\'] . ","') !== false, 'status-ajax.php 默认 CSV 文本协议保持不变');
check(strpos($statusAjax, '"json" == $_GET[\'t\']') !== false, 'status-ajax.php ?t=json 分支保持不变');

foreach (['submission.php', 'submission-status-batch.php'] as $endpoint) {
    $code = file_get_contents($repoRoot . '/src/web/api/v1/' . $endpoint);
    // 只核对 require/include 语句；注释里说明「不引入」不应被误判为引入。
    check(preg_match('/(?:require|include)(?:_once)?\s+[^;]*?cache_start\.php/i', $code) !== 1, $endpoint . ' 未引入 cache_start.php（D5）');
    check(strpos($code, 'submission_v1_send(') !== false, $endpoint . ' 统一经 submission_v1_send 输出');
}
$dtoLib = file_get_contents($repoRoot . '/src/web/include/submission_dto.php');
check(strpos($dtoLib, "header('Cache-Control: private, no-store, max-age=0')") !== false, '响应声明 private, no-store');
check(strpos($dtoLib, "header('Content-Type: application/json; charset=utf-8')") !== false, '响应 Content-Type 为 JSON');

echo "\n============================================\n";
echo "B4 契约与权限单测：{$pass} PASS / {$fail} FAIL\n";
echo "============================================\n";
exit($fail === 0 ? 0 : 1);
