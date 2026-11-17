<?php
// 统一分页组件（底部）。调用前先设置：
//   $page             当前页（1 起）
//   $view_total_page  总页数
//   $pagination_base  URL 前缀，以 ? 或 & 结尾，组件在其后拼接 page=N
if (!isset($page)) {
    $page = 1;
}
$page = max(1, intval($page));
$view_total_page = max(1, intval($view_total_page));
if ($page > $view_total_page) {
    $page = $view_total_page;
}
if (!isset($pagination_base)) {
    $pagination_base = '?';
}

// 与当前页差值按二倍倍增（1、2、4、8）生成候选页号，连同当前页一起收敛到合法区间并去重排序。
$pagination_candidates = array($page);
foreach (array(1, 2, 4, 8) as $pagination_step) {
    foreach (array($page - $pagination_step, $page + $pagination_step) as $pagination_target) {
        if ($pagination_target >= 1 && $pagination_target <= $view_total_page) {
            $pagination_candidates[] = $pagination_target;
        }
    }
}
$pagination_candidates = array_values(array_unique($pagination_candidates));
sort($pagination_candidates);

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
        <a class="<?php if ($page == $view_total_page) {
            echo 'disabled ';
        } ?>icon item" href="<?php echo $pagination_href($view_total_page); ?>" title="末页">
            <i class="fast forward icon"></i>
        </a>
    </div>
    <div style="display:inline-block; margin-left:12px; vertical-align:middle;">
        <div class="ui mini action input">
            <input type="number" id="pagination-jump" min="1" max="<?php echo $view_total_page; ?>"
                   placeholder="页号" style="width:80px;">
            <button class="ui mini button" type="button" onclick="paginationJump()">跳转</button>
        </div>
        <span style="margin-left:8px; color:#888;">第 <?php echo $page; ?> / <?php echo $view_total_page; ?> 页</span>
    </div>
</div>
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