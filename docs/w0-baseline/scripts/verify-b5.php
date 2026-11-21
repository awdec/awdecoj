<?php
/**
 * W2 / B5 · 题目列表 DTO 契约单测（独立进程，不连接数据库）
 *
 * 用法：/usr/bin/php docs/w0-baseline/scripts/verify-b5.php
 *
 * 覆盖：problem_list_dto.php 纯函数层（筛选优先级、权限三分支、标签/域名、通过率、
 * 用户状态、ProblemListItem / PageMeta / ProblemListDTO 字段白名单与纯文本语义），
 * 以及端点 / 模板 / 开关配置的静态核对（D5 缓存隔离、XSS 转义、320px、默认全关）。
 * 不 require db_info.inc.php，不触碰数据库与判题数据。
 */

ini_set('display_errors', 'Off');
error_reporting(E_ALL & ~E_DEPRECATED);

$repoRoot = dirname(__DIR__, 3);
require_once $repoRoot . '/src/web/include/problem_list_dto.php';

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

section('1. 筛选优先级与 SQL 片段（复刻 problemset.php:73-101）');

check(problem_v1_filters([])['mode'] === 'all', '无参数 → all 分支');
check(problem_v1_filters([])['filter_sql'] === ' problem_id > 0', 'all 分支 filter_sql 基线');
check(problem_v1_filters(['search' => '  '])['mode'] === 'all', 'search 全空白 → 回落 all');
$search = problem_v1_filters(['search' => 'a b']);
check($search['mode'] === 'search', 'search 优先命中');
check($search['filter_sql'] === ' ( title like ? or source like ?)', 'search 同时匹配 title/source');
check($search['params'] === ['%a b%', '%a b%'], 'search 不 trim、参数带通配符');
check($search['postfix'] === '&search=a+b', 'search postfix urlencode');
$priority = problem_v1_filters(['search' => 'x', 'title' => 'y', 'algorithm' => 'z']);
check($priority['mode'] === 'search', 'search > title > algorithm 互斥优先级');
$title = problem_v1_filters(['title' => '  两数之和  ']);
check($title['mode'] === 'title' && $title['filter_sql'] === ' title like ? ', 'title 走 title 列且 trim');
check($title['params'] === ['%两数之和%'], 'title 参数去空白');
$alg = problem_v1_filters(['algorithm' => 'dp']);
check($alg['mode'] === 'algorithm' && $alg['filter_sql'] === ' source like ? ', 'algorithm 走 source 列');
check(problem_v1_filters(['source' => 'noip'])['filter_sql'] === ' source like ? ', 'source 走 source 列');
check(problem_v1_filters(['resource' => 'luogu'])['filter_sql'] === ' source like ? ', 'resource 走 source 列');
check(problem_v1_filters(['resource' => ' '])['mode'] === 'all', '非 search 键全空白回落 all');

section('2. 权限隐藏三分支（复刻 problemset.php:127-140）');

check(problem_v1_permission_clause(['is_admin' => true]) === '', '管理员无追加条件');
check(problem_v1_permission_clause(['is_admin' => false, 'free_practice' => true])
    === " and defunct='N' ", 'OJ_FREE_PRACTICE 只排除 defunct');
$normal = problem_v1_permission_clause(['is_admin' => false, 'free_practice' => false, 'now' => '2026-11-21 15:00']);
check(strpos($normal, "`defunct`='N'") !== false, '普通用户排除 defunct 题');
check(strpos($normal, 'contest_problem') !== false && strpos($normal, "c.`end_time`") !== false,
    '普通用户排除未结束比赛的题目');
check(strpos($normal, "'2026-11-21 15:00'<c.`end_time`") !== false, 'now 由服务端注入并拼进 SQL');

section('3. 标签 / 域名 / 通过率 / 用户状态');

check(problem_v1_domain('https://www.luogu.com.cn/problem/P1000') === 'luogu.com.cn', 'http 前缀取注册域名');
check(problem_v1_domain('not a url') === null, '非法 URL 返回 null');
$tags = problem_v1_tags('dp  https://codeforces.com/contest/1 &nbsp  贪心');
check($tags === ['dp', 'codeforces.com', '贪心'], '标签拆分 / 跳过 &nbsp / URL 取域名');
check(problem_v1_tags('') === [], '空 source 返回空标签');
check(problem_v1_tags(123) === ['123'], '数字 source 转字符串');
check(problem_v1_pass_rate(4, 10) === 0.4, '通过率 0–1');
check(problem_v1_pass_rate(0, 0) === 0.0, 'submit=0 不除零');
check(problem_v1_user_status(5, [5 => true], [5 => true]) === 'accepted', 'AC 优先于尝试');
check(problem_v1_user_status(5, [5 => true], []) === 'attempted', '仅尝试 → attempted');
check(problem_v1_user_status(5, [], []) === 'none', '无记录 → none');
check(problem_v1_user_status(5, ['5' => true], []) === 'attempted', '兼容字符串键');

section('4. ProblemListItem / PageMeta / ProblemListDTO 字段白名单与纯文本');

$item = problem_v1_item([
    'problem_id' => 1000,
    'title' => '<script>alert(1)</script>',
    'source' => 'dp  https://example.com/x',
    'submit' => 10,
    'accepted' => 4,
    'defunct' => 'N',
]);
$itemKeys = array_keys($item);
sort($itemKeys);
check($itemKeys === ['accepted', 'hidden_in_contest', 'pass_rate', 'problem_id', 'source', 'submit', 'tags', 'title', 'user_status'],
    'ProblemListItem 字段严格按 05-api-v1-openapi.yaml');
check($item['title'] === '<script>alert(1)</script>', 'title 为纯文本原文（模板转义，绝不返回拼好 HTML）');
check($item['tags'] === ['dp', 'example.com'], 'tags 为纯文本数组');
check($item['hidden_in_contest'] === false, '隐藏题在 SQL 层过滤，items 中恒 false');
check($item['pass_rate'] === 0.4, 'pass_rate 为数值');
$meta = problem_v1_page_meta(0, 0, -3);
check($meta === ['page' => 1, 'page_size' => 1, 'total' => 0, 'total_unknown' => false],
    'PageMeta 下限钳制且字段严格按契约');
$list = problem_v1_list_dto([$item], $meta);
check(array_keys($list) === ['items', 'page', 'contest_context'], 'ProblemListDTO 字段严格按契约');
check($list['contest_context'] === null, 'contest_context 默认 null');
check($list['items'][0] === $item, 'items 保留原始顺序');

section('5. 端点 / 模板 / 开关的静态核对（D5 / XSS / 320px / 默认全关）');

$endpoint = $repoRoot . '/src/web/api/v1/problems.php';
check(fileHas($endpoint, "REQUEST_METHOD") && fileHas($endpoint, "'GET'"), '端点限定 GET');
check(!preg_match('/(?:require|include)[^\n]*cache_start/', codeOnly($endpoint)), '端点不引入 cache_start.php（D5 缓存隔离）');
check(fileHas($endpoint, 'submission_v1_send') && fileHas($endpoint, 'submission_v1_error'), '端点复用统一 JSON 响应层');
check(fileHas($endpoint, 'problem_v1_build_list'), '端点消费列表 DTO 构建层');

$tpl = $repoRoot . '/src/web/theme/problem/problemset_v2.php';
check(fileHas($tpl, 'htmlspecialchars'), '模板统一经 htmlspecialchars 转义');
check(fileHas($tpl, 'JSON_HEX_TAG') && fileHas($tpl, 'JSON_HEX_AMP') && fileHas($tpl, 'JSON_HEX_APOS') && fileHas($tpl, 'JSON_HEX_QUOT'),
    '初始数据岛 JSON_HEX_* 六进制转义防 </script> 注入');
check(fileHas($tpl, '@media (width <= 360px)'), '模板含 320px 级移动端断点');
check(fileHas($tpl, 'data-label'), '移动端摘要卡片复用 data-label');
check(fileHas($tpl, 'data-oj-pl-tbody'), '模板暴露前端增强挂载点');
check(fileHas($tpl, 'data-oj-pl-show-tags') && fileHas($tpl, 'data-hide-tags'), '模板含标签显隐开关与样式控制');
check(!codeHas($tpl, '$view_problemset'), '模板不消费旧拼好的 HTML 行');

$tsList = $repoRoot . '/src/web/frontend/src/app/problemset.ts';
check(fileHas($tsList, 'replaceState') && fileHas($tsList, 'syncForm') && fileHas($tsList, 'show_tag'),
    '列表增强支持离开前 replaceState 写回滚动、表单同步与 show_tag 持久化');

$bundleGate = $repoRoot . '/src/web/frontend/scripts/check-bundle.mjs';
check(fileHas($bundleGate, 'node.file'), '产物预算脚本计入 imports 链共享 chunk 文件');

$oldTpl = $repoRoot . '/src/web/theme/problem/problemset.php';
check(fileHas($oldTpl, "frontend_v2_enabled('problemset')"), '旧模板首块插入 problemset 开关分支');
check(fileHas($oldTpl, "require __DIR__ . '/problemset_v2.php'"), '命中时切换到 v2 模板');
check(fileHas($oldTpl, '$show_title="$MSG_PROBLEMS - $OJ_NAME"; ?>'), '关闭时原模板首行逐字节保留');
check(!fileHas($oldTpl, '?>' . "\n" . 'require_once __DIR__'), '开关分支未引入额外输出换行');

$cfg = $repoRoot . '/src/web/include/frontend_v2.inc.php.example';
check(fileHas($cfg, "'enabled' => false") && fileHas($cfg, "'pages' => []"), '灰度开关默认全关');

echo "\n";
echo 'B5 契约测试：PASS ' . $pass . ' / FAIL ' . $fail . "\n";
exit($fail > 0 ? 1 : 0);
