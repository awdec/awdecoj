<?php
  require_once("../../include/db_info.inc.php");
  require_once("../../lang/$OJ_LANG.php");
  require_once("../../include/const.inc.php");
  require_once("../admin-header.php");
  header("Cache-control:private");

  $cid = intval($_POST['cid'] ?? $_GET['cid'] ?? 0);
  $is_owner = $cid > 0 && isset($_SESSION[$OJ_NAME.'_'."m$cid"]);
  if(!(isset($_SESSION[$OJ_NAME.'_'.'administrator'])||isset($_SESSION[$OJ_NAME.'_'.'contest_creator'])||$is_owner)){
    echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
    exit(1);
  }
  echo "<center><h3>".$MSG_CONTEST."-Edit(".$cid.")</h3></center>";
?>

<body leftmargin="30" >
<?php
if(isset($_POST['startdate'])){
  require_once("../../include/check_post_key.php");

  $starttime = $_POST['startdate']." ".intval($_POST['shour']).":".intval($_POST['sminute']).":00";
  $endtime = $_POST['enddate']." ".intval($_POST['ehour']).":".intval($_POST['eminute']).":00";

  $title = $_POST['title'];
  $private = $_POST['private'];
  $password = $_POST['password'];
  $description = $_POST['description'];

  $lang = $_POST['lang'] ?? [];
  $langmask = 0;
  foreach($lang as $t){
    $langmask += 1<<$t;
  }
  $langmask = ((1<<count($language_ext))-1)&(~$langmask);

  $subnet = $_POST['subnet'];
  $contest_types = $_POST['contest_type'] ?? [];
  $contest_type = 0;
  foreach($contest_types as $t){
    $contest_type |= 1<<$t;
  }

  $description = str_replace("<p>", "", $description);
  $description = str_replace("</p>", "<br />", $description);
  $description = str_replace(",", "&#44; ", $description);

  $sql = "UPDATE `contest` SET `title`=?,`description`=?,`start_time`=?,`end_time`=?,`private`=?,`langmask`=?,`password`=?,subnet=?,contest_type=? WHERE `contest_id`=?";
  pdo_query($sql,$title,$description,$starttime,$endtime,$private,$langmask,$password,$subnet,$contest_type,$cid);

  $sql = "DELETE FROM `contest_problem` WHERE `contest_id`=?";
  pdo_query($sql,$cid);
  $plist = trim($_POST['cproblem']);
  $pieces = array_unique(explode(",", $plist));

  if(count($pieces)>0 && strlen($pieces[0])>0){
    $sql_1 = "INSERT INTO `contest_problem`(`contest_id`,`problem_id`,`num`) VALUES (?,?,?)";
    $plist = "";
    pdo_query("UPDATE solution SET num=-1 WHERE contest_id=?",$cid);
    $num = 0;
    for($i=0; $i<count($pieces); $i++){
      $pid = intval($pieces[$i]);
      $has = pdo_query("SELECT problem_id FROM problem WHERE problem_id=?",$pid);
      if(count($has) > 0) {
        if($plist) $plist.=",";
        $plist.=$pid;
        pdo_query($sql_1,$cid,$pid,$num);
        pdo_query("UPDATE `contest_problem` SET `c_accepted`=(SELECT count(1) FROM `solution` WHERE `problem_id`=? AND contest_id=? AND `result`=4) WHERE `problem_id`=? AND contest_id=?",$pid,$cid,$pid,$cid);
        pdo_query("UPDATE `contest_problem` SET `c_submit`=(SELECT count(1) FROM `solution` WHERE `problem_id`=? AND contest_id=?) WHERE `problem_id`=? AND contest_id=?",$pid,$cid,$pid,$cid);
        pdo_query("UPDATE solution SET num=? WHERE contest_id=? AND problem_id=?",$num,$cid,$pid);
        $num++;
      }else{
        print("Problem not exists:".$pieces[$i]."<br>\n");
      }
    }

    $sql = "UPDATE `problem` SET defunct='N' WHERE `problem_id` IN ($plist)";
    pdo_query($sql);
  }

  $sql = "DELETE FROM `privilege` WHERE `rightstr`=?";
  pdo_query($sql,"c$cid");
  $pieces = array_unique(explode("\n", trim($_POST['ulist'])));
  if(count($pieces)>0 && strlen($pieces[0])>0){
    $sql_1 = "INSERT INTO `privilege`(`user_id`,`rightstr`) VALUES (?,?)";
    for($i=0; $i<count($pieces); $i++){
      pdo_query($sql_1,trim($pieces[$i]),"c$cid");
    }
  }

  echo "<script>window.location.href=\"contest_list.php\";</script>";
  exit();
}else{
  $sql = "SELECT * FROM `contest` WHERE `contest_id`=?";
  $result = pdo_query($sql,$cid);

  if(count($result)!=1){
    echo "No such Contest!";
    exit(0);
  }

  $row = $result[0];
  $starttime = $row['start_time'];
  $endtime = $row['end_time'];
  $private = $row['private'];
  $password = $row['password'];
  $langmask = $row['langmask'];
  $subnet = $row['subnet'];
  $contest_type = $row['contest_type'];
  $description = $row['description'];
  $title = htmlentities($row['title'],ENT_QUOTES,"UTF-8");

  $plist = "";
  $result = pdo_query("SELECT `problem_id` FROM `contest_problem` WHERE `contest_id`=? ORDER BY `num`",$cid);
  foreach($result as $row){
    if($plist) $plist .= ",";
    $plist .= intval($row['problem_id']);
  }

  $ulist = "";
  $result = pdo_query("SELECT `user_id` FROM `privilege` WHERE `rightstr`=? ORDER BY user_id","c$cid");
  foreach($result as $row){
    if($ulist) $ulist .= "\n";
    $ulist .= $row['user_id'];
  }
}

  include_once("../kindeditor.php");
?>

<div class="padding">
  <form method=POST>
    <input type=hidden name='cid' value=<?php echo $cid?>>
    <p align=left>
      <?php echo "<h3>".$MSG_CONTEST."-".$MSG_TITLE."</h3>"?>
      <input class="input input-xxlarge" style="width:100%;" type=text name=title value="<?php echo $title?>"><br><br>
    </p>
    <p align=left>
      <?php echo $MSG_CONTEST.$MSG_Start?>:
      <input class=input-large type=date name='startdate' value='<?php echo substr($starttime,0,10)?>' size=4 >
      Hour: <input class=input-mini type=text name=shour size=2 value='<?php echo substr($starttime,11,2)?>'>&nbsp;
      Minute: <input class=input-mini type=text name=sminute value='<?php echo substr($starttime,14,2)?>' size=2 >
    </p>
    <p align=left>
      <?php echo $MSG_CONTEST.$MSG_End?>:
      <input class=input-large type=date name='enddate' value='<?php echo substr($endtime,0,10)?>' size=4 >
      Hour: <input class=input-mini type=text name=ehour size=2 value='<?php echo substr($endtime,11,2)?>'>&nbsp;
      Minute: <input class=input-mini type=text name=eminute value='<?php echo substr($endtime,14,2)?>' size=2 >
    </p>
    <br>
    <p align=left>
      <?php echo $MSG_CONTEST."-".$MSG_PROBLEM_ID?>
      <?php echo "( Add problemIDs with coma , )"?><br>
      <input id="plist" onchange="showTitles()" class=input-xxlarge type=text style="width:100%" name=cproblem value='<?php echo $plist?>'>
      <div id="ptitles"></div>
    </p>
    <br><?php echo $MSG_SUBNET ?>
      <input class=input-xxlarge type=text style="width:100%" name=subnet value='<?php echo htmlentities($subnet,ENT_QUOTES,"UTF-8")?>' placeholder='0.0.0.0/0'>
    <br>
    <p align=left>
      <?php echo "<h4>".$MSG_CONTEST."-".$MSG_Description."</h4>"?>
      <textarea class=kindeditor rows=13 name=description cols=80><?php echo $description?></textarea>
      <br>
      <table width="100%">
        <tr>
          <td rowspan=2>
            <p aligh=left>
              <?php echo $MSG_CONTEST."-".$MSG_LANG?>
              <?php echo "( Add PLs with Ctrl+click )"?><br>
              <?php echo $MSG_PLS_ADD?><br>
              <select name="lang[]" multiple="multiple" style="height:220px">
              <?php
              $lang_count = count($language_ext);
              $lang = (~((int)$langmask))&((1<<$lang_count)-1);

              for($i=0; $i<$lang_count; $i++){
                if( (1<<$i) & $OJ_LANGMASK ) continue;
                echo "<option value=$i ".( $lang&(1<<$i)?"selected":"").">".$language_name[$i]."</option>";
              }
              ?>
              </select>
            </p>
          </td>
          <td rowspan=2>
            <p aligh=left>
              <?php echo $MSG_FORBIDDEN?><br>
              <?php
              $locks_count = count($contest_locks);
              for($i=0; $i<$locks_count; $i++){
                echo "<input type=checkbox name='contest_type[]' value=$i ".( $contest_type&(1<<$i)?"checked":"").">".$contest_locks[$i]."<br>";
              }
              ?>
            </p>
          </td>
          <td height="10px">
            <p align=left>
              <?php echo $MSG_CONTEST."-".$MSG_Public?>:
              <select name=private style="width:150px;">
                <option value=0 <?php echo $private=='0'?'selected=selected':''?>><?php echo $MSG_Public?></option>
                <option value=1 <?php echo $private=='1'?'selected=selected':''?>><?php echo $MSG_Private?></option>
              </select>
              <?php echo $MSG_CONTEST."-".$MSG_PASSWORD?>:
              <input type=text name=password style="width:150px;" value='<?php echo htmlentities($password,ENT_QUOTES,"UTF-8")?>'>
            </p>
          </td>
        </tr>
        <tr>
          <td height="*">
            <p align=left>
              <?php echo $MSG_CONTEST."-".$MSG_USER?>
              <?php echo "( Add private contest's userIDs with newline &#92;n )"?>
              <br>
              <textarea id="ulist" name='ulist' rows='10' style='width:100%;' placeholder='user1<?php echo "\n"?>user2<?php echo "\n"?>user3<?php echo "\n"?>
              <?php echo $MSG_PRIVATE_USERS_ADD?><?php echo "\n"?>'><?php echo $ulist?></textarea>
            </p>
          </td>
        </tr>
      </table>

      <div align=center>
        <?php require_once("../../include/set_post_key.php");?>
        <input type=submit value='<?php echo $MSG_SAVE?>' name=submit>
      </div>
    </p>
  </form>
</div>

<script>
	function showTitles(){
		let ts=$("#ptitles");
		let pids=$("#plist").val().split(",").map(function(s){return s.trim();}).filter(function(s){return s!=="";});
		let html="";
		pids.forEach(function(v,i,a){
			let title=$.ajax({url:"../ajax.php",method:"post",data:{"pid":v,"m":"problem_get_title","postkey":$("input[name=postkey]").val()},async:false}).responseText;
			html+=(v)+":<a href='/pages/problem/problem.php?id="+v+"' target='_blank'>"+title+"</a><br>\n";
		});
		ts.html(html);
	}
	$(document).ready(function(){
		if($("#plist").val()) showTitles();
	});
</script>
</body>
</html>
