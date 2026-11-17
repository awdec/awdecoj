<?php $show_title = "$MSG_NEWS - $OJ_NAME"; ?>
<?php include 'theme/header.php'; ?>
<div class="padding">
    <h4 class="ui top attached block header"><i class="ui info icon"></i><?php echo $MSG_NEWS; ?></h4>
    <div class="ui bottom attached segment">
        <table class="ui very basic table">
            <thead>
                <tr>
                    <th><?php echo $MSG_TITLE; ?></th>
                    <th><?php echo $MSG_TIME; ?></th>
                </tr>
            </thead>
            <tbody>
                <?php
                $sql_news =
                    "select * FROM `news` WHERE `defunct`!='Y' ORDER BY `importance` desc,`time` DESC LIMIT $sid,$idsperpage";
                $result_news = mysql_query_cache($sql_news);
                if ($result_news) {
                    foreach ($result_news as $row) {
                        echo '<tr>' .
                            '<td>' .
                            '<a href="/pages/misc/viewnews.php?id=' .
                            intval($row['news_id']) .
                            '">' .
                            htmlspecialchars($row['title'], ENT_QUOTES, 'UTF-8') .
                            '</a></td>' .
                            '<td>' .
                            $row['time'] .
                            '</td>' .
                            '</tr>';
                    }
                }
                ?>
            </tbody>
        </table>
    </div>
    <?php if (isset($pages) && $pages > 1) {
        echo "<div style='display:inline;'>";
        echo "<div class='ui pagination menu' style='box-shadow:none;'>";
        echo "<a class='icon item' href='/pages/misc/news.php?page=" . strval(1) . "'><i class='fast backward icon'></i></a>";
        echo "<a class='icon item' href='/pages/misc/news.php?page=" .
            ($page == 1 ? strval(1) : strval($page - 1)) .
            "'><i class='left chevron icon'></i></a>";
        for ($i = $spage; $i <= $epage; $i++) {
            echo "<a class='" .
                ($page == $i ? 'active ' : '') .
                "item' title='go to page' href='/pages/misc/news.php?page=" .
                $i .
                "'>" .
                $i .
                '</a>';
        }
        echo "<a class='icon item' href='/pages/misc/news.php?page=" .
            ($page == $pages ? strval($page) : strval($page + 1)) .
            "'><i class='right chevron icon'></i></a>";
        echo "<a class='icon item' href='/pages/misc/news.php?page=" .
            strval($pages) .
            "'><i class='fast forward icon'></i></a>";
        echo '</div>';
        echo '</div>';
    } ?>
</div>
<?php include 'theme/footer.php'; ?>