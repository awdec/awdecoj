<?php
/**
 * W0 / B1 前端 v2 门面：页面级开关、Vite manifest loader、失败降级与遥测骨架。
 *
 * 硬约束（D3 / D4 / D5、G1 门禁，见 docs/w0-baseline/09-decision-record.md）：
 *  1. 任何失败（配置缺失、manifest 缺失/损坏、入口缺失、产物缺失）都**不输出任何新脚本/样式**，
 *     不抛异常、不中断旧模板渲染，绝不留下空白页。
 *  2. 开关只影响呈现，**不参与授权判断**；全局默认关闭，未部署配置文件时同样按关闭处理。
 *  3. 灰度命中页声明 `Cache-Control: private, no-store`，避免共享 HTML 缓存把新版发给未命中用户。
 *  4. 新资源一律根绝对路径 `/static/app/...`，不受 `<base href="/">` 影响。
 *  5. 本文件无顶层副作用，可被前台/后台公共壳安全 require_once。
 *
 * 本批不修改 cache_start.php 的缓存键（P7 顺延 B3 独立安全评审）。
 */

/** 页面名 → URL  basename 映射；未知页面一律按 unknown 处理（关闭）。 */
function frontend_v2_page_key(): string
{
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
    if (!is_string($path) || $path === '' || $path === '/') {
        return 'home';
    }
    $base = strtolower(basename($path));
    $map = [
        'index.php' => 'home',
        'problemset.php' => 'problemset',
        'problem.php' => 'problem',
        'status.php' => 'status',
        'submitpage.php' => 'submit',
        'contest.php' => 'contest',
        'contestrank.php' => 'contest_rank',
        'contestrank-oi.php' => 'contest_rank',
        'userinfo.php' => 'user',
        'loginpage.php' => 'login',
        'news.php' => 'news',
    ];
    return $map[$base] ?? 'unknown';
}

/** 读取配置；文件不存在或格式异常一律回落到全关默认值，不抛异常。 */
function frontend_v2_config(): array
{
    static $cache = null;
    if ($cache !== null) {
        return $cache;
    }
    $defaults = [
        'enabled' => false,
        'pages' => [],
        'groups' => [],
        'users' => [],
        'telemetry' => true,
    ];
    // 仅测试期生效的覆盖（生产环境不设置该变量时走真实配置路径）。
    $override = getenv('FRONTEND_V2_CONFIG_FILE');
    $file = (is_string($override) && $override !== '') ? $override : __DIR__ . '/frontend_v2.inc.php';
    if (is_readable($file)) {
        $loaded = include $file;
        if (is_array($loaded)) {
            $cache = array_merge($defaults, $loaded);
            return $cache;
        }
    }
    $cache = $defaults;
    return $cache;
}

/** 页面级开关判定。只影响呈现，不参与授权判断。 */
function frontend_v2_enabled(?string $page = null): bool
{
    $config = frontend_v2_config();
    $page = $page ?? frontend_v2_page_key();
    if ($page === 'unknown') {
        return false;
    }
    $pages = is_array($config['pages'] ?? null) ? $config['pages'] : [];
    $on = (bool) ($pages[$page] ?? $config['enabled']);
    if (!$on) {
        return false;
    }

    // 用户组 / 用户白名单：两者均为空表示不限制；命中其一即可。
    $groups = is_array($config['groups'] ?? null) ? $config['groups'] : [];
    $users = is_array($config['users'] ?? null) ? $config['users'] : [];
    if ($groups === [] && $users === []) {
        return true;
    }
    $ojName = $GLOBALS['OJ_NAME'] ?? '';
    $uid = (string) ($_SESSION[$ojName . '_user_id'] ?? '');
    $group = (string) ($_SESSION[$ojName . '_group_name'] ?? '');
    if ($uid !== '' && in_array($uid, $users, true)) {
        return true;
    }
    if ($group !== '' && in_array($group, $groups, true)) {
        return true;
    }
    return false;
}

/** 在公共壳最早期调用：命中页声明不缓存，并阻断服务端共享 HTML 缓存写入。 */
function frontend_v2_prepare(): void
{
    if (!frontend_v2_enabled()) {
        return;
    }
    if (!headers_sent()) {
        header('Cache-Control: private, no-store, max-age=0');
        header('Pragma: no-cache');
    }

    // D3/G1：HTTP 的 no-store 只约束浏览器与代理，管不到 PHP 自己的共享 HTML 缓存。
    // cache_start.php 在页面入口已用 $OJ_NAME+HTTP_HOST+REQUEST_URI(+可选 session) 生成 $cache_file，
    // cache_end.php 若发现 isset($cache_file) 会把响应写进 APCu / memcache 供所有游客共享。
    // 命中页不撤销该变量，就会把「注入版 HTML」写进共享键，未命中用户随后拿到新版（G1 第 4 条要防的串页）。
    // 这里在 header.php（早于 cache_end.php、晚于 cache_start.php）撤销它，使命中页只渲染、不写缓存。
    // 不修改 cache_start.php 的缓存键（P7 顺延 B3），因此对未命中页的既有缓存行为零影响。
    unset($GLOBALS['cache_file']);
}

function frontend_v2_manifest_path(): string
{
    // 仅测试期生效的覆盖（生产环境不设置该变量时走真实产物路径）。
    $override = getenv('FRONTEND_V2_MANIFEST_FILE');
    if (is_string($override) && $override !== '') {
        return $override;
    }
    return dirname(__DIR__) . '/static/app/manifest.json';
}

function frontend_v2_asset_dir(): string
{
    $override = getenv('FRONTEND_V2_ASSET_DIR');
    if (is_string($override) && $override !== '') {
        return rtrim($override, '/') . '/';
    }
    return dirname(__DIR__) . '/static/app/';
}

function frontend_v2_static_url(string $file): string
{
    return '/static/app/' . ltrim($file, '/');
}

/** 遥测骨架：只记录元信息，绝不记录源码、token、密码、cookie 或 POST body。 */
function frontend_v2_telemetry(string $event, array $context = []): void
{
    $config = frontend_v2_config();
    if (empty($config['telemetry'])) {
        return;
    }
    $record = [
        'ts' => gmdate('c'),
        'event' => $event,
        'page' => frontend_v2_page_key(),
        'version' => 'b1',
        'request_id' => (string) ($_SERVER['HTTP_X_REQUEST_ID'] ?? $_SERVER['REQUEST_TIME_FLOAT'] ?? ''),
        'ua' => substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 120),
        'context' => $context,
    ];
    @error_log('[frontend_v2] ' . json_encode($record, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
}

/** manifest loader：失败返回 null 并记一条遥测，绝不抛异常。 */
function frontend_v2_manifest(): ?array
{
    static $done = false;
    static $cache = null;
    if ($done) {
        return $cache;
    }
    $done = true;
    $path = frontend_v2_manifest_path();
    if (!is_readable($path)) {
        frontend_v2_telemetry('manifest_missing', ['path' => $path]);
        return null;
    }
    $raw = @file_get_contents($path);
    if ($raw === false) {
        frontend_v2_telemetry('manifest_unreadable', ['path' => $path]);
        return null;
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        frontend_v2_telemetry('manifest_invalid_json', ['path' => $path]);
        return null;
    }
    $cache = $data;
    return $cache;
}

/** 解析某页面的入口；路径限定在 assets/ 内，防目录穿越。 */
function frontend_v2_entry(string $page): ?array
{
    $manifest = frontend_v2_manifest();
    if ($manifest === null) {
        return null;
    }
    $key = 'src/app/' . $page . '.ts';
    if (!isset($manifest[$key]) || !is_array($manifest[$key])) {
        frontend_v2_telemetry('entry_missing', ['entry' => $key]);
        return null;
    }
    $entry = $manifest[$key];
    $file = $entry['file'] ?? null;
    if (!is_string($file) || !preg_match('#^assets/[A-Za-z0-9_.-]+\.js$#', $file)) {
        frontend_v2_telemetry('entry_unsafe_path', ['entry' => $key]);
        return null;
    }
    // Vite 把共享 CSS 挂在首个入口，其余入口通过 imports 间接引用；
    // 必须沿 imports 链递归收集，否则灰度页会加载 JS 却缺少样式。
    $css = [];
    $seen = [];
    $collect = function (string $nodeKey) use (&$collect, &$seen, &$css, $manifest): void {
        if (isset($seen[$nodeKey])) {
            return;
        }
        $seen[$nodeKey] = true;
        $node = $manifest[$nodeKey] ?? null;
        if (!is_array($node)) {
            return;
        }
        if (!empty($node['css']) && is_array($node['css'])) {
            foreach ($node['css'] as $item) {
                if (is_string($item) && preg_match('#^assets/[A-Za-z0-9_.-]+\.css$#', $item)) {
                    $css[] = $item;
                }
            }
        }
        if (!empty($node['imports']) && is_array($node['imports'])) {
            foreach ($node['imports'] as $imp) {
                if (is_string($imp)) {
                    $collect($imp);
                }
            }
        }
    };
    $collect($key);
    $css = array_values(array_unique($css));
    return ['file' => $file, 'css' => $css];
}

/** head 内注入：仅在开关命中且 manifest/产物全部有效时输出，否则零输出。 */
function frontend_v2_head(): void
{
    if (!frontend_v2_enabled()) {
        return;
    }
    $page = frontend_v2_page_key();
    $entry = frontend_v2_entry($page);
    if ($entry === null) {
        return; // D4：静默降级，仅渲染旧模板
    }
    $dir = frontend_v2_asset_dir();
    $files = array_merge([$entry['file']], $entry['css']);
    foreach ($files as $rel) {
        if (!is_file($dir . $rel)) {
            frontend_v2_telemetry('asset_missing', ['file' => $rel]);
            return;
        }
    }
    foreach ($entry['css'] as $rel) {
        $url = htmlspecialchars(frontend_v2_static_url($rel), ENT_QUOTES, 'UTF-8');
        echo '<link rel="stylesheet" href="' . $url . '">' . "\n";
    }
    $url = htmlspecialchars(frontend_v2_static_url($entry['file']), ENT_QUOTES, 'UTF-8');
    echo '<script type="module" src="' . $url . '"></script>' . "\n";
}

/** footer 内注入挂载点：B1 不渲染任何组件，hidden 保证零视觉影响。 */
function frontend_v2_mount(): void
{
    if (!frontend_v2_enabled()) {
        return;
    }
    $entry = frontend_v2_entry(frontend_v2_page_key());
    if ($entry === null) {
        return;
    }
    $page = htmlspecialchars(frontend_v2_page_key(), ENT_QUOTES, 'UTF-8');
    echo '<div class="oj-v2" id="frontend-v2-root" data-page="' . $page . '" data-version="b1" hidden></div>' . "\n";
}
