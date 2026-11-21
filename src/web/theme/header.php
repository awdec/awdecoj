<?php
// 引入缓存/数据库相关的公共组件
require_once __DIR__ . '/../include/memcache.php';
// W0/B1：前端 v2 门面（无顶层副作用；任何失败一律降级为全关，不改变旧模板输出）
require_once __DIR__ . '/../include/frontend_v2.php';
if (function_exists('frontend_v2_prepare')) {
    frontend_v2_prepare();
}

// 当前请求路径，用于判断菜单高亮
$url = basename(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));

// 未登录且需要登录时强制跳转登录页
if (
    !empty($OJ_NEED_LOGIN) &&
    !in_array($url, [
        'loginpage.php',
        'lostpassword.php',
        'lostpassword2.php',
        'registerpage.php',
    ]) &&
    !isset($_SESSION[$OJ_NAME . '_user_id'])
) {
    header('Location: /pages/auth/loginpage.php');
    exit();
}

// 在线用户统计模块（如启用）
if (!empty($OJ_ONLINE)) {
    require_once OJ_ROOT . '/include/online.php';
    $on = new online();
}
?>

<!DOCTYPE html>
<html lang="zh-CN">

<head>
    <base href="/">
    <meta charset="utf-8">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?php echo htmlspecialchars($show_title, ENT_QUOTES, 'UTF-8'); ?></title>
    <!-- 样式引入 -->
    <?php include __DIR__ . '/css.php'; if (function_exists('frontend_v2_head')) frontend_v2_head(); ?>

    <style>
        /* 移动端展示/隐藏控制 */
        @media (max-width: 991px) {
            .mobile-only { display: block !important; }
            .desktop-only { display: none !important; }
        }
    </style>

    <!-- 依赖的 jQuery -->
    <script src="<?php echo $OJ_CDN_URL ?: '/'; ?>vendor/jquery/jquery-latest.js"></script>
</head>

<?php if (!isset($_GET['spa'])) { ?>
<body id="MainBg-C" style="margin-top:49px;">
    <!-- 慢页面（状态列表等）导航等待提示：服务端渲染期间旧页面保持可见 -->
    <div id="oj-nav-loading" style="display:none;pointer-events:none;position:fixed;top:0;left:0;right:0;bottom:0;z-index:100000;background:rgba(255,255,255,.8);">
        <div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);text-align:center;">
            <div class="ui active inline loader" style="display:block;margin:0 auto 12px;"></div>
            <div style="font-size:16px;color:#555;">正在加载，请稍候…</div>
        </div>
    </div>
    <script>
    (function () {
        var overlay = document.getElementById('oj-nav-loading');
        var hideTimer = null;
        function show() {
            overlay.style.display = 'block';
            if (hideTimer) clearTimeout(hideTimer);
            hideTimer = setTimeout(hide, 45000);
        }
        function hide() { overlay.style.display = 'none'; }
        window.addEventListener('pageshow', hide);
        document.addEventListener('click', function (e) {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            var a = e.target.closest ? e.target.closest('a[href]') : null;
            if (!a || a.target === '_blank') return;
            if ((a.getAttribute('href') || '').indexOf('status.php') === -1) return;
            show();
        }, true);
        document.addEventListener('submit', function (e) {
            var action = e.target.getAttribute('action') || location.pathname;
            if (action.indexOf('status.php') !== -1) show();
        }, true);
    })();
    </script>
    <!-- 顶部导航栏 -->
    <div id="page-header" class="ui fixed borderless menu" style="height:49px;z-index:99999;">
        <div id="menu" class="ui stackable container" style="margin-left:auto;margin-right:auto;">
            <!-- 站点标题 -->
            <a class="header item" href="/" style="display:flex;align-items:center;">
                <img src="/image/logo.png" alt="logo" style="height:44px;width:auto;max-width:120px;margin-right:10px;flex:none;object-fit:contain;border-radius:6px;" onerror="this.style.display='none';">
                <span style="font-family:'Exo 2';font-size:1.5em;font-weight:600;">
                    <?php echo $domain == $DOMAIN
                        ? htmlspecialchars($OJ_NAME, ENT_QUOTES, 'UTF-8')
                        : htmlspecialchars(ucwords($OJ_NAME) . "'s OJ", ENT_QUOTES, 'UTF-8'); ?>
                </span>
            </a>

            <!-- 首页 -->
            <a class="desktop-only item" href="/">
                <i class="home icon"></i>
                <span class="desktop-only"><?php echo htmlspecialchars(
                    $MSG_HOME,
                    ENT_QUOTES,
                    'UTF-8',
                ); ?></span>
            </a>

            <?php if (
                !isset($OJ_ON_SITE_CONTEST_ID) &&
                (!isset($_GET['cid']) || intval($_GET['cid']) == 0)
            ) { ?>
                <!-- 非比赛场景的菜单 -->
                <a class="item <?php if ($url == 'news.php') {
                    echo 'active';
                } ?>" href="/pages/misc/news.php">
                    <i class="newspaper icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_NEWS,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <a class="item <?php if ($url == 'problemset.php') {
                    echo 'active';
                } ?>" href="/pages/problem/problemset.php">
                    <i class="list icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_PROBLEMS,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <!-- <a class="item <?php if ($url == 'category.php') {
                    echo 'active';
                } ?>" href="/pages/problem/category.php">
                    <i class="globe icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_SOURCE,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a> -->

                <a class="item <?php if ($url == 'contest.php') {
                    echo 'active';
                } ?>" href="/pages/contest/contest.php<?php if (
    isset($_SESSION[$OJ_NAME . '_user_id'])
) {
    echo '?my';
} ?>">
                    <i class="trophy icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        '比赛',
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>    

                <a class="item <?php if ($url == 'status.php') {
                    echo 'active';
                } ?>" href="/pages/submission/status.php">
                    <i class="tasks icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_STATUS,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <?php if (!empty($OJ_RECENT_CONTEST)) { ?>
                    <!-- 最近比赛入口 -->
                    <a class="item <?php if ($url == 'recent-contest.php') {
                        echo 'active';
                    } ?>" href="/pages/contest/recent-contest.php">
                        <i class="bullhorn icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                            $MSG_RECENT_CONTEST,
                            ENT_QUOTES,
                            'UTF-8',
                        ); ?></span>
                    </a>
                <?php } ?>
            <?php } ?>

            <?php if (isset($_GET['cid']) && intval($_GET['cid']) > 0) {
                $cid = intval($_GET['cid']); ?>
                <!-- 比赛场景的菜单 -->
                <?php if (!isset($OJ_ON_SITE_CONTEST_ID)) { ?>
                    <a class="item" href="/pages/contest/contest.php">
                        <i class="arrow left icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                            '比赛' . $MSG_LIST,
                            ENT_QUOTES,
                            'UTF-8',
                        ); ?></span>
                    </a>
                <?php } ?>

                <a class="item active" href="/pages/contest/contest.php?cid=<?php echo $cid; ?>">
                    <i class="list icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_PROBLEMS . $MSG_LIST,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <a class="item active" href="/pages/submission/status.php?cid=<?php echo $cid; ?>">
                    <i class="tasks icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_STATUS . $MSG_LIST,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <a class="item active" href="/pages/contest/contestrank.php?cid=<?php echo $cid; ?>">
                    <i class="numbered list icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_RANKLIST,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <a class="item active" href="/pages/contest/contestrank-oi.php?cid=<?php echo $cid; ?>">
                    <i class="child icon"></i><span class="desktop-only">OI-<?php echo htmlspecialchars(
                        $MSG_RANKLIST,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <?php if (
                    isset($_SESSION[$OJ_NAME . '_administrator']) ||
                    isset($_SESSION[$OJ_NAME . '_contest_creator']) ||
                    isset($_SESSION[$OJ_NAME . '_problem_editor'])
                ) { ?>
                    <!-- 管理员/出题者统计入口 -->
                    <a class="item active" href="/pages/contest/conteststatistics.php?cid=<?php echo $cid; ?>">
                        <i class="eye icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                            $MSG_STATISTICS,
                            ENT_QUOTES,
                            'UTF-8',
                        ); ?></span>
                    </a>
                <?php } ?>
            <?php
            } ?>

            <div class="right menu">
                <?php if (isset($_SESSION[$OJ_NAME . '_user_id'])) { ?>
                    <!-- 已登录用户菜单 -->
                    <a href="/pages/user/userinfo.php?user=<?php echo urlencode(
    $_SESSION[$OJ_NAME . '_user_id'],
); ?>" style="color:inherit;">
                        <div class="ui simple dropdown item">
                            <?php
                            // 显示用户ID、昵称、分组
                            echo htmlspecialchars(
                                $_SESSION[$OJ_NAME . '_user_id'],
                                ENT_QUOTES,
                                'UTF-8',
                            );
                            if (!empty($_SESSION[$OJ_NAME . '_nick'])) {
                                echo '(' .
                                    htmlspecialchars(
                                        $_SESSION[$OJ_NAME . '_nick'],
                                        ENT_QUOTES,
                                        'UTF-8',
                                    ) .
                                    ')';
                            }
                            if (!empty($_SESSION[$OJ_NAME . '_group_name'])) {
                                echo '[' .
                                    htmlspecialchars(
                                        $_SESSION[$OJ_NAME . '_group_name'],
                                        ENT_QUOTES,
                                        'UTF-8',
                                    ) .
                                    ']';
                            }
                            ?>
                            <i class="dropdown icon"></i>

                            <div class="menu">
                                <!-- 个人中心相关入口 -->
                                <a class="item" href="/pages/auth/modifypage.php"><i class="edit icon"></i><?php echo htmlspecialchars(
                                    $MSG_REG_INFO,
                                    ENT_QUOTES,
                                    'UTF-8',
                                ); ?></a>
                                <a class="item" href="/pages/problem/portal.php"><i class="tasks icon"></i><?php echo htmlspecialchars(
                                    $MSG_TODO,
                                    ENT_QUOTES,
                                    'UTF-8',
                                ); ?></a>

                                <?php if (
                                    !empty($OJ_SaaS_ENABLE) &&
                                    $_SERVER['HTTP_HOST'] == $DOMAIN
                                ) { ?>
                                    <!-- SaaS 子域入口 -->
                                    <a class="item" href="http://<?php echo rawurlencode(
                                        $_SESSION[$OJ_NAME . '_user_id'],
                                    ) .
                                        '.' .
                                        $DOMAIN; ?>">
                                        <i class="globe icon"></i>MyOJ
                                    </a>
                                <?php } ?>

                                <?php if (
                                    isset($_SESSION[$OJ_NAME . '_administrator']) ||
                                    isset($_SESSION[$OJ_NAME . '_contest_creator']) ||
                                    isset($_SESSION[$OJ_NAME . '_user_adder']) ||
                                    isset($_SESSION[$OJ_NAME . '_password_setter']) ||
                                    isset($_SESSION[$OJ_NAME . '_problem_editor'])
                                ) { ?>
                                    <!-- 管理入口 -->
                                    <a class="item" href="/admin/"><i class="settings icon"></i><?php echo htmlspecialchars(
                                        $MSG_ADMIN,
                                        ENT_QUOTES,
                                        'UTF-8',
                                    ); ?></a>
                                <?php } ?>
                                <!-- 退出登录 -->
                                <a class="item" href="/api/logout.php"><i class="power icon"></i><?php echo htmlspecialchars(
                                    $MSG_LOGOUT,
                                    ENT_QUOTES,
                                    'UTF-8',
                                ); ?></a>
                            </div>
                        </div>
                    </a>
                <?php } else { ?>
                    <!-- 未登录用户入口 -->
                    <div class="item">
                        <a class="ui button" style="margin-right:0.5em;" href="/pages/auth/loginpage.php">
                            <?php echo htmlspecialchars($MSG_LOGIN, ENT_QUOTES, 'UTF-8'); ?>
                        </a>

                        <?php if (!empty($OJ_REGISTER)) { ?>
                            <!-- 注册入口 -->
                            <a class="ui primary button" href="/pages/auth/registerpage.php">
                                <?php echo htmlspecialchars($MSG_REGISTER, ENT_QUOTES, 'UTF-8'); ?>
                            </a>
                        <?php } ?>
                    </div>
                <?php } ?>
            </div>
        </div>
    </div>

    <!-- 内容区域开始 -->
    <div style="margin-top:49px;">
        <div id="main" class="ui main container">
<?php } ?>
