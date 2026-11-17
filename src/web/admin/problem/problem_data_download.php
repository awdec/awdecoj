<?php
require_once '../../include/db_info.inc.php';

if (!isset($_SESSION[$OJ_NAME . '_administrator'])) {
    http_response_code(403);
    echo '仅管理员可以下载测试数据。';
    exit(1);
}

function problem_data_download_valid_filename($filename)
{
    return strlen($filename) <= 255 &&
        preg_match('/\A[A-Za-z0-9][A-Za-z0-9._\-\[\]]*\.(in|out)\z/', $filename) === 1;
}

$problem_id = intval($_GET['id'] ?? 0);
$filename = (string) ($_GET['file'] ?? '');

if ($problem_id <= 0 || !problem_data_download_valid_filename($filename)) {
    http_response_code(400);
    echo '无效的下载请求。';
    exit(1);
}

$result = pdo_query(
    'SELECT `problem_id` FROM `problem` WHERE `problem_id`=?',
    $problem_id,
);
if (!is_array($result) || count($result) !== 1) {
    http_response_code(404);
    echo '题目不存在。';
    exit(1);
}

$data_dir = rtrim($OJ_DATA, '/') . '/' . $problem_id;
$path = $data_dir . '/' . $filename;
$real_data_dir = realpath($data_dir);
$real_path = realpath($path);

if (
    $real_data_dir === false ||
    $real_path === false ||
    dirname($real_path) !== $real_data_dir ||
    !is_file($path) ||
    is_link($path) ||
    !is_readable($path)
) {
    http_response_code(404);
    echo '测试数据文件不存在。';
    exit(1);
}

header('X-Content-Type-Options: nosniff');
header('Content-Type: application/octet-stream');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Content-Length: ' . filesize($path));
readfile($path);
exit;
