<?php
// W1 / B3：首页开关命中时走 DTO 驱动的新版模板；不命中时本文件输出与旧版逐字节一致。
// 分支必须位于任何输出之前，且 PHP 块结束后紧跟原有的换行，保证 G1「开关全关零变化」延续有效。
require_once __DIR__ . '/../include/frontend_v2.php';
if (function_exists('frontend_v2_enabled') && frontend_v2_enabled('home')) {
    require __DIR__ . '/index_v2.php';
    return;
}
$show_title = "$MSG_HOME - $OJ_NAME"; ?>
<?php include "theme/header.php"; ?>
<head>

<link rel="stylesheet" href="<?php echo "theme"; ?>/css/slide.css">
</head>
<div class="padding">
    <div class="ui three column grid">
        <div class="eleven wide column">
            <?php $slide_start = file_exists('image/slide0.jpg') ? 0 : 1; ?>
            <?php if (file_exists("image/slide$slide_start.jpg")) { ?>
            <h4 class="ui top attached block header" style='margin-top: 10px;'><i class="th icon"></i><?php echo $OJ_NAME; ?></h4>
            <div class="ui bottom attached center aligned segment carousel">
                <div class="carousel-arrow left" onclick="prevSlide()">&lt;</div> <!-- 左箭头 -->
                <?php for ($i = $slide_start; file_exists("image/slide$i.jpg"); $i++) { ?>
                <div class="carousel-slide <?php if ($i == $slide_start) {
                    echo 'active';
                } ?>" style="background-image: url('image/slide<?php echo $i; ?>.jpg')"></div>
                <?php } ?>
                <div class="carousel-arrow right" onclick="nextSlide()">&gt;</div> <!-- 右箭头 -->
                <div class="carousel-dots">
                    <?php for ($i = $slide_start; file_exists("image/slide$i.jpg"); $i++) { ?>
                    <span class="carousel-dot <?php if ($i == $slide_start) {
                        echo 'active';
                    } ?>" data-index="<?php echo $i - $slide_start; ?>"></span>
                    <?php } ?>
                </div>
            </div>
            <?php } ?>

<?php
$month_id = mysql_query_cache(
    'select solution_id from solution where  in_date<date_add(curdate(),interval -day(curdate())+1 DAY) order by solution_id desc limit 1;',
);
if (!empty($month_id) && isset($month_id[0][0])) {
    $month_id = $month_id[0][0];
} else {
    $month_id = 0;
}
$view_month_rank = mysql_query_cache(
    "select user_id,nick,count(distinct(problem_id)) ac from solution where solution_id>$month_id and problem_id>0  $not_in_noip_contests and user_id not in (" .
        $OJ_RANK_HIDDEN .
        ')  and result=4 and first_time=1 group by user_id,nick order by ac desc limit 3',
);
if (!empty($view_month_rank)) { ?>
            <h4 class="ui top attached block header"><i class="ui star icon"></i><?php echo '本月之星'; ?></h4>
            <div class="ui bottom attached segment">
                <table class="ui very basic center aligned table" style="table-layout: fixed; ">
                    <tbody>
        <?php
        $month_medals = ['🥇', '🥈', '🥉'];
        foreach ($view_month_rank as $rank => $row) {
            echo '<tr>' .
                "<td><a target='_blank' href='/pages/user/userinfo.php?user=" .
                htmlentities($row[0], ENT_QUOTES, 'UTF-8') .
                "'>" .
                $month_medals[$rank] .
                htmlentities($row[0], ENT_QUOTES, 'UTF-8') .
                '</a></td>' .
                '<td>' .
                $row[1] .
                '</td>' .
                '<td>' .
                $row[2] .
                '</td>' .
                '</tr>';
        } ?>
                    </tbody>
                </table>
            </div>
        <?php }

/* 本月之星  */
?>

        </div>
        <div class="five wide column">
            <h4 class="ui top attached block header"><i class="ui calendar icon"></i><?php echo $MSG_RECENT_CONTEST; ?></h4>
            <div class="ui bottom attached center aligned segment">
                <table class="ui very basic center aligned table">
                    <thead>
                        <tr>
                            <th><?php echo $MSG_CONTEST_NAME; ?></th>
                            <th><?php echo $MSG_START_TIME; ?></th>
                        </tr>
                    </thead>
                    <tbody>
                    <?php
                    $sql_contests =
                        "select * FROM `contest` where defunct='N' ORDER BY `contest_id` DESC LIMIT 5";
                    $result_contests = mysql_query_cache($sql_contests);
                    if ($result_contests) {
                        $i = 1;
                        foreach ($result_contests as $row) {
                            echo '<tr>' .
                                '<td>' .
                                "<a href=\"/pages/contest/contest.php?cid=" .
                                $row['contest_id'] .
                                "\">" .
                                $row['title'] .
                                '</a></td>' .
                                '<td>' .
                                substr($row['start_time'], 5, 5) .
                                '</td>' .
                                '</tr>';
                        }
                    }
                    ?>
                    </tbody>
                </table>
            </div>
        </div>
    </div>
</div>
<?php include "theme/footer.php"; ?>
<?php if (file_exists("image/slide$slide_start.jpg")) { ?>
    <script>
        const slides = document.querySelectorAll('.carousel-slide');
        const dots = document.querySelectorAll('.carousel-dot');
        let currentIndex = 0;
        let autoPlayInterval;

        function showSlide(index) {
            slides.forEach((slide, i) => {
                if (i === index) {
                    slide.classList.add('active');
                } else {
                    slide.classList.remove('active');
                }
            });
            dots.forEach((dot, i) => {
                if (i === index) {
                    dot.classList.add('active');
                } else {
                    dot.classList.remove('active');
                }
            });
        }

        function nextSlide() {
            currentIndex = (currentIndex + 1) % slides.length;
            showSlide(currentIndex);
        }

        function prevSlide() {
            currentIndex = (currentIndex - 1 + slides.length) % slides.length;
            showSlide(currentIndex);
        }

        // 自动播放，调整为 5 秒切换一次
        autoPlayInterval = setInterval(nextSlide, 5000); 

        dots.forEach(dot => {
            dot.addEventListener('click', () => {
                const targetIndex = parseInt(dot.dataset.index);
                if (targetIndex!== currentIndex) {
                    currentIndex = targetIndex;
                    showSlide(currentIndex);
                    clearInterval(autoPlayInterval);
                    autoPlayInterval = setInterval(nextSlide, 5000);
                }
            });
        });

        // 鼠标悬停暂停自动播放
        const carousel = document.querySelector('.carousel');
        carousel.addEventListener('mouseenter', () => clearInterval(autoPlayInterval));
        carousel.addEventListener('mouseleave', () => autoPlayInterval = setInterval(nextSlide, 5000));
    </script>
 <?php } ?>
