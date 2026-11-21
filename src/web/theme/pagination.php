<?php
// 统一分页组件（底部）。调用前先设置：
//   $page             当前页（1 起）
//   $view_total_page  总页数
//   $pagination_base  URL 前缀，以 ? 或 & 结尾，组件在其后拼接 page=N
//   $pagination_total_unknown  可选。true 时不渲染总页数/末页/跳转，只保留上下页与当前页码
//                              （status 页对低选择性过滤做封顶计数，总数不可知时使用）
if (!isset($page)) {
    $page = 1;
}
$page = max(1, intval($page));
if (!isset($view_total_page)) {
    $view_total_page = 1;
}
$pagination_total_unknown = !empty($pagination_total_unknown);
if ($pagination_total_unknown) {
    $view_total_page = 0;
} else {
    $view_total_page = max(1, intval($view_total_page));
    if ($page > $view_total_page) {
        $page = $view_total_page;
    }
}
if (!isset($pagination_base)) {
    $pagination_base = '?';
}

$pagination_candidates = array($page);
if ($pagination_total_unknown) {
    // 总数不可知：只给相邻页，不猜测末页
    if ($page > 1) {
        array_unshift($pagination_candidates, $page - 1);
    }
    $pagination_candidates[] = $page + 1;
} else {
    // 与当前页差值按二倍倍增（1、2、4、8）生成候选页号，连同当前页一起收敛到合法区间并去重排序。
    foreach (array(1, 2, 4, 8) as $pagination_step) {
        foreach (array($page - $pagination_step, $page + $pagination_step) as $pagination_target) {
            if ($pagination_target >= 1 && $pagination_target <= $view_total_page) {
                $pagination_candidates[] = $pagination_target;
            }
        }
    }
    $pagination_candidates = array_values(array_unique($pagination_candidates));
    sort($pagination_candidates);
}

$pagination_href = function ($n) use ($pagination_base) {
    return htmlspecialchars($pagination_base . 'page=' . $n, ENT_QUOTES, 'UTF-8');
};
?>
<div class="pagination-wrap" style="text-align:center; margin:20px 0 30px;">
    <div class="ui pagination menu" style="box-shadow:none;">
        <a class="<?php if ($page == 1) {
            echo 'disabled ';
        } ?>icon item" href="<?php echo $pagination_href(1); ?>" title="首页">
            <i class="fast backward icon"></i>
        </a>
        <?php foreach ($pagination_candidates as $pagination_n) { ?>
            <a class="<?php if ($pagination_n == $page) {
                echo 'active ';
            } ?>item" href="<?php echo $pagination_href($pagination_n); ?>"><?php echo $pagination_n; ?></a>
        <?php } ?>
        <?php if ($pagination_total_unknown) { ?>
            <a class="icon item" href="<?php echo $pagination_href($page + 1); ?>" title="下一页">
                <i class="step forward icon"></i>
            </a>
        <?php } else { ?>
            <a class="<?php if ($page == $view_total_page) {
                echo 'disabled ';
            } ?>icon item" href="<?php echo $pagination_href($view_total_page); ?>" title="末页">
                <i class="fast forward icon"></i>
            </a>
        <?php } ?>
    </div>
    <div style="display:inline-block; margin-left:12px; vertical-align:middle;">
        <?php if (!$pagination_total_unknown) { ?>
            <div class="ui mini action input">
                <input type="number" id="pagination-jump" min="1" max="<?php echo $view_total_page; ?>"
                       placeholder="页号" style="width:80px;">
                <button class="ui mini button" type="button" onclick="paginationJump()">跳转</button>
            </div>
        <?php } ?>
        <span style="margin-left:8px; color:#888;">第 <?php echo $page; ?><?php
            if (!$pagination_total_unknown) {
                echo ' / ' . $view_total_page;
            }
        ?> 页</span>
    </div>
</div>
<?php if (!$pagination_total_unknown) { ?>
<script>
    function paginationJump() {
        var input = document.getElementById('pagination-jump');
        var total = <?php echo $view_total_page; ?>;
        var n = parseInt(input.value, 10);
        if (isNaN(n)) {
            input.focus();
            return;
        }
        n = Math.min(total, Math.max(1, n));
        window.location.href = <?php echo json_encode($pagination_base); ?> + 'page=' + n;
    }
    document.getElementById('pagination-jump').addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            paginationJump();
        }
    });
</script>
<?php } ?>
