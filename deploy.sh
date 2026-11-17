#!/usr/bin/env bash

set -euo pipefail
umask 022

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
INSTALL_SCRIPT="${PROJECT_ROOT}/install.sh"
INSTALL_HOME="/home/judge"
LOG_DIR="/var/log/hustoj"
LOG_FILE="${LOG_DIR}/deploy-$(date +%Y%m%d-%H%M%S).log"
CREDENTIAL_FILE="/root/zstuoj-deploy-credentials.txt"

OJ_DB_NAME="${OJ_DB_NAME:-jol}"
OJ_DB_USER="${OJ_DB_USER:-hustoj}"
OJ_DB_PASS="${OJ_DB_PASS:-}"
OJ_ADMIN_USER="${OJ_ADMIN_USER:-admin}"
OJ_ADMIN_PASS="${OJ_ADMIN_PASS:-}"
OJ_ADMIN_EMAIL="${OJ_ADMIN_EMAIL:-admin@localhost}"
OJ_ADMIN_EMPLOYEE_NUM="${OJ_ADMIN_EMPLOYEE_NUM:-000000}"

AUTO_YES="0"

log() {
    printf '[DEPLOY] %s\n' "$*"
}

warn() {
    printf '[WARN] %s\n' "$*" >&2
}

die() {
    printf '[ERROR] %s\n' "$*" >&2
    exit 1
}

usage() {
    cat <<'EOF'
ZSTUOJ 一键部署脚本

用法:
  sudo bash deploy.sh [选项]
  bash deploy.sh [选项]        # 非 root 执行时会自动尝试 sudo

常用选项:
  --db-name NAME              数据库名，默认 jol
  --db-user USER              数据库用户，默认 hustoj
  --db-pass PASS              数据库密码，不填则自动生成
  --admin-user USER           管理员账号，默认 admin
  --admin-pass PASS           管理员密码，不填则自动生成
  --admin-email EMAIL         管理员邮箱，默认 admin@localhost
  --admin-employee-num NUM    管理员学号/工号，默认 000000
  -y, --yes                   跳过确认提示
  -h, --help                  显示帮助

示例:
  bash deploy.sh -y

  bash deploy.sh \
    --db-pass MyDbPass123 \
    --admin-pass AdminPass123 \
    --admin-email admin@example.com \
    -y
EOF
}

random_alnum() {
    local value
    set +o pipefail
    value="$(tr -dc 'A-Za-z0-9' </dev/urandom | head -c "${1:-24}")"
    set -o pipefail
    printf '%s' "${value}"
}

parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            --db-name)
                [[ $# -ge 2 ]] || die "--db-name 需要参数"
                OJ_DB_NAME="$2"
                shift 2
                ;;
            --db-user)
                [[ $# -ge 2 ]] || die "--db-user 需要参数"
                OJ_DB_USER="$2"
                shift 2
                ;;
            --db-pass)
                [[ $# -ge 2 ]] || die "--db-pass 需要参数"
                OJ_DB_PASS="$2"
                shift 2
                ;;
            --admin-user)
                [[ $# -ge 2 ]] || die "--admin-user 需要参数"
                OJ_ADMIN_USER="$2"
                shift 2
                ;;
            --admin-pass)
                [[ $# -ge 2 ]] || die "--admin-pass 需要参数"
                OJ_ADMIN_PASS="$2"
                shift 2
                ;;
            --admin-email)
                [[ $# -ge 2 ]] || die "--admin-email 需要参数"
                OJ_ADMIN_EMAIL="$2"
                shift 2
                ;;
            --admin-employee-num)
                [[ $# -ge 2 ]] || die "--admin-employee-num 需要参数"
                OJ_ADMIN_EMPLOYEE_NUM="$2"
                shift 2
                ;;
            -y|--yes)
                AUTO_YES="1"
                shift
                ;;
            -h|--help)
                usage
                exit 0
                ;;
            *)
                die "未知参数: $1。可使用 --help 查看用法。"
                ;;
        esac
    done
}

require_root_or_sudo() {
    if [[ "${EUID}" -eq 0 ]]; then
        return
    fi
    command -v sudo >/dev/null 2>&1 || die "当前不是 root，且系统未安装 sudo。请使用 root 执行。"
    log "当前不是 root，正在通过 sudo 重新执行部署脚本..."
    exec sudo -E bash "$0" "$@"
}

check_platform() {
    [[ -f /etc/os-release ]] || die "无法识别系统，请使用 Ubuntu 22.04/24.04。"
    # shellcheck disable=SC1091
    . /etc/os-release
    [[ "${ID:-}" == "ubuntu" ]] || die "当前脚本仅支持 Ubuntu，检测到: ${PRETTY_NAME:-unknown}"
    case "${VERSION_ID:-}" in
        22.04|24.04)
            ;;
        *)
            warn "当前系统版本是 ${VERSION_ID:-unknown}，推荐 Ubuntu 22.04/24.04。"
            ;;
    esac
}

check_project_files() {
    local required_paths=(
        "${INSTALL_SCRIPT}"
        "${PROJECT_ROOT}/src/web/include/db_info.inc.php.example"
        "${PROJECT_ROOT}/src/web/theme/index.php"
        "${PROJECT_ROOT}/src/web/theme/js/jquery.min.js"
        "${PROJECT_ROOT}/src/install/db.sql"
        "${PROJECT_ROOT}/src/install/judge.conf"
        "${PROJECT_ROOT}/src/install/java0.policy"
        "${PROJECT_ROOT}/src/core/make.sh"
        "${PROJECT_ROOT}/data"
    )

    local path
    for path in "${required_paths[@]}"; do
        [[ -e "${path}" ]] || die "项目文件不完整，缺少: ${path}"
    done
}

validate_inputs() {
    [[ -n "${OJ_DB_NAME}" ]] || die "数据库名不能为空"
    [[ -n "${OJ_DB_USER}" ]] || die "数据库用户不能为空"
    [[ -n "${OJ_ADMIN_USER}" ]] || die "管理员账号不能为空"

    [[ "${OJ_DB_NAME}" =~ ^[A-Za-z0-9_]+$ ]] || die "OJ_DB_NAME 仅允许字母、数字、下划线"
    [[ "${OJ_DB_USER}" =~ ^[A-Za-z0-9_]+$ ]] || die "OJ_DB_USER 仅允许字母、数字、下划线"
    [[ "${OJ_ADMIN_USER}" =~ ^[A-Za-z0-9_-]+$ ]] || die "OJ_ADMIN_USER 仅允许字母、数字、下划线、短横线"

    if [[ -z "${OJ_DB_PASS}" ]]; then
        OJ_DB_PASS="$(random_alnum 30)"
    fi
    if [[ -z "${OJ_ADMIN_PASS}" ]]; then
        OJ_ADMIN_PASS="$(random_alnum 20)"
    fi

    [[ "${OJ_DB_PASS}" =~ ^[A-Za-z0-9]+$ ]] || die "数据库密码当前仅允许字母和数字"
    [[ "${OJ_ADMIN_PASS}" =~ ^[A-Za-z0-9]+$ ]] || die "管理员密码当前仅允许字母和数字"
}

confirm_deploy() {
    log "项目目录: ${PROJECT_ROOT}"
    log "安装目录: ${INSTALL_HOME}"
    log "数据库: ${OJ_DB_NAME}"
    log "数据库用户: ${OJ_DB_USER}"
    log "管理员账号: ${OJ_ADMIN_USER}"
    log "管理员邮箱: ${OJ_ADMIN_EMAIL}"

    if [[ -d "${INSTALL_HOME}" ]]; then
        warn "${INSTALL_HOME} 已存在，安装脚本会将当前项目同步进去，并可能覆盖同名文件。"
    fi

    if [[ "${AUTO_YES}" == "1" ]]; then
        return
    fi

    read -r -p "确认开始部署？这会安装系统软件并修改 Nginx/MariaDB/systemd 配置。[y/N] " answer
    case "${answer}" in
        y|Y|yes|YES)
            ;;
        *)
            die "已取消部署。"
            ;;
    esac
}

write_credentials() {
    cat > "${CREDENTIAL_FILE}" <<EOF
ZSTUOJ 部署凭据
生成时间: $(date '+%Y-%m-%d %H:%M:%S')
项目目录: ${PROJECT_ROOT}
安装目录: ${INSTALL_HOME}

数据库名: ${OJ_DB_NAME}
数据库用户: ${OJ_DB_USER}
数据库密码: ${OJ_DB_PASS}

管理员账号: ${OJ_ADMIN_USER}
管理员密码: ${OJ_ADMIN_PASS}
管理员邮箱: ${OJ_ADMIN_EMAIL}
管理员学号/工号: ${OJ_ADMIN_EMPLOYEE_NUM}

请妥善保存本文件，并避免提交到代码仓库。
EOF
    chmod 600 "${CREDENTIAL_FILE}"
}

run_install() {
    mkdir -p "${LOG_DIR}"
    chmod 755 "${LOG_DIR}"

    export OJ_DB_NAME
    export OJ_DB_USER
    export OJ_DB_PASS
    export OJ_ADMIN_USER
    export OJ_ADMIN_PASS
    export OJ_ADMIN_EMAIL
    export OJ_ADMIN_EMPLOYEE_NUM

    log "开始执行 install.sh，日志写入: ${LOG_FILE}"
    bash "${INSTALL_SCRIPT}" 2>&1 | tee "${LOG_FILE}"
}

print_next_steps() {
    local ip_addr
    ip_addr="$(hostname -I 2>/dev/null | awk '{print $1}')"
    [[ -n "${ip_addr}" ]] || ip_addr="服务器IP"

    cat <<EOF

========================================
ZSTUOJ 一键部署完成
========================================
访问地址: http://${ip_addr}/
安装目录: ${INSTALL_HOME}
部署日志: ${LOG_FILE}
凭据文件: ${CREDENTIAL_FILE}

建议立即检查:
  systemctl status hustoj-judged --no-pager
  systemctl status nginx mariadb php*-fpm --no-pager
  tail -n 50 /var/log/nginx/hustoj.error.log

EOF
}

main() {
    parse_args "$@"
    require_root_or_sudo "$@"
    check_platform
    check_project_files
    validate_inputs
    confirm_deploy
    run_install
    write_credentials
    print_next_steps
}

main "$@"
