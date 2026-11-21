<?php
/**
 * W2 / B6 · 题目详情 DTO 契约单测（独立进程，不连接数据库）
 *
 * 用法：/usr/bin/php docs/w0-baseline/scripts/verify-b6.php
 *
 * 覆盖：problem_dto.php 纯函数层（sections 的 format/sanitized 标注、samples 纯文本、
 * pdf URL 与权限、permissions、ProblemDTO 字段与 NOIP 掩码、detail_error 结构），
 * 以及端点 / 模板 / 前端渲染链的静态核对（PDF 直出、反作弊、消毒链、XSS、默认全关）。
 * 不 require db_info.inc.php；bbcode_to_html 用本地 stub 替代，避免引入运行时依赖。
 */

ini_set('display_errors', 'Off');
error_reporting(E_ALL & ~E_DEPRECATED);

$repoRoot = dirname(__DIR__, 3);

// stub：problem_v1_sections() 只依赖 bbcode_to_html() 存在与否，不依赖其实现细节。
if (!function_exists('bbcode_to_html')) {
    function bbcode_to_html($input): string
    {
        return '<p>' . htmlspecialchars((string) $input, ENT_QUOTES, 'UTF-8') . '</p>';
    }
}

require_once $repoRoot . '/src/web/include/problem_dto.php';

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

function fileHas(string $path, string $needle): bool
{
    if (!is_file($path)) {
        return false;
    }
    return strpos((string) file_get_contents($path), $needle) !== false;
}

/** 剥离注释后检查可执行代码：文档注释里出现 "不引入 cache_start.php" / "绝不 innerHTML" 不应造成误判。 */
function codeOnly(string $path): string
{
    if (!is_file($path)) {
        return '';
    }
    $s = (string) file_get_contents($path);
    $s = (string) preg_replace('#/\*.*?\*/#s', '', $s);
    $s = (string) preg_replace('#(^|\s)//[^\n]*#m', '$1', $s);
    $s = (string) preg_replace('#(^|\s)\#[^\n]*#m', '$1', $s);
    return $s;
}

function codeHas(string $path, string $needle): bool
{
    return strpos(codeOnly($path), $needle) !== false;
}

section('0. require_once 共加载链（problem_dto.php → problem_list_dto.php）');
check(
    function_exists('problem_v1_build_list') && function_exists('problem_v1_build_problem')
        && function_exists('problem_v1_list_dto') && function_exists('problem_v1_problem_dto'),
    '同一进程共加载列表/详情 DTO，函数共存且无重复定义'
);

section('1. sections[] 的 format / sanitized 标注（禁止直接注入）');

$row = [
    'problem_id' => 1000,
    'title' => 'A+B',
    'description' => '# 标题\n<img src=x onerror=alert(1)>',
    'input' => '两个整数',
    'output' => '它们的和',
    'hint' => '[b]注意[/b] 多组数据',
    'source' => 'luogu',
    'sample_input' => '1 2',
    'sample_output' => '3',
    'time_limit' => '1',
    'memory_limit' => '128',
    'spj' => 0,
    'submit' => 10,
    'accepted' => 4,
    'defunct' => 'N',
];
$ctx = problem_v1_detail_context();
$sections = problem_v1_sections($row, $ctx);
$keys = array_column($sections, 'key');
check($keys === ['description', 'input', 'output', 'hint', 'source'], 'sections 顺序含描述/输入/输出/提示/来源');
foreach ($sections as $sec) {
    if (in_array($sec['key'], ['description', 'input', 'output'], true)) {
        check($sec['format'] === 'markdown' && $sec['sanitized'] === false,
            $sec['key'] . ' 为 markdown 源码且未标记已消毒');
    }
}
$hintSec = $sections[3];
check($hintSec['format'] === 'html_sanitized' && $hintSec['sanitized'] === true, 'hint 经 bbcode_to_html 后标记 html_sanitized');
check(strpos($hintSec['content'], '<p>') === 0, 'hint 内容为服务端已消毒 HTML 字符串');
check($sections[4]['format'] === 'plain' && $sections[4]['sanitized'] === false, 'source 为 plain 纯文本');
check(array_keys($sections[0]) === ['key', 'format', 'content', 'sanitized'], 'section 字段严格按契约');

$empty = problem_v1_sections(['description' => '  ', 'input' => '', 'output' => '', 'hint' => '', 'source' => ''], $ctx);
check($empty === [], '空字段不产生 section');
$contestCtx = problem_v1_detail_context(['has_cid' => true]);
$contestSections = problem_v1_sections($row, $contestCtx);
check(!in_array('source', array_column($contestSections, 'key'), true), '比赛模式不返回 source section');

section('2. samples / pdf / permissions 纯函数');

check(problem_v1_samples(['sample_input' => '', 'sample_output' => '']) === [], '空样例返回空数组');
$samples = problem_v1_samples($row);
check($samples === [['input' => '1 2', 'output' => '3']], '样例为纯文本 input/output，不注入 HTML');
check(problem_v1_samples(['sample_input' => '<b>x</b>', 'sample_output' => 'y']) ===
    [['input' => '<b>x</b>', 'output' => 'y']], '样例保留原文（由模板转义）');

$pdfPractice = problem_v1_pdf(1000, problem_v1_detail_context(['pdf_available' => true]));
check($pdfPractice['url'] === '/pages/problem/problem.php?id=1000&statement_pdf=1', '练习模式 PDF URL 指向旧入口并带 statement_pdf=1');
check($pdfPractice['available'] === true, 'available 可由 ctx 注入');
$pdfContest = problem_v1_pdf(1000, problem_v1_detail_context([
    'pdf_available' => true, 'has_cid' => true, 'cid' => 7, 'pid' => 2,
]));
check($pdfContest['url'] === '/pages/problem/problem.php?cid=7&pid=2&statement_pdf=1', '比赛模式 PDF URL 保留 cid/pid');
check(problem_v1_pdf(1000, problem_v1_detail_context(['pdf_available' => false]))['available'] === false,
    'PDF 不可用由文件系统/上下文判定');

$perm = problem_v1_permissions(problem_v1_detail_context([
    'is_admin' => true, 'is_problem_editor' => false, 'is_tag_adder' => false, 'is_source_browser' => false,
]));
check($perm === ['can_submit' => true, 'can_edit_inline' => true, 'can_view_source' => true], '管理员权限由服务端判定');
check(problem_v1_permissions(problem_v1_detail_context())['can_edit_inline'] === false, '默认无内联编辑权限');

section('3. ProblemDTO 字段白名单与 NOIP 统计掩码');

$dtoCtx = problem_v1_detail_context([
    'judge_labels' => ['普通判题', 'Special Judge', '交互判题'],
    'creator' => 'alice',
    'file_submit_name' => 'test',
]);
$dto = problem_v1_problem_dto($row, $dtoCtx);
foreach (['problem_id', 'title', 'sections'] as $required) {
    check(array_key_exists($required, $dto), 'ProblemDTO 含契约必需字段 ' . $required);
}
check($dto['problem_id'] === 1000 && $dto['title'] === 'A+B', 'problem_id / title 为纯文本与整数');
check($dto['time_limit'] === '1 S' && $dto['memory_limit'] === '128 MB', '时限/内存为带单位可读文本');
check($dto['judge_type'] === '普通判题', 'judge_type 取 judge_labels');
check($dto['submit'] === 10 && $dto['accepted'] === 4, '统计字段为整数');
check($dto['contest_context'] === null, '练习模式 contest_context 为 null');
check($dto['reserved'] === false && $dto['stats_masked'] === false, 'reserved / stats_masked 布尔语义');
check($dto['creator'] === 'alice' && $dto['file_submit_name'] === 'test', '创建者与文件提交名透传');
check(is_array($dto['sections']) && is_array($dto['samples']) && is_array($dto['pdf']) && is_array($dto['permissions']),
    'sections / samples / pdf / permissions 均为数组（契约）');

$masked = problem_v1_problem_dto($row, problem_v1_detail_context(['stats_masked' => true]));
check($masked['submit'] === 0 && $masked['accepted'] === 0 && $masked['stats_masked'] === true,
    'NOIP / problem_locked 掩码用布尔表达，不把 HTML 串塞进 integer 字段');
check(array_keys(problem_v1_detail_error(404, 'NOT_FOUND', '题目不存在')) === ['ok', 'status', 'code', 'message', 'dto'],
    'detail_error 结构统一');

$contestDto = problem_v1_problem_dto($row, problem_v1_detail_context([
    'has_cid' => true, 'cid' => 7, 'pid' => 2, 'langmask' => 3,
]));
check($contestDto['contest_context'] === ['cid' => 7, 'pid' => 2, 'langmask' => 3], '比赛上下文字段按契约');

section('4. 端点 / 模板 / 渲染链静态核对（PDF / 反作弊 / XSS / 默认全关）');

$endpoint = $repoRoot . '/src/web/api/v1/problem.php';
check(fileHas($endpoint, "REQUEST_METHOD") && fileHas($endpoint, "'GET'"), '端点限定 GET');
check(!preg_match('/(?:require|include)[^\n]*cache_start/', codeOnly($endpoint)), '端点不引入 cache_start.php（D5）');
check(fileHas($endpoint, 'submission_v1_send') && fileHas($endpoint, 'submission_v1_error'), '端点复用统一 JSON 响应层');
check(fileHas($endpoint, 'problem_v1_build_problem'), '端点消费详情 DTO 构建层');
check(fileHas($endpoint, "require_once \$webRoot . '/include/bbcode.php'"), '端点加载 bbcode 消毒函数');
check(fileHas($endpoint, "require_once \$webRoot . '/include/curl.php'"), '端点加载 curl 辅助函数（限时赛解析）');

$dtoFile = $repoRoot . '/src/web/include/problem_dto.php';
check(
    fileHas($dtoFile, 'in_subnet_of_contest') && fileHas($dtoFile, 'loginlog') && fileHas($dtoFile, "'c' . \$cid"),
    '比赛模式 DTO 校验子网、privilege c{cid} 与个人限时赛到期'
);

$tpl = $repoRoot . '/src/web/theme/problem/problem_v2.php';
check(fileHas($tpl, "isset(\$_GET['statement_pdf'])") && fileHas($tpl, 'readfile('), 'v2 模板首块复刻 PDF 直出');
check(fileHas($tpl, 'Content-Type: application/pdf') && fileHas($tpl, 'Content-Disposition: inline'),
    'PDF 响应头与旧模板一致');
check(fileHas($tpl, '$OJ_AINO') && fileHas($tpl, 'hiddenCopy'), 'v2 模板保留反作弊复制行为（B6 Out 不改动）');
check(fileHas($tpl, 'id="description"'), '保留 #description 锚点供反作弊脚本与题面相对资源');
check(fileHas($tpl, 'JSON_HEX_TAG') && fileHas($tpl, 'JSON_HEX_AMP'), '数据岛 JSON_HEX_* 防 </script> 注入');
check(fileHas($tpl, 'data-oj-pd-raw') && fileHas($tpl, 'data-format='), 'sections 暴露 format / 纯文本源给渲染链');
check(codeHas($tpl, 'strip_tags('), 'html_sanitized 首屏去标签，无 JS 时不暴露 HTML 字面量');
check(fileHas($tpl, 'loading="lazy"'), 'PDF iframe 懒加载');
check(fileHas($tpl, 'data-oj-pd-copy') && fileHas($tpl, 'data-oj-pd-toc'), '样例复制与章节目录挂载点');
check(fileHas($tpl, 'can_view_source') && fileHas($tpl, 'urlencode($pidLabel)'), '比赛模式保留全局提交记录入口与 $PID[$pid] 本场记录参数');
check(fileHas($tpl, 'data-oj-pd-context') || fileHas($tpl, 'data-oj-pd-toc'), 'B9 上下文 / 目录锚点保留');
check(!codeHas($tpl, 'innerHTML'), '模板不注入任何 innerHTML');

$oldTpl = $repoRoot . '/src/web/theme/problem/problem.php';
check(fileHas($oldTpl, "frontend_v2_enabled('problem')"), '旧详情模板首块插入 problem 开关分支');
check(fileHas($oldTpl, "require __DIR__ . '/problem_v2.php'"), '命中时切换到 v2 模板');
check(fileHas($oldTpl, '$problem_pdf_fs = rtrim(dirname($OJ_DATA)'), '关闭时旧 PDF 分支逐字节保留');
check(fileHas($oldTpl, 'bbcode_to_html($row[\'hint\'])'), '关闭时旧 hint 渲染逐字节保留');

$tsProblem = $repoRoot . '/src/web/frontend/src/app/problem.ts';
check(fileHas($tsProblem, 'DOMPurify') && fileHas($tsProblem, 'DOMParser'), '前端渲染链经 DOMPurify + DOMParser');
check(!codeHas($tsProblem, 'innerHTML'), '前端绝不把服务端返回内容直接 innerHTML');
check(fileHas($tsProblem, 'sanitizedFragment') && fileHas($tsProblem, 'markdownFragment'), '统一消毒链函数存在');
check(fileHas($tsProblem, "installTelemetry(") && fileHas($tsProblem, "page: 'problem'"), '遥测仅在挂载后安装');
check(fileHas($tsProblem, 'oj-v2-problem-context'), 'B9 上下文保留铺路');
$tsList = $repoRoot . '/src/web/frontend/src/app/problemset.ts';
check(!codeHas($tsList, 'innerHTML'), '列表增强同样零 innerHTML');
check(fileHas($tsList, 'AbortController') && fileHas($tsList, 'mySeq !== seq'), '请求可取消且忽略迟到响应');
check(fileHas($tsList, 'popstate') && fileHas($tsList, 'pushState'), 'URL 同步与前进后退');

$gate = $repoRoot . '/src/web/include/frontend_v2.php';
check(fileHas($gate, "'problem.php' => 'problem'") && fileHas($gate, "'problemset.php' => 'problemset'"),
    '灰度 page key 映射包含 problemset / problem');
$cfg = $repoRoot . '/src/web/include/frontend_v2.inc.php.example';
check(fileHas($cfg, "'enabled' => false") && fileHas($cfg, "'pages' => []"), '灰度开关默认全关');

echo "\n";
echo 'B6 契约测试：PASS ' . $pass . ' / FAIL ' . $fail . "\n";
exit($fail > 0 ? 1 : 0);
