<?php
/**
 * GET /api/v1/problem.php?id=<problem_id>（D1 物理映射：资源 ID 走 query，不用路径参数）
 *
 * W2 / B6 题目详情 DTO 端点。练习模式与比赛模式权限 / 隐藏规则由 problem_v1_build_problem()
 * 在服务端判定（含子网、privilege c{cid}、个人限时赛只读到期校验）；题面字段显式标注
 * format 与 sanitized，禁止前端直接 v-html。
 * 说明：POST 比赛密码表单提交与首次进入个人限时赛的 loginlog 打卡仍由页面入口 contest-check.php 承担。
 *
 * 不引入 include/cache_start.php（D5）；统一 JSON 响应与错误结构经 submission_v1_send/error。
 * PDF 题面仍由旧页面入口（带 statement_pdf=1）输出，保留服务端权限校验与内联输出行为。
 */
ini_set('display_errors', 'Off');

$webRoot = dirname(__DIR__, 2);
require_once $webRoot . '/include/db_info.inc.php';
require_once $webRoot . '/include/memcache.php';
require_once $webRoot . '/include/setlang.php';
require_once $webRoot . '/include/const.inc.php';
require_once $webRoot . '/include/curl.php';
require_once $webRoot . '/include/bbcode.php';
require_once $webRoot . '/include/my_func.inc.php';
require_once $webRoot . '/include/submission_dto.php';
require_once $webRoot . '/include/problem_dto.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    submission_v1_error(400, 'INVALID_PARAMETER', '仅支持 GET 请求');
}

try {
    $result = problem_v1_build_problem();
} catch (Throwable $e) {
    // 响应体不含堆栈 / SQL / 源码 / 凭据。
    submission_v1_error(500, 'INTERNAL_ERROR', '服务暂时不可用');
}

if (empty($result['ok'])) {
    submission_v1_error(
        (int) ($result['status'] ?? 500),
        (string) ($result['code'] ?? 'INTERNAL_ERROR'),
        (string) ($result['message'] ?? '服务暂时不可用')
    );
}

submission_v1_send(200, (array) $result['dto']);
