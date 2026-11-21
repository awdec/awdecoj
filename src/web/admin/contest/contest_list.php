<?php
require '../admin-header.php';
require_once '../../include/set_get_key.php';

if (!(isset($_SESSION[$OJ_NAME . '_administrator']) || isset($_SESSION[$OJ_NAME . '_contest_creator']))) {
    echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
    exit(1);
}

if (isset($OJ_LANG)) {
    require_once "../../lang/$OJ_LANG.php";
}

function contest_h($value)
{
    return htmlentities((string) $value, ENT_QUOTES, 'UTF-8');
}

$perPage = 25;
$page = max(1, intval($_GET['page'] ?? 1));
$keyword = trim($_GET['keyword'] ?? '');

if ($keyword !== '') {
    $like = "%$keyword%";
    $rows = pdo_query(
        'SELECT `contest_id`, `title`, `start_time`, `end_time`, `private`, `defunct` FROM `contest` WHERE `title` LIKE ? OR `description` LIKE ? ORDER BY `contest_id` DESC',
        $like,
        $like,
    );
    $total = count($rows);
    $pages = 1;
} else {
    $count = pdo_query('SELECT COUNT(*) AS total FROM `contest`');
    $total = intval($count[0]['total'] ?? 0);
    $pages = max(1, intval(ceil($total / $perPage)));
    $page = min($page, $pages);
    $offset = ($page - 1) * $perPage;
    $rows = pdo_query(
        "SELECT `contest_id`, `title`, `start_time`, `end_time`, `private`, `defunct` FROM `contest` ORDER BY `contest_id` DESC LIMIT $offset, $perPage",
    );
}

$pagesperframe = 5;
$frame = intval(ceil($page / $pagesperframe));
$spage = ($frame - 1) * $pagesperframe + 1;
$epage = min($spage + $pagesperframe - 1, $pages);
?>
<title>Contest List</title>
<hr>
<center><h3><?php echo $MSG_CONTEST . '-' . $MSG_LIST; ?></h3></center>

<div class="padding">
  <form action="contest_list.php" class="form-search form-inline" method="get">
    <input type="text" name="keyword" class="form-control search-query" value="<?php echo contest_h($keyword); ?>" placeholder="<?php echo contest_h($MSG_CONTEST_NAME . ', ' . $MSG_EXPLANATION); ?>">
    <button type="submit" class="form-control"><?php echo $MSG_SEARCH; ?></button>
  </form>

  <p><?php echo $total; ?> <?php echo $MSG_CONTEST; ?></p>
  <table width="100%" border="1" style="text-align:center;">
    <tr>
      <td><?php echo $MSG_CONTEST_ID; ?></td>
      <td><?php echo $MSG_CONTEST_NAME; ?></td>
      <td><?php echo $MSG_START_TIME; ?></td>
      <td><?php echo $MSG_END_TIME; ?></td>
      <td><?php echo $MSG_CONTEST_OPEN; ?></td>
      <td><?php echo $MSG_STATUS; ?></td>
      <td><?php echo $MSG_EDIT; ?></td>
      <td><?php echo $MSG_EXPORT; ?></td>
    </tr>
    <?php foreach ($rows as $row) { ?>
      <tr>
        <td><?php echo intval($row['contest_id']); ?></td>
        <td><a href="/pages/contest/contest.php?cid=<?php echo intval($row['contest_id']); ?>"><?php echo contest_h($row['title']); ?></a></td>
        <td><?php echo contest_h($row['start_time']); ?></td>
        <td><?php echo contest_h($row['end_time']); ?></td>
        <td><a href="contest_pr_change.php?cid=<?php echo intval($row['contest_id']); ?>&amp;getkey=<?php echo $_SESSION[$OJ_NAME . '_getkey']; ?>&amp;page=<?php echo $page; ?>&amp;keyword=<?php echo urlencode($keyword); ?>"><span class="<?php echo (int) $row['private'] === 0 ? 'green' : 'red'; ?>"><?php echo (int) $row['private'] === 0 ? $MSG_Public : $MSG_Private; ?></span></a></td>
        <td><a href="contest_df_change.php?cid=<?php echo intval($row['contest_id']); ?>&amp;getkey=<?php echo $_SESSION[$OJ_NAME . '_getkey']; ?>&amp;page=<?php echo $page; ?>&amp;keyword=<?php echo urlencode($keyword); ?>"><span class="<?php echo $row['defunct'] === 'N' ? 'green' : 'red'; ?>"><?php echo $row['defunct'] === 'N' ? $MSG_AVAILABLE : $MSG_RESERVED; ?></span></a></td>
        <td><a href="contest_edit.php?cid=<?php echo intval($row['contest_id']); ?>"><?php echo $MSG_EDIT; ?></a></td>
        <td><a href="../problem/problem_export_xml.php?cid=<?php echo intval($row['contest_id']); ?>&amp;getkey=<?php echo $_SESSION[$OJ_NAME . '_getkey']; ?>"><?php echo $MSG_EXPORT; ?></a></td>
      </tr>
    <?php } ?>
  </table>

  <?php if ($keyword === '' && $pages > 1) { ?>
    <nav class="center"><ul class="pagination pagination-sm">
      <li class="page-item"><a href="contest_list.php?page=1">&lt;&lt;</a></li>
      <li class="page-item"><a href="contest_list.php?page=<?php echo $page == 1 ? 1 : $page - 1; ?>">&lt;</a></li>
      <?php for ($i = $spage; $i <= $epage; $i++) { ?>
        <li class="<?php echo $page === $i ? 'active ' : ''; ?>page-item"><a href="contest_list.php?page=<?php echo $i; ?>"><?php echo $i; ?></a></li>
      <?php } ?>
      <li class="page-item"><a href="contest_list.php?page=<?php echo $page == $pages ? $pages : $page + 1; ?>">&gt;</a></li>
      <li class="page-item"><a href="contest_list.php?page=<?php echo $pages; ?>">&gt;&gt;</a></li>
    </ul></nav>
  <?php } ?>
</div>
