<?php
$cache_time = 10;
$OJ_CACHE_SHARE = false;
require_once(__DIR__ . '/../../include/cache_start.php');
require_once(OJ_ROOT . '/include/db_info.inc.php');
require_once(OJ_ROOT . '/include/setlang.php');
require_once(OJ_ROOT . '/include/my_func.inc.php');

if (!isset($_SESSION[$OJ_NAME . '_administrator']) && !isset($_SESSION[$OJ_NAME . '_user_adder'])) {
    $view_errors = "<a href=./loginpage.php>$MSG_Login</a>";
    require("theme/error.php");
    exit(0);
}

$show_title = 'Batch Register - ' . $OJ_NAME;
$default_password = '123456';
$ulist = '';
$logs = array();
$inserted = 0;
$skipped = 0;
$errors = 0;

if (isset($_POST['do'])) {
    require_once(OJ_ROOT . '/include/check_post_key.php');
    $ulist = trim((string)$_POST['ulist']);
    $lines = preg_split('/\r\n|\r|\n/', $ulist);
    $ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '127.0.0.1';

    foreach ($lines as $index => $line_raw) {
        $line = trim($line_raw);
        if ($line === '') {
            continue;
        }

        if (strpos($line, ',') !== false) {
            $parts = str_getcsv($line);
            $parts = array_map('trim', $parts);
        } else {
            $parts = preg_split('/\s+/', $line);
        }

        if (count($parts) < 3) {
            $errors++;
            $logs[] = '第 ' . ($index + 1) . ' 行格式错误（应为 user_id,nick,employee_num）';
            continue;
        }

        $user_id = trim($parts[0]);
        $employee_num = trim($parts[count($parts) - 1]);
        $nick_parts = array_slice($parts, 1, count($parts) - 2);
        $nick = trim(implode(' ', $nick_parts));

        if ($user_id === '' || $employee_num === '') {
            $errors++;
            $logs[] = '第 ' . ($index + 1) . ' 行缺少 user_id 或 employee_num';
            continue;
        }

        if ($nick === '') {
            $nick = $user_id;
        }

        if (!is_valid_user_name($user_id)) {
            $errors++;
            $logs[] = $user_id . '：用户名格式非法';
            continue;
        }

        if (mb_strlen($nick) > 20) {
            $errors++;
            $logs[] = $user_id . '：昵称长度超过 20';
            continue;
        }

        $emp_len = mb_strlen($employee_num);
        if ($emp_len == 0 || $emp_len > 30) {
            $errors++;
            $logs[] = $user_id . '：学号不能为空且长度不能超过 30';
            continue;
        }

        if (has_bad_words($user_id) || has_bad_words($nick) || has_bad_words($employee_num)) {
            $errors++;
            $logs[] = $user_id . '：包含敏感词，已跳过';
            continue;
        }

        $sql = "SELECT `user_id` FROM `users` WHERE `user_id`=?";
        $exists = pdo_query($sql, $user_id);
        if (count($exists) > 0) {
            $skipped++;
            $logs[] = $user_id . '：用户已存在，已跳过';
            continue;
        }

        $password = pwGen($default_password);
        $email = '';
        $school = '';
        $group_name = getMappedSpecial($user_id);
        $defunct = 'N';
        $activecode = '';
        $safe_nick = htmlentities($nick, ENT_QUOTES, 'UTF-8');
        $safe_employee_num = htmlentities($employee_num, ENT_QUOTES, 'UTF-8');

        $sql = "INSERT INTO `users`(" .
            "`user_id`,`email`,`ip`,`accesstime`,`password`,`reg_time`,`nick`,`school`,`employee_num`,`group_name`,`defunct`,`activecode`)" .
            "VALUES(?,?,?,NOW(),?,NOW(),?,?,?,?,?,?)";

        try {
            pdo_query($sql, $user_id, $email, $ip, $password, $safe_nick, $school, $safe_employee_num, $group_name, $defunct, $activecode);
            $log_sql = "INSERT INTO `loginlog`(user_id,password,ip,time) VALUES(?,?,?,NOW())";
            pdo_query($log_sql, $user_id, 'batch_register', $ip);
            $inserted++;
            $logs[] = $user_id . '：注册成功';
        } catch (Exception $e) {
            $errors++;
            $logs[] = $user_id . '：注册失败 - ' . $e->getMessage();
        }
    }
}

include("theme/header.php");
?>
<div class="padding">
    <h1>批量注册用户</h1>
    <p>每行一条，格式：<code>user_id,nick,employee_num</code>（也支持空格分隔）。默认密码固定为 <code>123456</code>。</p>

    <form action="/pages/auth/batch_register.php" method="post" class="ui form">
        <div class="field">
            <label>批量输入</label>
            <textarea name="ulist" rows="12" style="width:100%;" placeholder="u1001,张三,20230001\nu1002,李四,20230002"><?php echo htmlentities($ulist, ENT_QUOTES, 'UTF-8'); ?></textarea>
        </div>
        <?php require_once(OJ_ROOT . '/include/set_post_key.php'); ?>
        <button name="do" type="submit" class="ui button">开始批量注册</button>
        <button type="reset" class="ui button">重置</button>
    </form>

    <?php if (isset($_POST['do'])) { ?>
    <div class="ui message" style="margin-top: 1em;">
        <p>完成：成功 <?php echo $inserted; ?>，已存在跳过 <?php echo $skipped; ?>，失败 <?php echo $errors; ?>。</p>
        <div style="max-height: 360px; overflow: auto; background: #f8f8f8; padding: 10px; border-radius: 6px;">
            <?php foreach ($logs as $line) { ?>
                <div><?php echo htmlentities($line, ENT_QUOTES, 'UTF-8'); ?></div>
            <?php } ?>
        </div>
    </div>
    <?php } ?>
</div>
<?php include("theme/footer.php"); ?>
<?php
if (file_exists(OJ_ROOT . '/include/cache_end.php')) {
    require_once(OJ_ROOT . '/include/cache_end.php');
}
?>
