<?php
require_once '../admin-header.php';

if (!(isset($_SESSION[$OJ_NAME . '_administrator']) || isset($_SESSION[$OJ_NAME . '_problem_importer']))) {
    echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
    exit(1);
}

function import_writable($path)
{
    $fp = @fopen($path . '/testifwritable.tst', 'w');
    if ($fp === false) {
        return false;
    }
    fclose($fp);
    unlink($path . '/testifwritable.tst');
    return true;
}

$show_form = true;
$upload_dir = dirname(__DIR__, 2) . '/upload';
?>
<title>Problem Import</title>
<hr>
<center><h3><?php echo $MSG_PROBLEM . '-' . $MSG_IMPORT; ?></h3></center>

<div class="container">
  <?php
  if (!import_writable($OJ_DATA)) {
      echo "<p>测试数据目录不可写：<b>$OJ_DATA</b><br>"
          . '请确认 PHP 运行用户（如 www-data）对该目录有写权限，例如执行：<br>'
          . "<b>sudo chgrp -R www-data $OJ_DATA && sudo chmod -R 775 $OJ_DATA</b></p>";
      $show_form = false;
  }

  if (!is_dir($upload_dir)) {
      @mkdir($upload_dir, 0755, true);
  }
  if (!import_writable($upload_dir)) {
      echo "<p>图片上传目录不可写：<b>$upload_dir</b><br>请确认 PHP 运行用户对该目录有写权限。</p>";
      $show_form = false;
  }

  if ($show_form) { ?>
  <p style="margin-top: 24px;">- 导入 FPS 标准题目：<b>.xml 文件，或内含 .xml 的 .zip 压缩包</b>。zip 内仅处理根目录下的 xml 文件，不支持子目录。</p>
  <form class="form-inline" action="problem_import_xml.php" method="post" enctype="multipart/form-data">
    <div class="form-group">
      <input class="form-control" type="file" name="fps" accept=".xml,.zip">
      <button class="btn btn-success btn-sm" type="submit"><?php echo $MSG_IMPORT; ?></button>
    </div>
    <?php require '../../include/set_post_key.php'; ?>
  </form>
  <hr>
  <p>题目示例：<a href="/static/fps-example.xml" download="fps-example.xml">Example</a></p>
  <?php } ?>
</div>