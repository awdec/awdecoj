<?php
require_once '../../include/db_info.inc.php';

if (!isset($_SESSION[$OJ_NAME . '_administrator'])) {
    http_response_code(403);
    echo '仅管理员可以编辑题目。';
    exit(1);
}

require_once '../admin-header.php';

function problem_edit_escape($value)
{
    return htmlentities((string) $value, ENT_QUOTES, 'UTF-8');
}

function problem_edit_upload_error($error, $file_label)
{
    $messages = array(
        UPLOAD_ERR_INI_SIZE => '文件超过服务器限制。',
        UPLOAD_ERR_FORM_SIZE => '文件超过表单限制。',
        UPLOAD_ERR_PARTIAL => '文件仅部分上传。',
        UPLOAD_ERR_NO_TMP_DIR => '服务器缺少临时目录。',
        UPLOAD_ERR_CANT_WRITE => '服务器无法写入磁盘。',
        UPLOAD_ERR_EXTENSION => '上传被 PHP 扩展阻止。',
        UPLOAD_ERR_NO_FILE => '未选择文件。',
    );

    return $file_label . '上传失败：' . ($messages[$error] ?? '未知上传错误。');
}

function problem_edit_mime_type($path)
{
    if (!function_exists('finfo_open')) {
        return '';
    }

    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    if (!$finfo) {
        return '';
    }

    $mime_type = (string) finfo_file($finfo, $path);
    finfo_close($finfo);
    return $mime_type;
}

function problem_edit_sync_sample($path, $content)
{
    if ($content === '') {
        return !file_exists($path) || @unlink($path);
    }

    $normalized = preg_replace("/(\r\n|\r)/", "\n", $content);
    if (@file_put_contents($path, $normalized) === false) {
        return false;
    }
    @chmod($path, 0640);
    return true;
}

$problem_id = intval($_POST['problem_id'] ?? $_GET['id'] ?? 0);
if ($problem_id <= 0) {
    echo 'No such Problem!';
    exit(1);
}

$result = pdo_query('SELECT * FROM `problem` WHERE `problem_id`=?', $problem_id);
if (!is_array($result) || count($result) !== 1) {
    echo 'No such Problem!';
    exit(1);
}

$row = $result[0];
$errors = array();
$warnings = array();
$saved = false;
$pdf_dir = rtrim(dirname($OJ_DATA), '/') . '/problem_pdf';
$pdf_path = $pdf_dir . '/' . $problem_id . '.pdf';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    require_once '../../include/check_post_key.php';

    $title = trim((string) ($_POST['title'] ?? ''));
    $time_limit_raw = trim((string) ($_POST['time_limit'] ?? ''));
    $memory_limit_raw = trim((string) ($_POST['memory_limit'] ?? ''));
    $description = (string) $row['description'];
    $sample_input = (string) ($_POST['sample_input'] ?? '');
    $sample_output = (string) ($_POST['sample_output'] ?? '');
    $source = trim((string) ($_POST['source'] ?? ''));
    $spj = (string) ($_POST['spj'] ?? '0');

    if ($title === '') {
        $errors[] = '题目标题不能为空。';
    } elseif (mb_strlen($title, 'UTF-8') > 200) {
        $errors[] = '题目标题不能超过 200 个字符。';
    }

    if (!is_numeric($time_limit_raw)) {
        $errors[] = '时间限制必须是数字。';
        $time_limit = $row['time_limit'];
    } else {
        $time_limit = (float) $time_limit_raw;
        if ($time_limit < 0.001 || $time_limit > 300) {
            $errors[] = '时间限制必须在 0.001 到 300 秒之间。';
        }
    }

    $memory_limit = filter_var(
        $memory_limit_raw,
        FILTER_VALIDATE_INT,
        array('options' => array('min_range' => 1, 'max_range' => 2048)),
    );
    if ($memory_limit === false) {
        $errors[] = '内存限制必须是 1 到 2048 之间的整数。';
        $memory_limit = $row['memory_limit'];
    }

    if (!in_array($spj, array('0', '1', '2'), true)) {
        $errors[] = '无效的判题方式。';
        $spj = (string) $row['spj'];
    }

    if (mb_strlen($source, 'UTF-8') > 100) {
        $errors[] = '题目来源不能超过 100 个字符。';
    }
    if (strlen($description) > 16777215) {
        $errors[] = '题面内容过大。';
    }
    if (strlen($sample_input) > 65535 || strlen($sample_output) > 65535) {
        $errors[] = '样例输入和样例输出分别不能超过 64 KiB。';
    }

    $statement_md = $_FILES['statement_md'] ?? null;
    $has_statement_md = is_array($statement_md) &&
        (($statement_md['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE);
    if ($has_statement_md) {
        $upload_error = $statement_md['error'] ?? UPLOAD_ERR_NO_FILE;
        if (
            $upload_error !== UPLOAD_ERR_OK ||
            empty($statement_md['tmp_name']) ||
            !is_uploaded_file($statement_md['tmp_name'])
        ) {
            $errors[] = problem_edit_upload_error($upload_error, '题面 Markdown');
        } else {
            $tmp_name = $statement_md['tmp_name'];
            $extension = strtolower(pathinfo($statement_md['name'] ?? '', PATHINFO_EXTENSION));
            $mime_type = problem_edit_mime_type($tmp_name);
            $is_markdown = in_array($extension, array('md', 'markdown'), true) ||
                in_array($mime_type, array('text/markdown', 'text/plain'), true);

            if (!$is_markdown) {
                $errors[] = '题面 Markdown 上传失败：仅支持 .md 或 .markdown 文件。';
            } else {
                $uploaded_description = @file_get_contents($tmp_name);
                if ($uploaded_description === false) {
                    $errors[] = '题面 Markdown 上传失败：读取文件内容时出错。';
                } elseif (strlen($uploaded_description) > 16777215) {
                    $errors[] = '题面 Markdown 上传失败：文件内容过大。';
                } else {
                    $description = preg_replace("/(\r\n|\r)/", "\n", $uploaded_description);
                }
            }
        }
    }

    $statement_pdf = $_FILES['statement_pdf'] ?? null;
    $has_statement_pdf = is_array($statement_pdf) &&
        (($statement_pdf['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE);
    if ($has_statement_pdf) {
        $upload_error = $statement_pdf['error'] ?? UPLOAD_ERR_NO_FILE;
        if (
            $upload_error !== UPLOAD_ERR_OK ||
            empty($statement_pdf['tmp_name']) ||
            !is_uploaded_file($statement_pdf['tmp_name'])
        ) {
            $errors[] = problem_edit_upload_error($upload_error, '题面 PDF');
        } else {
            $tmp_name = $statement_pdf['tmp_name'];
            $extension = strtolower(pathinfo($statement_pdf['name'] ?? '', PATHINFO_EXTENSION));
            $mime_type = problem_edit_mime_type($tmp_name);
            $is_pdf = $extension === 'pdf' ||
                in_array($mime_type, array('application/pdf', 'application/x-pdf'), true);

            if (!$is_pdf) {
                $errors[] = '题面 PDF 上传失败：仅支持 PDF 文件。';
            } else {
                if (!is_dir($pdf_dir)) {
                    @mkdir($pdf_dir, 0750, true);
                }
                if (!is_dir($pdf_dir) || !is_writable($pdf_dir)) {
                    $errors[] = '题面 PDF 上传失败：目录不可写（' . $pdf_dir . '）。';
                }
            }
        }
    }

    if (empty($errors)) {
        pdo_query(
            'UPDATE `problem` SET `title`=?,`time_limit`=?,`memory_limit`=?,`description`=?,`sample_input`=?,`sample_output`=?,`source`=?,`spj`=? WHERE `problem_id`=?',
            $title,
            $time_limit,
            $memory_limit,
            $description,
            $sample_input,
            $sample_output,
            $source,
            $spj,
            $problem_id,
        );

        $data_dir = rtrim($OJ_DATA, '/') . '/' . $problem_id;
        if (!is_dir($data_dir)) {
            @mkdir($data_dir, 0751, true);
        }
        if (!is_dir($data_dir) || !is_writable($data_dir)) {
            $warnings[] = '题目已保存，但样例数据目录不可写（' . $data_dir . '）。';
        } else {
            $sample_input_file = $sample_input;
            if ($sample_output !== '' && $sample_input_file === '') {
                $sample_input_file = '0';
            }
            if (!problem_edit_sync_sample($data_dir . '/sample.in', $sample_input_file)) {
                $warnings[] = '题目已保存，但 sample.in 更新失败。';
            }
            if (!problem_edit_sync_sample($data_dir . '/sample.out', $sample_output)) {
                $warnings[] = '题目已保存，但 sample.out 更新失败。';
            }
        }

        if ($has_statement_pdf) {
            if (@move_uploaded_file($statement_pdf['tmp_name'], $pdf_path)) {
                @chmod($pdf_path, 0644);
            } else {
                $warnings[] = '题目已保存，但题面 PDF 写入失败。';
            }
        }

        $saved = true;
        $result = pdo_query('SELECT * FROM `problem` WHERE `problem_id`=?', $problem_id);
        $row = $result[0];
    } else {
        $row['title'] = $title;
        $row['time_limit'] = $time_limit_raw;
        $row['memory_limit'] = $memory_limit_raw;
        $row['description'] = $description;
        $row['sample_input'] = $sample_input;
        $row['sample_output'] = $sample_output;
        $row['source'] = $source;
        $row['spj'] = $spj;
    }
}
?>

<html>
<head>
  <meta http-equiv="Pragma" content="no-cache">
  <meta http-equiv="Cache-Control" content="no-cache">
  <meta http-equiv="Content-Language" content="zh-cn">
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
  <title>Problem Edit</title>
</head>
<body leftmargin="30">
  <center><h3><?php echo $MSG_PROBLEM; ?>-编辑 #<?php echo $problem_id; ?></h3></center>
  <hr>

  <div id="main" class="padding">
    <?php if ($saved) { ?>
      <div style="color:green; margin-bottom:12px;">
        题目保存成功。<a href="/pages/problem/problem.php?id=<?php echo $problem_id; ?>&amp;refresh=<?php echo time(); ?>">返回题目页面</a>
      </div>
    <?php } ?>

    <?php foreach ($errors as $message) { ?>
      <div style="color:red; margin-bottom:8px;"><?php echo problem_edit_escape($message); ?></div>
    <?php } ?>

    <?php foreach ($warnings as $message) { ?>
      <div style="color:#b36b00; margin-bottom:8px;"><?php echo problem_edit_escape($message); ?></div>
    <?php } ?>

    <form id="problem-form" method="post" action="problem_edit.php?id=<?php echo $problem_id; ?>" enctype="multipart/form-data">
      <input type="hidden" name="problem_id" value="<?php echo $problem_id; ?>">

      <p align="left">
        <h3><?php echo $MSG_TITLE; ?></h3>
        <input class="input input-large" style="width:100%;" type="text" name="title" id="title" maxlength="200" required value="<?php echo problem_edit_escape($row['title']); ?>">
      </p>

      <p align="left">
        <?php echo $MSG_Time_Limit; ?>
        <input class="input input-mini" type="number" min="0.001" max="300" step="0.001" name="time_limit" size="20" required value="<?php echo problem_edit_escape($row['time_limit']); ?>"> sec
        <?php echo $MSG_Memory_Limit; ?>
        <input class="input input-mini" type="number" min="1" max="2048" step="1" name="memory_limit" size="20" required value="<?php echo problem_edit_escape($row['memory_limit']); ?>"> MiB<br><br>
      </p>

      <p align="left">
        <h4>题面文件</h4>
        <a class="btn" href="problem_download.php?id=<?php echo $problem_id; ?>&amp;type=md">下载 md</a>
        <?php if (is_file($pdf_path) && is_readable($pdf_path)) { ?>
          <a class="btn" href="problem_download.php?id=<?php echo $problem_id; ?>&amp;type=pdf">下载 pdf</a>
        <?php } else { ?>
          <span class="btn disabled" title="当前未上传 PDF">下载 pdf</span>
        <?php } ?>
      </p>

      <p align="left">
        <h4>从文件替换题面 Markdown</h4>
        <input type="file" name="statement_md" accept=".md,.markdown,text/markdown,text/plain" class="input input-large" style="width:100%;">
        <small>不选择文件时保留当前题面；选择文件后将以文件内容为准。</small>
      </p>

      <p align="left">
        <h4>替换题面 PDF</h4>
        <?php if (is_file($pdf_path)) { ?>
          <a href="/pages/problem/problem.php?id=<?php echo $problem_id; ?>&amp;statement_pdf=1" target="_blank">查看当前 PDF</a><br>
        <?php } else { ?>
          <span>当前未上传 PDF。</span><br>
        <?php } ?>
        <input type="file" name="statement_pdf" accept="application/pdf,.pdf" class="input input-large" style="width:100%;">
        <small>不选择文件时保留当前 PDF。</small>
      </p>

      <p align="left">
        <h4><?php echo $MSG_Sample_Input; ?> (&lt;64 KiB)</h4>
        <textarea class="input input-large" style="width:100%;" rows="13" name="sample_input"><?php echo problem_edit_escape($row['sample_input']); ?></textarea><br><br>
      </p>

      <p align="left">
        <h4><?php echo $MSG_Sample_Output; ?> (&lt;64 KiB)</h4>
        <textarea class="input input-large" style="width:100%;" rows="13" name="sample_output"><?php echo problem_edit_escape($row['sample_output']); ?></textarea><br><br>
      </p>

      <p>
        <h4><?php echo $MSG_SPJ; ?></h4>
        <label><input type="radio" name="spj" value="0" <?php echo (string) $row['spj'] === '0' ? 'checked' : ''; ?>><?php echo $MSG_NJ; ?></label><br>
        <label><input type="radio" name="spj" value="1" <?php echo (string) $row['spj'] === '1' ? 'checked' : ''; ?>><?php echo $MSG_SPJ; ?></label><br>
        <label><input type="radio" name="spj" value="2" <?php echo (string) $row['spj'] === '2' ? 'checked' : ''; ?>><?php echo $MSG_RTJ; ?></label><br>
      </p>

      <p align="left">
        <h4><?php echo $MSG_SOURCE; ?></h4>
        <textarea name="source" style="width:100%;" rows="1" maxlength="100"><?php echo problem_edit_escape($row['source']); ?></textarea><br><br>
      </p>

      <div align="center">
        <?php require '../../include/set_post_key.php'; ?>
        <input type="submit" value="<?php echo $MSG_SAVE; ?>" name="submit">
        <a class="btn" href="/pages/problem/problem.php?id=<?php echo $problem_id; ?>">取消</a>
      </div>
    </form>
  </div>
</body>
</html>
