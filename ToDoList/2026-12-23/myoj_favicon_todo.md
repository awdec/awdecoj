
## 下次开发待办 · 固定 Web 镜像中的 favicon.svg 权限

- [x] **MYOJ-FAVICON-0644**　已完成镜像构建修复与隔离容器验收（2026-12-23）。2026-12-23 线上图标为 root 所有、权限 0600，Nginx 返回 403。当前容器已临时改为 0644，镜像构建现已修复：`infra/Dockerfile.web` 复制静态资源后仅对 `favicon.svg` 执行 `chmod 0644` 并在构建期断言权限为 `644`，附 Python 回归测试 `tests/test_web_dockerfile.py`。隔离新容器（未做任何手动 chmod，使用镜像自带 `modern-oj.conf`）验收：文件权限 `0644`、`GET /favicon.svg` 返回 HTTP 200、`Content-Type: image/svg+xml`（273 字节），响应内容与镜像内及仓库源文件 SHA-256 完全一致。详见 [第一期与 favicon 验收报告](../../report/2026-12-23/v1_1_0_profile_phase1_and_favicon_report.md)。线上云端已部署容器若需持久生效，仍需下次发布授权部署新镜像。
- 在 Web 最终镜像复制完静态资源后，将 `/usr/share/nginx/html/favicon.svg` 权限固定为 `0644`，仅修改该文件。补充构建回归检查。
- 验收时在 Dev 用新镜像创建容器，不手动修改权限。确认文件权限为 0644，GET `/favicon.svg` 返回 HTTP 200、类型为 `image/svg+xml`，响应内容与镜像内图标一致。通过后勾选并记录验证结果。
