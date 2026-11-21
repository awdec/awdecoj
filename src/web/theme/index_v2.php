<?php
/**
 * W1 / B3 · 新版首页模板（`frontend_v2.home` 命中时由 theme/index.php 切换）
 *
 *  - 首屏全部由 PHP 服务端输出（Hero / 比赛卡 / 轮播 / 本月之星），Vue 只做交互岛屿，
 *    无 JavaScript 时内容仍可读、CTA 链接可用（08-page-prototypes.md §2）。
 *  - 数据来自 home_v1_build() 的 HomeDTO，模板不再直连 SQL；所有输出经 htmlspecialchars。
 *  - 不改变现场比赛重定向、NOIP 排除、长期登录刷新、30 秒页面缓存语义（仍在 index.php）。
 *  - 全部内容置于 .oj-v2 作用域，不覆盖 Semantic UI 全局样式（06 §1）。
 */
require_once __DIR__ . '/../include/home_dto.php';

$show_title = "$MSG_HOME - $OJ_NAME";
$home = home_v1_build();
$e = static function ($value): string {
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
};
$stateText = [
    'pending' => '未开始',
    'running' => '进行中',
    'ended' => '已结束',
];
$medals = ['🥇', '🥈', '🥉'];

include __DIR__ . '/header.php';
?>
<main class="oj-v2 oj-home" id="main-content">
    <section class="oj-hero" aria-labelledby="oj-hero-title">
        <div class="oj-hero-inner">
            <p class="oj-hero-kicker">Online Judge</p>
            <h1 id="oj-hero-title"><?php echo $e($home['site_name']); ?></h1>
            <p class="oj-hero-desc">刷题、比赛与判题，一切从这里开始。</p>
            <div class="oj-hero-actions">
                <a class="oj-btn oj-btn-primary" href="/pages/problem/problemset.php">开始刷题</a>
                <a class="oj-btn" href="/pages/contest/contest.php">查看比赛</a>
            </div>
        </div>
    </section>

    <section class="oj-section" aria-labelledby="oj-contests-title">
        <h2 id="oj-contests-title">近期比赛</h2>
        <?php if ($home['contests'] === []) { ?>
            <p class="oj-empty">暂无进行中的比赛，<a href="/pages/problem/problemset.php">浏览题库</a>。</p>
        <?php } else { ?>
            <ul class="oj-contest-grid">
                <?php foreach ($home['contests'] as $contest) { ?>
                    <li class="oj-contest-card">
                        <a class="oj-contest-title" href="<?php echo $e($contest['url']); ?>"><?php echo $e($contest['title']); ?></a>
                        <span class="oj-badge" data-state="<?php echo $e($contest['state']); ?>"><?php echo $e($stateText[$contest['state']] ?? ''); ?></span>
                        <?php if ($contest['private']) { ?>
                            <span class="oj-lock">需要比赛密码</span>
                        <?php } ?>
                        <time class="oj-contest-time" datetime="<?php echo $e($contest['start_time']); ?>">
                            开始：<?php echo $e($contest['start_time']); ?>
                        </time>
                        <?php if ($contest['state'] === 'running' && $contest['end_time'] !== null) { ?>
                            <span class="oj-countdown" data-oj-countdown="<?php echo $e($contest['end_time']); ?>">
                                剩余时间：计算中
                            </span>
                        <?php } ?>
                    </li>
                <?php } ?>
            </ul>
        <?php } ?>
    </section>

    <section class="oj-section" aria-label="站点展示图">
        <?php if ($home['carousel'] === []) { ?>
            <div class="oj-carousel-placeholder" aria-hidden="true"></div>
        <?php } else { ?>
            <div class="oj-carousel" data-oj-carousel role="region" aria-roledescription="轮播" aria-label="站点展示图">
                <ul class="oj-carousel-track">
                    <?php foreach ($home['carousel'] as $index => $slide) { ?>
                        <li class="oj-carousel-slide<?php echo $index === 0 ? ' is-active' : ''; ?>"
                            role="group" aria-label="<?php echo $e($slide['alt']); ?>"
                            aria-hidden="<?php echo $index === 0 ? 'false' : 'true'; ?>">
                            <img src="<?php echo $e($slide['image']); ?>" alt="<?php echo $e($slide['alt']); ?>"
                                 loading="<?php echo $index === 0 ? 'eager' : 'lazy'; ?>">
                        </li>
                    <?php } ?>
                </ul>
                <div class="oj-carousel-controls">
                    <button type="button" data-oj-carousel-prev aria-label="上一张">‹</button>
                    <button type="button" data-oj-carousel-toggle aria-label="暂停自动播放" aria-pressed="false">暂停</button>
                    <button type="button" data-oj-carousel-next aria-label="下一张">›</button>
                </div>
                <p class="oj-carousel-status" data-oj-carousel-status>
                    第 1 / <?php echo count($home['carousel']); ?> 张
                </p>
            </div>
        <?php } ?>
    </section>

    <section class="oj-section" aria-labelledby="oj-stars-title">
        <h2 id="oj-stars-title">本月之星</h2>
        <?php if ($home['monthly_stars'] === []) { ?>
            <p class="oj-empty">本月暂无数据。</p>
        <?php } else { ?>
            <ol class="oj-stars">
                <?php foreach ($home['monthly_stars'] as $index => $star) { ?>
                    <li>
                        <span class="oj-rank" aria-label="第 <?php echo (int) $star['rank']; ?> 名"><?php echo $medals[$index] ?? (string) $star['rank']; ?></span>
                        <a href="/pages/user/userinfo.php?user=<?php echo urlencode((string) $star['user_id']); ?>"><?php echo $e($star['user_id']); ?></a>
                        <span class="oj-nick"><?php echo $e($star['nick']); ?></span>
                    </li>
                <?php } ?>
            </ol>
        <?php } ?>
    </section>

    <p class="oj-generated">数据生成于 <?php echo $e($home['generated_at']); ?></p>
</main>
<?php include __DIR__ . '/footer.php'; ?>
