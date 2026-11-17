<?php require_once("admin-header.php");?>
<?php require_once("../include/check_get_key.php");
if (!(isset($_SESSION[$OJ_NAME.'_'.'administrator']))){
	echo "<a href='../loginpage.php'>Please Login First!</a>";
	exit(1);
}
if(isset($_GET['uid'])){
	$user_id=$_GET['uid'];
	$rightstr =$_GET['rightstr'];
	if($_SESSION[$OJ_NAME."_user_id"]==$user_id && $rightstr=="administrator" ){
	        echo "Can't remove administrator for yourself!";
	        exit(0);
	}
	$sql="delete from `privilege` where user_id=? and rightstr=?";
	$rows=pdo_query($sql,$user_id,$rightstr);
	echo htmlentities($user_id, ENT_QUOTES, 'UTF-8') . " " . htmlentities($rightstr, ENT_QUOTES, 'UTF-8') . " deleted!";
}
?>

<script language=javascript>
	window.setTimeout("history.go(-1);",1000);
</script>
