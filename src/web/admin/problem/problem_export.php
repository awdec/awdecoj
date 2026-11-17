<?php
require_once '../admin-header.php';

if (!(isset($_SESSION[$OJ_NAME . '_administrator']) || isset($_SESSION[$OJ_NAME . '_problem_importer']))) {
    echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
    exit(1);
}
?>
<title>Problem Export</title>
<hr>
<center><h3><?php echo $MSG_PROBLEM . '-' . $MSG_EXPORT; ?></h3></center>

<div class="container">
  <form class="form-inline" action="problem_export_xml.php" method="post" style="margin-top: 24px;">
    <div class="form-group">
      <label>1) 连续题号：</label>
      <input class="form-control" name="start" type="text" placeholder="1001">
      <label> ~ </label>
      <input class="form-control" name="end" type="text" placeholder="1009">
    </div>
    <br><br>
    <div class="form-group">
      <label>2) 离散题号：</label>
      <input class="form-control" name="in" type="text" placeholder="1001,1003,1005, ...">
    </div>
    <br><br>
    <input type="hidden" name="do" value="do">
    <button class="btn btn-default btn-sm" type="submit">导出为 FPS XML 文件</button>
    <?php require '../../include/set_post_key.php'; ?>
  </form>
</div>