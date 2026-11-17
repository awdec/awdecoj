#!/usr/bin/env bash

# Removes the resources created by install.sh.  Destructive data removal
# requires an explicit option so a normal uninstall remains recoverable.
set -euo pipefail
umask 022

INSTALL_HOME="/home/judge"
JUDGE_USER="judge"
DB_NAME=""
DB_USER=""
PURGE_FILES=0
DROP_DATABASE=0
DROP_DB_USER=0
REMOVE_JUDGE_USER=0
AUTO_YES=0

log() { printf '[UNINSTALL] %s\n' "$*"; }
warn() { printf '[WARN] %s\n' "$*" >&2; }
die() { printf '[ERROR] %s\n' "$*" >&2; exit 1; }

usage() {
    cat <<'EOF'
HUSTOJ-lite 卸载脚本

用法:
  sudo bash uninstall.sh [选项]

默认只移除 HUSTOJ 的服务和系统集成，保留数据库、/home/judge、题目数据、
上传文件和备份。系统软件包和 PHP 全局配置不会被自动删除或回滚。

选项:
  --db-name NAME       指定要删除的数据库（配合 --drop-database）
  --db-user USER       指定要删除的数据库用户（配合 --drop-db-user）
  --purge-files        删除 /home/judge、/var/log/hustoj 及 Nginx 的 HUSTOJ 日志
  --drop-database      删除 HUSTOJ 数据库（不可恢复）
  --drop-db-user       删除 HUSTOJ 的 MariaDB 本地用户
  --remove-judge-user  删除 judge 系统用户（保留其主目录）
  --purge              等同于 --purge-files --drop-database --drop-db-user --remove-judge-user
  -y, --yes            跳过确认提示
  -h, --help           显示帮助

示例:
  sudo bash uninstall.sh
  sudo bash uninstall.sh --purge
EOF
}

require_root() {
    [[ "${EUID}" -eq 0 ]] || die "请使用 root 运行：sudo bash uninstall.sh"
}

valid_identifier() {
    [[ "$1" =~ ^[A-Za-z0-9_]+$ ]]
}

read_judge_setting() {
    local key="$1" config="${INSTALL_HOME}/etc/judge.conf"
    [[ -r "${config}" ]] || return 0
    awk -F= -v key="${key}" '$1 == key { print substr($0, index($0, "=") + 1); exit }' "${config}"
}

detect_database_settings() {
    [[ -n "${DB_NAME}" ]] || DB_NAME="$(read_judge_setting OJ_DB_NAME)"
    [[ -n "${DB_USER}" ]] || DB_USER="$(read_judge_setting OJ_USER_NAME)"
    DB_NAME="${DB_NAME:-jol}"
    DB_USER="${DB_USER:-hustoj}"
    valid_identifier "${DB_NAME}" || die "数据库名只允许字母、数字和下划线"
    valid_identifier "${DB_USER}" || die "数据库用户名只允许字母、数字和下划线"
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --db-name) [[ $# -ge 2 ]] || die "--db-name 需要参数"; DB_NAME="$2"; shift 2 ;;
            --db-user) [[ $# -ge 2 ]] || die "--db-user 需要参数"; DB_USER="$2"; shift 2 ;;
            --purge-files) PURGE_FILES=1; shift ;;
            --drop-database) DROP_DATABASE=1; shift ;;
            --drop-db-user) DROP_DB_USER=1; shift ;;
            --remove-judge-user) REMOVE_JUDGE_USER=1; shift ;;
            --purge) PURGE_FILES=1; DROP_DATABASE=1; DROP_DB_USER=1; REMOVE_JUDGE_USER=1; shift ;;
            -y|--yes) AUTO_YES=1; shift ;;
            -h|--help) usage; exit 0 ;;
            *) die "未知参数: $1；可使用 --help 查看用法" ;;
        esac
    done
}

confirm_uninstall() {
    cat <<EOF
将执行以下操作：
  - 停止并移除 hustoj-judged systemd 服务
  - 清理 judge 用户的出站网络限制 iptables 规则
  - 移除 /etc/cron.d/hustoj
  - 移除 Nginx 的 hustoj.conf 站点配置
EOF
    if [[ "${PURGE_FILES}" == 1 ]]; then printf '  - 删除 %s 和 HUSTOJ 日志\n' "${INSTALL_HOME}"; fi
    if [[ "${DROP_DATABASE}" == 1 ]]; then printf '  - 删除 MariaDB 数据库 %s（不可恢复）\n' "${DB_NAME}"; fi
    if [[ "${DROP_DB_USER}" == 1 ]]; then printf '  - 删除 MariaDB 用户 %s@localhost\n' "${DB_USER}"; fi
    if [[ "${REMOVE_JUDGE_USER}" == 1 ]]; then printf '  - 删除系统用户 %s\n' "${JUDGE_USER}"; fi
    [[ "${AUTO_YES}" == 1 ]] && return 0
    read -r -p "确认继续卸载？[y/N] " answer
    case "${answer}" in y|Y|yes|YES) ;; *) die "已取消卸载。" ;; esac
}

remove_service() {
    if systemctl list-unit-files hustoj-judged.service --no-legend 2>/dev/null | grep -q '^hustoj-judged\.service'; then
        log "停止并禁用 hustoj-judged 服务。"
        systemctl disable --now hustoj-judged.service || warn "无法完全停止 hustoj-judged，请手工检查。"
    fi
    rm -f /etc/systemd/system/hustoj-judged.service
    systemctl daemon-reload
    systemctl reset-failed hustoj-judged.service >/dev/null 2>&1 || true
}

remove_judge_netrule() {
    command -v iptables >/dev/null 2>&1 || return 0
    log "清理 judge 用户（UID 1536）的出站网络限制规则。"
    while iptables -D OUTPUT -m owner --uid-owner 1536 -j DROP 2>/dev/null; do :; done
}

remove_nginx_site() {
    rm -f /etc/nginx/sites-enabled/hustoj.conf /etc/nginx/sites-available/hustoj.conf
    if command -v nginx >/dev/null 2>&1; then
        if nginx -t; then
            systemctl reload nginx || warn "Nginx 重载失败，请手工检查服务状态。"
        else
            warn "Nginx 配置检查失败，未重载 Nginx；请修复其他站点配置后手工重载。"
        fi
    fi
}

drop_database() {
    [[ "${DROP_DATABASE}" == 1 ]] || return 0
    command -v mysql >/dev/null 2>&1 || die "未找到 mysql 客户端，无法删除数据库 ${DB_NAME}"
    log "删除数据库 ${DB_NAME}。"
    mysql -e "DROP DATABASE IF EXISTS \`${DB_NAME}\`;"
}

drop_database_user() {
    [[ "${DROP_DB_USER}" == 1 ]] || return 0
    command -v mysql >/dev/null 2>&1 || die "未找到 mysql 客户端，无法删除数据库用户 ${DB_USER}"
    log "删除数据库用户 ${DB_USER}@localhost。"
    mysql -e "DROP USER IF EXISTS '${DB_USER}'@'localhost'; FLUSH PRIVILEGES;"
}

purge_files() {
    [[ "${PURGE_FILES}" == 1 ]] || return 0
    [[ "${INSTALL_HOME}" == /home/judge ]] || die "拒绝删除非预期安装目录：${INSTALL_HOME}"
    log "删除 ${INSTALL_HOME} 和 HUSTOJ 日志。"
    rm -rf -- "${INSTALL_HOME}" /var/log/hustoj
    rm -f /var/log/nginx/hustoj.access.log /var/log/nginx/hustoj.error.log
}

remove_judge_user() {
    [[ "${REMOVE_JUDGE_USER}" == 1 ]] || return 0
    if id -u "${JUDGE_USER}" >/dev/null 2>&1; then
        log "删除系统用户 ${JUDGE_USER}。"
        userdel "${JUDGE_USER}" 2>/dev/null || warn "删除 judge 用户失败（可能仍有进程或文件占用）。"
    fi
}

main() {
    parse_args "$@"
    require_root
    detect_database_settings
    confirm_uninstall
    remove_service
    remove_judge_netrule
    rm -f /etc/cron.d/hustoj
    remove_nginx_site
    drop_database
    drop_database_user
    purge_files
    remove_judge_user
    cat <<'EOF'

卸载完成。

保留的共享系统组件：Nginx、MariaDB、PHP-FPM、memcached、cron、Docker（如曾安装）以及
install.sh 对 PHP 配置做出的调整。请只在确认未被其他服务使用时，再自行移除或调整它们。

安装脚本曾移除 Nginx 默认站点；由于未保留其原始内容，卸载后请按你的服务器需求手工启用其他站点。
EOF
}

main "$@"
