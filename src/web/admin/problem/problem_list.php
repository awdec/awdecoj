<?php
require '../admin-header.php';
require_once '../../include/set_get_key.php';
require_once '../../include/const.inc.php';

if (!(isset($_SESSION[$OJ_NAME . '_administrator']) || isset($_SESSION[$OJ_NAME . '_problem_editor']) || isset($_SESSION[$OJ_NAME . '_contest_creator']))) {
    echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
    exit(1);
}

if (isset($OJ_LANG)) {
    require_once "../../lang/$OJ_LANG.php";
}

function h($value)
{
    return htmlentities((string) $value, ENT_QUOTES, 'UTF-8');
}

$perPage = 50;
$page = max(1, intval($_GET['page'] ?? 1));
$keyword = trim($_GET['keyword'] ?? '');

if ($keyword !== '') {
    $like = "%$keyword%";
    $rows = pdo_query(
        'SELECT `problem_id`, `title`, `accepted`, `in_date`, `source` FROM `problem` WHERE `problem_id` LIKE ? OR `title` LIKE ? OR `description` LIKE ? OR `source` LIKE ? OR `hint` LIKE ? ORDER BY `problem_id` ASC',
        $like,
        $like,
        $like,
        $like,
        $like,
    );
    $total = count($rows);
    $pages = 1;
} else {
    $count = pdo_query('SELECT COUNT(*) AS total FROM `problem`');
    $total = intval($count[0]['total'] ?? 0);
    $pages = max(1, intval(ceil($total / $perPage)));
    $page = min($page, $pages);
    $offset = ($page - 1) * $perPage;
    $rows = pdo_query(
        "SELECT `problem_id`, `title`, `accepted`, `in_date`, `source` FROM `problem` ORDER BY `problem_id` DESC LIMIT $offset, $perPage",
    );
}

$pagesperframe = 5;
$frame = intval(ceil($page / $pagesperframe));
$spage = ($frame - 1) * $pagesperframe + 1;
$epage = min($spage + $pagesperframe - 1, $pages);
?>
<title>Problem List</title>
<hr>
<center><h3><?php echo $MSG_PROBLEM . '-' . $MSG_LIST; ?></h3></center>

<div class="container">
  <form action="problem_list.php" class="form-search form-inline" method="get">
    <input type="text" name="keyword" value="<?php echo h($keyword); ?>" class="form-control search-query" placeholder="<?php echo h($MSG_PROBLEM_ID . ', ' . $MSG_TITLE . ', ' . $MSG_Description . ', ' . $MSG_SOURCE); ?>">
    <button type="submit" class="form-control"><?php echo $MSG_SEARCH; ?></button>
  </form>

  <p><?php echo $total; ?> <?php echo $MSG_PROBLEM; ?></p>
  <table width="100%" border="1" style="text-align:center;">
    <tr>
      <td><?php echo $MSG_PROBLEM_ID; ?></td>
      <td><?php echo $MSG_TITLE; ?></td>
      <td><?php echo $MSG_AC; ?></td>
      <td><?php echo $MSG_SAVED_DATE; ?></td>
      <td><?php echo $MSG_SOURCE; ?></td>
      <td><?php echo $MSG_DELETE; ?></td>
    </tr>
    <?php foreach ($rows as $row) {
        $pid = intval($row['problem_id']);
        $canDelete = isset($_SESSION[$OJ_NAME . '_administrator']) || isset($_SESSION[$OJ_NAME . "_p$pid"]);
        $key = rawurlencode($_SESSION[$OJ_NAME . '_getkey'] ?? '');
    ?>
      <tr>
        <td><?php echo $pid; ?></td>
        <td><a href="/pages/problem/problem.php?id=<?php echo $pid; ?>"><?php echo h($row['title']); ?></a></td>
        <td><?php echo intval($row['accepted']); ?></td>
        <td><?php echo h($row['in_date']); ?></td>
        <td><?php echo h($row['source']); ?></td>
        <td>
          <?php if ($canDelete) { ?>
            <a href="problem_del.php?id=<?php echo $pid; ?>&getkey=<?php echo $key; ?>" onclick="return confirm(<?php echo h(json_encode($MSG_DELETE . '[' . $row['title'] . ']?')); ?>)"><?php echo $MSG_DELETE; ?></a>
          <?php } ?>
        </td>
      </tr>
    <?php } ?>
  </table>

  <?php if ($keyword === '' && $pages > 1) { ?>
    <nav class="center"><ul class="pagination pagination-sm">
      <li class="page-item"><a href="problem_list.php?page=1">&lt;&lt;</a></li>
      <li class="page-item"><a href="problem_list.php?page=<?php echo $page == 1 ? 1 : $page - 1; ?>">&lt;</a></li>
      <?php for ($i = $spage; $i <= $epage; $i++) { ?>
        <li class="<?php echo $page === $i ? 'active ' : ''; ?>page-item"><a href="problem_list.php?page=<?php echo $i; ?>"><?php echo $i; ?></a></li>
      <?php } ?>
      <li class="page-item"><a href="problem_list.php?page=<?php echo $page == $pages ? $pages : $page + 1; ?>">&gt;</a></li>
      <li class="page-item"><a href="problem_list.php?page=<?php echo $pages; ?>">&gt;&gt;</a></li>
    </ul></nav>
  <?php } ?>
</div>
