<?php
require_once '../admin-header.php';
require_once '../../include/check_post_key.php';

if (!(isset($_SESSION[$OJ_NAME . '_administrator']) || isset($_SESSION[$OJ_NAME . '_problem_importer']))) {
    echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
    exit(1);
}

require_once '../../include/problem.php';

function import_get_lang($language)
{
    global $language_name, $language_ext;
    for ($i = 0; $i < count($language_name); $i++) {
        // 兼容以扩展名或语言名标注的 FPS 实现
        if ($language == $language_ext[$i] || $language == $language_name[$i]) {
            return $i;
        }
    }
    return 0;
}

function import_submit_solution($pid, $solution, $language)
{
    global $OJ_NAME;
    $lang = import_get_lang($language);
    $len = mb_strlen($solution, 'utf-8');
    $user_id = $_SESSION[$OJ_NAME . '_user_id'];
    $rows = pdo_query('SELECT nick FROM users WHERE user_id=?', $user_id);
    $nick = $rows ? $rows[0][0] : 'Guest';

    // 先以 result=14 占位，源码写入后再置为待判，避免 judged 取到空源码
    $solution_id = pdo_query(
        "INSERT INTO solution(problem_id,user_id,nick,in_date,language,ip,code_length,result) VALUES(?,?,?,NOW(),?,'127.0.0.1',?,14)",
        $pid, $user_id, $nick, $lang, $len
    );
    pdo_query('INSERT INTO source_code(solution_id,source) VALUES(?,?)', $solution_id, $solution);
    pdo_query('INSERT INTO source_code_user(solution_id,source) VALUES(?,?)', $solution_id, $solution);
    pdo_query('UPDATE solution SET result=1 WHERE solution_id=?', $solution_id);
    pdo_query('UPDATE problem SET submit=submit+1 WHERE problem_id=?', $pid);
}

function import_data_name($name, $fallback)
{
    $name = (string) $name;
    if ($name !== '' && strlen($name) <= 200 &&
        preg_match('/\A[A-Za-z0-9][A-Za-z0-9._\-\[\]]*\z/', $name) === 1) {
        return $name;
    }
    return $fallback;
}

function import_save_image($base64, $ext, $pid, $no)
{
    $ymd = date('Ymd');
    $dir = dirname(__DIR__, 2) . '/upload/image/' . $ymd;
    if (!is_dir($dir) && !mkdir($dir, 0755, true)) {
        return false;
    }
    $name = $pid . '_' . $no . '_' . date('YmdHis') . '_' . rand(10000, 99999) . '.' . $ext;
    if (file_put_contents($dir . '/' . $name, base64_decode($base64)) === false) {
        return false;
    }
    return '/upload/image/' . $ymd . '/' . $name;
}

function import_mkpta($pid, $nodes, $node_name)
{
    global $OJ_DATA, $language_ext;
    foreach ($nodes as $node) {
        $lang = import_get_lang((string) $node->attributes()->language);
        file_put_contents("$OJ_DATA/$pid/$node_name." . $language_ext[$lang], (string) $node);
    }
}

function import_fps($tempfile)
{
    global $OJ_DATA, $OJ_NAME;
    $xml = simplexml_load_file($tempfile, 'SimpleXMLElement', LIBXML_PARSEHUGE | LIBXML_NONET);
    if ($xml === false) {
        echo '<p>无法解析 XML 文件，已跳过。</p>';
        return 0;
    }
    $items = $xml->xpath('/fps/item');
    if (!$items) {
        echo '<p>文件中没有 /fps/item 节点，已跳过。</p>';
        return 0;
    }

    $count = 0;
    foreach ($items as $item) {
        $title = trim((string) $item->title);
        if ($title === '') {
            continue;
        }

        $time_limit = (float) $item->time_limit;
        if ((string) $item->time_limit->attributes()->unit === 'ms') {
            $time_limit /= 1000;
        }
        $time_limit = max(0.001, min(300, $time_limit));

        $memory_limit = (int) $item->memory_limit;
        if (strtolower((string) $item->memory_limit->attributes()->unit) === 'kb') {
            $memory_limit = (int) ceil($memory_limit / 1024);
        }
        $memory_limit = max(1, min(2048, $memory_limit));

        $description = (string) $item->description;
        $input = (string) $item->input;
        $output = (string) $item->output;
        $sample_input = (string) $item->sample_input;
        $sample_output = (string) $item->sample_output;
        $hint = (string) $item->hint;
        $source = (string) $item->source;

        $spjcode = (string) $item->spj;
        $tpjcode = (string) $item->tpj;
        $spjlang = (string) $item->spj->attributes()->language;
        $tpjlang = (string) $item->tpj->attributes()->language;
        $spj = trim($spjcode . $tpjcode) !== '' ? 1 : 0;
        if ($spjlang === 'Text') {
            $spj = 2;
        }

        $ptitle = $title;
        $tail = 0;
        while (pdo_query('SELECT 1 FROM problem WHERE md5(title)=?', md5($ptitle))) {
            $tail++;
            $ptitle = $title . '_' . $tail;
        }
        $title = $ptitle;

        $pid = addproblem($title, $time_limit, $memory_limit, $description, $input, $output, $sample_input, $sample_output, $hint, $source, $spj, $OJ_DATA);
        // lite 暂无题目启用/隐藏切换界面，导入后直接公开，避免题目不可见
        pdo_query("UPDATE problem SET defunct='N' WHERE problem_id=?", $pid);

        pdo_query('INSERT INTO privilege(user_id,rightstr) VALUES(?,?)', $_SESSION[$OJ_NAME . '_user_id'], "p$pid");
        $_SESSION[$OJ_NAME . '_' . "p$pid"] = true;

        $basedir = "$OJ_DATA/$pid";
        if (!is_dir($basedir)) {
            mkdir($basedir, 0755, true);
        }

        if (strlen($sample_input)) {
            mkdata($pid, 'sample.in', $sample_input, $OJ_DATA);
        }
        if (strlen($sample_output)) {
            mkdata($pid, 'sample.out', $sample_output, $OJ_DATA);
        }

        $testno = 0;
        foreach ($item->children()->test_input as $testNode) {
            $name = import_data_name($testNode['name'], 'test' . $testno);
            mkdata($pid, $name . '.in', (string) $testNode, $OJ_DATA);
            $testno++;
        }
        $testno = 0;
        foreach ($item->children()->test_output as $testNode) {
            $name = import_data_name($testNode['name'], 'test' . $testno);
            mkdata($pid, $name . '.out', (string) $testNode, $OJ_DATA);
            $testno++;
        }

        $did = array();
        $imgno = 0;
        foreach ($item->children()->img as $img) {
            $src = (string) $img->src;
            if ($src === '' || in_array($src, $did)) {
                continue;
            }
            $ext = strtolower(pathinfo($src, PATHINFO_EXTENSION));
            if (!in_array($ext, array('jpeg', 'jpg', 'png', 'gif', 'bmp', 'svg'))) {
                continue;
            }
            $imgno++;
            $url = import_save_image((string) $img->base64, $ext, $pid, $imgno);
            if ($url === false) {
                echo "<p>题目 $pid 的图片保存失败：$src</p>";
                continue;
            }
            foreach (array('description', 'input', 'output', 'hint') as $field) {
                pdo_query("UPDATE problem SET $field=replace($field,?,?) WHERE problem_id=?", $src, $url, $pid);
            }
            $did[] = $src;
        }

        if ($spj == 1) {
            if ($spjcode !== '') {
                $ext = $spjlang === 'C++' ? 'cc' : 'c';
                file_put_contents("$basedir/spj.$ext", $spjcode);
                if (!file_exists("$basedir/spj")) {
                    echo "<p>题目 $pid 含 SPJ，请编译后重判：<b>g++ -o $basedir/spj $basedir/spj.$ext</b></p>";
                }
            }
            if ($tpjcode !== '') {
                $ext = $tpjlang === 'C++' ? 'cc' : 'c';
                file_put_contents("$basedir/tpj.$ext", $tpjcode);
                if (!file_exists("$basedir/tpj")) {
                    echo "<p>题目 $pid 含 TPJ（testlib），请编译后重判：<b>g++ -o $basedir/tpj $basedir/tpj.$ext</b></p>";
                }
            }
        }

        foreach ($item->children()->solution as $solution) {
            import_submit_solution($pid, (string) $solution, (string) $solution->attributes()->language);
        }

        import_mkpta($pid, $item->children()->prepend, 'prepend');
        import_mkpta($pid, $item->children()->template, 'template');
        import_mkpta($pid, $item->children()->append, 'append');

        $count++;
    }
    return $count;
}

echo '<hr><p>- 正在导入题目…</p>';
$total = 0;

if (!isset($_FILES['fps']) || $_FILES['fps']['error'] > 0) {
    $error = isset($_FILES['fps']) ? $_FILES['fps']['error'] : UPLOAD_ERR_NO_FILE;
    echo '<p>上传失败（错误码 ' . intval($error) . '）。文件可能超过 php.ini 的 upload_max_filesize / post_max_size 限制，或未选择文件。</p>';
} else {
    $tmp = $_FILES['fps']['tmp_name'];
    $ext = strtolower(pathinfo($_FILES['fps']['name'], PATHINFO_EXTENSION));
    if ($ext === 'zip') {
        echo '<p>- zip 压缩包，仅导入根目录下的 xml 文件。</p>';
        $zip = new ZipArchive();
        if ($zip->open($tmp) === true) {
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $name = $zip->getNameIndex($i);
                if (strpos($name, '/') !== false || strtolower(substr($name, -4)) !== '.xml') {
                    continue;
                }
                $content = $zip->getFromIndex($i);
                if ($content === false) {
                    continue;
                }
                $tempfile = tempnam(sys_get_temp_dir(), 'fps');
                file_put_contents($tempfile, $content);
                $total += import_fps($tempfile);
                unlink($tempfile);
            }
            $zip->close();
        } else {
            echo '<p>无法打开 zip 文件。</p>';
        }
    } else {
        $total += import_fps($tmp);
    }

    if ($total > 0) {
        trigger_judge();
        echo "<p>- 共导入 $total 道题目，标准程序已提交判题。</p>";
    }
}

echo "<p><a href='problem_list.php'>返回题目列表</a></p>";