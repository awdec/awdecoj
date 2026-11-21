<?php
/**
 * W0 / B1 PHP 侧确定性单元测试（docs/w0-baseline/scripts/verify-b1-php.php）。
 *
 * 每个场景必须独立进程运行（frontend_v2_config()/manifest() 有进程内 static 缓存）：
 *     php verify-b1-php.php <scenario>
 *
 * 场景通过环境变量指向临时配置 / manifest / 资源目录，绝不触碰真实产物与线上文件。
 * 输出一行 `PASS <name>` 或 `FAIL <name> | <detail>`，退出码 0/1。
 */

error_reporting(E_ALL & ~E_WARNING);
$scenario = $argv[1] ?? '';
$tmp = sys_get_temp_dir() . '/oj-b1-php-' . getmypid();
@mkdir($tmp, 0777, true);
@mkdir($tmp . '/assets', 0777, true);

function tmp_manifest($dir, $data)
{
    $p = $dir . '/manifest.json';
    file_put_contents($p, $data);
    putenv('FRONTEND_V2_MANIFEST_FILE=' . $p);
    return $p;
}

function tmp_assets($dir, $files)
{
    foreach ($files as $rel) {
        @mkdir(dirname($dir . '/' . $rel), 0777, true);
        file_put_contents($dir . '/' . $rel, '/* stub */');
    }
    putenv('FRONTEND_V2_ASSET_DIR=' . $dir);
}

function tmp_config($dir, $php)
{
    $p = $dir . '/frontend_v2.inc.php';
    file_put_contents($p, "<?php\n" . $php);
    putenv('FRONTEND_V2_CONFIG_FILE=' . $p);
    return $p;
}

function cleanup($dir)
{
    foreach (glob($dir . '/assets/*') ?: [] as $f) {
        @unlink($f);
    }
    foreach (glob($dir . '/*') ?: [] as $f) {
        if (is_file($f)) {
            @unlink($f);
        }
    }
    @rmdir($dir . '/assets');
    @rmdir($dir);
}

function check($name, $ok, $detail = '')
{
    echo ($ok ? 'PASS ' : 'FAIL ') . $name . ($detail !== '' ? ' | ' . $detail : '') . "\n";
    if (!$ok) {
        exit(1);
    }
}

// 公共请求上下文
$_SERVER['REQUEST_URI'] = '/';
$_SERVER['HTTP_HOST'] = '127.0.0.1:8080';
$_SERVER['HTTP_USER_AGENT'] = 'b1-php-test/1.0';
$_SERVER['REQUEST_TIME_FLOAT'] = microtime(true);
$_SESSION = [];
$GLOBALS['OJ_NAME'] = 'ZSTUOJ';

require_once dirname(__DIR__, 3) . '/src/web/include/frontend_v2.php';

switch ($scenario) {
    case 'default-off':
        // 不设置 FRONTEND_V2_CONFIG_FILE，指向一个不存在的路径
        putenv('FRONTEND_V2_CONFIG_FILE=' . $tmp . '/nonexistent.inc.php');
        check('page_key(/) = home', frontend_v2_page_key() === 'home');
        check('page_key(unknown) 关闭', frontend_v2_enabled('unknown') === false);
        check('默认全关 home', frontend_v2_enabled('home') === false);
        check('默认全关 problemset', frontend_v2_enabled('problemset') === false);
        check('默认配置 telemetry 开', frontend_v2_config()['telemetry'] === true);
        $GLOBALS['cache_file'] = 'sentinel';
        ob_start();
        frontend_v2_prepare();
        frontend_v2_head();
        frontend_v2_mount();
        $out = ob_get_clean();
        check('全关时 head/mount 零输出', $out === '', 'len=' . strlen($out));
        check('全关时不撤销 cache_file', isset($GLOBALS['cache_file']), 'cache_file 应保留');
        break;

    case 'page-on':
        tmp_config($tmp, "return ['enabled' => false, 'pages' => ['home' => true], 'telemetry' => false];");
        tmp_assets($tmp, ['assets/home-AAAAAAAA.js', 'assets/home-BBBBBBBB.css']);
        tmp_manifest($tmp, json_encode([
            'src/app/home.ts' => [
                'file' => 'assets/home-AAAAAAAA.js',
                'isEntry' => true,
                'css' => ['assets/home-BBBBBBBB.css'],
            ],
        ]));
        check('home 命中', frontend_v2_enabled('home') === true);
        check('problemset 未命中', frontend_v2_enabled('problemset') === false);
        check('unknown 关闭', frontend_v2_enabled('unknown') === false);
        $GLOBALS['cache_file'] = 'sentinel';
        frontend_v2_prepare();
        check('命中页撤销 cache_file（阻断共享缓存写入）', !isset($GLOBALS['cache_file']));
        $entry = frontend_v2_entry('home');
        check('entry 解析 file', $entry['file'] === 'assets/home-AAAAAAAA.js');
        check('entry 解析 css', $entry['css'] === ['assets/home-BBBBBBBB.css']);
        ob_start();
        frontend_v2_head();
        $head = ob_get_clean();
        check('head 注入 CSS link', strpos($head, '/static/app/assets/home-BBBBBBBB.css') !== false);
        check('head 注入 module script', strpos($head, 'type="module"') !== false);
        check('head 使用根绝对路径', strpos($head, 'href="/static/app/') !== false);
        ob_start();
        frontend_v2_mount();
        $mount = ob_get_clean();
        check('mount 输出 .oj-v2 hidden 挂载点', strpos($mount, 'class="oj-v2"') !== false && strpos($mount, 'hidden') !== false);
        break;

    case 'imports-css':
        // 回归：Vite 把共享 CSS 挂在 home，problem 经 imports 引用；loader 必须沿链收集
        tmp_config($tmp, "return ['enabled' => true, 'pages' => ['problem' => true], 'telemetry' => false];");
        tmp_assets($tmp, ['assets/problem-CCCCCCCC.js', 'assets/home-BBBBBBBB.css']);
        $_SERVER['REQUEST_URI'] = '/pages/problem/problem.php?id=1000';
        tmp_manifest($tmp, json_encode([
            'src/app/home.ts' => [
                'file' => 'assets/home-AAAAAAAA.js',
                'isEntry' => true,
                'css' => ['assets/home-BBBBBBBB.css'],
            ],
            'src/app/problem.ts' => [
                'file' => 'assets/problem-CCCCCCCC.js',
                'isEntry' => true,
                'imports' => ['src/app/home.ts'],
            ],
        ]));
        $entry = frontend_v2_entry('problem');
        check('problem 自身无 css 时经 imports 收集到 CSS', $entry !== null && $entry['css'] === ['assets/home-BBBBBBBB.css'], json_encode($entry));
        break;

    case 'manifest-missing':
        tmp_config($tmp, "return ['enabled' => true, 'pages' => ['home' => true], 'telemetry' => false];");
        putenv('FRONTEND_V2_MANIFEST_FILE=' . $tmp . '/no-such-manifest.json');
        check('缺失 manifest 返回 null', frontend_v2_manifest() === null);
        ob_start();
        frontend_v2_head();
        frontend_v2_mount();
        $out = ob_get_clean();
        check('缺失 manifest 时零注入且无异常', $out === '', 'len=' . strlen($out));
        break;

    case 'manifest-corrupt':
        tmp_config($tmp, "return ['enabled' => true, 'pages' => ['home' => true], 'telemetry' => false];");
        tmp_manifest($tmp, '{ this is not valid json');
        check('损坏 JSON 返回 null', frontend_v2_manifest() === null);
        ob_start();
        frontend_v2_head();
        frontend_v2_mount();
        $out = ob_get_clean();
        check('损坏 JSON 时零注入', $out === '', 'len=' . strlen($out));
        break;

    case 'manifest-unsafe':
        tmp_config($tmp, "return ['enabled' => true, 'pages' => ['home' => true], 'telemetry' => false];");
        tmp_manifest($tmp, json_encode([
            'src/app/home.ts' => ['file' => 'assets/../../etc/passwd', 'isEntry' => true],
        ]));
        check('路径穿越被拒绝', frontend_v2_entry('home') === null);
        ob_start();
        frontend_v2_head();
        $out = ob_get_clean();
        check('非法路径零注入', $out === '');
        break;

    case 'asset-missing':
        tmp_config($tmp, "return ['enabled' => true, 'pages' => ['home' => true], 'telemetry' => false];");
        tmp_assets($tmp, []); // 资源目录存在但文件缺失
        tmp_manifest($tmp, json_encode([
            'src/app/home.ts' => ['file' => 'assets/home-AAAAAAAA.js', 'isEntry' => true, 'css' => []],
        ]));
        ob_start();
        frontend_v2_head();
        $out = ob_get_clean();
        check('产物缺失时零注入', $out === '', 'len=' . strlen($out));
        break;

    case 'config-corrupt':
        tmp_config($tmp, "return 'not-an-array';");
        check('非数组配置回落全关', frontend_v2_enabled('home') === false);
        break;

    case 'user-whitelist':
        tmp_config($tmp, "return ['enabled' => true, 'pages' => ['home' => true], 'users' => ['alice'], 'telemetry' => false];");
        check('白名单用户未登录时不命中', frontend_v2_enabled('home') === false);
        $_SESSION['ZSTUOJ_user_id'] = 'alice';
        check('白名单用户命中', frontend_v2_enabled('home') === true);
        $_SESSION['ZSTUOJ_user_id'] = 'bob';
        check('非白名单用户不命中', frontend_v2_enabled('home') === false);
        break;

    case 'page-key-map':
        $cases = [
            '/' => 'home',
            '/index.php' => 'home',
            '/pages/problem/problemset.php' => 'problemset',
            '/pages/problem/problem.php?id=1000' => 'problem',
            '/pages/submission/status.php' => 'status',
            '/pages/contest/contestrank.php?cid=1' => 'contest_rank',
            '/pages/user/userinfo.php?user=admin' => 'user',
            '/admin/problem/problem_list.php' => 'unknown',
        ];
        foreach ($cases as $uri => $want) {
            $_SERVER['REQUEST_URI'] = $uri;
            check("page_key($uri) = $want", frontend_v2_page_key() === $want, frontend_v2_page_key());
        }
        break;

    default:
        echo "FAIL unknown scenario | $scenario\n";
        exit(1);
}

cleanup($tmp);
