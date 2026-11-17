# 导入页标题与首行说明间距调整

时间：2026-11-17 21:20

## 任务

用户要求加大「问题-导入」标题与「导入 FPS 标准题目：…」首行说明之间的行间距。

## 改动

- `src/web/admin/problem/problem_import.php`：首行说明 `<p>` 增加 `style="margin-top: 24px;"`（Bootstrap h3 默认下边距约 10px，外边距合并后实际间距由约 10px 增至 24px）。

## 验证

- `php -l` 通过。
- `pkexec rsync -a --no-owner --no-group --inplace` 同步至实例 `/home/judge/src/web/admin/problem/`。
- 浏览器（已登录管理员）打开 `http://127.0.0.1/admin/problem/problem_import.php`，脚本测量 h3 底边至首段顶边距离 = 24px，`margin-top` 计算值 24px，标题与文案渲染正常。

## 遗留

无。