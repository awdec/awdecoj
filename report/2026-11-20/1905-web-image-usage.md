# web/image 目录资源使用情况梳理

## 任务目标

梳理 `src/web/image/` 下 19 个静态资源分别被哪些页面/样式引用，区分「在用」与「疑似遗留」，为后续清理或替换提供依据。本次仅做只读排查，未修改任何代码或资源。

## 排查方式

1. `ls` + `file` + `du` 记录每个文件的类型、像素尺寸与体积。
2. 在全仓库范围内按文件名逐个 `grep`，再按 `image/` 路径前缀交叉检索（排除 `ace/`、`kindeditor/`、`bootstrap/`、`mergely/`、`vendor/` 等第三方目录与压缩产物）。
3. 对 `$OJ_BG`、`$OJ_CSS`、`$OJ_BEIAN` 等运行期配置项追踪实际渲染路径（`include/init.php`、`theme/js.php`、`theme/css.php`）。

## 结论（在用）

| 文件 | 尺寸/体积 | 引用位置 |
| --- | --- | --- |
| background.jpg | 819x967 / 25K | `db_info.inc.php.example:47` 默认 `$OJ_BG`，经 `theme/js.php:41` 写入 body 背景；`static/css/hoj.css:53`（后台）、`theme/css/white.css:71/77` |
| bg.url | 22B | `include/init.php:152` 的 `$OJ_BG=="bing"` 分支用作当日壁纸 URL 缓存，`install.sh:186` 明确从 rsync 排除以保护运行时值 |
| logo1.png | 1070x318 / 262K | `theme/header.php:92` 顶部导航栏站点 logo（带 `onerror` 隐藏） |
| avatar.svg | 200x200 矢量 | `theme/user/userinfo.php:17` 用户信息卡默认头像 |
| icp.png | 18x19 / 1K | `theme/footer.php:29` 备案号前的图标，仅 `$OJ_BEIAN` 为真时输出 |
| loader.gif | 3.4K | `theme/js/auto_refresh.js:62`、`theme/submission/submitpage.php:379/531` 评测状态加载动画 |
| slide0~slide8.jpg | 800x477 ~ 4000x3000 | `theme/index.php:10-27` 首页轮播：先判断 `slide0.jpg` 决定起始下标，再按 `file_exists` 连续递增拼出 9 张背景图与圆点 |
| menu_bg.png | 6x38 / 1K | `static/css/hoj.css:27,129` 后台 `.toprow` 与 `#menu` 的平铺底纹 |

## 结论（疑似遗留，全仓库无引用）

- `logo.png`（79x55）：旧版站点 logo，已被 `logo1.png` 取代。
- `wx.jpg`（430x430）：二维码类素材，当前页脚与主题均未引用。
- `content.png`（1x1 8bit 调色板）：典型的 1 像素占位/统计像素，无任何引用。
- `static/css/gcode.css`、`static/css/dark.css` 引用 `image/background.jpg`，但这两个样式表本身未被任何页面加载（后台仅加载 `hoj.css`；主题的深色方案走 `$OJ_CSS` 指向 `theme/css/dark.css`，且其中背景行已被注释）。

## 验证方式

`grep -rn` 逐文件名全仓库检索 + 目标文件上下文人工确认；未运行站点，未做浏览器验证（纯静态引用分析）。

## 遗留问题与建议

1. **体积**：`image/` 共 9.3M，其中 `slide4.jpg` 4.1M、`slide5.jpg` 2.4M、`slide8.jpg` 968K，首页首屏会直接加载全部轮播图，建议压缩到 200~300K 以内或改为懒加载。
2. **轮播图依赖文件名连续性**：`theme/index.php` 用 `file_exists("image/slide$i.jpg")` 递增判断，中间断号会导致后续图片全部不显示；新增/删除时需保持 0..N 连续。
3. `logo.png`、`wx.jpg`、`content.png` 可确认删除；`static/css/gcode.css`、`static/css/dark.css` 属同一批未被引用的样式，建议一并评估清理。
4. `bg.url` 不要纳入版本控制式的「无引用即删除」判断，它是运行时缓存文件。
