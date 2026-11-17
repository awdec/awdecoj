<?php $show_title = $id . " - $MSG_ERROR_INFO - $OJ_NAME"; ?>
<?php include "theme/header.php"; ?>

<script src="<?php echo $OJ_CDN_URL; ?>theme/js/textFit.min.js"></script>
<style>
.single-subtask {
    box-shadow: none !important;
}

.single-subtask > .title {
    display: none;
}

.single-subtask > .content {
    padding: 0 !important;
}

.accordion > .content > .accordion {
    margin-top: 0;
    margin-bottom: 0;
}

.accordion > .content > .accordion > .content {
    margin-top: 0;
    margin-bottom: 14px;
}

.accordion > .content > .accordion > .content > :last-child {
    margin-bottom: -10px !important;
}
td > code {
    color:red;
    white-space:nowrap;
}

.reinfo-highlight {
    margin-top: 0;
    margin-bottom: 0;
    font-size: 28px;
    font-weight: 700;
    line-height: 1.5;
    word-spacing: 0.65em;
}

.reinfo-highlight p {
    margin: 0;
    font-size: inherit;
    font-weight: inherit;
    line-height: inherit;
    word-spacing: inherit;
}

.reinfo-highlight.reinfo-tle {
    color: #f39c12;
}

.reinfo-highlight.reinfo-wa {
    color: #db2828;
}

.reinfo-highlight.reinfo-re {
    color: #7e57c2;
}

.ai-exp-collapse > summary {
    cursor: pointer;
    user-select: none;
    margin-bottom: 10px;
}

</style>
<div class="padding">
    <?php
    $formatted_reinfo = $view_reinfo;
    $reinfo_status_class = '';
    $reinfo_prefix = '';
    $reinfo_prefix_class = '';
    $is_raw_reinfo_mode = false;
    $decoded_reinfo = html_entity_decode((string) $view_reinfo, ENT_QUOTES, 'UTF-8');
    $reinfo_lines = preg_split('/\R/', $decoded_reinfo);
    $matched_summary_row = false;
    if ($reinfo_lines !== false) {
        foreach ($reinfo_lines as $line) {
            $line = trim($line);
            if ($line === '' || strpos($line, '|') === false) {
                continue;
            }
            $parts = array_map('trim', explode('|', $line));
            if (count($parts) < 5) {
                continue;
            }
            if (strcasecmp($parts[0], 'filename') === 0) {
                continue;
            }
            if (
                preg_match('/^-+$/', str_replace(' ', '', $parts[0])) &&
                preg_match('/^-+$/', str_replace(' ', '', $parts[1]))
            ) {
                continue;
            }
            $case_name = $parts[0];
            if (preg_match('/^(.+?)\.[^.]+$/', $case_name, $matches)) {
                $case_name = $matches[1];
            }
            $memory_display = $parts[3];
            $memory_raw = strtoupper(str_replace(' ', '', $parts[3]));
            if (preg_match('/^([0-9]+(?:\.[0-9]+)?)([A-Z]*)$/', $memory_raw, $memory_matches)) {
                $memory_value = (float) $memory_matches[1];
                $memory_unit = $memory_matches[2];
                if ($memory_unit === '' || $memory_unit === 'K' || $memory_unit === 'KB') {
                    $memory_kb = (int) floor($memory_value);
                    if ($memory_kb >= 1024) {
                        $memory_display = (string) floor($memory_kb / 1024) . 'MB';
                    } else {
                        $memory_display = (string) $memory_kb . 'KB';
                    }
                } elseif ($memory_unit === 'M' || $memory_unit === 'MB') {
                    $memory_display = (string) floor($memory_value) . 'MB';
                }
            }
            $time_display = trim($parts[4]);
            if (preg_match('/^[0-9]+$/', $time_display)) {
                $time_display .= 'ms';
            }
            $result_text = strtoupper(trim($parts[2]));
            if ($result_text === 'TLE' || $result_text === 'MLE') {
                $reinfo_status_class = 'reinfo-tle';
            } elseif ($result_text === 'WA') {
                $reinfo_status_class = 'reinfo-wa';
            } elseif ($result_text === 'RE') {
                $reinfo_status_class = 'reinfo-re';
            }
            $formatted_reinfo = htmlentities(
                $parts[2] . ' on ' . '#' . $case_name . ' ' . $time_display . '/' . $memory_display,
                ENT_QUOTES,
                'UTF-8',
            );
            $matched_summary_row = true;
            break;
        }
        if (!$matched_summary_row) {
            $first_non_empty_line = '';
            $first_non_empty_index = -1;
            foreach ($reinfo_lines as $idx => $line) {
                $line = trim($line);
                if ($line !== '') {
                    $first_non_empty_line = $line;
                    $first_non_empty_index = $idx;
                    break;
                }
            }
            $normalized_reinfo = str_replace("\r", '', $decoded_reinfo);
            $is_wa_diff_format =
                strpos($normalized_reinfo, '|Expected|Yours') !== false &&
                strpos($normalized_reinfo, '|--|--') !== false;
            if (
                $is_wa_diff_format &&
                $first_non_empty_line !== '' &&
                preg_match('/^(.+?)\.[^.]+$/', $first_non_empty_line, $matches)
            ) {
                $wa_case_name = $matches[1];
                $reinfo_prefix = htmlentities('WA on #' . $wa_case_name, ENT_QUOTES, 'UTF-8');
                $reinfo_prefix_class = 'reinfo-wa';
                $display_lines = $reinfo_lines;
                if ($first_non_empty_index >= 0) {
                    unset($display_lines[$first_non_empty_index]);
                    $next_index = $first_non_empty_index + 1;
                    if (
                        isset($display_lines[$next_index]) &&
                        trim($display_lines[$next_index]) === '--'
                    ) {
                        unset($display_lines[$next_index]);
                    }
                }
                $formatted_reinfo = htmlentities(
                    implode("\n", array_values($display_lines)),
                    ENT_QUOTES,
                    'UTF-8',
                );
                $is_raw_reinfo_mode = true;
            }
        }
    }
    $errtxt_class = trim($is_raw_reinfo_mode ? '' : 'reinfo-highlight ' . $reinfo_status_class);
    ?>

    

    <div style="margin-top: 0px; margin-bottom: 14px; " v-if="content != null && content !== ''">
        <div class="ui existing segment">
            <?php if ($reinfo_prefix !== '') { ?>
                <div class="reinfo-highlight <?php echo $reinfo_prefix_class; ?>"><?php echo $reinfo_prefix; ?></div>
            <?php } ?>
            <div v-if="escape" id="errtxt" class="<?php echo $errtxt_class; ?>"><?php echo $formatted_reinfo; ?></div>
        </div>
    </div>

</div>

<script src="<?php echo $OJ_CDN_URL . $path_fix . 'theme/js/'; ?>marked.min.js"></script>
<script src="<?php echo $OJ_CDN_URL . $path_fix . 'theme/js/'; ?>purify.min.js"></script>
<script id="MathJax-script" async src="theme/js/tex-chtml.js"></script>
<script>
    $(document).ready(function(){ 
                marked.use({
                  // 开启异步渲染 
                  async: true,
                  pedantic: false,  
                  gfm: true,
                  mangle: false,
                  headerIds: false
                });
                $("#errtxt").each(function(){
                        $(this).html(DOMPurify.sanitize(marked.parse($(this).text())));
                });
                // adding note for ```input1  ```output1 in description
                for(let i=1;i<10;i++){
                        $(".language-input"+i).parent().before("<div><?php echo $MSG_Input; ?>"+i+":</div>");
                        $(".language-output"+i).parent().before("<div><?php echo $MSG_Output; ?>"+i+":</div>");
                }


        $("#errtxt table").addClass("ui mini-table cell striped");
        $("#errtxt table tr:odd td").css({
            "border": "1px solid grey",
           // "text-align": "center",
            "width": "200px",
            "background-color": "#8521d022",
            "height": "30px"
        });
        $("#errtxt table tr:even td").css({
            "border": "1px solid grey",
           // "text-align": "center",
            "width": "200px",
            "background-color": "#2185d022",
            "height": "30px"
        });
        $("#errtxt table th").css({
            "border": "1px solid grey",
            "width": "200px",
            "height": "30px",
            "background-color": "#2185d088",
            "text-align": "center"
        });
        $("th").each(function(){
                let html=$(this).html();
                html=html.replace("Expected","<?php echo $MSG_EXPECTED; ?>");
                html=html.replace("Yours","<?php echo $MSG_YOURS; ?>");
                html=html.replace("filename","<?php echo $MSG_FILENAME; ?>");
                html=html.replace("size","<?php echo $MSG_SIZE; ?>");
                html=html.replace("result","<?php echo $MSG_RESULT; ?>");
                html=html.replace("memory","<?php echo $MSG_MEMORY; ?>");
                html=html.replace("time","<?php echo $MSG_TIME; ?>");
                $(this).html(html);

        });

    });
</script>

<?php include "theme/footer.php"; ?>
