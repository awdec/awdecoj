<?php
header("Expires: Mon, 26 Jul 1997 05:00:00 GMT");
header("Cache-Control: no-cache");
header("Pragma: no-cache");
	require_once(__DIR__ . "/db_info.inc.php");
	if(isset($OJ_LANG)){
		require_once("../lang/$OJ_LANG.php");
	}else{
		require_once(__DIR__ . "/../lang/en.php");
	}	$profile="";
		if (isset($_SESSION[$OJ_NAME.'_'.'user_id'])){
				$sid=$_SESSION[$OJ_NAME.'_'.'user_id'];
				$profile.= "<i class=icon-user></i><a href=/pages/auth/modifypage.php>$MSG_USERINFO</a>&nbsp;<a href='/pages/user/userinfo.php?user=$sid'><span id=red>$sid</span></a>";        $profile.="&nbsp;<a href='/pages/submission/status.php?user_id=$sid'><span id=red>Recent</span></a>";
                                
				$profile.= "&nbsp;<a href='/api/logout.php' target='_top' >$MSG_LOGOUT</a>&nbsp;";
			}else{
				$profile.= "<a href=/pages/auth/loginpage.php>$MSG_LOGIN</a>&nbsp;";
				if($OJ_LOGIN_MOD=="hustoj"){
					$profile.= "<a href=/pages/auth/registerpage.php>$MSG_REGISTER</a>&nbsp;";
				}
			}
			if (isset($_SESSION[$OJ_NAME.'_'.'administrator'])||isset($_SESSION[$OJ_NAME.'_'.'contest_creator'])||isset($_SESSION[$OJ_NAME.'_'.'problem_editor'])){
           $profile.= "<a href=/admin/>$MSG_ADMIN</a>&nbsp;";
			
			}
		?>
document.write("<?php echo ( $profile);?>");
