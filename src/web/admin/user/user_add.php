<?php require_once '../admin-header.php';

if (
    !(
        isset($_SESSION[$OJ_NAME . '_' . 'administrator']) ||
        isset($_SESSION[$OJ_NAME . '_' . 'user_adder'])
    )
) {
    echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
    exit(1);
}

if (isset($OJ_LANG)) {
    require_once "../../lang/$OJ_LANG.php";
}
?>

<title>Add User</title>
<hr>
<center><h3><?php echo $MSG_USER . '-' . $MSG_ADD; ?></h3></center>

<div class='container'>

<?php if (isset($_POST['do'])) {
    require_once '../../include/check_post_key.php';
    require_once '../../include/my_func.inc.php';

    $raw_list = trim((string)$_POST['ulist']);
    $pieces = preg_split("/\r\n|\r|\n/", $raw_list);
    $ulist = '';
    $has_error = false;

    if (count($pieces) > 0 && strlen($pieces[0]) > 0) {
        for ($i = 0; $i < count($pieces); $i++) {
            $line = trim($pieces[$i]);
            if ($line === '') {
                continue;
            }

            $fields = preg_split('/\s+/', $line);
            if (count($fields) != 4) {
                $first_field = isset($fields[0]) ? htmlentities($fields[0], ENT_QUOTES, 'UTF-8') : '(empty)';
                echo '&nbsp;&nbsp;&nbsp;&nbsp;' . $first_field . ' ... Error : Line format error! Need user_id nick employee_num password<br>';
                $ulist .= $line . "\n";
                $has_error = true;
                continue;
            }

            $user_id = trim($fields[0]);
            $nick = trim($fields[1]);
            $employee_num = trim($fields[2]);
            $plain_password = trim($fields[3]);

            if ($user_id === '' || $nick === '' || $employee_num === '' || $plain_password === '') {
                echo '&nbsp;&nbsp;&nbsp;&nbsp;' . htmlentities($user_id, ENT_QUOTES, 'UTF-8') . ' ... Error : Empty field found!<br>';
                $ulist .= $line . "\n";
                $has_error = true;
                continue;
            }

            $sql = 'SELECT `user_id` FROM `users` WHERE `users`.`user_id` = ?';
            $result = pdo_query($sql, $user_id);
            $rows_cnt = count($result);

            if ($rows_cnt == 1) {
                echo '&nbsp;&nbsp;&nbsp;&nbsp;' .
                    htmlentities($user_id, ENT_QUOTES, 'UTF-8') .
                    ' ... Error : User already exist!<br>';
                $ulist .= $line . "\n";
                $has_error = true;
            } else {
                $passwd = pwGen($plain_password);
                if (!isset($OJ_EXPIRY_DAYS)) {
                    $OJ_EXPIRY_DAYS = 365;
                }
                $sql = "INSERT INTO `users` (`user_id`, `password`, `reg_time`,`expiry_date`, `nick`, `employee_num`) VALUES (?, ?, NOW(),date_add(curdate(),interval $OJ_EXPIRY_DAYS day), ?, ?);";
                pdo_query($sql, $user_id, $passwd, $nick, $employee_num);
                echo htmlentities($user_id, ENT_QUOTES, 'UTF-8') . ' is added!<br>';

                $ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '127.0.0.1';
                $sql = 'INSERT INTO `loginlog`(user_id,password,ip,time) VALUES(?,?,?,NOW())';
                pdo_query($sql, $user_id, 'user added', $ip);
            }
        }

        if ($has_error) {
            echo '<br>Remained lines have error!<hr>';
        }
    }
} ?>

<form action=user_add.php method=post class="form-horizontal">
  <div>
    <label class="col-sm"><?php echo $MSG_USER_ID; ?> Nick Employee Number <?php echo $MSG_PASSWORD; ?></label>
  </div>
  <div>
    <?php echo '( Add new user with user_id nick employee_num password in each line )'; ?>
    <br>
    <table width="100%">
      <tr>
        <td height="*">
          <p align=left>
            <textarea name='ulist' rows='10' style='width:100%;' placeholder='userid1 nick1 employee_num1 password1<?php echo "\n"; ?>userid2 nick2 employee_num2 password2<?php echo "\n"; ?>userid3 nick3 employee_num3 password3<?php echo "\n"; ?>
            <?php
            echo $MSG_PRIVATE_USERS_ADD;
            echo "\n";
            ?>'><?php if (isset($ulist)) {
    echo htmlentities($ulist, ENT_QUOTES, 'UTF-8');
} ?></textarea>
          </p>
        </td>
      </tr>
    </table>
  </div>

  <div class="form-group">
    <?php require_once '../../include/set_post_key.php'; ?>
    <div class="col-sm-offset-4 col-sm-2">
      <button name="do" type="submit" value="do" class="btn btn-default btn-block" ><?php echo $MSG_SAVE; ?></button>
    </div>
    <div class="col-sm-2">
      <button name="submit" type="reset" class="btn btn-default btn-block"><?php echo $MSG_RESET; ?></button>
    </div>
  </div>

</form>

</div>
