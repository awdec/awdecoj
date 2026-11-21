<?php
/**
 * W2 / B5 · 新版题目列表模板（`frontend_v2.problemset` 命中时由 theme/problem/problemset.php 切换）
 *
 *  - 首屏全部由 PHP 服务端输出（筛选栏 / 表格 / 分页 / 空态），Vue 只做交互增强：
 *    无 JavaScript、manifest 缺失或挂载失败时内容仍可读、链接仍可点（D4 / 08 §2）。
 *  - 数据来自 problem_v1_build_list() 的 ProblemListDTO，模板不再消费 $view_problemset 的拼好 HTML 行；
 *    所有输出经 htmlspecialchars，title / source / tags 均为纯文本（B5 XSS 回归）。
 *  - 不改搜索 / 分页 / 隐藏题的服务端语义：页面入口已完整执行权限校验与 SQL，
 *    本模板只消费 DTO 呈现；DTO 构建层复刻同一套筛选与权限规则。
 *  - 全部内容置于 .oj-v2 作用域，不覆盖 Semantic UI 全局样式（06 §1）。
 */
require_once __DIR__ . '/../../include/problem_list_dto.php';

$show_title = "$MSG_PROBLEMS - $OJ_NAME";
$e = static function ($value): string {
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
};

try {
    $list = problem_v1_build_list();
} catch (Throwable $ex) {
    // D4：DTO 构建失败时仍输出可读的降级页面，不抛未处理异常、不留空白页。
    $list = problem_v1_list_dto([], problem_v1_page_meta(1, 50, 0));
}
$items = is_array($list['items'] ?? null) ? $list['items'] : [];
$pageMeta = is_array($list['page'] ?? null) ? $list['page'] : problem_v1_page_meta(1, 50, 0);
$pageNow = (int) ($pageMeta['page'] ?? 1);
$pageSize = (int) ($pageMeta['page_size'] ?? 50);
$totalPages = max(1, (int) ceil(((int) ($pageMeta['total'] ?? 0)) / max(1, $pageSize)));

$postfix = isset($postfix) ? (string) $postfix : '';
$paginationBase = '/pages/problem/problemset.php?'
    . (strlen($postfix) > 1 ? substr($postfix, 1) . '&' : '');

/** 生成分页候选页号（当前页邻域 + 首尾 + 倍增），范围收敛到 1..totalPages。 */
$pageCandidates = [1, 2, $totalPages - 1, $totalPages, $pageNow - 2, $pageNow - 1, $pageNow, $pageNow + 1, $pageNow + 2];
$pageNumbers = [];
foreach ($pageCandidates as $n) {
    $n = (int) $n;
    if ($n >= 1 && $n <= $totalPages) {
        $pageNumbers[$n] = $n;
    }
}
sort($pageNumbers);

$filterValues = [
    'id' => isset($_GET['id']) ? (string) $_GET['id'] : '',
    'title' => isset($_GET['title']) ? (string) $_GET['title'] : '',
    'algorithm' => isset($_GET['algorithm']) ? (string) $_GET['algorithm'] : '',
    'source' => isset($_GET['source']) ? (string) $_GET['source'] : '',
];
$hasFilter = $filterValues['title'] !== '' || $filterValues['algorithm'] !== ''
    || $filterValues['source'] !== '' || (isset($_GET['search']) && trim((string) $_GET['search']) !== '');

$initialJson = json_encode(
    $list,
    JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
        | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT
);
if (!is_string($initialJson)) {
    $initialJson = '{"items":[],"page":{"page":1,"page_size":50,"total":0,"total_unknown":false},"contest_context":null}';
}

include __DIR__ . '/../header.php';
?>
<style>
/* B5 页面专用样式内联：不进入 Vite 产物，避免挤压 98 KiB 混合期预算；仅作用于 .oj-v2 */
.oj-problemset, .oj-problemset * { box-sizing: border-box; }
.oj-problemset { max-width: var(--oj-layout-content, 1280px); margin: 0 auto; padding: var(--oj-space-4) var(--oj-layout-gutter); font-family: var(--oj-font-body); color: var(--oj-color-text-primary); }
.oj-pl-title { font-size: var(--oj-font-size-2xl); margin: 0 0 var(--oj-space-4); line-height: var(--oj-font-line-tight); }
.oj-pl-jump, .oj-pl-filters { display: flex; flex-wrap: wrap; align-items: center; gap: var(--oj-space-2); margin-bottom: var(--oj-space-3); font-size: var(--oj-font-size-sm); }
.oj-pl-jump label, .oj-pl-filters label { color: var(--oj-color-text-secondary); }
.oj-pl-jump input, .oj-pl-filters input { min-width: 0; flex: 1 1 140px; max-width: 260px; padding: 6px 10px; border: 1px solid var(--oj-color-surface-border); border-radius: var(--oj-radius-md); background: var(--oj-color-surface-base); color: var(--oj-color-text-primary); font-family: inherit; font-size: var(--oj-font-size-sm); }
.oj-pl-jump input:focus-visible, .oj-pl-filters input:focus-visible, .oj-pl-btn:focus-visible, .oj-pl-clear:focus-visible, .oj-pl-pagination a:focus-visible { outline: var(--oj-focus-ring-width) solid var(--oj-color-brand-focus); outline-offset: var(--oj-focus-ring-offset); }
.oj-pl-btn { display: inline-flex; align-items: center; justify-content: center; min-height: 32px; padding: 6px 14px; border: 1px solid var(--oj-color-surface-border); border-radius: var(--oj-radius-md); background: var(--oj-color-surface-base); color: var(--oj-color-text-primary); font-size: var(--oj-font-size-sm); text-decoration: none; cursor: pointer; font-family: inherit; }
.oj-pl-btn:hover { border-color: var(--oj-color-brand-primary); color: var(--oj-color-brand-primary); }
.oj-pl-btn-primary { background: var(--oj-color-brand-primary); border-color: var(--oj-color-brand-primary); color: var(--oj-color-text-inverse); }
.oj-pl-btn-primary:hover { background: var(--oj-color-brand-primary-hover); color: var(--oj-color-text-inverse); }
.oj-pl-clear { font-size: var(--oj-font-size-sm); color: var(--oj-color-text-link); text-decoration: none; }
.oj-pl-status { font-size: var(--oj-font-size-sm); color: var(--oj-color-text-secondary); margin: 0 0 var(--oj-space-2); }
.oj-pl-update { height: 2px; margin-bottom: var(--oj-space-2); border-radius: var(--oj-radius-full); background: linear-gradient(90deg, transparent, var(--oj-color-brand-primary), transparent); background-size: 200% 100%; animation: oj-pl-sweep 1.1s linear infinite; }
.oj-pl-update[hidden] { display: none; }
@keyframes oj-pl-sweep { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
.oj-pl-table { width: 100%; border-collapse: collapse; background: var(--oj-color-surface-base); border: 1px solid var(--oj-color-surface-border); border-radius: var(--oj-radius-lg); overflow: hidden; font-size: var(--oj-font-size-sm); }
.oj-pl-table th, .oj-pl-table td { padding: 8px 12px; text-align: left; border-bottom: 1px solid var(--oj-color-surface-border); vertical-align: middle; }
.oj-pl-table th { background: var(--oj-color-surface-sunken); color: var(--oj-color-text-secondary); font-weight: 600; white-space: nowrap; }
.oj-pl-table tbody tr:last-child td { border-bottom: 0; }
.oj-pl-table tbody tr:hover { background: var(--oj-color-brand-glow); }
.oj-pl-table td a { color: var(--oj-color-text-link); text-decoration: none; }
.oj-pl-table td a:hover { text-decoration: underline; }
.oj-pl-table [data-col="problem_id"] { font-variant-numeric: tabular-nums; white-space: nowrap; }
.oj-pl-state { font-size: var(--oj-font-size-xs); white-space: nowrap; }
.oj-pl-state-accepted { color: var(--oj-color-verdict-accepted); }
.oj-pl-state-attempted { color: var(--oj-color-verdict-wrong); }
.oj-pl-state-none { color: var(--oj-color-text-muted); }
.oj-pl-tags { display: inline-flex; flex-wrap: wrap; gap: 4px; margin-left: var(--oj-space-2); }
.oj-problemset[data-hide-tags="1"] .oj-pl-tags { display: none; }
.oj-pl-tag-toggle { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; font-size: var(--oj-font-size-sm); color: var(--oj-color-text-secondary); cursor: pointer; }
.oj-pl-tag-toggle input { flex: 0 0 auto; max-width: none; }
.oj-pl-tag { font-size: var(--oj-font-size-xs); padding: 1px 6px; border-radius: var(--oj-radius-full); background: var(--oj-color-surface-sunken); color: var(--oj-color-text-secondary); text-decoration: none; }
.oj-pl-bar { display: inline-block; width: 72px; height: 6px; border-radius: var(--oj-radius-full); background: var(--oj-color-surface-sunken); overflow: hidden; vertical-align: middle; margin-right: 6px; }
.oj-pl-bar-fill { height: 100%; background: var(--oj-color-brand-primary); }
.oj-pl-pct { font-variant-numeric: tabular-nums; color: var(--oj-color-text-secondary); }
.oj-pl-empty, .oj-pl-error { background: var(--oj-color-surface-base); border: 1px solid var(--oj-color-surface-border); border-radius: var(--oj-radius-lg); padding: var(--oj-space-7); text-align: center; color: var(--oj-color-text-secondary); }
.oj-pl-error { border-color: var(--oj-color-verdict-wrong); color: var(--oj-color-verdict-wrong); }
.oj-pl-empty[hidden], .oj-pl-error[hidden] { display: none; }
.oj-pl-pagination { display: flex; flex-wrap: wrap; gap: 4px; margin-top: var(--oj-space-4); }
.oj-pl-pagination a { min-width: 32px; padding: 5px 10px; text-align: center; border: 1px solid var(--oj-color-surface-border); border-radius: var(--oj-radius-md); background: var(--oj-color-surface-base); color: var(--oj-color-text-link); text-decoration: none; font-size: var(--oj-font-size-sm); }
.oj-pl-pagination a[aria-current="page"] { background: var(--oj-color-brand-primary); border-color: var(--oj-color-brand-primary); color: var(--oj-color-text-inverse); }
.oj-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
/* 移动端 320px：表格转摘要卡片，data-label 复用为行内标签 */
@media (width <= 720px) {
  .oj-pl-table, .oj-pl-table tbody, .oj-pl-table tr, .oj-pl-table td { display: block; width: 100%; box-sizing: border-box; }
  .oj-pl-table { border: 0; background: transparent; }
  .oj-pl-table thead { display: none; }
  .oj-pl-table tbody tr { display: block; margin-bottom: var(--oj-space-2); padding: var(--oj-space-2) var(--oj-space-3); background: var(--oj-color-surface-base); border: 1px solid var(--oj-color-surface-border); border-radius: var(--oj-radius-md); }
  .oj-pl-table td { border: 0; padding: 2px 0; overflow-wrap: anywhere; word-break: break-word; }
  .oj-pl-table td::before { content: attr(data-label); display: inline-block; width: 76px; color: var(--oj-color-text-muted); font-size: var(--oj-font-size-xs); vertical-align: top; }
  .oj-pl-tags { margin-left: 0; margin-top: 4px; max-width: 100%; }
  .oj-pl-tag { max-width: 100%; overflow-wrap: anywhere; }
  .oj-pl-bar { width: 56px; }
}
@media (width <= 360px) {
  .oj-problemset { padding: var(--oj-space-2) 8px; }
  .oj-pl-jump input, .oj-pl-filters input { flex-basis: 100%; max-width: none; }
  .oj-pl-tag-toggle { margin-left: 0; }
  .oj-pl-table td::before { width: 64px; }
}
@media (prefers-reduced-motion: reduce) {
  .oj-pl-update { animation: none; }
  .oj-pl-btn, .oj-pl-table tbody tr { transition: none !important; }
}
</style>

<main class="oj-v2 oj-problemset" id="oj-v2-problemset-app" data-page="problemset"
      data-api="/api/v1/problems.php" data-base="<?php echo $e($paginationBase); ?>">
    <h1 class="oj-pl-title" id="oj-pl-title"><?php echo $e($MSG_PROBLEMS); ?></h1>

    <!-- 题号直达：与旧模板一致，action 指向详情页，name=id -->
    <form class="oj-pl-jump" action="/pages/problem/problem.php" method="get">
        <label for="oj-pl-id"><?php echo $e($MSG_PROBLEM_ID); ?></label>
        <input id="oj-pl-id" type="text" inputmode="numeric" name="id" placeholder="题目编号" value="">
        <button type="submit" class="oj-pl-btn">前往</button>
    </form>

    <!-- 筛选栏：提交走真实 GET（无 JS 可用），Vue 挂载后拦截为无刷新更新 -->
    <form class="oj-pl-filters" data-oj-pl-form action="" method="get">
        <label for="oj-pl-title-input"><?php echo $e($MSG_TITLE); ?></label>
        <input id="oj-pl-title-input" type="search" name="title" placeholder="标题"
               value="<?php echo $e($filterValues['title']); ?>">
        <label for="oj-pl-alg">算法</label>
        <input id="oj-pl-alg" type="search" name="algorithm" placeholder="算法"
               value="<?php echo $e($filterValues['algorithm']); ?>">
        <label for="oj-pl-source"><?php echo $e($MSG_SOURCE); ?></label>
        <input id="oj-pl-source" type="search" name="source" placeholder="来源"
               value="<?php echo $e($filterValues['source']); ?>">
        <button type="submit" class="oj-pl-btn oj-pl-btn-primary">筛选</button>
        <a class="oj-pl-clear" data-oj-pl-clear href="/pages/problem/problemset.php">清除筛选</a>
        <label class="oj-pl-tag-toggle">
            <input type="checkbox" data-oj-pl-show-tags checked>
            <span><?php echo $e($MSG_SHOW_TAGS ?? '显示标签'); ?></span>
        </label>
    </form>

    <p class="oj-pl-status" data-oj-pl-status role="status" aria-live="polite">
        共 <?php echo (int) ($pageMeta['total'] ?? 0); ?> 题 · 第 <?php echo $pageNow; ?> / <?php echo $totalPages; ?> 页
    </p>
    <div class="oj-pl-update" data-oj-pl-update aria-hidden="true" hidden></div>

    <table class="oj-pl-table" data-oj-pl-table>
        <caption class="oj-sr-only">题目列表</caption>
        <thead>
            <tr>
                <?php if (isset($_SESSION[$OJ_NAME . '_user_id'])) { ?>
                <th scope="col" data-col="status"><?php echo $e($MSG_STATUS); ?></th>
                <?php } ?>
                <th scope="col" data-col="problem_id"><?php echo $e($MSG_PROBLEM_ID); ?></th>
                <th scope="col" data-col="title"><?php echo $e($MSG_TITLE); ?></th>
                <th scope="col" data-col="accepted"><?php echo $e($MSG_SOVLED . '/' . $MSG_SUBMIT); ?></th>
                <th scope="col" data-col="pass_rate"><?php echo $e($MSG_PASS_RATE); ?></th>
            </tr>
        </thead>
        <tbody data-oj-pl-tbody>
            <?php foreach ($items as $item) { ?>
            <tr data-problem-id="<?php echo (int) $item['problem_id']; ?>">
                <?php if (isset($_SESSION[$OJ_NAME . '_user_id'])) { ?>
                <td data-label="<?php echo $e($MSG_STATUS); ?>" data-col="status">
                    <?php
                    $status = (string) ($item['user_status'] ?? 'none');
                    if ($status === 'accepted') {
                        echo '<span class="oj-pl-state oj-pl-state-accepted">✓ 已通过</span>';
                    } elseif ($status === 'attempted') {
                        echo '<span class="oj-pl-state oj-pl-state-attempted">✗ 已尝试</span>';
                    } else {
                        echo '<span class="oj-pl-state oj-pl-state-none">— 未尝试</span>';
                    }
                    ?>
                </td>
                <?php } ?>
                <td data-label="<?php echo $e($MSG_PROBLEM_ID); ?>" data-col="problem_id">
                    <?php echo (int) $item['problem_id']; ?>
                </td>
                <td data-label="<?php echo $e($MSG_TITLE); ?>" data-col="title">
                    <a href="/pages/problem/problem.php?id=<?php echo (int) $item['problem_id']; ?>"><?php echo $e($item['title']); ?></a>
                    <?php if (!empty($item['tags'])) { ?>
                    <span class="oj-pl-tags">
                        <?php foreach ($item['tags'] as $tag) {
                            $short = function_exists('mb_substr') ? mb_substr((string) $tag, 0, 10, 'utf8') : substr((string) $tag, 0, 10);
                            $tagUrl = '/pages/problem/problemset.php?search=' . urlencode((string) $tag);
                            echo '<a class="oj-pl-tag" href="' . $e($tagUrl) . '">' . $e($short) . '</a>';
                        } ?>
                    </span>
                    <?php } ?>
                </td>
                <td data-label="<?php echo $e($MSG_SOVLED . '/' . $MSG_SUBMIT); ?>" data-col="accepted">
                    <a href="/pages/submission/status.php?problem_id=<?php echo (int) $item['problem_id']; ?>&amp;jresult=4"><?php echo (int) $item['accepted']; ?></a>
                    / <a href="/pages/submission/status.php?problem_id=<?php echo (int) $item['problem_id']; ?>"><?php echo (int) $item['submit']; ?></a>
                </td>
                <td data-label="<?php echo $e($MSG_PASS_RATE); ?>" data-col="pass_rate">
                    <?php
                    // 与旧模板一致：整数截断到 1 位小数（intdiv(acc*1000, submit)/10）。
                    $acc = (int) $item['accepted'];
                    $sub = (int) $item['submit'];
                    $tenths = $sub > 0 ? intdiv($acc * 1000, $sub) : 0;
                    $pct = intdiv($tenths, 10) . '.' . ($tenths % 10);
                    ?>
                    <div class="oj-pl-bar" role="img" aria-label="通过率 <?php echo $e($pct); ?>%">
                        <div class="oj-pl-bar-fill" style="width:<?php echo $e($pct); ?>%"></div>
                    </div>
                    <span class="oj-pl-pct"><?php echo $e($pct); ?>%</span>
                </td>
            </tr>
            <?php } ?>
        </tbody>
    </table>

    <div class="oj-pl-empty" data-oj-pl-empty<?php echo $items === [] ? '' : ' hidden'; ?>>
        <p>暂无符合条件的题目。</p>
        <a href="/pages/problem/problemset.php" data-oj-pl-empty-clear<?php echo $hasFilter ? '' : ' hidden'; ?>>清除筛选后查看全部题目</a>
    </div>

    <div class="oj-pl-error" data-oj-pl-error role="alert" hidden>
        <p>加载失败，请重试。</p>
        <button type="button" class="oj-pl-btn" data-oj-pl-retry>重试</button>
    </div>

    <nav class="oj-pl-pagination" data-oj-pl-pagination aria-label="题目列表分页">
        <?php if ($pageNow > 1) { ?>
        <a href="<?php echo $e($paginationBase . 'page=' . ($pageNow - 1)); ?>" data-page="<?php echo $pageNow - 1; ?>">‹ 上一页</a>
        <?php } ?>
        <?php foreach ($pageNumbers as $n) { ?>
        <a href="<?php echo $e($paginationBase . 'page=' . $n); ?>" data-page="<?php echo $n; ?>"
           <?php echo $n === $pageNow ? 'aria-current="page"' : ''; ?>><?php echo $n; ?></a>
        <?php } ?>
        <?php if ($pageNow < $totalPages) { ?>
        <a href="<?php echo $e($paginationBase . 'page=' . ($pageNow + 1)); ?>" data-page="<?php echo $pageNow + 1; ?>">下一页 ›</a>
        <?php } ?>
    </nav>
</main>
<script type="application/json" id="oj-v2-problemset-data"><?php echo $initialJson; ?></script>
<?php include __DIR__ . '/../footer.php'; ?>
