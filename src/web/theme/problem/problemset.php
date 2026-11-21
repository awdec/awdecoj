<?php
// W2 / B5：开关命中时走 DTO 驱动的新版模板；不命中时本文件输出与旧版逐字节一致。
// 分支必须位于任何输出之前，且 PHP 块结束后紧跟原有的换行（G1「开关全关零变化」延续）。
require_once __DIR__ . '/../../include/frontend_v2.php';
if (function_exists('frontend_v2_enabled') && frontend_v2_enabled('problemset')) {
    require __DIR__ . '/problemset_v2.php';
    return;
}
$show_title="$MSG_PROBLEMS - $OJ_NAME"; ?>
<?php include("theme/header.php");?>
<div class="padding">

  <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; ">
    <form action="/pages/problem/problem.php" method="get" style="flex: 1 1 100px; min-width: 0; max-width: 200px; ">
      <div class="ui left icon input" style="width: 100%; ">
        <input type="text" placeholder="题目编号" name="id" value="">
        <i class="search icon"></i>
      </div>
    </form>

    <form action="" method="get" style="flex: 1 1 100px; min-width: 0; max-width: 200px; ">
      <div class="ui left icon input" style="width: 100%; ">
        <input type="text" placeholder="标题" name="title"
	       value="<?php if(isset($_GET['title']))echo htmlentities($_GET['title'],ENT_QUOTES,'UTF-8') ?>"
        >
        <i class="search icon"></i>
      </div>
    </form>

    <form action="" method="get" style="flex: 1 1 100px; min-width: 0; max-width: 200px; ">
      <div class="ui left icon input" style="width: 100%; ">
        <input type="text" value="<?php if(isset($_GET['algorithm']))echo htmlentities($_GET['algorithm'],ENT_QUOTES,'UTF-8') ?>" placeholder="算法" name="algorithm">
        <i class="search icon"></i>
      </div>
    </form>

    <form action="" method="get" style="flex: 1 1 100px; min-width: 0; max-width: 200px; ">
      <div class="ui left icon input" style="width: 100%; ">
        <input type="text" value="<?php if(isset($_GET['source']))echo htmlentities($_GET['source'],ENT_QUOTES,'UTF-8') ?>" placeholder="来源" name="source">
        <i class="search icon"></i>
      </div>
    </form>

    <div class="ui toggle checkbox" id="show_tag" style="margin-left: auto; ">
      <style id="show_tag_style"></style>
      <script>
      if (localStorage.getItem('show_tag') != '0') {
        document.write('<input type="checkbox" checked>');
        document.getElementById('show_tag_style').innerHTML = '.show_tag_controled { white-space: nowrap; overflow: hidden; }';
      } else {
        document.write('<input type="checkbox">');
        document.getElementById('show_tag_style').innerHTML = '.show_tag_controled { width: 0; white-space: nowrap; overflow: hidden; }';
      }
      </script>

      <script>
      $(function () {
        $('#show_tag').checkbox('setting', 'onChange', function () {
          let checked = $('#show_tag').checkbox('is checked');
          localStorage.setItem('show_tag', checked ? '1' : '0');
          if (checked) {
            document.getElementById('show_tag_style').innerHTML = '.show_tag_controled { white-space: nowrap; overflow: hidden; }';
          } else {
            document.getElementById('show_tag_style').innerHTML = '.show_tag_controled { width: 0; white-space: nowrap; overflow: hidden; }';
          }
        });
      });
      </script>
      <label><?php echo $MSG_SHOW_TAGS;?></label>
    </div>
  </div>

  <table class="ui very basic center aligned table">
    <thead>
      <tr>

        <?php if (isset($_SESSION[$OJ_NAME.'_'.'user_id'])){?>
          <th class="one wide"><?php echo $MSG_STATUS?></th>
        <?php } ?>
        <th class="one wide"><?php echo $MSG_PROBLEM_ID?></th>
        <th class="left aligned"><?php echo $MSG_TITLE?></th>
        <th class="one wide"><?php echo $MSG_SOVLED."/".$MSG_SUBMIT?></th>
        
        <th class="one wide"><?php echo $MSG_PASS_RATE?></th>
      </tr>
    </thead>
    <tbody>
    <?php
          $color=array("blue","teal","orange","pink","olive","red","yellow","green","purple");
          $tcolor=0;
          $i=0;
          foreach ($result as $row){
		echo "<tr>";
            if (isset($_SESSION[$OJ_NAME.'_'.'user_id'])){

              if (isset($sub_arr[$row['problem_id']])){
                if (isset($acc_arr[$row['problem_id']])) 
                  echo "<td><span class=\"status accepted\"><i class=\"checkmark icon\"></i></span></td>";
                else 
                  echo "<td><span class=\"status wrong_answer\"><i class=\"remove icon\"></i></span></td>";
              }else{
                echo "<td><span class=\"status\"><i class=\"icon\"></i></span></td>";
              }
            }


                          echo  "<td><b>".$row['problem_id']."</b></td>";
             echo "<td class=\"left aligned\">";
             echo '<a href="/pages/problem/problem.php?id=' . $row['problem_id'] . '">';
             echo $row['title'];
             echo "</a>";

              echo "<div class=\"show_tag_controled\" style=\"float: right; \">";
              //echo "<span class=\"ui header\">";
              echo  $view_problemset[$i][3];
              //echo "</span></div>";
	      echo "</div>";
            echo "</td>";
          echo "<td><a href=\"/pages/submission/status.php?problem_id=".$row['problem_id']."&jresult=4\">".$row['accepted']."/".$row['submit']."</a></td>";
           // echo "<td><a href='/pages/submission/status.php?problem_id=".$row['problem_id']."'>".$row['submit']."</a></td>";
            if ($row['submit'] == 0) {
    echo '<td><div class="ui tiny red progress"><div class="bar" style="width:0%;"></div><div class="label">0.0%</div></div></td>';
} else {
    // 用整数运算截断到 1 位小数，避免浮点误差让本应 62.5 的值显示成 62.4
    $tenths = intdiv((int)$row['accepted'] * 1000, (int)$row['submit']);
    $percentage = intdiv($tenths, 10) . '.' . ($tenths % 10);
    echo '<td><div class="ui tiny green progress"><div class="bar" style="width:'.$percentage.'%;"></div><div class="label">'.$percentage.'%</div></div></td>';
}
            echo  "</tr>";
            $i++;
          }
        ?>



    </tbody>
  </table><br>
<?php if (!isset($_GET['list'])) {
    $pagination_base = '/pages/problem/problemset.php?' . (strlen($postfix) > 1 ? substr($postfix, 1) . '&' : '');
    include 'theme/pagination.php';
} ?>
<script type="text/javascript" src="/vendor/misc/jquery.tablesorter.js"></script>

</div>
<?php include("theme/footer.php");?>
   
