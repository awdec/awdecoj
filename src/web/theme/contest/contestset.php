<?php $show_title="$MSG_CONTEST - $OJ_NAME"; ?>
<?php include("theme/header.php");?>
<div class="padding">
<div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; ">
  <form method=get action=/pages/contest/contest.php style="flex: 1 1 200px; min-width: 0; max-width: 320px; ">
    <?php if (isset($_GET['my'])) { ?><input type="hidden" name="my" value="1"><?php } ?>
    <div class="ui left icon input" style="width: 100%; ">
      <input type="text" value="<?php echo htmlspecialchars($view_keyword, ENT_QUOTES, 'UTF-8'); ?>" placeholder=" <?php echo $MSG_CONTEST_NAME ?> …" name="keyword">
      <i class="search icon"></i>
    </div>
  </form>
  <?php
  if(isset($_GET['my'])){
    echo '<a class="ui button primary" href="/pages/contest/contest.php">'.$MSG_VIEW_ALL_CONTESTS.'</a>';
  }else{
    echo '<a class="ui button red" href="/pages/contest/contest.php?my">'.$MSG_VIEW_MY_CONTESTS.'</a>';
  };
  ?>
</div>

    <table class="ui very basic center aligned table">
      <thead>
        <tr>
          <th><?php echo $MSG_CONTEST_ID?></th>
          <th><?php echo $MSG_CONTEST_NAME?></th>
          <th><?php echo $MSG_TIME?></th>
          <th><?php echo $MSG_CONTEST_OPEN?></th>
          <th><?php echo $MSG_CONTEST_CREATOR?></th>
        </tr>
      </thead>
      <tbody>
          <?php
            foreach($view_contest as $row){
              echo "<tr>";
              foreach($row as $table_cell){
                echo "<td>";
                echo "\t".$table_cell;
                echo "</td>";
              }
              echo "</tr>";
            }
          ?>
      </tbody>
    </table>
<?php
$pagination_qs = array();
if (isset($_GET['my'])) {
    $pagination_qs[] = 'my';
}
if (isset($view_keyword) && $view_keyword !== '') {
    $pagination_qs[] = 'keyword=' . urlencode($view_keyword);
}
$pagination_base = '/pages/contest/contest.php?' . (empty($pagination_qs) ? '' : implode('&', $pagination_qs) . '&');
include 'theme/pagination.php';
?>
</div>

<?php include("theme/footer.php");?>
