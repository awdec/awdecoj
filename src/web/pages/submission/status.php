<?php
header("Cache-Control: no-cache, must-revalidate"); // HTTP/1.1
header("Expires: Sat, 26 Jul 1997 05:00:00 GMT"); // Date in the past

////////////////////////////Common head
$cache_time = 2;
$OJ_CACHE_SHARE = false;
require_once(__DIR__ . '/../../include/cache_start.php');
require_once(OJ_ROOT . '/include/db_info.inc.php');
require_once(OJ_ROOT . '/include/bbcode.php');
require_once(OJ_ROOT . '/include/memcache.php');
require_once(OJ_ROOT . '/include/setlang.php');
require_once(OJ_ROOT . "/include/my_func.inc.php");
$view_title = "$MSG_STATUS";

if (isset($OJ_LANG)) {
    require_once(OJ_ROOT . "/lang/$OJ_LANG.php");
}

require_once(OJ_ROOT . "/include/const.inc.php");


$str2 = "";
$lock = false;
$lock_time = date("Y-m-d H:i:s", time());

$sql = "WHERE problem_id>0 ";

// 处理竞赛ID参数，构建SQL查询条件
if (isset($_GET['cid'])) {
    $cid = intval($_GET['cid']);
    $sql = $sql . " AND `contest_id`='$cid' and num>=0 ";
    $str2 = $str2 . "&cid=$cid";
    $sql_lock = "SELECT *  FROM `contest` WHERE `contest_id`=?";

    $view_cid = $cid;
    $result = pdo_query($sql_lock, $cid);
    $rows_cnt = count($result);
    $start_time = 0;
    $end_time = 0;

    if ($rows_cnt > 0) {
        $row = $result[0];
        $title = $row['title'];
        $contest_type = $row['contest_type'];
        $start_time = strtotime($row['start_time']);
        $end_time = strtotime($row['end_time']);
        $view_description = bbcode_to_html($row['description']);
        $view_title = $row['title'];
        $view_start_time = $row['start_time'];
        $view_end_time = $row['end_time'];
        $noip = (time() < $end_time) && ((stripos($title, $OJ_NOIP_KEYWORD) !== false) || ($contest_type & 16) > 0);
        if (isset($_SESSION[$OJ_NAME . '_' . "administrator"]) ||
                isset($_SESSION[$OJ_NAME . '_' . "m$cid"]) ||
                isset($_SESSION[$OJ_NAME . '_' . "source_browser"]) ||
                isset($_SESSION[$OJ_NAME . '_' . "contest_creator"])
        ) $noip = false;
        if ($noip) {
            $view_errors = "<h2> $MSG_NOIP_WARNING <a href=\"/pages/contest/contest.php?cid=$cid\">$MSG_RETURN_CONTEST</a></h2>";
            $refererUrl = parse_url($_SERVER['HTTP_REFERER']);
            $top = intval($_GET['top']);
            if ($refererUrl['path'] == "/submitpage.php") {
                $view_errors = "<h2>$MSG_SUBMIT $MSG_SUCCESS! $top </h2><a href=\"/pages/contest/contest.php?cid=$cid\">$MSG_RETURN_CONTEST</a></h2>";
            }
            require("theme/error.php");
            exit(0);
        }
    }

    $lock_time = $end_time - ($end_time - $start_time) * $OJ_RANK_LOCK_PERCENT;
    //$lock_time=date("Y-m-d H:i:s",$lock_time);
    $time_sql = "";
    //echo $lock.'-'.date("Y-m-d H:i:s",$lock);
    if (time() > $lock_time && time() < $end_time) {
        //$lock_time=date("Y-m-d H:i:s",$lock_time);
        //echo $time_sql;
        $lock = true;
    } else {
        $lock = false;
    }

} else {
    // 根据用户权限设置不同的SQL查询条件
    if (isset($_SESSION[$OJ_NAME . '_' . 'administrator'])      // 管理员
            || isset($_SESSION[$OJ_NAME . '_' . 'source_browser'])   //代码审查员
            || (isset($_SESSION[$OJ_NAME . '_' . 'user_id']) && (isset($_GET['user_id']) && $_GET['user_id'] == $_SESSION[$OJ_NAME . '_' . 'user_id']))  // 普通用户查询自己的
    ) {
        if (isset($_SESSION[$OJ_NAME . '_' . 'source_browser'])) {
            $sql = "WHERE problem_id>0  ";                               // 默认只有管理员可以在练习状态看所有人的比赛提交，其他人只能在特意查询时查到自己的比赛提交
        } else if ($_SESSION[$OJ_NAME . '_' . 'user_id'] != "guest") {
            $sql = "WHERE (contest_id=0 or contest_id is null)  ";      // 如果希望所有人能在练习状态直接查看自己的比赛提交，这里改成 where problem_id>0
        }
    } else {
        $sql = "WHERE solution.user_id not in ($OJ_RANK_HIDDEN) and  problem_id>0 and (contest_id=0 or contest_id is null) "; // 如果希望所有人能在练习状态直接查看别人的比赛提交，这里改成 where problem_id>0
    }
}

// 产品决策（2026-11-18）：status 仅考虑最新 10000 条提交，更早数据保留在库中但不在前端展示。
// 窗口内任何过滤都是 ≤1 万行的有界扫描，计数直接 COUNT 即精确且毫秒级，无需缓存/分块/预热。
$view_window_limit = 10000;
$max_id_row = pdo_query("select max(solution_id) as m from solution");
$window_floor = max(0, intval($max_id_row[0]['m']) - $view_window_limit);
$sql .= " AND solution_id>$window_floor ";

$start_first = true;
$order_str = " ORDER BY `solution_id` DESC ";

// 页码分页
$page = isset($_GET['page']) ? max(1, intval($_GET['page'])) : 1;
$page_cnt = 50;

// 检查problem_id参数并添加到SQL查询
$problem_id = "";
if (isset($_GET['problem_id']) && $_GET['problem_id'] != "") {
    if (isset($_GET['cid'])) {
        $problem_id = htmlentities($_GET['problem_id'], ENT_QUOTES, 'UTF-8');
        $num = array_search($problem_id, $PID);
        if ($num !== false) {
            $problem_id = $PID[$num];
            $sql = $sql . "AND `num`='" . $num . "' ";
            $str2 = $str2 . "&problem_id=" . trim($problem_id);
        } else {
            $problem_id = "";
        }
    } else {
        $problem_id = strval(intval($_GET['problem_id']));
        if ($problem_id != '0') {
            $sql = $sql . "AND `problem_id`='" . $problem_id . "' ";
            $str2 = $str2 . "&problem_id=" . trim($problem_id);
        } else
            $problem_id = "";
    }
}

$param = array();

// 检查user_id参数并添加到SQL查询
$user_id = "";
//    echo "[".(($contest_type&8)>0)."]";
if ((isset($OJ_ON_SITE_CONTEST_ID) && $OJ_ON_SITE_CONTEST_ID > 0 && !isset($_SESSION[$OJ_NAME . '_' . 'administrator']))
        || (isset($OJ_PUBLIC_STATUS) && !$OJ_PUBLIC_STATUS)
        || (isset($contest_type) && ($contest_type & 8) > 0)
) {
    if (!isset($_SESSION[$OJ_NAME . '_' . 'user_id']))
        $_GET['user_id'] = 'Guest';
    else if (!isset($_SESSION[$OJ_NAME . '_' . 'source_browser']))
        $_GET['user_id'] = $_SESSION[$OJ_NAME . '_' . 'user_id'];
}


if (isset($_GET['user_id'])) {
    $user_id = trim($_GET['user_id']);
    if ($user_id != "") {
        $sql = $sql . "AND solution.user_id=? ";
        if ($str2 != "")
            $str2 = $str2 . "&";
        $str2 = $str2 . "&user_id=" . htmlentities(urlencode($user_id), ENT_QUOTES);
        array_push($param, $user_id);
    } else {
        $user_id = "";
    }
}

// 检查language参数并添加到SQL查询
if (isset($_GET['language'])) {
    $language = intval($_GET['language']);
    if ($language >= count($language_ext) || $language < 0)
        $language = -1;
    if ($language != -1) {
        $sql = $sql . "AND solution.`language`=?  ";
        $str2 = $str2 . "&language=" . $language;
        array_push($param, $language);
    }
} else {
    $language = -1;
}

// 检查jresult参数并添加到SQL查询
if (isset($_GET['jresult'])) {
    $result = intval($_GET['jresult']);
    if ($result != -1 && !$lock) {
        $sql = $sql . "AND `result`=? ";
        $str2 = $str2 . "&jresult=" . $result;
        array_push($param, $result);
    }
} else {
    $result = -1;
}
$showsim = isset($_GET['showsim']) ? intval($_GET['showsim']) : 0;
$sim_join = (($OJ_SIM & $showsim) > 0);
if ($sim_join) {
    $fields = "solution.*,users.nick,users.group_name,sim.*";
} else {
    $fields = "solution.*,users.nick,users.group_name";
}
$users_where = array();
$users_param = array();
if (isset($_GET['school']) && trim($_GET['school']) != "") {
    $school = trim($_GET['school']);
    $users_where[] = "users.school=?";
    $users_param[] = $school;
    $str2 = $str2 . "&school=" . htmlentities($school, ENT_QUOTES);
}
if (isset($_GET['group_name']) && trim($_GET['group_name']) != "") {
    $group_name = trim($_GET['group_name']);
    $users_where[] = "users.group_name=?";
    $users_param[] = $group_name;
    $str2 = $str2 . "&group_name=" . htmlentities($group_name, ENT_QUOTES);
}

$join = "from solution inner join users on solution.user_id=users.user_id and users.defunct='N'";
if ($sim_join) {
    $join .= " left join `sim` sim on solution.solution_id=sim.s_id";
    $sql .= " and sim.sim>=$showsim";
    $str2 .= "&showsim=$showsim";
}

if (!empty($users_where)) {
    $sql .= " and " . implode(" and ", $users_where);
    $param = array_merge($param, $users_param);
}

$count_sql = "select count(1) $join $sql";
$count_rows = !empty($param) ? pdo_query($count_sql, $param) : pdo_query($count_sql);
$count_value = intval($count_rows[0][0]);

$view_total_page = max(1, intval(ceil($count_value / $page_cnt)));
if ($page > $view_total_page) {
    $page = $view_total_page;
}
$offset = ($page - 1) * $page_cnt;

$sql = "select $fields $join $sql $order_str LIMIT $offset,$page_cnt";
$result = !empty($param) ? pdo_query($sql, $param) : pdo_query($sql);

if (!empty($result))
    $rows_cnt = count($result);
else
    $rows_cnt = 0;

$cnt = 0;
if ($start_first) {
    $row_start = 0;
    $row_add = 1;
} else {
    $row_start = $rows_cnt - 1;
    $row_add = -1;
}

$view_status = array();

$last = 0;
$need_refresh_remote = false;
for ($i = 0; $i < $rows_cnt; $i++) {
    $row = $result[$i];
    //$view_status[$i]=$row;
    if ($i == 0 && $row['result'] < 4)
        $last = $row['solution_id'];

    $flag = (!is_running(intval($row['contest_id'])))
            || isset($_SESSION[$OJ_NAME . '_' . 'source_browser'])
            || isset($_SESSION[$OJ_NAME . '_' . 'administrator'])
            || (isset($_SESSION[$OJ_NAME . '_' . 'user_id']) && !strcmp($row['user_id'], $_SESSION[$OJ_NAME . '_' . 'user_id']));

    $cnt = 1 - $cnt;

    $view_status[$i][0] = $row['solution_id'];

    if ($row['contest_id'] > 0) {
        if (isset($_SESSION[$OJ_NAME . '_' . 'administrator']))
            $view_status[$i][1] = "<a href='/pages/contest/contestrank.php?cid=" . $row['contest_id'] . "&user_id=" . $row['user_id'] . "#" . $row['user_id'] . "' title='" . $row['ip'] . "'>" . $row['user_id'] . "</a>";
        else
            $view_status[$i][1] = "<a href='/pages/contest/contestrank.php?cid=" . $row['contest_id'] . "&user_id=" . $row['user_id'] . "#" . $row['user_id'] . "'>" . $row['user_id'] . "</a>";
    } else {
        if (isset($_SESSION[$OJ_NAME . '_' . 'administrator']))
            $view_status[$i][1] = "<a href='/pages/user/userinfo.php?user=" . $row['user_id'] . "' title='" . $row['nick'] . "[" . $row['ip'] . "]'>" . $row['user_id'] . "</a>";
        else
            $view_status[$i][1] = "<a href='/pages/user/userinfo.php?user=" . $row['user_id'] . "' title='" . $row['nick'] . "'>" . $row['user_id'] . "</a>";
    }
    $view_status[$i]['nick'] = "<span title='" . $row['group_name'] . "@" . myLocation($row['ip']) . "'>" . (
            mb_strlen($row['nick']) > 10 ? mb_substr($row['nick'], 0, 7) . "..." : $row['nick']) . "</span>";

    if ($row['contest_id'] > 0) {
        if (isset($end_time) && time() < $end_time) {
            $view_status[$i][2] = "<div><a href='/pages/problem/problem.php?cid=" . $row['contest_id'] . "&pid=" . $row['num'] . "'>";
            if (isset($cid)) {
                $view_status[$i][2] .= $PID[$row['num']];
            } else {
                $view_status[$i][2] .= $row['problem_id'];
            }
            $view_status[$i][2] .= "</div></a>";
        } else {
            $view_status[$i][2] = "<div class=center>";
            if (isset($cid)) {

                //check the problem will be use remained contest/exam
                $tpid = intval($row['problem_id']);
                $sql = "SELECT `problem_id` FROM `problem` WHERE `problem_id`=? AND `problem_id` IN (
          SELECT `problem_id` FROM `contest_problem` WHERE `contest_id` IN (
            SELECT `contest_id` FROM `contest` WHERE (`defunct`='N' AND now()<`end_time`)
          )
        )";

                $tresult = pdo_query($sql, $tpid);

                if (intval($tresult) != 0)   //if the problem will be use remaind contes/exam
                    $view_status[$i][2] .= $PID[$row['num']]; //hide link
                else
                    $view_status[$i][2] .= "<a href='/pages/problem/problem.php?id=" . $row['problem_id'] . "'>" . $PID[$row['num']] . "</a>";
            } else {
                $view_status[$i][2] .= "<a href='/pages/problem/problem.php?id=" . $row['problem_id'] . "'>" . $row['problem_id'] . "</a>";
            }
            $view_status[$i][2] .= "</div>";
        }
    } else {
        $view_status[$i][2] = "<div class=center><a href='/pages/problem/problem.php?id=" . $row['problem_id'] . "'>" . $row['problem_id'] . "</a></div>";
    }

    switch ($row['result']) {
        case 4:
            $MSG_Tips = $MSG_HELP_AC;
            break;
        case 5:
            $MSG_Tips = $MSG_HELP_PE;
            break;
        case 6:
            $MSG_Tips = $MSG_HELP_WA;
            break;
        case 7:
            $MSG_Tips = $MSG_HELP_TLE;
            break;
        case 8:
            $MSG_Tips = $MSG_HELP_MLE;
            break;
        case 9:
            $MSG_Tips = $MSG_HELP_OLE;
            break;
        case 10:
            $MSG_Tips = $MSG_HELP_RE;
            break;
        case 11:
            $MSG_Tips = $MSG_HELP_CE;
            break;
        default:
            $MSG_Tips = "";
    }
    if ($row['result'] > 15) {
        $need_refresh_remote = true;
    }
    $AC_RATE = floatval($row['pass_rate'] * 100);
    if (isset($OJ_MARK) && $OJ_MARK != "mark") {
        if ($OJ_MARK == "percent" && $row['result'] > 4) {
            $mark = (100 - $AC_RATE) . "%";
        } else {
            $mark = "";
        }
    } else {
        if ($AC_RATE > 99 || $row['result'] == 4)
            $mark = "";
        else
            $mark = " " . $MSG_MARK . $AC_RATE;
    }

    if ((!isset($_SESSION[$OJ_NAME . '_' . 'user_id']) || $row['user_id'] != $_SESSION[$OJ_NAME . '_' . 'user_id']) && !isset($_SESSION[$OJ_NAME . '_' . 'source_browser']))
        $mark = "";

    $mark = "";

    $view_status[$i][3] = "<span class='hidden' style='display:none' result=" . $row['result'] . "></span>";
    // if ($row['first_time'] == 1) $view_status[$i][3] .= "⭐";
    if (intval($row['result']) == 11 && ((isset($_SESSION[$OJ_NAME . '_' . 'user_id']) && $row['user_id'] == $_SESSION[$OJ_NAME . '_' . 'user_id']) || isset($_SESSION[$OJ_NAME . '_' . 'source_browser']))) {
        $view_status[$i][3] .= "<a href=/pages/submission/ceinfo.php?sid=" . $row['solution_id'] . " class='" . $judge_color[$row['result']] . "' title='$MSG_Tips'>" . $MSG_Compile_Error . "</a>";
    } else if ((((intval($row['result']) == 8 || intval($row['result']) == 7 || intval($row['result']) == 5 || intval($row['result']) == 6) && ($OJ_SHOW_DIFF || isset($_SESSION[$OJ_NAME . '_' . 'source_browser']))) || $row['result'] == 10 || $row['result'] == 13) && ((isset($_SESSION[$OJ_NAME . '_' . 'user_id']) && $row['user_id'] == $_SESSION[$OJ_NAME . '_' . 'user_id']) || isset($_SESSION[$OJ_NAME . '_' . 'source_browser']))) {
        $view_status[$i][3] .= "<a href=/pages/submission/reinfo.php?sid=" . $row['solution_id'] . " class='" . $judge_color[$row['result']] . "' title='$MSG_Tips'>" . $judge_result[$row['result']] . $mark . "</a>";
    } else {
        if (!$lock || $lock_time > $row['in_date'] || $row['user_id'] == $_SESSION[$OJ_NAME . '_' . 'user_id']) {
            if ($OJ_SIM && isset($row['sim']) && $row['sim'] > 80 && $row['sim_s_id'] != $row['s_id']) {
                $view_status[$i][3] .= "<a href=/pages/submission/reinfo.php?sid=" . $row['solution_id'] . " class='" . $judge_color[$row['result']] . "' title='$MSG_Tips'>*" . $judge_result[$row['result']];

                if ($row['result'] != 4 && isset($row['pass_rate']) && $row['pass_rate'] != 1)
                    $view_status[$i][3] .= $mark . "</a>";
                else
                    $view_status[$i][3] .= "</a>";

                if (isset($_SESSION[$OJ_NAME . '_' . 'source_browser'])) {
                    $view_status[$i][3] .= "<a href=/pages/submission/comparesource.php?left=" . $row['sim_s_id'] . "&right=" . $row['solution_id'] . " class='ui label teal' target=original>" . $row['sim_s_id'] . "(" . $row['sim'] . "%)</a>";
                } else {
                    $view_status[$i][3] .= "<span class='ui label teal'>" . $row['sim_s_id'] . "</span>";
                }

                if (isset($_GET['showsim']) && isset($row['sim_s_id'])) {
                    $view_status[$i][3] .= "<span sid='" . $row['sim_s_id'] . "' class='original'></span>";
                }
            } else {
                $view_status[$i][3] .= "<a href=/pages/submission/reinfo.php?sid=" . $row['solution_id'] . " class='" . $judge_color[$row['result']] . "' title='$MSG_Tips'>" . $judge_result[$row['result']] . $mark . "</a>";
            }
        } else {
            $view_status[$i][3] = "----";
        }
    }

    if (isset($_SESSION[$OJ_NAME . '_' . 'http_judge'])) {
        $view_status[$i][3] .= "<form class='http_judge_form form-inline'> <input type=hidden name=sid value='" . $row['solution_id'] . "'>";
        $view_status[$i][3] .= "</form>";
    }

    if ($flag) {
        if ($row['result'] >= 4) {
            $view_status[$i][4] = "<div id=center>" . $row['memory'] . " KiB</div>";
            $view_status[$i][5] = "<div id=center>" . $row['time'] . " ms</div>";
            //echo "=========".$row['memory']."========";
        } else {
            $view_status[$i][4] = "---";
            $view_status[$i][5] = "---";
        }

        //echo $row['result'];
        if (!(isset($_SESSION[$OJ_NAME . '_' . 'user_id']) && strtolower($row['user_id']) == strtolower($_SESSION[$OJ_NAME . '_' . 'user_id'])
                || isset($_SESSION[$OJ_NAME . '_' . 'source_browser']))) {
            $view_status[$i][6] = $language_name[$row['language']];
        } else {
            if ((isset($end_time) && time() < $end_time)
                    || (isset($_SESSION[$OJ_NAME . '_' . 'user_id']) && strtolower($row['user_id']) == strtolower($_SESSION[$OJ_NAME . '_' . 'user_id']))
                    || isset($_SESSION[$OJ_NAME . '_' . 'source_browser'])
            )
                $view_status[$i][6] = "<a target=_self href=/pages/submission/showsource.php?id=" . $row['solution_id'] . ">" . $language_name[$row['language']] . "</a>";
            else
                $view_status[$i][6] = $language_name[$row['language']];

            if ((!(isset($OJ_OLD_FASHINED) && $OJ_OLD_FASHINED)) && $OJ_AUTO_SHOW_OFF) {
                $edit_link = "/pages/problem/problem.php";
            } else {
                $edit_link = "/pages/submission/submitpage.php";
            }
            if ($row["problem_id"] > 0) {
                if ($row['contest_id'] > 0) {
                    if (isset($end_time) && time() < $end_time || isset($_SESSION[$OJ_NAME . '_' . 'source_browser']))
                        $view_status[$i][6] .= "/<a target=_self href=\"$edit_link?cid=" . $row['contest_id'] . "&pid=" . $row['num'] . "&sid=" . $row['solution_id'] . "\">Edit</a>";
                    else
                        $view_status[$i][6] .= "";
                } else {
                    $view_status[$i][6] .= "/<a target=_self href=\"$edit_link?id=" . $row['problem_id'] . "&sid=" . $row['solution_id'] . "\">Edit</a>";
                }
            }
        }

        $view_status[$i][7] = $row['code_length'] . " bytes";

    } else {
        $view_status[$i][4] = "----";
        $view_status[$i][5] = "----";
        $view_status[$i][6] = "----";
        $view_status[$i][7] = "----";
    }

    if (isset($_SESSION[$OJ_NAME . '_' . 'administrator'])) {
        $view_status[$i][8] = $row['in_date'];

        // echo '<pre>';
        // print_r($row['in_date']);
        // echo '</pre>';

        $view_status[$i][9] = $row['judger'];
    } else
        $view_status[$i][8] = $row['in_date'];
}

/////////////////////////Template
if (isset($_GET['cid']))
    require("theme/contest/conteststatus.php");
else
    require("theme/submission/status.php");

/////////////////////////Common foot
if (file_exists(OJ_ROOT . '/include/cache_end.php'))
    require_once(OJ_ROOT . '/include/cache_end.php');

