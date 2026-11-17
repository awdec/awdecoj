<?php
require_once '../../include/db_info.inc.php';
require_once '../admin-header.php';

if (
    !(
        isset($_SESSION[$OJ_NAME . '_' . 'administrator']) ||
        isset($_SESSION[$OJ_NAME . '_' . 'contest_creator']) ||
        isset($_SESSION[$OJ_NAME . '_' . 'problem_editor'])
    )
) {
    echo "<a href='/pages/auth/loginpage.php'>Please Login First!</a>";
    exit(1);
}

$source_rows = pdo_query('select source from problem order by problem_id desc limit 1');
$source = '';
if (!empty($source_rows) && isset($source_rows[0][0])) {
    $source = $source_rows[0][0];
}

$contest_sql =
    'SELECT `contest_id`,`title` FROM `contest` WHERE `start_time`>NOW() order by `contest_id`';
$contest_list = pdo_query($contest_sql);
if (!is_array($contest_list)) {
    $contest_list = [];
}
?>

<html>
<head>
  <meta http-equiv="Pragma" content="no-cache">
  <meta http-equiv="Cache-Control" content="no-cache">
  <meta http-equiv="Content-Language" content="zh-cn">
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
  <title>Problem Add</title>
  <?php include_once '../kindeditor.php'; ?>
</head>
<body leftmargin="30">
  <center><h3><?php echo $MSG_PROBLEM . '-' . $MSG_ADD; ?></h3></center>
  <hr>

  <div id="main" class="padding">
    <form id="problem-form" method="post" action="problem_add.php" enctype="multipart/form-data">
      <input type="hidden" name="problem_id" value="New Problem">

      <p align="left">
        <?php echo '<h3>' . $MSG_TITLE . '</h3>'; ?>
        <input class="input input-large" style="width:100%;" type="text" name="title" id="title">
      </p>

      <p align="left">
        <?php echo $MSG_Time_Limit; ?>
        <input class="input input-mini" type="number" min="0.001" max="300" step="0.001" name="time_limit" size="20" value="1"> sec
        <?php echo $MSG_Memory_Limit; ?>
        <input class="input input-mini" type="number" min="1" max="2048" step="1" name="memory_limit" size="20" value="128"> MiB<br><br>
      </p>

      <p align="left">
        <h4>题面 md</h4>
        <input type="file" name="statement_md" accept=".md,.markdown,text/markdown,text/plain" class="input input-large" style="width:100%;">
      </p>

      <p align="left">
        <h4>题面 PDF</h4>
        <input type="file" name="statement_pdf" accept="application/pdf,.pdf" class="input input-large" style="width:100%;">
      </p>

      <p align="left">
        <?php echo '<h4>' . $MSG_Sample_Input . '(<64kB)</h4>'; ?>
        <textarea class="input input-large" style="width:100%;" rows="13" name="sample_input"></textarea><br><br>
      </p>

      <p align="left">
        <?php echo '<h4>' . $MSG_Sample_Output . '(<64kB)</h4>'; ?>
        <textarea class="input input-large" style="width:100%;" rows="13" name="sample_output"></textarea><br><br>
      </p>

      <p>
        <?php echo '<h4>' . $MSG_SPJ . '</h4>'; ?>
        <input type="radio" name="spj" value="0" checked><?php echo $MSG_NJ; ?><br>
        <input type="radio" name="spj" value="1"><?php echo $MSG_SPJ; ?><br>
        <input type="radio" name="spj" value="2"><?php echo $MSG_RTJ; ?><br>
      </p>

      <p align="left">
        <?php echo '<h4>' . $MSG_SOURCE . '</h4>'; ?>
        <textarea name="source" style="width:100%;" rows="1"><?php echo htmlentities(
            $source,
            ENT_QUOTES,
            'UTF-8',
        ); ?></textarea><br><br>
      </p>

      <p align="left">
        <?php echo '<h4>' . $MSG_CONTEST . '</h4>'; ?>
        <select name="contest_id">
          <option value="">none</option>
          <?php foreach ($contest_list as $row) { ?>
            <option value="<?php echo $row['contest_id']; ?>"><?php echo $row['contest_id'] .
    ' ' .
    $row['title']; ?></option>
          <?php } ?>
        </select>
      </p>

      <div align="center">
        <?php require_once '../../include/set_post_key.php'; ?>
        <input type="submit" value="<?php echo $MSG_SAVE; ?>" name="submit">
      </div>
    </form>
  </div>

  <script>
(function($) {
  "use strict";

  function getEditorByName(name) {
    if (typeof KindEditor === "undefined" || !KindEditor.instances) {
      return null;
    }

    for (var i = 0; i < KindEditor.instances.length; i++) {
      var editor = KindEditor.instances[i];
      if (!editor) {
        continue;
      }

      var elementName = "";
      if (editor.srcElement && editor.srcElement[0] && editor.srcElement[0].name) {
        elementName = editor.srcElement[0].name;
      } else if (editor.textarea && editor.textarea[0] && editor.textarea[0].name) {
        elementName = editor.textarea[0].name;
      }

      if (elementName === name) {
        return editor;
      }
    }

    return null;
  }

  function setRichTextarea(name, html) {
    var $textarea = $("textarea[name='" + name + "']");
    $textarea.val(html);

    var editor = getEditorByName(name);
    if (editor) {
      editor.html(html);
      editor.sync();
    }
  }

  function parseStructuredBlock(data) {
    var map = {
      TITLE: "title",
      DESCRIPTION: "description",
      INPUT: "input",
      OUTPUT: "output",
      SAMPLE_INPUT: "sample_input",
      SAMPLE_OUTPUT: "sample_output",
      HINT: "hint"
    };

    var parsed = {};
    var found = false;
    var regex = /###([A-Z_]+)###([\s\S]*?)(?=###[A-Z_]+###|$)/g;
    var match;

    while ((match = regex.exec(data)) !== null) {
      var key = map[match[1]];
      if (key) {
        parsed[key] = $.trim(match[2]);
        found = true;
      }
    }

    return found ? parsed : null;
  }

})(jQuery);
  </script>
</body>
</html>
