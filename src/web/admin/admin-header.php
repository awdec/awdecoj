<?php 
ini_set("memory_limit", "1024M");  //set this bigger to import big files.
ini_set("max_execution_time", "600");
require_once(__DIR__."/../include/db_info.inc.php");
require_once(__DIR__."/../include/my_func.inc.php");
// 页面可能位于 admin/ 根或 admin/<子目录>/，输出 URL 按当前脚本深度回退到站点根
$admin_script = str_replace('\\', '/', $_SERVER['SCRIPT_NAME']);
$admin_pos = strrpos($admin_script, '/admin/');
$admin_rel = substr($admin_script, $admin_pos + strlen('/admin/'));
$admin_path_fix = str_repeat('../', substr_count($admin_rel, '/') + 1);
if(isset($OJ_LOG_ENABLED) && $OJ_LOG_ENABLED){
	$log_params = $_REQUEST;
	foreach (array('password','passwd','postkey','getkey','csrf') as $secret_key) {
		if (isset($log_params[$secret_key])) $log_params[$secret_key] = '******';
	}
	$params = json_encode($log_params, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
	$logger->info($params);
}
?>
<!DOCTYPE html>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8">
<link rel=stylesheet href='<?php echo $admin_path_fix?>theme/css/bootstrap.min.css' type='text/css'>
<link rel=stylesheet href='<?php echo $admin_path_fix?>static/css/hoj.css' type='text/css'>
<script src="<?php echo $admin_path_fix?>theme/js/jquery.min.js"></script>
<script>
$("document").ready(function (){
  $("form").append("<div id='csrf' />");
  $("#csrf").load("/api/csrf.php");
});

</script>
<?php if (!(isset($_SESSION[$OJ_NAME.'_'.'administrator'])||isset($_SESSION[$OJ_NAME.'_'.'contest_creator'])||isset($_SESSION[$OJ_NAME.'_'.'problem_editor'])||isset($_SESSION[$OJ_NAME.'_'.'password_setter']))){
	echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
	exit(1);
}
if(file_exists(__DIR__."/../theme/css.php")) require_once(__DIR__."/../theme/css.php");
if(file_exists(__DIR__."/../lang/$OJ_LANG.php")) require_once(__DIR__."/../lang/$OJ_LANG.php");
?>
<iframe src="/api/session.php" style="display:none"></iframe>