#!/usr/bin/env bash

# Removes only resources recorded as having been introduced by install.sh.
set -euo pipefail
umask 022

STATE_DIR="/var/lib/hustoj-install-state"
METADATA_FILE="${STATE_DIR}/deployment.env"
PACKAGE_MANIFEST="${STATE_DIR}/packages-installed-by-deploy.txt"
INSTALL_HOME="/home/judge"
DB_NAME=""
DB_USER=""
DATABASE_CREATED=0
DB_USER_CREATED=0
JUDGE_USER_CREATED=0
INSTALL_HOME_CREATED=0
AUTO_YES=0
HAS_STATE=0

log() { printf '[FULL-UNINSTALL] %s\n' "$*"; }
warn() { printf '[WARN] %s\n' "$*" >&2; }
die() { printf '[ERROR] %s\n' "$*" >&2; exit 1; }

usage() {
    cat <<'EOF'
HUSTOJ-lite 受管卸载脚本

用法:
  sudo bash uninstall-full.sh [选项]

脚本只删除 install.sh 记录为本次部署新增的资源：HUSTOJ 服务、配置、日志、
判题工具、数据库/用户（仅本次创建）、安装目录（仅本次创建）及新增软件包。
它不会运行 apt autoremove，不会删除 APT 软件源、MariaDB 系统目录或账户，也不会
停止或删除 Nginx、MariaDB、PHP、Docker 等已有共享环境。

首次部署使用新版 install.sh 后会生成清单。旧部署没有清单时，脚本仅清理可明确识别
为 HUSTOJ 的服务、配置、日志和二进制；不会删除数据库、/home/judge 或软件包。

选项:
  -y, --yes   跳过确认提示
  -h, --help  显示帮助
EOF
}

require_root() {
    [[ "${EUID}" -eq 0 ]] || die "请使用 root 运行：sudo bash uninstall-full.sh"
}

valid_identifier() { [[ "$1" =~ ^[A-Za-z0-9_]+$ ]]; }
valid_package_name() { [[ "$1" =~ ^[A-Za-z0-9.+-]+(:[A-Za-z0-9-]+)?$ ]]; }

load_state() {
    [[ -r "${METADATA_FILE}" && -r "${PACKAGE_MANIFEST}" ]] || return 0
    local key value
    while IFS='=' read -r key value; do
        case "${key}" in
            INSTALL_HOME) INSTALL_HOME="${value}" ;;
            DB_NAME) DB_NAME="${value}" ;;
            DB_USER) DB_USER="${value}" ;;
            DATABASE_CREATED) DATABASE_CREATED="${value}" ;;
            DB_USER_CREATED) DB_USER_CREATED="${value}" ;;
            JUDGE_USER_CREATED) JUDGE_USER_CREATED="${value}" ;;
            INSTALL_HOME_CREATED) INSTALL_HOME_CREATED="${value}" ;;
        esac
    done < "${METADATA_FILE}"

    [[ "${INSTALL_HOME}" == "/home/judge" ]] || die "部署清单的安装目录不受支持：${INSTALL_HOME}"
    valid_identifier "${DB_NAME}" || die "部署清单的数据库名无效"
    valid_identifier "${DB_USER}" || die "部署清单的数据库用户无效"
    [[ "${DATABASE_CREATED}${DB_USER_CREATED}${JUDGE_USER_CREATED}${INSTALL_HOME_CREATED}" =~ ^[01]{4}$ ]] || die "部署清单状态无效"
    HAS_STATE=1
}

confirm() {
    cat <<EOF
将移除 HUSTOJ 专属服务、cron、Nginx 站点、日志及判题二进制。
EOF
    if [[ "${HAS_STATE}" == 1 ]]; then
        [[ "${INSTALL_HOME_CREATED}" == 1 ]] && printf '  - 删除本次部署创建的 %s\n' "${INSTALL_HOME}"
        [[ "${DATABASE_CREATED}" == 1 ]] && printf '  - 删除本次部署创建的数据库 %s\n' "${DB_NAME}"
        [[ "${DB_USER_CREATED}" == 1 ]] && printf '  - 删除本次部署创建的数据库用户 %s@localhost\n' "${DB_USER}"
        [[ "${JUDGE_USER_CREATED}" == 1 ]] && printf '  - 删除本次部署创建的 judge 用户\n'
        printf '  - 清除部署清单中记录的新增软件包（不执行 autoremove）\n'
    else
        printf '  - 未找到部署清单：保留数据库、/home/judge、judge 用户和所有软件包\n'
    fi
    [[ "${AUTO_YES}" == 1 ]] && return 0
    read -r -p "确认继续卸载？[y/N] " answer
    [[ "${answer}" =~ ^(y|Y|yes|YES)$ ]] || die "已取消卸载。"
}

remove_hustoj_service() {
    log "正在停止并移除判题服务（服务停止最多可能等待 90 秒）..."
    systemctl disable --now hustoj-judged.service >/dev/null 2>&1 || true
    rm -f /etc/systemd/system/hustoj-judged.service /etc/cron.d/hustoj
    systemctl daemon-reload
    systemctl reset-failed hustoj-judged.service >/dev/null 2>&1 || true
    if command -v iptables >/dev/null 2>&1; then
        while iptables -D OUTPUT -m owner --uid-owner 1536 -j DROP 2>/dev/null; do :; done
    fi
    log "判题服务、cron 配置与 judge 网络限制规则已清理。"
}

remove_hustoj_web_config() {
    log "正在移除 Nginx 站点配置..."
    rm -f /etc/nginx/sites-enabled/hustoj.conf /etc/nginx/sites-available/hustoj.conf
    if command -v nginx >/dev/null 2>&1 && nginx -t; then
        systemctl reload nginx || warn "Nginx 重载失败，请手工检查。"
    fi
}

remove_hustoj_binaries_and_logs() {
    log "正在删除判题二进制、部署凭据和专属日志..."
    rm -f /usr/bin/judged /usr/bin/judge_client /usr/bin/sim.sh \
        /usr/bin/sim_c /usr/bin/sim_cc /usr/bin/sim_java /usr/bin/sim_pas /usr/bin/sim_scm /usr/bin/sim_text
    remove_created_command_links
    rm -rf -- /var/log/hustoj
    rm -f /var/log/nginx/hustoj.access.log /var/log/nginx/hustoj.error.log
    rm -f /root/zstuoj-deploy-credentials.txt
}

# 只删除 install.sh ensure_commands 创建的符号链接，避免误删用户自有文件
remove_created_command_links() {
    local link target
    for link in /usr/bin/gmcs /usr/bin/lua /usr/bin/luac /usr/bin/f95; do
        [[ -L "${link}" ]] || continue
        target="$(readlink "${link}")"
        case "${link} -> ${target}" in
            "/usr/bin/gmcs -> /usr/bin/mcs"|"/usr/bin/lua -> /usr/bin/lua5.4"|"/usr/bin/luac -> /usr/bin/luac5.4"|"/usr/bin/f95 -> /usr/bin/gfortran")
                rm -f "${link}" ;;
        esac
    done
}

remove_created_database() {
    [[ "${DATABASE_CREATED}" == 1 || "${DB_USER_CREATED}" == 1 ]] || return 0
    log "正在删除本次部署创建的数据库和数据库用户..."
    command -v mysql >/dev/null 2>&1 || die "无法删除部署创建的数据库：未找到 mysql 客户端"
    if ! systemctl is-active --quiet mariadb && ! systemctl is-active --quiet mysql; then
        systemctl start mariadb 2>/dev/null || systemctl start mysql 2>/dev/null || die "无法启动 MariaDB"
    fi
    if [[ "${DATABASE_CREATED}" == 1 ]]; then
        mysql -e "DROP DATABASE IF EXISTS \`${DB_NAME}\`;"
    fi
    if [[ "${DB_USER_CREATED}" == 1 ]]; then
        mysql -e "DROP USER IF EXISTS '${DB_USER}'@'localhost'; FLUSH PRIVILEGES;"
    fi
}

remove_recorded_packages() {
    [[ "${HAS_STATE}" == 1 ]] || return 0
    local package
    local packages=()
    while IFS= read -r package; do
        valid_package_name "${package}" || continue
        if dpkg-query -W -f='${db:Status-Status}' "${package}" 2>/dev/null | grep -qx installed; then
            packages+=("${package}")
        fi
    done < "${PACKAGE_MANIFEST}"
    if ((${#packages[@]})); then
        log "正在清除部署清单中记录的 ${#packages[@]} 个新增软件包，此步骤可能需要数分钟，请耐心等待..."
        DEBIAN_FRONTEND=noninteractive apt-get purge -y "${packages[@]}"
        log "新增软件包清理完成。"
    fi
}

remove_created_identity_and_home() {
    log "正在删除部署目录和 judge 用户..."
    [[ "${INSTALL_HOME_CREATED}" == 1 ]] && rm -rf -- "${INSTALL_HOME}"
    if [[ "${JUDGE_USER_CREATED}" == 1 ]] && id judge >/dev/null 2>&1; then
        userdel judge 2>/dev/null || warn "删除 judge 用户失败，请检查占用进程。"
    fi
}

main() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            -y|--yes) AUTO_YES=1 ;;
            -h|--help) usage; exit 0 ;;
            *) die "未知参数: $1；可使用 --help 查看用法" ;;
        esac
        shift
    done
    require_root
    load_state
    confirm
    log "开始执行完整卸载，请勿关闭终端或重复启动卸载脚本。"
    remove_hustoj_service
    remove_hustoj_web_config
    remove_hustoj_binaries_and_logs
    remove_created_database
    remove_recorded_packages
    remove_created_identity_and_home
    [[ "${HAS_STATE}" == 1 ]] && rm -rf -- "${STATE_DIR}"
    log "卸载完成。未运行全局 autoremove，未删除共享系统环境。"
}

main "$@"
