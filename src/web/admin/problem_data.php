<?php
require_once '../include/db_info.inc.php';

if (!isset($_SESSION[$OJ_NAME . '_administrator'])) {
    http_response_code(403);
    echo '仅管理员可以管理测试数据。';
    exit(1);
}

function problem_data_escape($value)
{
    return htmlentities((string) $value, ENT_QUOTES, 'UTF-8');
}

function problem_data_valid_filename($filename)
{
    return strlen($filename) <= 255 &&
        preg_match('/\A[A-Za-z0-9][A-Za-z0-9._\-\[\]]*\.(in|out)\z/', $filename) === 1;
}

function problem_data_upload_error($error)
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

    return $messages[$error] ?? '未知上传错误。';
}

function problem_data_format_size($bytes)
{
    if ($bytes < 1024) {
        return $bytes . ' B';
    }
    if ($bytes < 1024 * 1024) {
        return number_format($bytes / 1024, 1) . ' KiB';
    }
    return number_format($bytes / (1024 * 1024), 1) . ' MiB';
}

$problem_id = intval($_POST['problem_id'] ?? $_GET['id'] ?? 0);
if ($problem_id <= 0) {
    http_response_code(400);
    echo '无效的题目编号。';
    exit(1);
}

$result = pdo_query(
    'SELECT `problem_id`,`title` FROM `problem` WHERE `problem_id`=?',
    $problem_id,
);
if (!is_array($result) || count($result) !== 1) {
    http_response_code(404);
    echo '题目不存在。';
    exit(1);
}

$problem = $result[0];
$data_dir = rtrim($OJ_DATA, '/') . '/' . $problem_id;
$success_messages = array();
$error_messages = array();

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    require_once '../include/check_post_key.php';
    $action = (string) ($_POST['action'] ?? '');

    if ($action === 'delete') {
        $filename = (string) ($_POST['filename'] ?? '');
        if (!problem_data_valid_filename($filename)) {
            $error_messages[] = '无效的测试数据文件名。';
        } else {
            $target = $data_dir . '/' . $filename;
            if (!is_file($target) || is_link($target)) {
                $error_messages[] = '文件不存在或不是可管理的普通文件。';
            } elseif (@unlink($target)) {
                $success_messages[] = '已删除 ' . $filename . '。';
            } else {
                $error_messages[] = '删除 ' . $filename . ' 失败，请检查目录权限。';
            }
        }
    } elseif ($action === 'upload') {
        if (!is_dir($data_dir)) {
            @mkdir($data_dir, 0751, true);
        }

        if (!is_dir($data_dir) || !is_writable($data_dir)) {
            $error_messages[] = '测试数据目录不可写（' . $data_dir . '）。';
        } else {
            $uploads = $_FILES['test_files'] ?? null;
            $names = is_array($uploads['name'] ?? null) ? $uploads['name'] : array();
            if (empty($names)) {
                $error_messages[] = '请选择要上传的 .in/.out 文件。';
            } elseif (count($names) > 200) {
                $error_messages[] = '单次最多上传 200 个文件。';
            } else {
                foreach ($names as $index => $original_name) {
                    $filename = basename((string) $original_name);
                    $upload_error = intval($uploads['error'][$index] ?? UPLOAD_ERR_NO_FILE);
                    $tmp_name = (string) ($uploads['tmp_name'][$index] ?? '');

                    if ($upload_error !== UPLOAD_ERR_OK) {
                        $error_messages[] = $filename . '：' . problem_data_upload_error($upload_error);
                        continue;
                    }
                    if (!problem_data_valid_filename($filename)) {
                        $error_messages[] = $filename . '：文件名只能包含英文字母、数字、点、短横线、下划线、方括号，且必须以小写 .in 或 .out 结尾。';
                        continue;
                    }
                    if ($tmp_name === '' || !is_uploaded_file($tmp_name)) {
                        $error_messages[] = $filename . '：无效的上传文件。';
                        continue;
                    }

                    try {
                        $temporary_target = $data_dir . '/.upload-' . bin2hex(random_bytes(12));
                    } catch (Exception $exception) {
                        $error_messages[] = $filename . '：服务器无法生成安全临时文件名。';
                        continue;
                    }

                    $target = $data_dir . '/' . $filename;
                    if (
                        @move_uploaded_file($tmp_name, $temporary_target) &&
                        @chmod($temporary_target, 0640) &&
                        @rename($temporary_target, $target)
                    ) {
                        $success_messages[] = '已上传 ' . $filename . '。';
                    } else {
                        @unlink($temporary_target);
                        $error_messages[] = $filename . '：保存失败，请检查目录权限。';
                    }
                }
            }
        }
    } else {
        $error_messages[] = '无效的操作。';
    }
}

$cases = array();
if (is_dir($data_dir)) {
    $entries = scandir($data_dir);
    if (is_array($entries)) {
        foreach ($entries as $filename) {
            $path = $data_dir . '/' . $filename;
            if (!problem_data_valid_filename($filename) || !is_file($path) || is_link($path)) {
                continue;
            }

            $extension = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
            $case_name = substr($filename, 0, -(strlen($extension) + 1));
            if (!isset($cases[$case_name])) {
                $cases[$case_name] = array('in' => null, 'out' => null);
            }
            $cases[$case_name][$extension] = array(
                'name' => $filename,
                'size' => filesize($path),
            );
        }
    }
}
uksort($cases, 'strnatcasecmp');

require_once 'admin-header.php';
?>

<html>
<head>
  <meta http-equiv="Pragma" content="no-cache">
  <meta http-equiv="Cache-Control" content="no-cache">
  <meta http-equiv="Content-Language" content="zh-cn">
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
  <title>Problem Test Data</title>
</head>
<body leftmargin="30">
  <center>
    <h3>管理测试数据 #<?php echo $problem_id; ?> <?php echo problem_data_escape($problem['title']); ?></h3>
  </center>
  <hr>

  <div class="padding">
    <?php foreach ($success_messages as $message) { ?>
      <div style="color:green; margin-bottom:8px;"><?php echo problem_data_escape($message); ?></div>
    <?php } ?>
    <?php foreach ($error_messages as $message) { ?>
      <div style="color:red; margin-bottom:8px;"><?php echo problem_data_escape($message); ?></div>
    <?php } ?>

    <p>
      数据目录：<code><?php echo problem_data_escape($data_dir); ?></code><br>
      同名 <code>.in</code> 和 <code>.out</code> 组成一组测试数据；上传同名文件会覆盖旧文件。
      后缀必须小写；<code>sample.in/out</code> 也会参与正式评测。
    </p>

    <form method="post" action="problem_data.php?id=<?php echo $problem_id; ?>" enctype="multipart/form-data">
      <input type="hidden" name="problem_id" value="<?php echo $problem_id; ?>">
      <input type="hidden" name="action" value="upload">
      <h4>上传或覆盖测试数据</h4>
      <input type="file" name="test_files[]" accept=".in,.out" multiple required>
      <?php require '../include/set_post_key.php'; ?>
      <input type="submit" value="上传">
    </form>

    <hr>
    <h4>测试数据（<?php echo count($cases); ?> 组）</h4>

    <?php if (empty($cases)) { ?>
      <div style="color:#b36b00;">当前没有可用的 .in/.out 测试数据。</div>
    <?php } else { ?>
      <table width="100%" border="1" style="text-align:center; border-collapse:collapse;">
        <tr>
          <th>测试点</th>
          <th>输入文件</th>
          <th>输出文件</th>
          <th>状态</th>
        </tr>
        <?php foreach ($cases as $case_name => $pair) { ?>
          <?php $complete = $pair['in'] !== null && $pair['out'] !== null; ?>
          <tr>
            <td><?php echo problem_data_escape($case_name); ?></td>
            <td>
              <?php if ($pair['in'] !== null) { ?>
                <a href="problem_data_download.php?id=<?php echo $problem_id; ?>&amp;file=<?php echo rawurlencode($pair['in']['name']); ?>">
                  <?php echo problem_data_escape($pair['in']['name']); ?>
                </a>
                (<?php echo problem_data_format_size($pair['in']['size']); ?>)
                <form method="post" action="problem_data.php?id=<?php echo $problem_id; ?>" style="display:inline;">
                  <input type="hidden" name="problem_id" value="<?php echo $problem_id; ?>">
                  <input type="hidden" name="action" value="delete">
                  <input type="hidden" name="filename" value="<?php echo problem_data_escape($pair['in']['name']); ?>">
                  <?php require '../include/set_post_key.php'; ?>
                  <button type="submit" onclick="return confirm('确定删除该输入文件？');">删除</button>
                </form>
              <?php } else { ?>
                <span style="color:red;">缺失</span>
              <?php } ?>
            </td>
            <td>
              <?php if ($pair['out'] !== null) { ?>
                <a href="problem_data_download.php?id=<?php echo $problem_id; ?>&amp;file=<?php echo rawurlencode($pair['out']['name']); ?>">
                  <?php echo problem_data_escape($pair['out']['name']); ?>
                </a>
                (<?php echo problem_data_format_size($pair['out']['size']); ?>)
                <form method="post" action="problem_data.php?id=<?php echo $problem_id; ?>" style="display:inline;">
                  <input type="hidden" name="problem_id" value="<?php echo $problem_id; ?>">
                  <input type="hidden" name="action" value="delete">
                  <input type="hidden" name="filename" value="<?php echo problem_data_escape($pair['out']['name']); ?>">
                  <?php require '../include/set_post_key.php'; ?>
                  <button type="submit" onclick="return confirm('确定删除该输出文件？');">删除</button>
                </form>
              <?php } else { ?>
                <span style="color:red;">缺失</span>
              <?php } ?>
            </td>
            <td style="color:<?php echo $complete ? 'green' : 'red'; ?>;">
              <?php echo $complete ? '已配对' : '配对不完整'; ?>
            </td>
          </tr>
        <?php } ?>
      </table>
    <?php } ?>

    <p style="margin-top:16px;">
      <a class="btn" href="../problem.php?id=<?php echo $problem_id; ?>">返回题目页面</a>
    </p>
  </div>
</body>
</html>
