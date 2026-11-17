<?php $show_title="$MSG_LOGIN - $OJ_NAME"; ?>
<?php include("theme/header.php");?>

<div class="ui error message" id="error" hidden></div>
<div class="ui middle aligned center aligned grid"  style="height: 500px;" >
  <div >
    <div  style="max-width: 450px">
      <h2 class="ui image header">
        <div class="content" style="margin-bottom: 10px; ">
          <?php echo $MSG_LOGIN ?>
        </div>
      </h2>
      <form class="ui large form" id="login" action="/api/login.php" method="post" role="form" class="form-horizontal" onSubmit="return jsMd5();" >
        <div class="ui existing segment">
          <div class="field">
            <div class="ui left icon input">
              <i class="user icon"></i>
              <input name="user_id" placeholder="<?php echo "用户名" ?>" type="text" id="username">
            </div>
          </div>
          <div class="field">
            <div class="ui left icon input">
              <i class="lock icon"></i>
              <input name="password" placeholder="<?php echo $MSG_PASSWORD ?>" autocomplete="off" type="password" id="password">
            </div>
          </div>
          <?php if($OJ_VCODE){?>
            <div class="field">
              <div class="ui left icon input">
                <i class="lock icon"></i>
                <input name="vcode" placeholder="<?php echo $MSG_VCODE ?>" type="text" autocomplete=off >
                <img id="vcode-img" onclick="this.src='/api/vcode.php?'+Math.random()" height="30px">
              </div>
            </div>
          <?php }?>
          <button name="submit" type="submit" class="ui fluid large submit button" ><?php echo $MSG_LOGIN ?></button>
        </div>

        <div class="ui error message"></div>

      </form>

      <div class="ui message">
<?php if ($OJ_REGISTER){ ?>
        <a href="/pages/auth/registerpage.php"><?php echo $MSG_REGISTER ?></a>
        &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
<?php } ?>

        <a href="/pages/auth/lostpassword.php"><?php echo $MSG_LOST_PASSWORD ?></a>
      </div>
    </div>
  </div>
</div>
<script src="<?php echo $OJ_CDN_URL ?: '/'; ?>static/js/md5-min.js"></script>
<script>
  function jsMd5(){
    if($("input[name=password]").val()=="") return false;
    $("input[name=password]").val(hex_md5($("input[name=password]").val()));
    return true;
  }
</script>
<?php if ($OJ_VCODE) { ?>
    <script>
        $(document).ready(function () {
            $("#vcode-img").attr("src", "/api/vcode.php?" + Math.random());
        })
    </script>
<?php } ?>
<iframe id="sk" src="/api/session.php" height=0px width=0px ></iframe>
<?php include("theme/footer.php");?>
