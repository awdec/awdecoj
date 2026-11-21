<?php
require_once '../../include/db_info.inc.php';

if (!isset($_SESSION[$OJ_NAME . '_administrator'])) {
    http_response_code(403);
    echo '仅管理员可以下载题面文件。';
    exit(1);
}

$problem_id = intval($_GET['id'] ?? 0);
$file_type = strtolower((string) ($_GET['type'] ?? ''));

if ($problem_id <= 0 || !in_array($file_type, array('md', 'pdf'), true)) {
    http_response_code(400);
    echo '无效的下载请求。';
    exit(1);
}

header('X-Content-Type-Options: nosniff');

if ($file_type === 'md') {
    $result = pdo_query(
        'SELECT `description` FROM `problem` WHERE `problem_id`=?',
        $problem_id,
    );
    if (!is_array($result) || count($result) !== 1) {
        http_response_code(404);
        echo '题目不存在。';
        exit(1);
    }

    $content = (string) ($result[0]['description'] ?? '');
    header('Content-Type: text/markdown; charset=UTF-8');
    header('Content-Disposition: attachment; filename="' . $problem_id . '.md"');
    header('Content-Length: ' . strlen($content));
    echo $content;
    exit;
}

$pdf_path = rtrim(dirname($OJ_DATA), '/') . '/problem_pdf/' . $problem_id . '.pdf';
if (!is_file($pdf_path) || !is_readable($pdf_path)) {
    http_response_code(404);
    echo '题面 PDF 不存在。';
    exit(1);
}

header('Content-Type: application/pdf');
header('Content-Disposition: attachment; filename="' . $problem_id . '.pdf"');
header('Content-Length: ' . filesize($pdf_path));
readfile($pdf_path);
exit;
