#!/usr/bin/env bash
# 第二套（开发）实例一键创建脚本
#
# 设计原则：只新增，不改动生产实例的任何配置。
#   - 不触碰 /etc/nginx/sites-available/hustoj.conf
#   - 不触碰 /etc/systemd/system/hustoj-judged.service
#   - 不触碰 /etc/cron.d/hustoj
#   - 不覆盖 /usr/bin/judged、/usr/bin/judge_client
#   - 不复用生产数据库 jol
#
# 用法：sudo bash scripts/setup-dev-instance.sh [选项]
# 预览：bash scripts/setup-dev-instance.sh --dry-run --home /tmp/judge-dev --webroot /tmp/devweb

set -euo pipefail

# set -e 下静默退出很难排查，统一打印失败命令与行号
trap 'rc=$?; printf "[ERROR] 第 %s 行执行失败：%s（退出码 %s）\n" "${LINENO}" "${BASH_COMMAND}" "${rc}" >&2' ERR

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"

PORT="8080"
UDP_PORT="1537"
DB_NAME="myoj_dev"
DB_USER="myoj_dev"
JUDGE_HOME="/home/judge-dev"
OJ_NAME="MYOJ-DEV"
WEBROOT="${REPO_ROOT}/src/web"
RUNNERS="4"
ADMIN_USER="devadmin"
ADMIN_PASS=""
DB_PASS=""
BIN_DIR="/usr/local/bin"
CRED_FILE="/root/myoj-dev-credentials.txt"
DRY_RUN="0"
DO_BUILD="1"

log()  { printf '[DEV] %s\n' "$*"; }
warn() { printf '[WARN] %s\n' "$*" >&2; }
die()  { printf '[ERROR] %s\n' "$*" >&2; exit 1; }

usage() {
    cat <<'EOF'
创建第二套（开发）HUSTOJ 实例，与生产实例完全隔离。

用法:
  sudo bash scripts/setup-dev-instance.sh [选项]

选项:
  --port PORT           HTTP 端口，默认 8080（仅监听 127.0.0.1）
  --udp-port PORT       判题 UDP 唤醒端口，默认 1537
  --db NAME             数据库名，默认 myoj_dev
  --db-user USER        数据库用户，默认 myoj_dev
  --db-pass PASS        数据库密码，默认生成并写入凭据文件
  --home DIR            判题主目录，默认 /home/judge-dev
  --webroot DIR         Web 根目录，默认 <仓库>/src/web
  --oj-name NAME        OJ 名称（会话/缓存命名空间），默认 MYOJ-DEV
  --runners N           判题并发数，默认 4（生产占满 16 核）
  --admin-user USER     开发管理员账号，默认 devadmin
  --admin-pass PASS     开发管理员密码，默认生成
  --no-build            跳过编译，复用已有的开发判题二进制
  --dry-run             只生成文件，不建库、不编译、不改系统服务
  -h, --help            显示帮助
EOF
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --port)       PORT="$2"; shift 2 ;;
        --udp-port)   UDP_PORT="$2"; shift 2 ;;
        --db)         DB_NAME="$2"; shift 2 ;;
        --db-user)    DB_USER="$2"; shift 2 ;;
        --db-pass)    DB_PASS="$2"; shift 2 ;;
        --home)       JUDGE_HOME="$2"; shift 2 ;;
        --webroot)    WEBROOT="$2"; shift 2 ;;
        --oj-name)    OJ_NAME="$2"; shift 2 ;;
        --runners)    RUNNERS="$2"; shift 2 ;;
        --admin-user) ADMIN_USER="$2"; shift 2 ;;
        --admin-pass) ADMIN_PASS="$2"; shift 2 ;;
        --no-build)   DO_BUILD="0"; shift ;;
        --dry-run)    DRY_RUN="1"; shift ;;
        -h|--help)    usage; exit 0 ;;
        *)            die "未知参数：$1（用 --help 查看用法）" ;;
    esac
done

[[ "${PORT}" =~ ^[0-9]+$ ]] || die "--port 必须是数字"
[[ "${UDP_PORT}" =~ ^[0-9]+$ ]] || die "--udp-port 必须是数字"
[[ "${RUNNERS}" =~ ^[0-9]+$ ]] || die "--runners 必须是数字"
[[ "${DB_NAME}" =~ ^[A-Za-z0-9_]+$ ]] || die "--db 只允许字母、数字、下划线"
[[ "${DB_USER}" =~ ^[A-Za-z0-9_]+$ ]] || die "--db-user 只允许字母、数字、下划线"
[[ "${ADMIN_USER}" =~ ^[A-Za-z0-9_]+$ ]] || die "--admin-user 只允许字母、数字、下划线"

if [[ "${DRY_RUN}" -eq 0 && "$(id -u)" -ne 0 ]]; then
    die "需要 root（或 sudo）执行；只预览不做改动请加 --dry-run"
fi

[[ -d "${REPO_ROOT}/src/web" ]] || die "找不到仓库源码：${REPO_ROOT}/src/web"

PROD_HOME="/home/judge"
if [[ -d "${PROD_HOME}/etc" ]]; then
    log "检测到生产实例：${PROD_HOME}（本脚本不会修改它）"
else
    warn "未检测到 ${PROD_HOME}/etc，确认这是否为预期的开发机"
fi

if [[ "${JUDGE_HOME}" == "${PROD_HOME}" ]]; then
    die "--home 不能指向生产目录 ${PROD_HOME}"
fi
if [[ "${WEBROOT}" == "${PROD_HOME}/src/web" ]]; then
    die "--webroot 不能指向生产 Web 目录"
fi
if [[ "${DB_NAME}" == "jol" && "${DRY_RUN}" -eq 0 ]]; then
    die "拒绝使用生产库名 jol，请换一个库名"
fi

gen_pass() {
    local pw
    # 子 shell 内关闭 pipefail：head 取够字符后关闭管道，tr 会收到 SIGPIPE，
    # 开着 pipefail 会让整条赋值语句返回非 0 并被 set -e 静默终止。
    pw="$(set +o pipefail; LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom 2>/dev/null | head -c "${1:-24}")"
    printf '%s' "${pw}"
}

if [[ "${DRY_RUN}" -eq 1 ]]; then
    [[ -n "${DB_PASS}" ]] || DB_PASS="dryrunpass"
    [[ -n "${ADMIN_PASS}" ]] || ADMIN_PASS="dryrunadmin"
else
    if [[ -f "${CRED_FILE}" ]]; then
        [[ -n "${DB_PASS}" ]] || DB_PASS="$(awk -F= '/^DB_PASS=/{print $2; exit}' "${CRED_FILE}")"
        [[ -n "${ADMIN_PASS}" ]] || ADMIN_PASS="$(awk -F= '/^ADMIN_PASS=/{print $2; exit}' "${CRED_FILE}")"
    fi
    [[ -n "${DB_PASS}" ]] || DB_PASS="$(gen_pass 24)"
    [[ -n "${ADMIN_PASS}" ]] || ADMIN_PASS="$(gen_pass 16)"
fi

# 仅用于需要特权或会改变系统状态的动作；文件本身照常写入（便于 --dry-run 预览）
run() {
    if [[ "${DRY_RUN}" -eq 1 ]]; then
        printf '  [dry-run] %s\n' "$*"
        return 0
    fi
    "$@"
}

# --dry-run 时把 /etc 下的配置写到预览目录，便于先看内容再执行
emit_conf() {
    local target="$1"
    if [[ "${DRY_RUN}" -eq 1 ]]; then
        local preview="${PREVIEW_DIR:-${JUDGE_HOME}/dryrun-preview}${target}"
        mkdir -p "$(dirname "${preview}")"
        log "  [dry-run] 预览 ${target} -> ${preview}"
        tee "${preview}" >/dev/null
    else
        tee "${target}" >/dev/null
    fi
}

port_busy() { [[ -n "$(ss -H -lntu "sport = :$1" 2>/dev/null)" ]]; }
if port_busy "${PORT}"; then
    die "TCP 端口 ${PORT} 已被占用"
fi
if port_busy "${UDP_PORT}"; then
    die "UDP 端口 ${UDP_PORT} 已被占用"
fi

# 提前暴露环境问题，避免跑到一半才失败
if [[ "${DRY_RUN}" -eq 0 ]]; then
    for cmd in mysql nginx php make g++ install systemctl ss; do
        command -v "${cmd}" >/dev/null 2>&1 || die "缺少命令：${cmd}"
    done
    mysql --protocol=socket -e 'SELECT 1' >/dev/null 2>&1 \
        || die "无法以 root 连接 MariaDB（unix_socket 认证失败）。请确认用 sudo 执行，且 mariadb 服务正常"
fi

PHP_VER="$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;' 2>/dev/null || echo 8.1)"
PHP_SOCK_DEV="/run/php/php${PHP_VER}-fpm-dev.sock"
SESSION_DIR="/var/lib/php/sessions-${DB_NAME}"
UNIT_NAME="hustoj-judged-${DB_NAME//_/-}"
NGINX_SITE="myoj-dev.conf"

log "端口：HTTP 127.0.0.1:${PORT} / UDP ${UDP_PORT}"
log "数据库：${DB_NAME}（用户 ${DB_USER}）"
log "判题目录：${JUDGE_HOME}（并发 ${RUNNERS}）"
log "Web 根：${WEBROOT}"

########################################
# 1. 判题主目录与数据目录
########################################
log "创建判题主目录结构"
mkdir -p \
    "${JUDGE_HOME}/etc" \
    "${JUDGE_HOME}/data" \
    "${JUDGE_HOME}/log" \
    "${JUDGE_HOME}/backup" \
    "${JUDGE_HOME}/problem_pdf"

for ((i = 0; i < RUNNERS; i++)); do
    mkdir -p "${JUDGE_HOME}/run${i}"
done

# judged 需要 src/web/cron.php：软链到仓库，避免复制一份会漂移的代码
ln -sfn "${REPO_ROOT}/src" "${JUDGE_HOME}/src"

run chown root:root "${JUDGE_HOME}/etc"
run chown -R www-data:www-data "${JUDGE_HOME}/data" "${JUDGE_HOME}/problem_pdf"
run chmod 751 "${JUDGE_HOME}/data"
run chmod 750 "${JUDGE_HOME}/problem_pdf"
run chmod 700 "${JUDGE_HOME}/backup"

if id -u judge >/dev/null 2>&1; then
    for ((i = 0; i < RUNNERS; i++)); do
        run chown judge:judge "${JUDGE_HOME}/run${i}"
    done
else
    warn "judge 用户不存在，run* 目录属主未调整（生产机应已存在 uid 1536 的 judge）"
fi

########################################
# 2. 判题配置
########################################
JUDGE_CONF="${JUDGE_HOME}/etc/judge.conf"
log "写入 ${JUDGE_CONF}"
cp -f "${REPO_ROOT}/src/install/judge.conf" "${JUDGE_CONF}"
cp -f "${REPO_ROOT}/src/install/java0.policy" "${JUDGE_HOME}/etc/java0.policy"

sed -i \
    -e "s#^OJ_HOST_NAME=.*#OJ_HOST_NAME=127.0.0.1#" \
    -e "s#^OJ_USER_NAME=.*#OJ_USER_NAME=${DB_USER}#" \
    -e "s#^OJ_PASSWORD=.*#OJ_PASSWORD=${DB_PASS}#" \
    -e "s#^OJ_DB_NAME=.*#OJ_DB_NAME=${DB_NAME}#" \
    -e "s#^OJ_PORT_NUMBER=.*#OJ_PORT_NUMBER=3306#" \
    -e "s#^OJ_RUNNING=.*#OJ_RUNNING=${RUNNERS}#" \
    -e "s#^OJ_UDP_PORT=.*#OJ_UDP_PORT=${UDP_PORT}#" \
    -e "s#^OJ_HTTP_BASEURL=.*#OJ_HTTP_BASEURL=http://127.0.0.1:${PORT}/#" \
    -e "s#^OJ_COMPILE_CHROOT=.*#OJ_COMPILE_CHROOT=0#" \
    -e "s#^OJ_PYTHON_FREE=.*#OJ_PYTHON_FREE=1#" \
    -e "s#^OJ_USE_DOCKER=.*#OJ_USE_DOCKER=0#" \
    -e "s#^OJ_INTERNAL_CLIENT=.*#OJ_INTERNAL_CLIENT=0#" \
    -e "s#^OJ_LANG_SET=.*#OJ_LANG_SET=0,1,2,3,4,5,6,7,8,9,10,12,13,14,15,16,17,18,19,20,21,22#" \
    "${JUDGE_CONF}"

# 指向开发专用二进制，绝不覆盖生产 /usr/bin/judge_client
if grep -q '^OJ_CLIENT_PATH=' "${JUDGE_CONF}"; then
    sed -i "s#^OJ_CLIENT_PATH=.*#OJ_CLIENT_PATH=${BIN_DIR}/judge_client-dev#" "${JUDGE_CONF}"
else
    printf 'OJ_CLIENT_PATH=%s/judge_client-dev\n' "${BIN_DIR}" >> "${JUDGE_CONF}"
fi

run chmod 700 "${JUDGE_CONF}"

########################################
# 3. Web 配置（仓库内，已被 .gitignore 忽略）
########################################
WEB_CONF="${WEBROOT}/include/db_info.inc.php"
log "生成 ${WEB_CONF}"
if [[ -f "${WEB_CONF}" && "${DRY_RUN}" -eq 0 ]]; then
    backup="${WEB_CONF}.bak.$(date +%Y%m%d-%H%M%S)"
    cp -a "${WEB_CONF}" "${backup}"
    warn "已存在 db_info.inc.php，原文件备份到 ${backup}"
fi
cp -f "${WEBROOT}/include/db_info.inc.php.example" "${WEB_CONF}"

sed -i \
    -e "s#static \$DB_HOST = '.*';#static \$DB_HOST = '127.0.0.1';#" \
    -e "s#static \$DB_NAME = '.*';#static \$DB_NAME = '${DB_NAME}';#" \
    -e "s#static \$DB_USER = '.*';#static \$DB_USER = '${DB_USER}';#" \
    -e "s#static \$DB_PASS = '.*';#static \$DB_PASS = '${DB_PASS}';#" \
    -e "s#static \$OJ_NAME = '.*';#static \$OJ_NAME = '${OJ_NAME}';#" \
    -e "s#static \$OJ_DATA = '.*';#static \$OJ_DATA = '${JUDGE_HOME}/data';#" \
    -e "s#static \$OJ_UDPPORT = .*;#static \$OJ_UDPPORT = ${UDP_PORT};#" \
    -e "s#static \$OJ_MEMCACHE = .*;#static \$OJ_MEMCACHE = false;#" \
    -e "s#static \$OJ_ADMIN = '.*';#static \$OJ_ADMIN = '${ADMIN_USER}@localhost';#" \
    "${WEB_CONF}"

run chown www-data:www-data "${WEB_CONF}"
run chmod 640 "${WEB_CONF}"

mkdir -p "${WEBROOT}/upload" "${WEBROOT}/cache"
run chown -R www-data:www-data "${WEBROOT}/upload" "${WEBROOT}/cache"

########################################
# 4. 编译开发专用判题二进制
########################################
if [[ "${DO_BUILD}" -eq 1 ]]; then
    log "编译 judged 与 judge_client 到 ${BIN_DIR}（不覆盖 /usr/bin）"
    if [[ "${DRY_RUN}" -eq 0 ]]; then
        # 只编所需目标：默认目标会顺带重编仓库中被跟踪的 judged.http 与 judgehub
        ( cd "${REPO_ROOT}/src/core/judged" && make judged ) \
            || die "judged 编译失败（缺 g++ 或 libmariadb-dev？）"
        ( cd "${REPO_ROOT}/src/core/judge_client" && make judge_client ) \
            || die "judge_client 编译失败（缺 g++ 或 libmariadb-dev？）"
        install -m 755 "${REPO_ROOT}/src/core/judged/judged" "${BIN_DIR}/judged-dev"
        install -m 755 "${REPO_ROOT}/src/core/judge_client/judge_client" "${BIN_DIR}/judge_client-dev"
    else
        log "  [dry-run] make && install judged-dev / judge_client-dev 到 ${BIN_DIR}"
    fi
else
    log "跳过编译（--no-build），使用已有的 ${BIN_DIR}/judged-dev"
fi

########################################
# 5. PHP-FPM 独立 pool
########################################
log "写入 PHP-FPM pool myoj-dev（独立 socket / session / 日志）"
emit_conf "/etc/php/${PHP_VER}/fpm/pool.d/myoj-dev.conf" <<EOF
[myoj-dev]
user = www-data
group = www-data
listen = ${PHP_SOCK_DEV}
listen.owner = www-data
listen.group = www-data
listen.mode = 0660
pm = ondemand
pm.max_children = 8
pm.process_idle_timeout = 10s
pm.max_requests = 500
php_admin_value[session.save_path] = ${SESSION_DIR}
php_admin_value[error_log] = /var/log/php${PHP_VER}-fpm-myoj-dev.log
php_admin_flag[log_errors] = on
EOF

run mkdir -p "${SESSION_DIR}"
run chown www-data:www-data "${SESSION_DIR}"
run chmod 1733 "${SESSION_DIR}"

# FPM worker 以 www-data 身份写 error_log，目录不可写会导致日志丢失
PHP_DEV_LOG="/var/log/php${PHP_VER}-fpm-myoj-dev.log"
run touch "${PHP_DEV_LOG}"
run chown www-data:www-data "${PHP_DEV_LOG}"
run chmod 640 "${PHP_DEV_LOG}"

########################################
# 6. nginx 独立 server 块（仅本机）
########################################
log "写入 nginx 站点 ${NGINX_SITE}（127.0.0.1:${PORT}）"
emit_conf "/etc/nginx/sites-available/${NGINX_SITE}" <<EOF
server {
    listen 127.0.0.1:${PORT};
    server_name localhost;

    root ${WEBROOT};
    index index.php index.html;
    client_max_body_size 500m;

    access_log /var/log/nginx/myoj-dev.access.log;
    error_log  /var/log/nginx/myoj-dev.error.log;

    location / {
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    location ~ \.php\$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:${PHP_SOCK_DEV};
        fastcgi_buffer_size 256k;
        fastcgi_buffers 32 64k;
    }

    location ~ /\.(?!well-known).* {
        deny all;
    }
}
EOF

run ln -sfn "/etc/nginx/sites-available/${NGINX_SITE}" "/etc/nginx/sites-enabled/${NGINX_SITE}"

########################################
# 7. systemd 独立单元
########################################
log "写入 systemd 单元 ${UNIT_NAME}"
emit_conf "/etc/systemd/system/${UNIT_NAME}.service" <<EOF
[Unit]
Description=HUSTOJ Judge Daemon (dev instance ${DB_NAME})
After=network.target mariadb.service
Requires=mariadb.service

[Service]
Type=forking
PIDFile=${JUDGE_HOME}/etc/judge.pid
User=root
WorkingDirectory=${JUDGE_HOME}
Environment=HOME=${JUDGE_HOME}
Environment=LANG=zh_CN.UTF-8
Environment=LANGUAGE=zh_CN:zh
ExecStart=${BIN_DIR}/judged-dev ${JUDGE_HOME}
Restart=on-failure
RestartSec=2
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

########################################
# 8. 数据库
########################################
if [[ "${DRY_RUN}" -eq 0 ]]; then
    log "创建数据库与用户"
    mysql --protocol=socket <<SQL
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
SQL

    table_count="$(mysql -Nse "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${DB_NAME}'")"
    if [[ "${table_count}" == "0" ]]; then
        log "导入表结构（db.sql 中的库名替换为 ${DB_NAME}）"
        sed -E \
            -e "s/^create database if not exists [A-Za-z0-9_]+ *;/CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\`;/I" \
            -e "s/^use [A-Za-z0-9_]+ *;/USE \`${DB_NAME}\`;/I" \
            "${REPO_ROOT}/src/install/db.sql" | mysql "${DB_NAME}"

        mysql "${DB_NAME}" <<'SQL'
ALTER TABLE users ADD COLUMN IF NOT EXISTS employee_num varchar(30) NOT NULL DEFAULT '' AFTER school;
SQL
    else
        warn "库 ${DB_NAME} 已有 ${table_count} 张表，跳过建表导入"
    fi

    log "创建开发管理员 ${ADMIN_USER}"
    admin_hash="$(php -r '$p=md5($argv[1]); $salt=substr(sha1(random_bytes(16)),0,4); echo base64_encode(sha1($p.$salt,true).$salt);' "${ADMIN_PASS}")"
    mysql "${DB_NAME}" <<SQL
INSERT INTO users (
    user_id, email, submit, solved, defunct, ip, accesstime, volume, language, password,
    reg_time, expiry_date, nick, school, employee_num, group_name, activecode
) VALUES (
    '${ADMIN_USER}', '${ADMIN_USER}@localhost', 0, 0, 'N', '127.0.0.1', NOW(), 1, 1, '${admin_hash}',
    NOW(), '2099-01-01', 'Developer', '', '', '', ''
)
ON DUPLICATE KEY UPDATE
    email=VALUES(email), password=VALUES(password), employee_num=VALUES(employee_num),
    defunct='N', expiry_date='2099-01-01';
DELETE FROM privilege WHERE user_id='${ADMIN_USER}' AND rightstr IN ('administrator','source_browser');
INSERT INTO privilege(user_id, rightstr, valuestr, defunct) VALUES
    ('${ADMIN_USER}', 'administrator', 'true', 'N'),
    ('${ADMIN_USER}', 'source_browser', 'true', 'N');
SQL
else
    log "[dry-run] 跳过建库、建用户、导入表结构"
fi

########################################
# 9. 生效
########################################
if [[ "${DRY_RUN}" -eq 0 ]]; then
    log "校验并重载 nginx"
    nginx -t
    systemctl reload nginx

    log "重载 php-fpm（reload，不中断生产请求）"
    systemctl reload "php${PHP_VER}-fpm"

    log "启动开发判题服务"
    systemctl daemon-reload
    systemctl enable "${UNIT_NAME}" >/dev/null 2>&1 || true
    systemctl restart "${UNIT_NAME}"

    umask 077
    cat > "${CRED_FILE}" <<EOF
# HUSTOJ 开发实例凭据（$(date '+%F %T')）
WEB=http://127.0.0.1:${PORT}/
DB_NAME=${DB_NAME}
DB_USER=${DB_USER}
DB_PASS=${DB_PASS}
ADMIN_USER=${ADMIN_USER}
ADMIN_PASS=${ADMIN_PASS}
JUDGE_HOME=${JUDGE_HOME}
UNIT=${UNIT_NAME}
EOF
    chmod 600 "${CRED_FILE}"
fi

cat <<EOF

========================================
开发实例就绪
========================================
访问地址   : http://127.0.0.1:${PORT}/  （仅本机）
管理员     : ${ADMIN_USER} / ${ADMIN_PASS}
数据库     : ${DB_NAME}（用户 ${DB_USER}）
判题目录   : ${JUDGE_HOME}（并发 ${RUNNERS}，UDP ${UDP_PORT}）
判题二进制 : ${BIN_DIR}/judged-dev, ${BIN_DIR}/judge_client-dev
服务名     : ${UNIT_NAME}
凭据文件   : ${CRED_FILE}

验证:
  curl -I http://127.0.0.1:${PORT}/
  systemctl status ${UNIT_NAME} --no-pager
  tail -n 30 ${JUDGE_HOME}/log/judge.log
  mysql -Nse "select count(*) from ${DB_NAME}.solution"

生产实例未改动:
  nginx：/etc/nginx/sites-available/hustoj.conf
  服务：hustoj-judged.service
  二进制：/usr/bin/judged、/usr/bin/judge_client
  数据库：jol
EOF
