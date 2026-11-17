<?php $show_title = "$MSG_USERINFO - $OJ_NAME"; ?>
<?php include "theme/header.php"; ?>
<style>
#avatar_container:before {
    content: "";
    display: block;
    height:80%;
    width:80%;
}
</style>

<div class="padding">
<div class="ui grid">
        <div class="five wide column">
            <div class="ui card" style="width: 100%; " id="user_card">
                <div class="blurring dimmable image" id="avatar_container">
                    <img src="/image/avatar.svg" alt="avatar">
                </div>
                <?php if (!empty($view_achievements)) {
                    $achievement_medals = array(1 => '🥇', 2 => '🥈', 3 => '🥉');
                    $achievement_places = array(1 => '第一名', 2 => '第二名', 3 => '第三名'); ?>
                <div class="content">
                    <div class="ui mini horizontal divider">成就</div>
                    <div class="ui mini labels" style="max-height:200px;overflow-y:auto;">
                        <?php foreach ($view_achievements as $achievement) {
                            $medal = $achievement_medals[intval($achievement['place'])];
                            if ($achievement['kind'] == 1) {
                                $cid = intval($achievement['ref_id']);
                                echo "<a class='ui label' target='_blank' href='/pages/contest/contestrank.php?cid=$cid' title='" .
                                    htmlentities($achievement['title'], ENT_QUOTES, 'UTF-8') .
                                    "'>" . $medal . $cid . ' ' . $achievement_places[intval($achievement['place'])] . '</a>';
                            } else {
                                $year_month = strval(intval($achievement['ref_id']));
                                echo "<span class='ui label'>" . substr($year_month, 0, 4) . '年' .
                                    intval(substr($year_month, 4, 2)) . '月之星 ' . $medal . '</span>';
                            }
                        } ?>
                    </div>
                </div>
                <?php } ?>
                <div class="content">
                    <div class="header"><?php echo $nick; ?></div>
                </div>
                <div class="content">
                    <a><i class="check icon"></i>通过 <?php echo $AC; ?> 题</a>
                    <a style="float: right; ">排名 <?php echo $Rank; ?></a>
                    
                     <?php if ($email != '') { ?>
                            <div style="margin-top:10px;margin-bottom:10px">
                                <a href="mailto:<?php echo 'Hello'; ?>?body=CSPOJ">
                                    <i class="icon large envelope"></i>
                                    <span style="display:inline-block; vertical-align:middle"><?php echo $email; ?></span>
                                </a>
                            </div>
                        <?php } ?>
                    
                </div>
            </div>

        </div>
         <div class="eleven wide column">
                <div class="ui grid" style="padding-left: 20px;">
                    <div class="sixteen wide column">
                        <div >
			<h4 class="ui top attached block header"><?php echo $MSG_SUBMIT . $MSG_STATISTICS; ?></h4>
                            <div class="ui bottom attached segment">
                                <div id="sub_date_chart" style="width:100%;height:210px"></div>
				<a href="/pages/submission/status.php?user_id=<?php echo $user; ?>"><i class="search icon"></i><?php echo $MSG_SUBMIT .
    $MSG_LIST; ?></a>
                            </div>
                        </div>
                    </div>

                    <div class="sixteen wide column">
                        <div >
				<h4 class="ui top attached block header"><?php echo $MSG_CONTEST; ?></h4>
	                            <div class="ui bottom attached segment">
				<?php
    $sql = "select c.contest_id,c.title,c.start_time,rt.tried,rt.ac  from contest c
                            inner join (select contest_id,count(distinct(problem_id)) as tried, count(distinct(if(result=4,problem_id,null))) as ac from solution
                                where user_id=? and contest_id>0
 group by contest_id order by contest_id) rt on c.contest_id=rt.contest_id and  not (c.title like '%$OJ_NOIP_KEYWORD%' or  ((c.contest_type & 20) >0 and end_time>now() )) ;";
    $contests = pdo_query($sql, $user);
    if (empty($contests)) { ?>
						<div class="ui tiny message" style="margin-top:8px;">暂无竞赛&作业</div>
					<?php } else { ?>
					<table class='striped table ui'>
					<tr>
						<th><?php echo $MSG_NUMBER_OF_PROBLEMS; ?></th>
						<th><?php echo $MSG_TITLE; ?></th>
						<th><?php echo $MSG_START_TIME; ?></th>
						<th><?php echo $MSG_SUBMIT; ?></th>
						<th><?php echo $MSG_AC; ?></th>
					</tr>
					<?php
    $total = $total_ac = $cnt = 0;
    foreach ($contests as $row) {
        echo '<tr><td>' . ++$cnt . '</td>';
        $id = 0;
        for ($i = 0; $i < count($row) / 2; $i++) {
            if ($id == 0) {
                $id = $row[$i];
                continue;
            }
            echo '<td>';
            if ($i == 1) {
                echo "<a href='/pages/contest/contestrank.php?cid=$id#" .
                    htmlentities($user) .
                    "' target=_blank>" .
                    $row[$i] .
                    '</a>';
            } else {
                echo "\t" . $row[$i];
            }
            if ($i == 3) {
                $total += $row[$i];
            }
            if ($i == 4) {
                $total_ac += $row[$i];
            }
            echo '</td>';
        }
        echo '</tr>';
    }
    ?>
					 <tr>
                                        <th></th>
                                        <th></th>
                                        <th></th>
                                        <th><?php echo $total; ?></th>
                                        <th><?php echo $total_ac; ?></th>
                                </tr>
                                    </table>
					<?php } ?>
                            </div>
                        </div>
                    </div>
    
							<?php if (isset($_SESSION[$OJ_NAME . '_' . 'administrator'])) { ?>
	                                        <div class="sixteen wide column">
	                        <div >
	                            <h4 class="ui top attached block header">近期登录日志</h4>
	                            <div class="ui bottom attached segment">
						<?php if (empty($view_userinfo)) { ?>
						<div class="ui tiny message" style="margin-top:8px;">最近登录日志</div>
						<?php } else { ?><table border=1 class='ui table' id="recent-login-log-table">
						<thead><tr class=toprow><th>UserID</th><th>IP</th><th>Time</th></tr></thead>
						<tbody>
					<?php
     $cnt = 0;
     foreach ($view_userinfo as $row) {
         if ($cnt) {
             echo "<tr class='oddrow'>";
         } else {
             echo "<tr class='evenrow'>";
         }
         for ($i = 0; $i < count($row) / 2; $i++) {
             echo '<td>';
             echo "\t" . $row[$i];
             echo '</td>';
         }
         echo '</tr>';
         $cnt = 1 - $cnt;
     }
     ?>
						</tbody>
						</table>
						<?php } ?>
	                             </div>
	                        </div>
	                    </div>
						<?php } ?>

            </div>
        </div>
</div>
</div>


<?php
$sub_data = [];
$max_count = 0;
$sql = "select DATE(in_date),count(*) FROM solution WHERE user_id=? AND  in_date >= DATE_SUB(CURDATE(),INTERVAL 1 YEAR) AND result < 13 $not_in_noip GROUP BY DATE(in_date);";
$ret = mysql_query_cache($sql, $user);
foreach ($ret as $row) {
    array_push($sub_data, [$row[0], (int) $row[1]]);
    $max_count = max($max_count, (int) $row[1]);
} // $max_count = ceil($max_count / 100) * 100;
date_default_timezone_set('PRC');
$today = date('Y-m-d', time());
$beg_time = date('Y-m-d', strtotime('-6 month'));

// echo json_encode($sub_data, false);
?>
<script  src="<?php echo $OJ_CDN_URL .
    "/theme"; ?>/js/echarts.min.js"></script>
<!--<script src="https://cdn.staticfile.org/echarts/5.1.2/echarts.min.js"></script>-->

<script type="text/javascript">
    var chartDom = document.getElementById('sub_date_chart');
    var myChart = echarts.init(chartDom);
    var option;
    var today = new Date();
    console.log(today.getFullYear() + '-' + today.getMonth() + '-' + today.getDay());
    option = {
        title: {
            top: 30,
            left: 'center',
        },
        tooltip: {
            formatter: function(params) {
                return params.value[0] + '<br>提交数：' + params.value[1];
            }
        },
        visualMap: {
            min: 0,
            max: <?php echo $max_count; ?>,
            show: false,
            type: 'piecewise',
            orient: 'horizontal',
            left: 'center',
            top: 10,
            inRange: {
                color: ['#80d596', '#156344']
            }
        },
        calendar: {
            top: 30,
            left: 40,
            right: 30,
            cellSize: [20, 20],
            range: ['<?php echo $beg_time; ?>', '<?php echo $today; ?>'],
            itemStyle: {
                borderWidth: 0.5,
                
            },
            lineStyle: {
                color: '#D10E00',
                width: 1,
                opacity: 1
            },
            yearLabel: {
                show: false
            },
            dayLabel: {
                firstDay: 1,
                nameMap: 'cn',
                margin: '8px'
            },
            monthLabel: {
                nameMap: 'cn',
                margin: 15,
                fontSize: 14,
                color: 'gray'
            },
            splitLine: {
                show: false
            },
            
        },
        series: {
            name: '提交次数',
            type: 'heatmap',
            coordinateSystem: 'calendar',
            data: <?php echo json_encode($sub_data, false); ?>,
        }
    };

    option && myChart.setOption(option);
</script>

<?php include "theme/footer.php"; ?>
