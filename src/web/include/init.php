<?php
if (!defined('OJ_ROOT')) {
    define('OJ_ROOT', dirname(__DIR__));
}
set_include_path(OJ_ROOT . PATH_SEPARATOR . get_include_path());
// 启用 XSS 保护，仅对同源资源启用
header("X-XSS-Protection: 1; mode=block; sameorigin");
header("X-Download-Options: noopen");
header("Referrer-Policy: same-origin");
//header("X-Permitted-Cross-Domain-Policies: none");
$domain=basename($_SERVER["HTTP_HOST"]??"");
session_set_cookie_params([
          'lifetime' => 0,
            'path' => '/',
//              'domain' => $domain ,
//                'secure' => true,      // 仅HTTPS
                  'httponly' => true,    // 防止JavaScript访问
                    'samesite' => 'Strict'
]);
@session_start();
require_once(dirname(__FILE__)."/pdo.php");
require_once(dirname(__FILE__)."/memcache.php");

//自动切换夜间模式
//if(date('H')<5||date('H')>21||isset($_GET['dark'])) $OJ_CSS="dark.css";

//自动识别语言
if (isset($_SESSION[$OJ_NAME . '_' . 'OJ_LANG']) && in_array($_SESSION[$OJ_NAME . '_' . 'OJ_LANG'], array("cn", "en"))) {
	$OJ_LANG=$_SESSION[$OJ_NAME . '_' . 'OJ_LANG'];
} else if (isset($_COOKIE['lang']) && in_array($_COOKIE['lang'], array("cn", "en"))) {
	$OJ_LANG=$_COOKIE['lang'];
} else if (isset($_GET['lang']) && in_array($_GET['lang'], array("cn", "en"))) {
	$OJ_LANG=$_GET['lang'];
} else if (isset($_SERVER['HTTP_ACCEPT_LANGUAGE']) &&   $OJ_LANG != "cn") {
    $userLanguages = explode(',', $_SERVER['HTTP_ACCEPT_LANGUAGE']);
    foreach ($userLanguages as $userLang) {
        $langParts = explode(';', $userLang);
        $lang = strtolower(substr($langParts[0], 0, 2));
	if (in_array($lang, array("zh", "en"))) {
            $OJ_LANG = $lang;
	    if($lang=="zh") $OJ_LANG="cn";
            break;
        }
    }
}
require(dirname(__FILE__)."/../lang/$OJ_LANG.php");



if($OJ_SaaS_ENABLE){
	$DOMAIN="my.hustoj.com";   //   如启用，需要替换为SaaS服务的主域名。
	$OJ_SaaS_CONF=realpath(dirname(__FILE__)."/..")."/SaaS/".basename($_SERVER["HTTP_HOST"]).".php";
	if(file_exists($OJ_SaaS_CONF)){
		require_once($OJ_SaaS_CONF);
	}else{
	//	echo $OJ_SaaS_CONF;
	}
	if($domain==$DOMAIN)  $MSG_REG_INFO.="/初始化MyOJ";
}else{
	$DOMAIN=$domain;
}

$UA="";
if(isset($_SERVER["HTTP_USER_AGENT"])){
    $UA=$_SERVER["HTTP_USER_AGENT"];
}

// 只信任 Web 服务器写入的 REMOTE_ADDR；X-Forwarded-For/X-Real-IP/Client-IP
// 是客户端可控请求头，直接采信会允许伪造 IP 绕过比赛子网限制等检查
$ip = isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '';
// 验证IP格式
$ip = filter_var($ip, FILTER_VALIDATE_IP) ? $ip : '0.0.0.0';

if(isset($OJ_LIP_URL) && isset($_COOKIE['lip']) ){
	 $ip=long2ip(intval($_COOKIE['lip']));
}
if(isset($_SESSION[$OJ_NAME.'_user_id'])&&isset($OJ_LIMIT_TO_1_IP)&& $OJ_LIMIT_TO_1_IP){
        $sql="select ip from loginlog where user_id=? order by time desc";
        $rows=pdo_query($sql,$_SESSION[$OJ_NAME.'_user_id'] );
        $lastip=$rows[0][0];
        if($ip!=$lastip){
                unset($_SESSION[$OJ_NAME.'_'.'user_id']);
                setcookie($OJ_NAME."_user","");
                setcookie($OJ_NAME."_check","");
                session_destroy();
                $view_errors="Logged in another ip address:$lastip, auto logout!";
                require("theme/error.php");
                exit(0);
        }

}



$OJ_LOG_FILE="/var/log/hustoj/{$OJ_NAME}.log";
require_once(dirname(__FILE__) . "/logger.php");

$logger=new Logger(isset($_SESSION[$OJ_NAME . '_' . 'user_id'])?$_SESSION[$OJ_NAME . '_' . 'user_id']:"guest", 
					$OJ_LOG_FILE, 
					$OJ_LOG_DATETIME_FORMAT, 
					$OJ_LOG_ENABLED, 
					$OJ_LOG_PID_ENABLED,
					$OJ_LOG_USER_ENABLED,
					$OJ_LOG_URL_ENABLED,
					$OJ_LOG_URL_HOST_ENABLED,
					$OJ_LOG_URL_PARAM_ENABLED,
					$OJ_LOG_TRACE_ENABLED);
$logger->info();
// these lines can help you make a SaaS platform of HUSTOJ with the help of JudgeHub
// 傻瓜级保姆配置系统
switch($OJ_FRIENDLY_LEVEL) {
	case 9:
	   $OJ_GUEST=true;
	case 8:
	case 7:
	   $OJ_FREE_PRACTICE=true;
	case 6:
	   $OJ_LONG_LOGIN=true; 
	case 5:
	   $OJ_TEST_RUN=true; 
	case 4:
	case 3:
	   $OJ_SHOW_DIFF=true; 
	   $OJ_VCODE=false;
	case 2:
	   $OJ_LANG="cn";
	case 1:
	   date_default_timezone_set("Asia/Shanghai");
	   pdo_query("SET time_zone ='+8:00'");
	case 0:
	   break;
	case -1:
	   $OJ_NEED_LOGIN=true;
	   $OJ_REGISTER=false;
	   
}
if(!isset($OJ_SUBMIT_COOLDOWN_TIME)) $OJ_SUBMIT_COOLDOWN_TIME=3;
// if using EXAM or ON site auto turn off free practice
if(isset($OJ_ON_SITE_CONTEST_ID) || isset($OJ_EXAM_CONTEST_ID)) $OJ_FREE_PRACTICE=false;

// $OJ_BG="/image/bg".date('H').".jpg";  //每个整点更换壁纸，需要准备bg[0~23].jpg在image目录
// if (time() < strtotime('2025-3-31')) $OJ_BG="http://cdn.hustoj.com/upload/bg/nz0".(date('i')%9+1).".png";  //哪吒2上映期间，每分钟更换一张哪吒壁纸
// if OJ_BG==bing ,using bing.com for daily change background
if(isset($OJ_BG)&&$OJ_BG=="bing"){
    $logfile="/dev/shm/bing.log";
    $history=@file_get_contents($logfile);
    if($history!=""){
        $history=json_decode($history);
    }else{
        $history=array();
    }
   $bg_file=dirname(dirname(__FILE__))."/image/bg.url";
   if(!file_exists($bg_file)) touch($bg_file);
   if(time()-fileatime($bg_file)>3600*24){
           require_once(dirname(__FILE__)."/curl.php");
           $data=curl_get("https://cn.bing.com/");
           $OJ_BG=getPartByMark($data,"<link rel=\"preload\" href=\"","\" as=\"image\" id=\"preloadBg\"");
           if(strpos($OJ_BG,"http")!=0)$OJ_BG="https://cn.bing.com/".$OJ_BG;
           //echo $OJ_BG;
           if($OJ_BG){
                   file_put_contents($bg_file,$OJ_BG);
                    if(!in_array($OJ_BG,$history)){
                        array_push($history,$OJ_BG);
                        if(count($history)>30) array_shift($history);
                        file_put_contents($logfile,json_encode($history));
                    }
           }
           else touch($bg_file);
   }else{
           $OJ_BG=file_get_contents($bg_file);
           if(!empty($history)){
                $OJ_BG=$history[rand(0,count($history)-1)];

           }
   }

}
if (!empty($OJ_CDN_URL)) {
        header('Access-Control-Allow-Origin:'.$OJ_CDN_URL);
}
