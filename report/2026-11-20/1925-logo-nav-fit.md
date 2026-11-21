# 导航栏 logo 改用 logo.png 并适配页面尺寸

## 任务目标

原先 `theme/header.php` 引用 `/image/logo1.png`，该文件已随图片清理删除，导航左上角一直是 404 + `onerror` 隐藏的空白状态。本次把引用改为 `/image/logo.png`，并把用户放入的 1536×1024 / 2.3MB 大图压到适合 49px 导航条显示的尺寸。

## 所做改动

| 文件 | 改动 |
| --- | --- |
| `src/web/theme/header.php:92` | `src` 由 `/image/logo1.png` 改为 `/image/logo.png`；样式 `height:52px` → `44px`，新增 `max-width:120px`、`flex:none`、`object-fit:contain`、`border-radius:6px` |
| `src/web/image/logo.png` | 1536×1024 / 2.3MB → 198×132 / 52KB（`convert -resize x132 -strip`，按 44px 显示的 3 倍图生成），保持原比例未裁切 |

原图备份：`.workbuddy/backup/logo-source-1536x1024.png`（另存有生成件 `logo-nav-198x132.png`）。

## 尺寸依据

`#page-header` 固定 `height:49px`（`theme/header.php:89`）。logo 取 44px 高，上下各留约 2.5px，不会像原来的 52px 那样略微溢出；198×132 是 44px 的 3 倍，2×/3× 屏都清晰。

## 验证方式与结果

- `php -l src/web/theme/header.php` → 无语法错误。
- `file` 确认产物为 198×132 PNG，`ls` 体积 52KB（原 2.3MB，降幅 97.8%）。
- `git status`：`M src/web/image/logo.png`、`M src/web/theme/header.php`。
- 未在浏览器实际验证：开发实例 `/home/judge-dev` 是独立拷贝、文件属 root，本会话无法回写；已用 HTML 预览核对 49px 条高下 44px logo 与 24px 站名的比例。

## 遗留问题与后续建议

1. **可读性**：这张 `logo.png` 实际是一张带「5.20 时在做什么，有没有空？可以来答辩吗？」文案的 3:2 插画，缩到 44px 高（约 66px 宽）后画面文字完全不可辨认，视觉上只是一个彩色小方块。若希望它可读，需要二选一：把导航条加高（如 72~88px）或裁成方形图标只保留画面右侧人物。
2. 生产环境需部署后才会生效（`install.sh` 镜像同步会把新 logo 推到 `/home/judge/src/web/image/logo.png`）。
3. `image/` 目录当前为用户手动整理后的状态：`avatar.svg`、`background.jpg`、`icp.png`、`loader.gif`、`logo.png`、`slide0.jpg`；`menu_bg.png` 仍缺失，后台 `.toprow`/`#menu` 会退回纯色底纹。
