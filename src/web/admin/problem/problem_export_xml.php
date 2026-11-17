<?php
require_once '../../include/db_info.inc.php';
require_once '../../include/const.inc.php';

if (!(isset($_SESSION[$OJ_NAME . '_administrator']) || isset($_SESSION[$OJ_NAME . '_problem_importer']))) {
    http_response_code(403);
    exit('Please Login First!');
}

$export_web_root = dirname(__DIR__, 2);

function export_fixcdata($content)
{
    $content = str_replace("\x1a", '', (string) $content);
    return str_replace(']]>', ']]]]><![CDATA[>', $content);
}

function export_print_testcases($pid)
{
    global $OJ_DATA;
    if (!is_dir("$OJ_DATA/$pid/")) {
        return;
    }
    $files = scandir("$OJ_DATA/$pid/");
    foreach ($files as $file) {
        $pinfo = pathinfo($file);
        if (!isset($pinfo['extension']) || $pinfo['extension'] !== 'in' || $pinfo['basename'] === 'sample.in') {
            continue;
        }
        $name = basename($pinfo['basename'], '.' . $pinfo['extension']);
        $infile = "$OJ_DATA/$pid/$name.in";
        $outfile = "$OJ_DATA/$pid/$name.out";
        if (file_exists($infile)) {
            echo '<test_input name="' . htmlentities($name, ENT_QUOTES) . '"><![CDATA[' . export_fixcdata(file_get_contents($infile)) . "]]></test_input>\n";
        }
        if (file_exists($outfile)) {
            echo '<test_output name="' . htmlentities($name, ENT_QUOTES) . '"><![CDATA[' . export_fixcdata(file_get_contents($outfile)) . "]]></test_output>\n";
        }
    }
}

function export_get_solution($pid, $lang)
{
    global $language_name;
    $rows = pdo_query('SELECT solution_id,language FROM solution WHERE problem_id=? AND result=4 AND language=? LIMIT 1', $pid, $lang);
    if (!$rows) {
        return null;
    }
    $code = pdo_query('SELECT source FROM source_code WHERE solution_id=?', $rows[0][0]);
    if (!$code) {
        return null;
    }
    return array('language' => $language_name[$rows[0][1]], 'source' => $code[0]['source']);
}

function export_fixurl($img_url)
{
    if (substr($img_url, 0, 4) === 'data') {
        return $img_url;
    }
    $img_url = html_entity_decode($img_url, ENT_QUOTES, 'UTF-8');
    if (substr($img_url, 0, 4) === 'http') {
        return $img_url;
    }
    $img_url = str_replace('../upload/', '/upload/', $img_url);
    $port = $_SERVER['SERVER_PORT'] == 80 ? '' : ':' . $_SERVER['SERVER_PORT'];
    if (substr($img_url, 0, 1) === '/') {
        return 'http://' . $_SERVER['HTTP_HOST'] . $port . $img_url;
    }
    $path = dirname(dirname($_SERVER['PHP_SELF']));
    return 'http://' . $_SERVER['HTTP_HOST'] . $port . $path . '/' . $img_url;
}

function export_image_base64($img_url)
{
    global $export_web_root;
    $scheme = parse_url($img_url, PHP_URL_SCHEME);
    if ($scheme !== 'http' && $scheme !== 'https') {
        return false;
    }
    // 本站图片直接读本地文件，避免 HTTP 回环依赖
    $path = parse_url($img_url, PHP_URL_PATH);
    if ($path && strpos($path, '/upload/') === 0) {
        $upload_root = realpath($export_web_root . '/upload');
        $real = realpath($export_web_root . $path);
        if ($upload_root && $real && strpos($real, $upload_root . '/') === 0 && is_file($real)) {
            return base64_encode(file_get_contents($real));
        }
    }
    $context = stream_context_create(array('http' => array('timeout' => 5)));
    $handle = @fopen($img_url, 'rb', false, $context);
    if (!$handle) {
        return false;
    }
    $contents = stream_get_contents($handle);
    fclose($handle);
    return base64_encode($contents);
}

function export_get_images($content)
{
    preg_match_all('<[iI][mM][gG][^<>]+[sS][rR][cC]="?([^ "\>]+)/?>', $content, $images);
    preg_match_all('/!\[img\]\(([^\)]+)\)/i', $content, $mdImages);
    return array_merge($images[1], $mdImages[1]);
}

function export_fix_images(&$html, &$did)
{
    $imgs = array_unique(export_get_images($html));
    foreach ($imgs as $img) {
        if (substr($img, 0, 4) === 'data') {
            continue;
        }
        $url = export_fixurl($img);
        $html = str_replace($img, $url, $html);
        if (!in_array($img, $did)) {
            $base64 = export_image_base64($url);
            if ($base64 !== false) {
                echo '<img><src><![CDATA[' . $url . ']]></src><base64><![CDATA[' . $base64 . "]]></base64></img>\n";
            }
            $did[] = $img;
        }
    }
}

if (isset($_POST['in']) && strlen(trim($_POST['in'])) > 0) {
    require '../../include/check_post_key.php';
    $ids = array();
    foreach (explode(',', $_POST['in']) as $pid) {
        $pid = intval($pid);
        if ($pid > 0) {
            $ids[] = $pid;
        }
    }
    if (!$ids) {
        exit('没有有效的题号。');
    }
    $in = implode(',', $ids);
    $result = pdo_query("SELECT * FROM problem WHERE problem_id IN($in) ORDER BY problem_id");
    $filename = '-' . $in;
} elseif (isset($_GET['cid'])) {
    require '../../include/check_get_key.php';
    $cid = intval($_GET['cid']);
    $result = pdo_query(
        'SELECT p.* FROM problem p INNER JOIN contest_problem cp ON p.problem_id=cp.problem_id WHERE cp.contest_id=? ORDER BY cp.num',
        $cid
    );
    $filename = '-c' . $cid;
} elseif (isset($_POST['do'])) {
    require '../../include/check_post_key.php';
    $start = intval($_POST['start'] ?? 0);
    $end = intval($_POST['end'] ?? 0);
    $result = pdo_query('SELECT * FROM problem WHERE problem_id>=? AND problem_id<=? ORDER BY problem_id', $start, $end);
    $filename = "-$start-$end";
} else {
    http_response_code(400);
    exit('无效的导出请求。');
}

$user_id = preg_replace('/[^A-Za-z0-9_-]/', '', $_SESSION[$OJ_NAME . '_user_id']);
header('Content-Type: application/xml; charset=utf-8');
header('Content-Disposition: attachment; filename="fps-' . $user_id . $filename . '.xml"');
echo "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n";
?>
<!DOCTYPE fps PUBLIC
  "-//freeproblemset//An opensource XML standard for Algorithm Contest Problem Set//EN"
  "http://hustoj.com/fps.current.dtd" >

<fps version="1.5" url="https://github.com/zhblue/freeproblemset/">
  <generator name="HUSTOJ" url="https://github.com/zhblue/hustoj/" />
<?php foreach ($result as $row) { ?>
  <item>
    <title><![CDATA[<?php echo $row['title']; ?>]]></title>
    <url><![CDATA[<?php echo 'http://' . $_SERVER['HTTP_HOST'] . '/pages/problem/problem.php?id=' . $row['problem_id']; ?>]]></url>
    <time_limit unit="s"><![CDATA[<?php
        $time = $row['time_limit'];
        echo intval($time) == $time ? intval($time) : $time;
?>]]></time_limit>
    <memory_limit unit="mb"><![CDATA[<?php echo $row['memory_limit']; ?>]]></memory_limit>
<?php
    $did = array();
    export_fix_images($row['description'], $did);
    export_fix_images($row['input'], $did);
    export_fix_images($row['output'], $did);
    export_fix_images($row['hint'], $did);
?>
    <description><![CDATA[<?php echo $row['description']; ?>]]></description>
    <input><![CDATA[<?php echo $row['input']; ?>]]></input>
    <output><![CDATA[<?php echo $row['output']; ?>]]></output>
    <sample_input><![CDATA[<?php echo $row['sample_input']; ?>]]></sample_input>
    <sample_output><![CDATA[<?php echo $row['sample_output']; ?>]]></sample_output>
<?php export_print_testcases($row['problem_id']); ?>
    <hint><![CDATA[<?php echo $row['hint']; ?>]]></hint>
    <source><![CDATA[<?php echo export_fixcdata($row['source']); ?>]]></source>
    <remote_oj><![CDATA[<?php echo export_fixcdata($row['remote_oj']); ?>]]></remote_oj>
    <remote_id><![CDATA[<?php echo export_fixcdata($row['remote_id']); ?>]]></remote_id>
<?php
    $pid = $row['problem_id'];
    for ($lang = 0; $lang < count($language_ext); $lang++) {
        $solution = export_get_solution($pid, $lang);
        if ($solution) { ?>
    <solution language="<?php echo $solution['language']; ?>"><![CDATA[<?php echo export_fixcdata($solution['source']); ?>]]></solution>
<?php
        }
        foreach (array('prepend', 'template', 'append') as $pta_file) {
            $file = "$OJ_DATA/$pid/$pta_file." . $language_ext[$lang];
            if (file_exists($file)) { ?>
    <<?php echo $pta_file; ?> language="<?php echo $language_name[$lang]; ?>"><![CDATA[<?php echo export_fixcdata(file_get_contents($file)); ?>]]></<?php echo $pta_file; ?>>
<?php
            }
        }
    }

    if ($row['spj'] == 1) {
        foreach (array('spj', 'tpj') as $judge) {
            if (file_exists("$OJ_DATA/$pid/$judge.c")) {
                echo "<$judge language=\"C\"><![CDATA[" . export_fixcdata(file_get_contents("$OJ_DATA/$pid/$judge.c")) . "]]></$judge>\n";
            } elseif (file_exists("$OJ_DATA/$pid/$judge.cc")) {
                echo "<$judge language=\"C++\"><![CDATA[" . export_fixcdata(file_get_contents("$OJ_DATA/$pid/$judge.cc")) . "]]></$judge>\n";
            }
        }
    } elseif ($row['spj'] == 2) {
        echo "<spj language=\"Text\">text judge</spj>\n";
    }
?>
  </item>
<?php } ?>
</fps>