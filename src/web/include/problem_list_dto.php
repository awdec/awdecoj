<?php
/**
 * W2 / B5 · 题目列表 DTO 构建层（纯函数 + 查库 build）
 *
 * 约束来源：05-api-v1-openapi.yaml（ProblemListItem / ProblemListDTO / PageMeta）、
 *           分批计划 §5 B5、09 决策记录 D1/D5、02 权限矩阵。
 *
 * 设计要点：
 *  - 纯函数层不 require 任何运行时文件、不连库、不产生输出，可被 verify-b5.php 独立单测。
 *  - 严格复刻 pages/problem/problemset.php:67-180 的筛选优先级、SQL 片段、权限追加、
 *    标签拆分、AC/尝试状态与分页语义；旧页面入口零改动。
 *  - DTO 只返回纯文本字段（title / source / tags），由模板或前端转义，
 *    **不返回** $view_problemset 中已拼好的 HTML 行。
 *  - build 只供 /api/v1/problems.php 使用；GET 端点不引入 cache_start.php（D5），
 *    也不产生 users.volume 写副作用（旧页面的「记忆页码」仍由旧入口负责）。
 */

/** 会话与配置上下文；$overrides 供单测注入，生产不传。 */
function problem_v1_context(array $overrides = []): array
{
    global $OJ_NAME, $OJ_FREE_PRACTICE;
    $session = (isset($_SESSION) && is_array($_SESSION)) ? $_SESSION : [];
    $ojName = (string) ($OJ_NAME ?? '');
    $ctx = [
        'oj_name' => $ojName,
        'user_id' => (string) ($session[$ojName . '_user_id'] ?? ''),
        'is_admin' => isset($session[$ojName . '_administrator']),
        'free_practice' => (bool) ($OJ_FREE_PRACTICE ?? false),
        'now' => date('Y-m-d H:i', time()),
    ];
    return array_merge($ctx, $overrides);
}

/**
 * 复刻 problemset.php:73-101 的筛选优先级（互斥 if/else if）。
 * 返回 filter_sql / params / mode / postfix / value；search 不 trim，其余 trim。
 */
function problem_v1_filters(array $get): array
{
    $all = [
        'mode' => 'all',
        'filter_sql' => ' problem_id > 0',
        'params' => [],
        'postfix' => '',
        'value' => '',
    ];
    if (isset($get['search']) && trim((string) $get['search']) !== '') {
        $v = (string) $get['search'];
        return [
            'mode' => 'search',
            'filter_sql' => ' ( title like ? or source like ?)',
            'params' => ['%' . $v . '%', '%' . $v . '%'],
            'postfix' => '&search=' . urlencode($v),
            'value' => $v,
        ];
    }
    $keys = ['title', 'algorithm', 'source', 'resource'];
    foreach ($keys as $key) {
        if (isset($get[$key]) && trim((string) $get[$key]) !== '') {
            $v = trim((string) $get[$key]);
            $column = $key === 'title' ? 'title' : 'source';
            return [
                'mode' => $key,
                'filter_sql' => ' ' . $column . ' like ? ',
                'params' => ['%' . $v . '%'],
                'postfix' => '&' . $key . '=' . urlencode($v),
                'value' => $v,
            ];
        }
    }
    return $all;
}

/**
 * 复刻 problemset.php:127-140 的权限追加（三分支）。
 * $now 直接拼进 SQL，与旧入口同语义；$now 由服务端生成，不含用户输入。
 */
function problem_v1_permission_clause(array $ctx): string
{
    if (!empty($ctx['is_admin'])) {
        return '';
    }
    if (!empty($ctx['free_practice'])) {
        return " and defunct='N' ";
    }
    $now = (string) ($ctx['now'] ?? date('Y-m-d H:i', time()));
    return " and `defunct`='N' AND `problem_id` NOT IN (
					SELECT  `problem_id`
						FROM contest c
						INNER JOIN  `contest_problem` cp ON c.`contest_id` = cp.`contest_id` "
        . " AND (c.`defunct` = 'N' AND '$now'<c.`end_time`)"
        . ") ";
}

/** 复刻 include/curl.php:get_domain() 的纯函数版本（不依赖 mbstring / curl 扩展）。 */
function problem_v1_domain(string $url): ?string
{
    $pieces = parse_url($url);
    if (!is_array($pieces)) {
        return null;
    }
    $domain = isset($pieces['host']) ? (string) $pieces['host'] : (string) ($pieces['path'] ?? '');
    if (preg_match('/(?P<domain>[a-z0-9][a-z0-9\-]{1,63}\.[a-z\.]{2,6})$/i', $domain, $regs)) {
        return $regs['domain'];
    }
    return null;
}

/**
 * 复刻 problemset.php:204-223 的标签拆分。
 * 空格分隔、trim、跳过 "" / "&nbsp"；^http 前缀取域名，失败回退原串。
 */
function problem_v1_tags($source): array
{
    $raw = (is_string($source) || is_numeric($source)) ? (string) $source : '';
    $tags = [];
    foreach (explode(' ', $raw) as $cat) {
        $rawCat = trim($cat);
        if ($rawCat === '' || $rawCat === '&nbsp') {
            continue;
        }
        $display = $rawCat;
        if (strncmp($display, 'http', 4) === 0) {
            $domain = problem_v1_domain($display);
            $display = ($domain !== null && trim($domain) !== '') ? trim($domain) : $rawCat;
        }
        $display = trim($display);
        if ($display !== '') {
            $tags[] = $display;
        }
    }
    return $tags;
}

/** 通过率 0–1；submit=0 时为 0，避免除零。 */
function problem_v1_pass_rate($accepted, $submit): float
{
    $a = (int) $accepted;
    $s = (int) $submit;
    return $s > 0 ? $a / $s : 0.0;
}

/** 用户状态：accepted / attempted / none（旧 $sub_arr / $acc_arr 语义）。 */
function problem_v1_user_status($problemId, array $subArr, array $accArr): string
{
    $pid = (int) $problemId;
    if (isset($accArr[$pid]) || isset($accArr[(string) $pid])) {
        return 'accepted';
    }
    if (isset($subArr[$pid]) || isset($subArr[(string) $pid])) {
        return 'attempted';
    }
    return 'none';
}

/** 单行 → ProblemListItem（严格白名单，纯文本，不含拼好的 HTML）。 */
function problem_v1_item(array $row, array $subArr = [], array $accArr = []): array
{
    $pid = (int) ($row['problem_id'] ?? 0);
    $accepted = (int) ($row['accepted'] ?? 0);
    $submit = (int) ($row['submit'] ?? 0);
    $source = (string) ($row['source'] ?? '');
    return [
        'problem_id' => $pid,
        'title' => (string) ($row['title'] ?? ''),
        'source' => $source !== '' ? $source : null,
        'tags' => problem_v1_tags($source),
        'submit' => $submit,
        'accepted' => $accepted,
        'pass_rate' => problem_v1_pass_rate($accepted, $submit),
        'user_status' => problem_v1_user_status($pid, $subArr, $accArr),
        // 旧逻辑是「过滤掉」被比赛隐藏的题，而非标记后仍返回；故 items 中每条恒 false。
        'hidden_in_contest' => false,
    ];
}

/** PageMeta：page 下限钳制为 1，total_unknown 恒 false（服务端给出精确总数）。 */
function problem_v1_page_meta($page, $pageSize, $total): array
{
    return [
        'page' => max(1, (int) $page),
        'page_size' => max(1, (int) $pageSize),
        'total' => max(0, (int) $total),
        'total_unknown' => false,
    ];
}

/** ProblemListDTO 组装（字段严格按契约）。 */
function problem_v1_list_dto(array $items, array $pageMeta, ?array $contestContext = null): array
{
    return [
        'items' => array_values($items),
        'page' => $pageMeta,
        'contest_context' => $contestContext,
    ];
}

/**
 * 查库构建 ProblemListDTO（供 api/v1/problems.php 使用）。
 * 复刻页面入口的 SQL 分发：搜索分支走 pdo_query、默认分支走 mysql_query_cache；
 * 端点不写 users.volume，page 只做下限钳制（契约 PageMeta.minimum=1）。
 */
function problem_v1_build_list(?array $get = null): array
{
    $get = $get ?? $_GET;
    $ctx = problem_v1_context();
    $filters = problem_v1_filters($get);
    $permission = problem_v1_permission_clause($ctx);
    $filterSql = $filters['filter_sql'] . $permission;
    $page = max(1, (int) ($get['page'] ?? 1));
    $pageSize = 50;
    $limitSql = ' LIMIT ' . (($page - 1) * $pageSize) . ',' . $pageSize;
    $orderBy = ' order by problem_id ';

    $sql = 'select `problem_id`,`title`,`source`,`submit`,`accepted`,defunct FROM problem A WHERE '
        . $filterSql . $orderBy . $limitSql . ' ';
    $countSql = 'select count(1) from problem where  ' . $filterSql;

    if (!function_exists('pdo_query')) {
        throw new RuntimeException('pdo_query 不可用：端点需先 require db_info.inc.php');
    }
    pdo_query('SET sort_buffer_size = 1024*1024');

    $useCache = $filters['mode'] === 'all' && function_exists('mysql_query_cache');
    $query = $useCache ? 'mysql_query_cache' : 'pdo_query';
    $args = array_merge([$countSql], $filters['params']);
    $totalRows = call_user_func_array($query, $args);
    $total = is_array($totalRows) && isset($totalRows[0][0]) ? (int) $totalRows[0][0] : 0;
    $args = array_merge([$sql], $filters['params']);
    $rows = call_user_func_array($query, $args);
    $rows = is_array($rows) ? $rows : [];

    // AC / 尝试状态：复刻 problemset.php:109-118，游客不查库。
    $subArr = [];
    $accArr = [];
    if ($ctx['user_id'] !== '') {
        $statusRows = pdo_query(
            'select problem_id, MIN(result) AS result FROM solution WHERE user_id=? and result>=4 GROUP BY problem_id ',
            $ctx['user_id']
        );
        if (is_array($statusRows)) {
            foreach ($statusRows as $statusRow) {
                $sid = (int) ($statusRow['problem_id'] ?? 0);
                $subArr[$sid] = true;
                if ((int) ($statusRow['result'] ?? 0) === 4) {
                    $accArr[$sid] = true;
                }
            }
        }
    }

    $items = [];
    foreach ($rows as $row) {
        if (is_array($row)) {
            $items[] = problem_v1_item($row, $subArr, $accArr);
        }
    }
    return problem_v1_list_dto($items, problem_v1_page_meta($page, $pageSize, $total));
}
