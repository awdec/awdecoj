<?php
// 引入缓存/数据库相关的公共组件
require_once __DIR__ . '/../include/memcache.php';

function get_menu_news()
{
    // 构建菜单新闻的 HTML
    $html = '';
    // 只取菜单新闻，按重要性和时间排序
    $sql = "SELECT `news_id`, `title`
            FROM `news`
            WHERE `menu` = 1
            ORDER BY `importance` ASC, `time` DESC
            LIMIT 10";

    // 使用缓存查询新闻列表
    $rows = mysql_query_cache($sql);
    if (!$rows) {
        return '';
    }

    // 输出每条新闻为菜单项
    foreach ($rows as $row) {
        $newsId = intval($row['news_id']);
        $title = htmlspecialchars($row['title'], ENT_QUOTES, 'UTF-8');
        $html .= "<a class='item' href='/viewnews.php?id={$newsId}'><i class='star icon'></i>{$title}</a>";
    }

    return $html;
}

// 当前请求路径与工作目录，用于判断菜单高亮与路径修正
$url = basename(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
$dir = basename(getcwd());
$path_fix = $dir === 'discuss3' ? '../' : '';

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
    header('Location: ' . $path_fix . 'loginpage.php');
    exit();
}

// 在线用户统计模块（如启用）
if (!empty($OJ_ONLINE)) {
    require_once $path_fix . 'include/online.php';
    $on = new online();
}

// 菜单新闻 HTML 结果
$sql_news_menu_result_html = '';

// 读取菜单新闻：优先 Redis，其次 Session
if (!empty($OJ_MENU_NEWS)) {
    if (!empty($OJ_REDIS)) {
        try {
            $redis = new Redis();
            $redis->connect($OJ_REDISSERVER, $OJ_REDISPORT);

            if (!empty($OJ_REDISAUTH)) {
                $redis->auth($OJ_REDISAUTH);
            }

            // Redis 缓存键
            $redisKey = $OJ_REDISQNAME . '_MENU_NEWS_CACHE';
            $cached = $redis->get($redisKey);

            if ($cached !== false) {
                $sql_news_menu_result_html = $cached;
            } else {
                $sql_news_menu_result_html = get_menu_news();
                // 缓存 5 分钟
                $redis->setex($redisKey, 300, $sql_news_menu_result_html);
            }

            $redis->close();
        } catch (Exception $e) {
            // Redis 失败时回退到数据库查询
            $sql_news_menu_result_html = get_menu_news();
        }
    } else {
        // 无 Redis 时使用 Session 缓存
        $sessionKey = $OJ_NAME . '_MENU_NEWS_CACHE';
        if (isset($_SESSION[$sessionKey])) {
            $sql_news_menu_result_html = $_SESSION[$sessionKey];
        } else {
            $sql_news_menu_result_html = get_menu_news();
            $_SESSION[$sessionKey] = $sql_news_menu_result_html;
        }
    }
}
?>

<!DOCTYPE html>
<html lang="zh-CN">

<head>
    <meta charset="utf-8">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?php echo htmlspecialchars($show_title, ENT_QUOTES, 'UTF-8'); ?></title>
    <!-- 样式引入 -->
    <?php include __DIR__ . '/css.php'; ?>

    <style>
        /* 移动端展示/隐藏控制 */
        @media (max-width: 991px) {
            .mobile-only { display: block !important; }
            .desktop-only { display: none !important; }
        }
    </style>

    <!-- 依赖的 jQuery -->
    <script src="<?php echo $OJ_CDN_URL; ?>vendor/jquery/jquery-latest.js"></script>
</head>

<?php if (!isset($_GET['spa'])) { ?>
<body id="MainBg-C" style="margin-top:49px;">
    <!-- 顶部导航栏 -->
    <div id="page-header" class="ui fixed borderless menu" style="height:49px;z-index:99999;">
        <div id="menu" class="ui stackable container" style="margin-left:auto;margin-right:auto;">
            <!-- 站点标题 -->
            <a class="header item" href="/" style="display:flex;align-items:center;">
                <img src="<?php echo $path_fix; ?>image/logo1.png" alt="logo" style="height:52px;width:auto;margin-right:10px;" onerror="this.style.display='none';">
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
                <a class="item <?php if ($url == 'problemset.php') {
                    echo 'active';
                } ?>" href="<?php echo $path_fix; ?>problemset.php">
                    <i class="list icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_PROBLEMS,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <!-- <a class="item <?php if ($url == 'category.php') {
                    echo 'active';
                } ?>" href="<?php echo $path_fix; ?>category.php">
                    <i class="globe icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_SOURCE,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a> -->

                <a class="item <?php if ($url == 'contest.php') {
                    echo 'active';
                } ?>" href="<?php echo $path_fix; ?>contest.php<?php if (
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
                } ?>" href="<?php echo $path_fix; ?>status.php">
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
                    } ?>" href="<?php echo $path_fix; ?>recent-contest.php">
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
                    <a class="item" href="<?php echo $path_fix; ?>contest.php">
                        <i class="arrow left icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                            '比赛' . $MSG_LIST,
                            ENT_QUOTES,
                            'UTF-8',
                        ); ?></span>
                    </a>
                <?php } ?>

                <a class="item active" href="<?php echo $path_fix; ?>contest.php?cid=<?php echo $cid; ?>">
                    <i class="list icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_PROBLEMS . $MSG_LIST,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <a class="item active" href="<?php echo $path_fix; ?>status.php?cid=<?php echo $cid; ?>">
                    <i class="tasks icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_STATUS . $MSG_LIST,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <a class="item active" href="<?php echo $path_fix; ?>contestrank.php?cid=<?php echo $cid; ?>">
                    <i class="numbered list icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                        $MSG_RANKLIST,
                        ENT_QUOTES,
                        'UTF-8',
                    ); ?></span>
                </a>

                <a class="item active" href="<?php echo $path_fix; ?>contestrank-oi.php?cid=<?php echo $cid; ?>">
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
                    <a class="item active" href="<?php echo $path_fix; ?>conteststatistics.php?cid=<?php echo $cid; ?>">
                        <i class="eye icon"></i><span class="desktop-only"><?php echo htmlspecialchars(
                            $MSG_STATISTICS,
                            ENT_QUOTES,
                            'UTF-8',
                        ); ?></span>
                    </a>
                <?php } ?>
            <?php
            } ?>

            <?php if (!empty($OJ_MENU_DROPDOWN)) { ?>
                <!-- 下拉菜单形式的学习资料 -->
                <div class="ui simple dropdown item">
                    <i class="book icon"></i>
                    <span class="desktop-only">学习资料</span>
                    <i class="dropdown icon"></i>
                    <div class="menu">
                        <?php echo $sql_news_menu_result_html; ?>
                    </div>
                </div>
            <?php } else { ?>
                <!-- 直接平铺菜单新闻 -->
                <?php echo $sql_news_menu_result_html; ?>
            <?php } ?>

            <div class="right menu">
                <?php if (isset($_SESSION[$OJ_NAME . '_user_id'])) { ?>
                    <!-- 已登录用户菜单 -->
                    <a href="<?php echo $path_fix; ?>/userinfo.php?user=<?php echo urlencode(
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
                                <a class="item" href="modifypage.php"><i class="edit icon"></i><?php echo htmlspecialchars(
                                    $MSG_REG_INFO,
                                    ENT_QUOTES,
                                    'UTF-8',
                                ); ?></a>
                                <a class="item" href="portal.php"><i class="tasks icon"></i><?php echo htmlspecialchars(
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
                                    <a class="item" href="admin/"><i class="settings icon"></i><?php echo htmlspecialchars(
                                        $MSG_ADMIN,
                                        ENT_QUOTES,
                                        'UTF-8',
                                    ); ?></a>
                                <?php } ?>
                                <!-- 退出登录 -->
                                <a class="item" href="logout.php"><i class="power icon"></i><?php echo htmlspecialchars(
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
                        <a class="ui button" style="margin-right:0.5em;" href="loginpage.php">
                            <?php echo htmlspecialchars($MSG_LOGIN, ENT_QUOTES, 'UTF-8'); ?>
                        </a>

                        <?php if (!empty($OJ_REGISTER)) { ?>
                            <!-- 注册入口 -->
                            <a class="ui primary button" href="registerpage.php">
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
