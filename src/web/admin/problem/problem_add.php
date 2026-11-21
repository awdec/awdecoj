<?php
require_once("../admin-header.php");
require_once("../../include/check_post_key.php");
if (!(isset($_SESSION[$OJ_NAME.'_'.'administrator']) || isset($_SESSION[$OJ_NAME.'_'.'contest_creator']) || isset($_SESSION[$OJ_NAME.'_'.'problem_editor']))) {
  echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
  exit(1);
}

require_once("../../include/db_info.inc.php");
require_once("../../include/my_func.inc.php");
require_once("../../include/problem.php");

// contest_id
$title = $_POST['title'] ?? "";
$title = str_replace(",", "&#44;", $title);
$time_limit = $_POST['time_limit'] ?? "1";
$memory_limit = $_POST['memory_limit'] ?? "128";
if (!is_numeric($time_limit) || (float) $time_limit < 0.001 || (float) $time_limit > 300) {
    exit('时间限制必须是 0.001 到 300 秒之间的数字。');
}
$time_limit = (float) $time_limit;
$memory_limit = filter_var(
    $memory_limit,
    FILTER_VALIDATE_INT,
    array('options' => array('min_range' => 1, 'max_range' => 2048)),
);
if ($memory_limit === false) {
    exit('内存限制必须是 1 到 2048 之间的整数。');
}

$description = $_POST['description'] ?? "";
//$description = str_replace("<p>", "", $description);
//$description = str_replace("</p>", "<br />", $description);
$description = str_replace(",", "&#44;", $description);

$input = $_POST['input'] ?? "";
//$input = str_replace("<p>", "", $input);
//$input = str_replace("</p>", "<br />", $input);
$input = str_replace(",", "&#44;", $input);

$output = $_POST['output'] ?? "";
//$output = str_replace("<p>", "", $output);
//$output = str_replace("</p>", "<br />", $output);
$output = str_replace(",", "&#44;", $output);

$sample_input = $_POST['sample_input'] ?? "";
$sample_output = $_POST['sample_output'] ?? "";
$test_input = $_POST['test_input'] ?? "";
$test_output = $_POST['test_output'] ?? "";
/* don't do this , we will left them empty for not generating invalid test data files
if ($sample_input=="") $sample_input="\n";
if ($sample_output=="") $sample_output="\n";
if ($test_input=="") $test_input="\n";
if ($test_output=="") $test_output="\n";
*/
$hint = $_POST['hint'] ?? "";
//$hint = str_replace("<p>", "", $hint);
//$hint = str_replace("</p>", "<br />", $hint);
$hint = str_replace(",", "&#44;", $hint);

$source = $_POST['source'] ?? "";
$spj = $_POST['spj'] ?? "0";

$statement_md = $_FILES['statement_md'] ?? null;
$has_statement_md = is_array($statement_md) && (($statement_md['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE);
$statement_md_saved = false;
$statement_md_message = "";

$statement_pdf = $_FILES['statement_pdf'] ?? null;
$has_statement_pdf = is_array($statement_pdf) && (($statement_pdf['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE);
$statement_pdf_saved = false;
$statement_pdf_message = "";

if (false) {
  $title = stripslashes($title);
  $time_limit = stripslashes($time_limit);
  $memory_limit = stripslashes($memory_limit);
  $description = stripslashes($description);
  $input = stripslashes($input);
  $output = stripslashes($output);
  $sample_input = stripslashes($sample_input);
  $sample_output = stripslashes($sample_output);
  $test_input = stripslashes($test_input);
  $test_output = stripslashes($test_output);
  $hint = stripslashes($hint);
  $source = stripslashes($source);
  $spj = stripslashes($spj);
  $source = stripslashes($source);
}

$title = ($title);
$description = ($description);
$input = ($input);
$output = ($output);
$hint = ($hint);

if ($has_statement_md) {
  $upload_error = $statement_md['error'] ?? UPLOAD_ERR_NO_FILE;
  if ($upload_error === UPLOAD_ERR_OK && !empty($statement_md['tmp_name']) && is_uploaded_file($statement_md['tmp_name'])) {
    $tmp_name = $statement_md['tmp_name'];
    $origin_name = $statement_md['name'] ?? "";
    $ext = strtolower(pathinfo($origin_name, PATHINFO_EXTENSION));
    $mime_type = "";
    if (function_exists("finfo_open")) {
      $finfo = finfo_open(FILEINFO_MIME_TYPE);
      if ($finfo) {
        $mime_type = finfo_file($finfo, $tmp_name);
        finfo_close($finfo);
      }
    }

    $is_md = in_array($ext, array("md", "markdown"), true) || in_array($mime_type, array("text/markdown", "text/plain"), true);
    if (!$is_md) {
      $statement_md_message = "题面 md 上传失败：仅支持 .md 或 .markdown 文件。";
    } else {
      $md_content = @file_get_contents($tmp_name);
      if ($md_content === false) {
        $statement_md_message = "题面 md 上传失败：读取文件内容时出错。";
      } else {
        $description = preg_replace("/(\r\n|\r)/", "\n", $md_content);
        $statement_md_saved = true;
        $statement_md_message = "题面 md 已写入 problem.description 字段。";
      }
    }
  } else {
    $error_map = array(
      UPLOAD_ERR_INI_SIZE => "上传失败：文件超过服务器限制。",
      UPLOAD_ERR_FORM_SIZE => "上传失败：文件超过表单限制。",
      UPLOAD_ERR_PARTIAL => "上传失败：文件仅部分上传。",
      UPLOAD_ERR_NO_TMP_DIR => "上传失败：缺少临时目录。",
      UPLOAD_ERR_CANT_WRITE => "上传失败：无法写入磁盘。",
      UPLOAD_ERR_EXTENSION => "上传失败：被扩展阻止。",
      UPLOAD_ERR_NO_FILE => "未选择 md 文件。"
    );
    $statement_md_message = $error_map[$upload_error] ?? "题面 md 上传失败：未知错误。";
  }
}

$pid = addproblem($title, $time_limit, $memory_limit, $description, $input, $output, $sample_input, $sample_output, $hint, $source, $spj, $OJ_DATA);
$basedir = "$OJ_DATA/$pid";
mkdir($basedir, 0751);
if (strlen($sample_output) && !strlen($sample_input)) $sample_input = "0";
if (strlen($sample_input)) mkdata($pid, "sample.in", $sample_input, $OJ_DATA);
if (strlen($sample_output)) mkdata($pid, "sample.out", $sample_output, $OJ_DATA);
if (strlen($test_output) && !strlen($test_input)) $test_input = "0";
if (strlen($test_input)) mkdata($pid, "test.in", $test_input, $OJ_DATA);
if (strlen($test_output)) mkdata($pid, "test.out", $test_output, $OJ_DATA);

if ($has_statement_pdf) {
  $upload_error = $statement_pdf['error'] ?? UPLOAD_ERR_NO_FILE;
  if ($upload_error === UPLOAD_ERR_OK && !empty($statement_pdf['tmp_name']) && is_uploaded_file($statement_pdf['tmp_name'])) {
    $tmp_name = $statement_pdf['tmp_name'];
    $origin_name = $statement_pdf['name'] ?? "";
    $ext = strtolower(pathinfo($origin_name, PATHINFO_EXTENSION));
    $mime_type = "";
    if (function_exists("finfo_open")) {
      $finfo = finfo_open(FILEINFO_MIME_TYPE);
      if ($finfo) {
        $mime_type = finfo_file($finfo, $tmp_name);
        finfo_close($finfo);
      }
    }

    $is_pdf = ($ext === "pdf") || ($mime_type === "application/pdf") || ($mime_type === "application/x-pdf");
    if (!$is_pdf) {
      $statement_pdf_message = "题面 PDF 上传失败：仅支持 PDF 文件。";
    } else {
      $pdf_dir = rtrim(dirname($OJ_DATA), "/") . "/problem_pdf";
      if (!is_dir($pdf_dir)) {
        @mkdir($pdf_dir, 0775, true);
      }

      if (!is_dir($pdf_dir) || !is_writable($pdf_dir)) {
        $statement_pdf_message = "题面 PDF 上传失败：目录不可写（".$pdf_dir."）。";
      } else {
        $pdf_target = $pdf_dir."/".$pid.".pdf";
        if (@move_uploaded_file($tmp_name, $pdf_target)) {
          @chmod($pdf_target, 0644);
          $statement_pdf_saved = true;
          $statement_pdf_message = "题面 PDF 已保存：".$pdf_target;
        } else {
          $statement_pdf_message = "题面 PDF 上传失败：保存文件时出错。";
        }
      }
    }
  } else {
    $error_map = array(
      UPLOAD_ERR_INI_SIZE => "上传失败：文件超过服务器限制。",
      UPLOAD_ERR_FORM_SIZE => "上传失败：文件超过表单限制。",
      UPLOAD_ERR_PARTIAL => "上传失败：文件仅部分上传。",
      UPLOAD_ERR_NO_TMP_DIR => "上传失败：缺少临时目录。",
      UPLOAD_ERR_CANT_WRITE => "上传失败：无法写入磁盘。",
      UPLOAD_ERR_EXTENSION => "上传失败：被扩展阻止。",
      UPLOAD_ERR_NO_FILE => "未选择 PDF 文件。"
    );
    $statement_pdf_message = $error_map[$upload_error] ?? "题面 PDF 上传失败：未知错误。";
  }
}

$sql = "INSERT INTO `privilege` (`user_id`,`rightstr`) VALUES(?,?)";
pdo_query($sql, $_SESSION[$OJ_NAME.'_'.'user_id'], "p$pid");
$_SESSION[$OJ_NAME.'_' . "p$pid"] = true;

echo "<p>$MSG_ADD $MSG_SUCCESS. <a href='problem_list.php'>$MSG_PROBLEM $MSG_LIST</a></p>";
if ($has_statement_md) {
  $msg = htmlentities($statement_md_message, ENT_QUOTES, 'UTF-8');
  if ($statement_md_saved) {
    echo "<br><span style='color:green'>".$msg."</span>";
  } else {
    echo "<br><span style='color:red'>".$msg."</span>";
  }
}
if ($has_statement_pdf) {
  $msg = htmlentities($statement_pdf_message, ENT_QUOTES, 'UTF-8');
  if ($statement_pdf_saved) {
    echo "<br><span style='color:green'>".$msg."</span>";
  } else {
    echo "<br><span style='color:red'>".$msg."</span>";
  }
}
?>
