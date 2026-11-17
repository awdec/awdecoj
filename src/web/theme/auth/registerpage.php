<?php $show_title="$MSG_REG_INFO - $OJ_NAME"; ?>
<?php include("theme/header.php");?>
<div class="padding">
  <h1><?php echo $MSG_REG_INFO?></h1>
  <div class="ui error message" id="error" data-am-alert hidden>
    <p id="error_info"></p>
  </div>
          <form action="/api/register.php" method="post" role="form" class="ui form">
                <div class="field">
                    <label for="username"><?php echo "用户名"?></label>
                    <input name="user_id" placeholder="" type="text">
                </div>
                <div class="field">
                    <label for="username"><?php echo "姓名"?></label>
                    <input name="nick" placeholder="" type="text">
                </div>
                
                <div class="field">
                    <label for="employee_num">学号</label>
                    <input name="employee_num" placeholder="请输入学号" type="text" value="">
                </div>

                <div class="two fields">
                    <div class="field">
                    <label class="ui header"><?php echo $MSG_PASSWORD?></label>
                      <input name="password" placeholder="" type="password">
                    </div>
                    <div class="field">
                      <label class="ui header"><?php echo $MSG_REPEAT_PASSWORD?></label>
                      <input name="rptpassword" placeholder="" type="password">
                    </div>
                </div>
                
                <div class="field">
                    <label for="email"><?php echo $MSG_EMAIL?></label>
                    <input name="email" placeholder="用QQ邮箱可得QQ头像（选填）" type="text">
                </div>
                <?php if($OJ_VCODE){?>
                  <div class="field">
                    <label for="email"><?php echo $MSG_VCODE?>*</label>
                    <input name="vcode" placeholder="" type="text" autocomplete=off >
                    <img alt="click to change" src="/api/vcode.php" onclick="this.src='/api/vcode.php?'+Math.random()" height="30px">
                  </div>
                <?php }?>
                <button name="submit" type="submit" class="ui button"><?php echo $MSG_REGISTER; ?></button>
                <button name="submit" type="reset" class="ui button"><?php echo $MSG_RESET; ?></button>
            </form>
</div>
<?php include("theme/footer.php");?>
