<?php
/**
 * ACM 赛制比赛成绩计算，供排行榜（pages/contest/contestrank.php）与成就结算（install/settle.php）共用。
 */

/**
 * TM类 - 用于存储和计算用户在比赛中的成绩信息
 * 包含解题数量、总时间、错误提交次数、通过时间等信息
 */
class TM
{
    var $solved = 0;      // 解题数量
    var $time = 0;        // 总时间（包含罚时）
    var $p_wa_num;        // 每道题的错误提交次数数组
    var $p_ac_sec;        // 每道题的通过时间数组
    var $user_id;         // 用户ID
    var $nick;            // 用户昵称

    /**
     * 构造函数 - 初始化TM对象的属性
     */
    function __construct()
    {
        $this->solved = 0;
        $this->time = 0;
        $this->p_wa_num = array();
        $this->p_ac_sec = array();
    }

    /**
     * 添加提交记录到用户成绩中
     * @param int $pid 题目编号
     * @param int $sec 通过时间（相对于比赛开始的时间）
     * @param int $res 提交结果代码
     */
    function Add($pid, $sec, $res)
    {
        global $OJ_CE_PENALTY;
        //echo "Add $pid $sec $res<br>";
        if ($sec < 0) return;  // restarted contest ignore previous submission
        if (isset($this->p_ac_sec[$pid]))  // already solved  ignore later submission
            return;
        if ($res != 4) {
            //$this->p_ac_sec[$pid]=0;
            if (isset($OJ_CE_PENALTY) && !$OJ_CE_PENALTY && $res == 11)
                return;  // ACM WF punish no ce
            if (isset($this->p_wa_num[$pid])) {
                $this->p_wa_num[$pid]++;
            } else {
                $this->p_wa_num[$pid] = 1;
            }
        } else {
            $this->p_ac_sec[$pid] = $sec;
            $this->solved++;

            if (!isset($this->p_wa_num[$pid]))
                $this->p_wa_num[$pid] = 0;

            $this->time += $sec + $this->p_wa_num[$pid] * 1200;   // 每次错误提交罚时20分钟
            //echo "Time:".$this->time."<br>";
            //echo "Solved:".$this->solved."<br>";
        }
    }
}

/**
 * 排序比较函数 - 用于对用户成绩进行排序
 * 先按解题数量降序，再按总时间升序
 * @param object $A 第一个TM对象
 * @param object $B 第二个TM对象
 * @return int 比较结果（用于usort）
 */
function s_cmp($A, $B)
{
    //echo "Cmp....<br>";
    if ($A->solved != $B->solved)
        return $A->solved < $B->solved;
    else
        return $A->time > $B->time;
}