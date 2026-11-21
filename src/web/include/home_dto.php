<?php
/**
 * W1 / B3 · 首页与会话 DTO 构建层
 *
 * 约束来源：05-api-v1-openapi.yaml（SessionDTO / HomeDTO / ContestCard）、
 *           08-page-prototypes.md §2、分批计划 §5 B3、09 决策记录 D3/D5/D6。
 *
 *  - 把 theme/index.php 原先直连 SQL 的「本月之星 / 近期比赛 / 轮播图探测」收回服务端 DTO，
 *    新版模板只消费 DTO，不再拼 SQL；旧模板（开关关闭时）保持零改动。
 *  - 不改变现场比赛重定向、NOIP 排除、长期登录刷新、30 秒页面缓存语义（仍在 index.php）。
 *  - 统一 JSON 响应复用 B4 建立的 submission_v1_send() / submission_v1_error()（W1 统一响应层）。
 *  - DTO 只返回纯文本字段，由模板 htmlspecialchars 转义，不返回拼好的 HTML 行。
 */

/**
 * NOIP 排除子句：与 src/web/index.php:16-33 完全一致的语义。
 * 进行中且标题含 $OJ_NOIP_KEYWORD 或 contest_type & 20 的比赛，其提交不计入本月之星。
 */
function home_v1_noip_exclusion(array $noipRows): string
{
    $ids = [];
    foreach ($noipRows as $row) {
        $cid = (int) ($row['contest_id'] ?? 0);
        if ($cid > 0) {
            $ids[$cid] = $cid;
        }
    }
    if ($ids === []) {
        return '';
    }
    return ' and contest_id not in (' . implode(',', array_values($ids)) . ')';
}

/** ISO 8601 转换，空值或非法时间返回 null。 */
function home_v1_datetime($value): ?string
{
    if (!is_string($value) && !is_numeric($value)) {
        return null;
    }
    $ts = strtotime((string) $value);
    return $ts === false ? null : date('c', $ts);
}

/** 比赛状态判定（$now 可注入，便于单测）。 */
function home_v1_contest_state(array $row, ?int $now = null): string
{
    $now = $now ?? time();
    $start = strtotime((string) ($row['start_time'] ?? ''));
    $end = strtotime((string) ($row['end_time'] ?? ''));
    if ($start === false || $end === false) {
        return 'pending';
    }
    if ($now < $start) {
        return 'pending';
    }
    if ($now > $end) {
        return 'ended';
    }
    return 'running';
}

/** contest 表一行 → ContestCard（字段严格按契约，URL 为根绝对路径）。 */
function home_v1_contest_card(array $row, ?int $now = null): array
{
    $cid = (int) ($row['contest_id'] ?? 0);
    return [
        'cid' => $cid,
        'title' => (string) ($row['title'] ?? ''),
        'start_time' => home_v1_datetime($row['start_time'] ?? null),
        'end_time' => home_v1_datetime($row['end_time'] ?? null),
        'state' => home_v1_contest_state($row, $now),
        'private' => (int) ($row['private'] ?? 0) === 1,
        'url' => '/pages/contest/contest.php?cid=' . $cid,
    ];
}

/** 本月之星一行 → {user_id, nick, rank}；兼容 PDO::FETCH_BOTH 的数字/字符串双索引。 */
function home_v1_monthly_star(array $row, int $index): array
{
    return [
        'user_id' => (string) ($row['user_id'] ?? $row[0] ?? ''),
        'nick' => (string) ($row['nick'] ?? $row[1] ?? ''),
        'rank' => $index + 1,
    ];
}

/** 轮播文件名列表 → carousel 项；只接受 slideN.jpg，避免路径穿越。 */
function home_v1_carousel(array $slideFiles, string $prefix = '/image/'): array
{
    $items = [];
    $n = 0;
    foreach ($slideFiles as $name) {
        if (!is_string($name) || !preg_match('/^slide[0-9]+\.jpg$/', $name)) {
            continue;
        }
        $n++;
        $items[] = [
            'image' => $prefix . $name,
            'alt' => '站点展示图 ' . $n,
            'url' => '',
        ];
    }
    return $items;
}

/** 组装 HomeDTO（纯函数，generated_at 由调用方传入以便单测确定性）。 */
function home_v1_dto(array $parts, ?string $generatedAt = null): array
{
    return [
        'site_name' => (string) ($parts['site_name'] ?? ''),
        'contests' => array_values((array) ($parts['contests'] ?? [])),
        'carousel' => array_values((array) ($parts['carousel'] ?? [])),
        'monthly_stars' => array_values((array) ($parts['monthly_stars'] ?? [])),
        'generated_at' => $generatedAt ?? date('c'),
    ];
}

/** 从 SESSION 构造会话上下文（会话键一律以 $OJ_NAME 为前缀，D8 不可硬编码丢失）。 */
function home_v1_session_context(): array
{
    global $OJ_NAME;
    $prefix = (string) ($OJ_NAME ?? '');
    return [
        'user_id' => (string) ($_SESSION[$prefix . '_user_id'] ?? ''),
        'nick' => (string) ($_SESSION[$prefix . '_nick'] ?? ''),
        'administrator' => isset($_SESSION[$prefix . '_administrator']),
        'source_browser' => isset($_SESSION[$prefix . '_source_browser']),
        'contest_creator' => isset($_SESSION[$prefix . '_contest_creator']),
        'problem_editor' => isset($_SESSION[$prefix . '_problem_editor']),
        'theme' => (string) ($_SESSION[$prefix . '_v2_theme'] ?? 'system'),
        'density' => (string) ($_SESSION[$prefix . '_v2_density'] ?? 'comfortable'),
        'reduced_motion' => (bool) ($_SESSION[$prefix . '_v2_reduced_motion'] ?? false),
    ];
}

/** 组装 SessionDTO：只返回页面呈现所需最小字段，不返回完整 SESSION。 */
function home_v1_session_dto(array $ctx): array
{
    $userId = (string) ($ctx['user_id'] ?? '');
    $roles = [];
    foreach (['administrator', 'source_browser', 'contest_creator', 'problem_editor'] as $role) {
        if (!empty($ctx[$role])) {
            $roles[] = $role;
        }
    }
    $theme = (string) ($ctx['theme'] ?? 'system');
    $density = (string) ($ctx['density'] ?? 'comfortable');
    return [
        'authenticated' => $userId !== '',
        'user_id' => $userId !== '' ? $userId : null,
        'nick' => (string) ($ctx['nick'] ?? '') !== '' ? (string) $ctx['nick'] : null,
        // 仅页面呈现所需角色标记，不作为授权依据。
        'roles' => $roles,
        'preferences' => [
            'theme' => in_array($theme, ['light', 'dark', 'system'], true) ? $theme : 'system',
            'density' => in_array($density, ['comfortable', 'compact'], true) ? $density : 'comfortable',
            'reduced_motion' => (bool) ($ctx['reduced_motion'] ?? false),
        ],
        // D6：B10 前沿用旧端点；token 一次性、会话最多 10 个。
        'csrf_endpoint' => '/api/csrf.php',
    ];
}

/** 探测轮播图文件（与旧模板 theme/index.php:10-27 同语义：slide0 存在则从 0 起，否则从 1 起）。 */
function home_v1_slide_files(): array
{
    $dir = dirname(__DIR__) . '/image';
    $start = is_file($dir . '/slide0.jpg') ? 0 : 1;
    $files = [];
    for ($i = $start; is_file($dir . '/slide' . $i . '.jpg'); $i++) {
        $files[] = 'slide' . $i . '.jpg';
    }
    return $files;
}

/**
 * 首页 DTO 的完整构建（服务端查询收口，供 api/v1/home.php 与 theme/index_v2.php 共用）。
 * $slideFiles 可注入以便单测；不传则自动探测文件系统。
 */
function home_v1_build(?array $slideFiles = null): array
{
    global $OJ_NAME, $OJ_NOIP_KEYWORD, $OJ_RANK_HIDDEN;

    $now = date('Y-m-d H:i', time());
    $keyword = (string) ($OJ_NOIP_KEYWORD ?? 'noip');
    // 与 index.php:19 完全一致，避免新版统计口径与旧版不一致。
    $noipSql = "select contest_id from contest where start_time<'$now' and end_time>'$now'"
        . " and ( title like '%$keyword%' or (contest_type & 20)>0 ) ";
    $noipRows = mysql_query_cache($noipSql);
    $notIn = home_v1_noip_exclusion(is_array($noipRows) ? $noipRows : []);

    $monthId = 0;
    $monthRows = mysql_query_cache(
        'select solution_id from solution where in_date<date_add(curdate(),interval -day(curdate())+1 DAY)'
        . ' order by solution_id desc limit 1;'
    );
    if (is_array($monthRows) && isset($monthRows[0][0])) {
        $monthId = (int) $monthRows[0][0];
    }

    $hidden = (string) ($OJ_RANK_HIDDEN ?? "'admin'");
    $rankSql = "select user_id,nick,count(distinct(problem_id)) ac from solution"
        . " where solution_id>$monthId and problem_id>0 $notIn"
        . " and user_id not in ($hidden) and result=4 and first_time=1"
        . ' group by user_id,nick order by ac desc limit 3';
    $rankRows = mysql_query_cache($rankSql);

    $stars = [];
    if (is_array($rankRows)) {
        foreach ($rankRows as $index => $row) {
            $stars[] = home_v1_monthly_star($row, (int) $index);
        }
    }

    $contestRows = mysql_query_cache(
        "select * FROM `contest` where defunct='N' ORDER BY `contest_id` DESC LIMIT 5"
    );
    $contests = [];
    if (is_array($contestRows)) {
        foreach ($contestRows as $row) {
            $contests[] = home_v1_contest_card($row);
        }
    }

    return home_v1_dto([
        'site_name' => (string) ($OJ_NAME ?? ''),
        'contests' => $contests,
        'carousel' => home_v1_carousel($slideFiles ?? home_v1_slide_files()),
        'monthly_stars' => $stars,
    ]);
}
