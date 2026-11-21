<?php
/**
 * W1 / B3 · 首页 / 会话 DTO 契约单测（独立进程，不连接数据库）
 *
 * 用法：/usr/bin/php docs/w0-baseline/scripts/verify-b3.php
 *
 * V5 造数受阻（见 12-w1-precondition-review.md），本测试用 fixture 驱动
 * src/web/include/home_dto.php 的纯函数层，覆盖 NOIP 排除、比赛状态、ContestCard、
 * 本月之星、轮播探测、HomeDTO / SessionDTO 字段白名单；另做旧入口行为与 D5 缓存隔离的静态核对。
 */

ini_set('display_errors', 'Off');
error_reporting(E_ALL & ~E_DEPRECATED);

$repoRoot = dirname(__DIR__, 3);
require_once $repoRoot . '/src/web/include/home_dto.php';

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

section('1. NOIP 排除与比赛状态');

check(home_v1_noip_exclusion([]) === '', '无 NOIP 比赛时排除子句为空');
check(home_v1_noip_exclusion([['contest_id' => 3], ['contest_id' => 5], ['contest_id' => 3]])
    === ' and contest_id not in (3,5)', 'NOIP 比赛 id 去重后生成排除子句');
check(home_v1_noip_exclusion([['contest_id' => 0]]) === '', 'cid=0 不进入排除子句');

$now = strtotime('2026-11-21 12:00:00');
check(home_v1_contest_state(['start_time' => '2026-11-21 14:00:00', 'end_time' => '2026-11-21 16:00:00'], $now) === 'pending', '未开始 → pending');
check(home_v1_contest_state(['start_time' => '2026-11-21 10:00:00', 'end_time' => '2026-11-21 16:00:00'], $now) === 'running', '进行中 → running');
check(home_v1_contest_state(['start_time' => '2026-11-21 08:00:00', 'end_time' => '2026-11-21 10:00:00'], $now) === 'ended', '已结束 → ended');
check(home_v1_contest_state(['start_time' => '', 'end_time' => ''], $now) === 'pending', '时间缺失时安全降级为 pending');

section('2. ContestCard / 本月之星 / 轮播');

$card = home_v1_contest_card([
    'contest_id' => 1000,
    'title' => '<script>alert(1)</script>',
    'start_time' => '2026-11-21 10:00:00',
    'end_time' => '2026-11-21 16:00:00',
    'private' => 1,
], $now);
$cardKeys = array_keys($card);
sort($cardKeys);
check($cardKeys === ['cid', 'end_time', 'private', 'start_time', 'state', 'title', 'url'], 'ContestCard 字段严格按契约');
check($card['url'] === '/pages/contest/contest.php?cid=1000', 'URL 为根绝对路径');
check($card['private'] === true && $card['state'] === 'running', 'private / state 类型正确');
check(strtotime($card['start_time']) !== false, 'start_time 为可解析 date-time');
check($card['title'] === '<script>alert(1)</script>', '标题为纯文本原文（由模板转义，不返回拼好 HTML）');

$star = home_v1_monthly_star(['user_id' => 'alice', 'nick' => 'Alice', 'ac' => 9], 0);
check($star === ['user_id' => 'alice', 'nick' => 'Alice', 'rank' => 1], '本月之星字符串索引 + rank 从 1');
$starBoth = home_v1_monthly_star([0 => 'bob', 1 => 'Bob', 2 => 7], 2);
check($starBoth['user_id'] === 'bob' && $starBoth['rank'] === 3, '兼容 PDO::FETCH_BOTH 数字索引');

$carousel = home_v1_carousel(['slide0.jpg', 'slide1.jpg', '../evil.png', 'slideX.jpg', 'slide2.jpg']);
check(count($carousel) === 3, '轮播探测过滤非法文件名');
check($carousel[0]['image'] === '/image/slide0.jpg', '轮播资源为根绝对路径');
check($carousel[2]['alt'] === '站点展示图 3', '每张图有可读 alt');

section('3. HomeDTO / SessionDTO 字段白名单');

$dto = home_v1_dto([
    'site_name' => 'MYOJ-DEV',
    'contests' => [$card],
    'carousel' => $carousel,
    'monthly_stars' => [$star],
], '2026-11-21T08:00:00+08:00');
check(array_keys($dto) === ['site_name', 'contests', 'carousel', 'monthly_stars', 'generated_at'], 'HomeDTO 字段严格按契约');
check($dto['site_name'] === 'MYOJ-DEV', 'site_name 取自 $OJ_NAME，不硬编码');
check($dto['generated_at'] === '2026-11-21T08:00:00+08:00', 'generated_at 可注入（单测确定性）');
check(home_v1_dto([])['contests'] === [], '无数据时返回空数组而非 null（空态可读）');

$guest = home_v1_session_dto(['user_id' => '', 'nick' => '']);
check($guest['authenticated'] === false && $guest['user_id'] === null, '游客 authenticated=false / user_id=null');
check($guest['roles'] === [], '游客无角色标记');
check($guest['preferences']['theme'] === 'system' && $guest['preferences']['density'] === 'comfortable', '偏好默认值符合枚举');
check($guest['csrf_endpoint'] === '/api/csrf.php', 'B10 前沿用旧 csrf 端点（D6）');

$admin = home_v1_session_dto([
    'user_id' => 'root',
    'nick' => 'Admin',
    'administrator' => true,
    'source_browser' => true,
    'theme' => 'dark',
    'density' => 'compact',
    'reduced_motion' => true,
]);
check($admin['authenticated'] === true && $admin['user_id'] === 'root', '登录用户 authenticated=true');
check($admin['roles'] === ['administrator', 'source_browser'], '角色仅呈现所需标记，不作授权依据');
check($admin['preferences'] === ['theme' => 'dark', 'density' => 'compact', 'reduced_motion' => true], '偏好枚举与减少动态效果开关');
$invalid = home_v1_session_dto(['user_id' => 'u', 'theme' => 'neon', 'density' => 'wide']);
check($invalid['preferences']['theme'] === 'system' && $invalid['preferences']['density'] === 'comfortable', '非法偏好值回落默认，不抛异常');

section('4. 旧入口行为与 D5 缓存隔离（静态核对）');

$indexPhp = file_get_contents($repoRoot . '/src/web/index.php');
check(strpos($indexPhp, '$cache_time = 30;') !== false, 'index.php 30 秒页面缓存语义不变');
check(strpos($indexPhp, '$OJ_ON_SITE_CONTEST_ID') !== false, '现场比赛重定向保持不变');
check(strpos($indexPhp, '$OJ_NOIP_KEYWORD') !== false, 'NOIP 排除保持不变');
check(strpos($indexPhp, '$OJ_LONG_LOGIN') !== false, '长期登录刷新保持不变');

$themeIndex = file_get_contents($repoRoot . '/src/web/theme/index.php');
check(strpos($themeIndex, "frontend_v2_enabled('home')") !== false, '旧模板保留页面级开关分支');
check(strpos($themeIndex, 'index_v2.php') !== false, '命中时切到新版模板');
check(strpos($themeIndex, 'mysql_query_cache(') !== false, '未命中时旧模板 SQL 行为保持不变（回退旧首页）');

$indexV2 = file_get_contents($repoRoot . '/src/web/theme/index_v2.php');
check(strpos($indexV2, 'mysql_query_cache(') === false && strpos($indexV2, 'pdo_query(') === false, '新版模板不直连 SQL，只消费 DTO');
check(strpos($indexV2, 'home_v1_build()') !== false, '新版模板消费 HomeDTO');
check(strpos($indexV2, 'htmlspecialchars') !== false, '所有输出经转义（XSS）');
check(strpos($indexV2, 'data-oj-carousel') !== false && strpos($indexV2, 'data-oj-countdown') !== false, '轮播 / 倒计时岛屿挂载点存在');

foreach (['session.php', 'home.php'] as $endpoint) {
    $code = file_get_contents($repoRoot . '/src/web/api/v1/' . $endpoint);
    check(preg_match('/(?:require|include)(?:_once)?\s+[^;]*?cache_start\.php/i', $code) !== 1, $endpoint . ' 未引入 cache_start.php（D5）');
    check(strpos($code, 'submission_v1_send(') !== false, $endpoint . ' 统一经响应层输出（private, no-store）');
}

echo "\n============================================\n";
echo "B3 契约单测：{$pass} PASS / {$fail} FAIL\n";
echo "============================================\n";
exit($fail === 0 ? 0 : 1);
