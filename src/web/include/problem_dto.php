<?php
/**
 * W2 / B6 · 题目详情 DTO 构建层（纯函数 + 查库 build）
 *
 * 约束来源：05-api-v1-openapi.yaml（ProblemDTO）、分批计划 §5 B6、02 权限矩阵、
 *           09 决策记录 D1/D5、主方案 §10（内容消毒）。
 *
 * 设计要点：
 *  - 纯函数层不连库、不产生输出，可被 verify-b6.php 独立单测；查库 build 只供端点使用。
 *  - 复刻 pages/problem/problem.php 的主体权限校验：练习模式隐藏规则（含 private 比赛）
 *    与列表页隐藏规则不同，比赛模式 private / defunct / c{cid} 会话校验分别实现。
 *  - 题面字段显式标记 format / sanitized：description/input/output 为 markdown 源码（sanitized=false），
 *    hint 经 bbcode_to_html() 服务端消毒后标记 html_sanitized；**禁止**把服务端返回内容直接 v-html。
 *  - PDF 的 url 指向旧页面入口并带 statement_pdf=1，保留服务端权限校验与内联输出行为；
 *    新版模板亦复刻该 PDF 直出分支（见 theme/problem/problem_v2.php）。
 *  - NOIP 统计掩码用布尔 stats_masked 表达，避免把 '<font ...>' HTML 串塞进 integer 字段。
 */
require_once __DIR__ . '/problem_list_dto.php';

/** 详情上下文：在列表 ctx 上补齐角色、语言标签、比赛与 PDF 相关字段。 */
function problem_v1_detail_context(array $overrides = []): array
{
    global $OJ_NAME, $OJ_FREE_PRACTICE, $OJ_NOIP_KEYWORD, $OJ_NOIP_HINT, $OJ_DATA;
    $base = problem_v1_context();
    $session = (isset($_SESSION) && is_array($_SESSION)) ? $_SESSION : [];
    $ojName = (string) ($base['oj_name'] ?? '');
    return array_merge([
        'oj_name' => $ojName,
        'session' => $session,
        'is_problem_verifiter' => isset($session[$ojName . '_problem_verifiter']),
        'is_contest_creator' => isset($session[$ojName . '_contest_creator']),
        'is_problem_editor' => isset($session[$ojName . '_problem_editor']),
        'is_source_browser' => isset($session[$ojName . '_source_browser']),
        'is_tag_adder' => isset($session[$ojName . '_tag_adder']),
        'noip_keyword' => (string) ($OJ_NOIP_KEYWORD ?? 'noip'),
        'noip_hint' => (bool) ($OJ_NOIP_HINT ?? false),
        'oj_data' => (string) ($OJ_DATA ?? ''),
        'judge_labels' => [
            (string) ($GLOBALS['MSG_NJ'] ?? '普通判题'),
            (string) ($GLOBALS['MSG_SPJ'] ?? 'Special Judge'),
            (string) ($GLOBALS['MSG_RTJ'] ?? '交互判题'),
        ],
        'has_cid' => false,
        'cid' => 0,
        'pid' => 0,
        'langmask' => 0,
        'contest_is_over' => false,
        'stats_masked' => false,
        'pdf_available' => null,
        'creator' => null,
        'file_submit_name' => null,
    ], $base, $overrides);
}

/** 纯函数：把一行 problem 表数据转为 sections[]（每项显式标 format / sanitized）。 */
function problem_v1_sections(array $row, array $ctx): array
{
    $sections = [];
    $markdownKeys = ['description', 'input', 'output'];
    foreach ($markdownKeys as $key) {
        $raw = (string) ($row[$key] ?? '');
        if (trim($raw) !== '') {
            $sections[] = [
                'key' => $key,
                'format' => 'markdown',
                'content' => $raw,
                'sanitized' => false,
            ];
        }
    }
    $hint = (string) ($row['hint'] ?? '');
    if (trim($hint) !== '') {
        if (function_exists('bbcode_to_html')) {
            $sections[] = [
                'key' => 'hint',
                'format' => 'html_sanitized',
                'content' => (string) bbcode_to_html($hint),
                'sanitized' => true,
            ];
        } else {
            $sections[] = [
                'key' => 'hint',
                'format' => 'bbcode',
                'content' => $hint,
                'sanitized' => false,
            ];
        }
    }
    $source = (string) ($row['source'] ?? '');
    if (trim($source) !== '' && empty($ctx['has_cid'])) {
        $sections[] = [
            'key' => 'source',
            'format' => 'plain',
            'content' => $source,
            'sanitized' => false,
        ];
    }
    return $sections;
}

/** samples[]：原始纯文本，由前端 textContent / 转义后写入，绝不注入 HTML。 */
function problem_v1_samples(array $row): array
{
    $input = (string) ($row['sample_input'] ?? '');
    $output = (string) ($row['sample_output'] ?? '');
    if ($input === '' && $output === '') {
        return [];
    }
    return [['input' => $input, 'output' => $output]];
}

/** pdf：url 指向旧页面入口（保留服务端权限校验），available 由文件系统判定。 */
function problem_v1_pdf($id, array $ctx): array
{
    $id = (int) $id;
    $ojData = (string) ($ctx['oj_data'] ?? '');
    if ($ctx['pdf_available'] !== null) {
        $available = (bool) $ctx['pdf_available'];
    } else {
        $available = $ojData !== '' && is_file(rtrim(dirname($ojData), '/') . '/problem_pdf/' . $id . '.pdf');
    }
    if (!empty($ctx['has_cid'])) {
        $url = '/pages/problem/problem.php?cid=' . (int) $ctx['cid']
            . '&pid=' . (int) $ctx['pid'] . '&statement_pdf=1';
    } else {
        $url = '/pages/problem/problem.php?id=' . $id . '&statement_pdf=1';
    }
    return ['available' => $available, 'url' => $url];
}

/** permissions：服务端判定，前端只消费（不自行推断）。 */
function problem_v1_permissions(array $ctx): array
{
    return [
        'can_submit' => true,
        'can_edit_inline' => !empty($ctx['is_admin']) || !empty($ctx['is_problem_editor']) || !empty($ctx['is_tag_adder']),
        'can_view_source' => !empty($ctx['is_source_browser']) || !empty($ctx['is_admin']),
    ];
}

/** ProblemDTO 组装（契约字段 + 少量扩展字段，全部为纯文本 / 布尔）。 */
function problem_v1_problem_dto(array $row, array $ctx): array
{
    $id = (int) ($row['problem_id'] ?? 0);
    $spj = (int) ($row['spj'] ?? 0);
    $labels = is_array($ctx['judge_labels'] ?? null) ? $ctx['judge_labels'] : [];
    $masked = !empty($ctx['stats_masked']);
    $submit = $masked ? 0 : (int) ($row['submit'] ?? 0);
    $accepted = $masked ? 0 : (int) ($row['accepted'] ?? 0);

    $contestContext = null;
    if (!empty($ctx['has_cid'])) {
        $contestContext = [
            'cid' => (int) $ctx['cid'],
            'pid' => (int) $ctx['pid'],
            'langmask' => (int) $ctx['langmask'],
        ];
    }

    return [
        'problem_id' => $id,
        'title' => (string) ($row['title'] ?? ''),
        'time_limit' => ((string) ($row['time_limit'] ?? '')) . ' S',
        'memory_limit' => ((string) ($row['memory_limit'] ?? '')) . ' MB',
        'judge_type' => $labels[$spj] ?? null,
        'submit' => $submit,
        'accepted' => $accepted,
        'sections' => problem_v1_sections($row, $ctx),
        'samples' => problem_v1_samples($row),
        'pdf' => problem_v1_pdf($id, $ctx),
        'permissions' => problem_v1_permissions($ctx),
        'contest_context' => $contestContext,
        // --- 扩展字段（契约 additionalProperties 允许；承载旧模板的等价语义） ---
        'stats_masked' => $masked,
        'reserved' => (string) ($row['defunct'] ?? 'N') === 'Y',
        'creator' => $ctx['creator'] ?? null,
        'file_submit_name' => $ctx['file_submit_name'] ?? null,
        'contest_is_over' => !empty($ctx['contest_is_over']),
        'can_edit_inline' => !empty($ctx['is_admin']) || !empty($ctx['is_problem_editor']) || !empty($ctx['is_tag_adder']),
    ];
}

/** 统一错误结果结构（供端点转成 submission_v1_error）。 */
function problem_v1_detail_error(int $status, string $code, string $message): array
{
    return ['ok' => false, 'status' => $status, 'code' => $code, 'message' => $message, 'dto' => null];
}

/**
 * 查库构建 ProblemDTO（供 api/v1/problem.php 使用）。
 * 复刻 pages/problem/problem.php 的两种模式与主体权限 / 隐藏 / NOIP 语义，并在比赛模式下
 * 校验子网（in_subnet_of_contest）、privilege 表 c{cid} 邀请与个人限时赛到期（只读不写 loginlog）；
 * POST 比赛密码提交与首次进入限时赛的 loginlog 打卡仍由页面入口 contest-check.php 承担。
 * 端点不引入 cache_start.php（D5），不复用 theme/error.php（错误改为统一 JSON 结构）。
 */
function problem_v1_build_problem(?array $get = null): array
{
    $get = $get ?? $_GET;
    if (!function_exists('pdo_query')) {
        throw new RuntimeException('pdo_query 不可用：端点需先 require db_info.inc.php');
    }
    $ctx = problem_v1_detail_context();
    $now = (string) ($ctx['now'] ?? date('Y-m-d H:i', time()));
    $ojName = (string) ($ctx['oj_name'] ?? '');
    $userId = (string) ($ctx['user_id'] ?? '');
    $session = is_array($ctx['session'] ?? null) ? $ctx['session'] : [];
    $hasId = isset($get['id']);
    $hasContest = isset($get['cid']) && isset($get['pid']);

    if (!$hasId && !$hasContest) {
        return problem_v1_detail_error(400, 'INVALID_PARAMETER', '缺少 id 或 cid/pid 参数');
    }

    $id = 0;
    $rows = [];
    $privileged = !empty($ctx['is_admin']) || !empty($ctx['is_problem_verifiter'])
        || !empty($ctx['is_contest_creator']) || !empty($ctx['is_problem_editor']);

    if ($hasId) {
        // 练习模式：复刻 25-54（隐藏规则与列表页不同，额外含 private 比赛）。
        $id = (int) $get['id'];
        if ($id <= 0) {
            return problem_v1_detail_error(404, 'NOT_FOUND', '题目不存在');
        }
        if ($privileged) {
            $sql = 'SELECT * FROM `problem` WHERE `problem_id`=?';
        } elseif (!empty($ctx['free_practice'])) {
            $sql = "SELECT * FROM `problem` WHERE defunct='N' and `problem_id`=?";
        } else {
            $sql = "SELECT * FROM `problem` WHERE `problem_id`=? AND `defunct`='N' AND `problem_id` NOT IN (
				SELECT `problem_id` FROM `contest_problem` WHERE `contest_id` IN (
					SELECT `contest_id` FROM `contest` WHERE ( `end_time`>'$now' and defunct='N' ) or `private`='1'
				)
			)";
        }
        $rows = pdo_query($sql, $id);
        $ctx['has_cid'] = false;
    } else {
        // 比赛模式：复刻 contest 存在性 / 子网 / private / defunct / c{cid} / 个人限时赛校验。
        $cid = (int) $get['cid'];
        $pid = (int) $get['pid'];
        if ($privileged) {
            $contestSql = 'SELECT langmask,private,defunct,end_time,description FROM `contest` WHERE `contest_id`=?';
        } else {
            $contestSql = "SELECT langmask,private,defunct,end_time,description FROM `contest` WHERE `defunct`='N' AND `contest_id`=? AND (`start_time`<='$now' AND ('$now'<`end_time` or private='N') )";
        }
        $contestRows = pdo_query($contestSql, $cid);
        // 无论 free_practice 或 c{cid} 会话如何，比赛记录缺失或未开始一律 fail-closed。
        if (!is_array($contestRows) || $contestRows === [] || !is_array($contestRows[0])) {
            return problem_v1_detail_error(404, 'NOT_FOUND', '比赛不存在或尚未开始');
        }
        // 注意：in_subnet_of_contest() 在比赛不存在时无显式返回值（返回 null），故须先确认比赛存在再校验子网。
        $ip = (string) ($GLOBALS['ip'] ?? ($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'));
        $adminOrCreator = !empty($ctx['is_admin']) || !empty($ctx['is_contest_creator']);
        if (!$adminOrCreator && function_exists('in_subnet_of_contest') && !in_subnet_of_contest($ip, $cid)) {
            return problem_v1_detail_error(403, 'FORBIDDEN', '当前网络不在比赛允许的子网范围内');
        }
        $crow = $contestRows[0];
        $contestOk = true;
        $langmask = (int) ($crow['langmask'] ?? ($crow[0] ?? 0));
        $private = (string) ($crow['private'] ?? ($crow[1] ?? 'N'));
        $defunct = (string) ($crow['defunct'] ?? ($crow[2] ?? 'N'));
        $endTime = (string) ($crow['end_time'] ?? ($crow[3] ?? ''));
        $rawDesc = (string) ($crow['description'] ?? ($crow[4] ?? ''));

        if (($private === '1' || $private === 'Y') && !$privileged && !isset($session[$ojName . '_c' . $cid])) {
            $invited = false;
            if ($userId !== '') {
                $privRows = pdo_query(
                    'SELECT count(*) FROM `privilege` WHERE `user_id`=? AND `rightstr`=?',
                    $userId,
                    'c' . $cid
                );
                if (is_array($privRows) && isset($privRows[0][0]) && (int) $privRows[0][0] > 0) {
                    $invited = true;
                }
            }
            if (!$invited) {
                $contestOk = false;
            }
        }
        if ($defunct === 'Y' && !$privileged) {
            $contestOk = false;
        }
        if (!$contestOk) {
            return problem_v1_detail_error(403, 'FORBIDDEN', '未受邀或比赛不可用');
        }

        // 个人限时赛到期校验（只读：不产生 loginlog 写副作用）。
        $limitKeyword = (string) ($GLOBALS['OJ_CONTEST_LIMIT_KEYWORD'] ?? '限时');
        $contestDesc = function_exists('bbcode_to_html') ? (string) bbcode_to_html($rawDesc) : $rawDesc;
        if ($userId !== '' && $limitKeyword !== '' && strpos($contestDesc, $limitKeyword) !== false) {
            $limitMinutes = function_exists('getPartByMark')
                ? (int) getPartByMark($contestDesc, $limitKeyword, '分钟')
                : 0;
            if ($limitMinutes <= 0) {
                $limitMinutes = 120;
            }
            $loginRows = pdo_query(
                'SELECT `time` FROM `loginlog` WHERE `user_id`=? AND `password`=?',
                $userId,
                'c' . $cid
            );
            if (is_array($loginRows) && isset($loginRows[0][0])) {
                $firstLogin = strtotime((string) $loginRows[0][0]);
                if (
                    $firstLogin !== false
                    && (time() - $firstLogin) >= ($limitMinutes * 60)
                    && !isset($session[$ojName . '_m' . $cid])
                    && empty($ctx['is_admin'])
                ) {
                    return problem_v1_detail_error(403, 'FORBIDDEN', '个人限时赛答题时间已结束');
                }
            }
        }

        $sql = 'SELECT * FROM `problem` WHERE `problem_id`=(
			SELECT `problem_id` FROM `contest_problem` WHERE `contest_id`=? AND `num`=?
		)';
        $rows = pdo_query($sql, $cid, $pid);
        if (is_array($rows) && isset($rows[0]['problem_id'])) {
            $id = (int) $rows[0]['problem_id'];
        }
        $ctx['has_cid'] = true;
        $ctx['cid'] = $cid;
        $ctx['pid'] = $pid;
        $ctx['langmask'] = $langmask;
        $ctx['contest_is_over'] = $endTime !== '' && strtotime($endTime) !== false && strtotime($endTime) < time();
    }

    if (!is_array($rows) || count($rows) !== 1) {
        return problem_v1_detail_error(404, 'NOT_FOUND', '题目不存在或当前不可用');
    }
    $row = $rows[0];
    if (!is_array($row)) {
        return problem_v1_detail_error(404, 'NOT_FOUND', '题目不存在或当前不可用');
    }

    // NOIP / problem_locked 统计掩码：复刻 150-168。
    $flag = false;
    $keyword = (string) ($ctx['noip_keyword'] ?? '');
    if ($keyword !== '') {
        $rrs = pdo_query(
            'select 1 from `contest_problem` where (`problem_id`= ? ) and `contest_id` IN '
            . '(select `contest_id` from `contest` where `start_time` < ? and `end_time` > ? and `title` like ?)',
            $id, $now, $now, '%' . $keyword . '%'
        );
        $flag = is_array($rrs) && $rrs !== [];
    }
    $locked = function_exists('problem_locked') ? problem_locked($id, 28) : false;
    if ($flag || $locked) {
        $ctx['stats_masked'] = true;
        if (empty($ctx['noip_hint']) && !($ctx['is_admin'] || $ctx['is_contest_creator'])) {
            $row['hint'] = (string) ($GLOBALS['MSG_NOIP_NOHINT'] ?? 'NOIP 比赛，不显示提示信息。');
        }
    }

    // 文件提交名与创建者：复刻 170-179 与 api/problem-ajax.php。
    $ojData = (string) ($ctx['oj_data'] ?? '');
    if ($ojData !== '') {
        $solutionFile = $ojData . '/' . $id . '/output.name';
        if (is_file($solutionFile)) {
            $content = @file_get_contents($solutionFile);
            if (is_string($content)) {
                $ctx['file_submit_name'] = pathinfo($content, PATHINFO_FILENAME);
            }
        }
    }
    $creatorRows = pdo_query('select user_id from privilege where rightstr=?  LIMIT 1', 'p' . $id);
    if (is_array($creatorRows) && isset($creatorRows[0]['user_id'])) {
        $ctx['creator'] = (string) $creatorRows[0]['user_id'];
    }

    return ['ok' => true, 'status' => 200, 'code' => '', 'message' => '', 'dto' => problem_v1_problem_dto($row, $ctx)];
}
