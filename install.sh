#!/usr/bin/env bash

set -euo pipefail
umask 022

SOURCE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
INSTALL_HOME="/home/judge"
JUDGE_USER="judge"
JUDGE_UID="1536"
WEB_USER="www-data"
DB_NAME="${OJ_DB_NAME:-jol}"
DB_USER="${OJ_DB_USER:-hustoj}"
DB_PASS="${OJ_DB_PASS:-}"
ADMIN_USER="${OJ_ADMIN_USER:-admin}"
ADMIN_PASS="${OJ_ADMIN_PASS:-}"
ADMIN_EMAIL="${OJ_ADMIN_EMAIL:-admin@localhost}"
ADMIN_EMPLOYEE_NUM="${OJ_ADMIN_EMPLOYEE_NUM:-000000}"
PHP_SOCKET=""
PHP_VER=""
MEMCACHE_ENABLED="0"
SUPPORTED_LANG_SET="0,1,2,3,4,5,6,7,8,9,10,12,13,14,15,16,17,18,19,20,21,22"
STATE_DIR="/var/lib/hustoj-install-state"
PACKAGE_BEFORE_FILE="${STATE_DIR}/packages-before.txt"
PACKAGE_MANIFEST="${STATE_DIR}/packages-installed-by-deploy.txt"
METADATA_FILE="${STATE_DIR}/deployment.env"
JUDGE_USER_CREATED="0"
DATABASE_CREATED="0"
DB_USER_CREATED="0"
INSTALL_HOME_CREATED="0"

log() {
    printf '[INFO] %s\n' "$*"
}

warn() {
    printf '[WARN] %s\n' "$*" >&2
}

die() {
    printf '[ERROR] %s\n' "$*" >&2
    exit 1
}

run() {
    log "$*"
    "$@"
}

random_alnum() {
    # 先取固定字节再过滤截取，避免 head 提前退出使 tr 收到 SIGPIPE（pipefail 下会终止脚本）
    head -c 512 /dev/urandom | tr -dc 'A-Za-z0-9' | cut -c "1-${1:-24}"
}

require_root() {
    if [[ "${EUID}" -ne 0 ]]; then
        die "请使用 root 运行：sudo bash install.sh"
    fi
}

check_platform() {
    if [[ ! -f /etc/os-release ]]; then
        die "无法识别当前系统，请确认是 Ubuntu。"
    fi

    # shellcheck disable=SC1091
    . /etc/os-release

    if [[ "${ID:-}" != "ubuntu" ]]; then
        die "当前脚本仅支持 Ubuntu，新系统请使用 Ubuntu 22.04/24.04。"
    fi

    case "${VERSION_ID:-}" in
        22.04|24.04)
            ;;
        *)
            warn "当前 Ubuntu 版本是 ${VERSION_ID:-unknown}，脚本按 Ubuntu 22.04/24.04 逻辑执行，可能需要你做少量手工调整。"
            ;;
    esac
}

validate_inputs() {
    [[ -n "${DB_NAME}" ]] || die "OJ_DB_NAME 不能为空"
    [[ -n "${DB_USER}" ]] || die "OJ_DB_USER 不能为空"
    [[ -n "${ADMIN_USER}" ]] || die "OJ_ADMIN_USER 不能为空"

    if [[ -z "${DB_PASS}" ]]; then
        DB_PASS="$(random_alnum 30)"
    fi
    if [[ -z "${ADMIN_PASS}" ]]; then
        ADMIN_PASS="$(random_alnum 20)"
    fi

    [[ "${DB_NAME}" =~ ^[A-Za-z0-9_]+$ ]] || die "OJ_DB_NAME 仅允许字母、数字、下划线"
    [[ "${DB_USER}" =~ ^[A-Za-z0-9_]+$ ]] || die "OJ_DB_USER 仅允许字母、数字、下划线"
    [[ "${ADMIN_USER}" =~ ^[A-Za-z0-9_-]+$ ]] || die "OJ_ADMIN_USER 仅允许字母、数字、下划线、短横线"
    [[ "${DB_PASS}" =~ ^[A-Za-z0-9]+$ ]] || die "OJ_DB_PASS 当前仅允许字母和数字"
    [[ "${ADMIN_PASS}" =~ ^[A-Za-z0-9]+$ ]] || die "OJ_ADMIN_PASS 当前仅允许字母和数字"
    # 以下两项会拼入 SQL，限制字符集防止引号破坏语句
    [[ "${ADMIN_EMAIL}" =~ ^[A-Za-z0-9._@+-]+$ ]] || die "OJ_ADMIN_EMAIL 仅允许字母、数字及 . _ @ + -"
    [[ "${ADMIN_EMPLOYEE_NUM}" =~ ^[A-Za-z0-9]+$ ]] || die "OJ_ADMIN_EMPLOYEE_NUM 仅允许字母和数字"
}

capture_deployment_state() {
    install -d -m 700 "${STATE_DIR}"

    # 重复部署时继承首次部署的创建标志与包清单，避免受管卸载丢失记录
    if [[ -r "${METADATA_FILE}" ]]; then
        local key value
        while IFS='=' read -r key value; do
            case "${key}" in
                DATABASE_CREATED) if [[ "${value}" == 1 ]]; then DATABASE_CREATED=1; fi ;;
                DB_USER_CREATED) if [[ "${value}" == 1 ]]; then DB_USER_CREATED=1; fi ;;
                JUDGE_USER_CREATED) if [[ "${value}" == 1 ]]; then JUDGE_USER_CREATED=1; fi ;;
                INSTALL_HOME_CREATED) if [[ "${value}" == 1 ]]; then INSTALL_HOME_CREATED=1; fi ;;
            esac
        done < "${METADATA_FILE}"
    fi
    if [[ -r "${PACKAGE_MANIFEST}" ]]; then
        cp -f "${PACKAGE_MANIFEST}" "${STATE_DIR}/packages-previous.txt"
    else
        : > "${STATE_DIR}/packages-previous.txt"
    fi

    dpkg-query -W -f='${binary:Package}\t${db:Status-Status}\n' 2>/dev/null \
        | awk -F '\t' '$2 == "installed" { print $1 }' | LC_ALL=C sort -u > "${PACKAGE_BEFORE_FILE}"

    if ! id -u "${JUDGE_USER}" >/dev/null 2>&1; then
        JUDGE_USER_CREATED=1
    fi
    if [[ ! -d "${INSTALL_HOME}" ]]; then
        INSTALL_HOME_CREATED=1
    fi
}

write_deployment_state() {
    local package_after_file="${STATE_DIR}/packages-after.txt"
    local package_new_file="${STATE_DIR}/packages-new.txt"
    dpkg-query -W -f='${binary:Package}\t${db:Status-Status}\n' 2>/dev/null \
        | awk -F '\t' '$2 == "installed" { print $1 }' | LC_ALL=C sort -u > "${package_after_file}"
    LC_ALL=C comm -13 "${PACKAGE_BEFORE_FILE}" "${package_after_file}" > "${package_new_file}"
    LC_ALL=C sort -u "${STATE_DIR}/packages-previous.txt" "${package_new_file}" > "${PACKAGE_MANIFEST}"
    rm -f "${package_after_file}" "${PACKAGE_BEFORE_FILE}" "${package_new_file}" "${STATE_DIR}/packages-previous.txt"

    cat > "${METADATA_FILE}" <<EOF
INSTALL_HOME=${INSTALL_HOME}
DB_NAME=${DB_NAME}
DB_USER=${DB_USER}
DATABASE_CREATED=${DATABASE_CREATED}
DB_USER_CREATED=${DB_USER_CREATED}
JUDGE_USER_CREATED=${JUDGE_USER_CREATED}
INSTALL_HOME_CREATED=${INSTALL_HOME_CREATED}
EOF
    chmod 600 "${METADATA_FILE}" "${PACKAGE_MANIFEST}"
}

sync_project() {
    if [[ "${SOURCE_ROOT}" == "${INSTALL_HOME}" ]]; then
        log "项目已位于 ${INSTALL_HOME}，跳过代码同步。"
        return
    fi

    log "正在把仓库镜像同步到 ${INSTALL_HOME}（保留数据与运行时配置）。"
    mkdir -p "${INSTALL_HOME}"

    # 镜像同步会删除目标端多余的代码文件（如目录重组前的旧页面）；
    # 运行时数据与配置必须排除，rsync 对排除项不做删除。
    # 开发期产物（代理指令、内部文档、工作报告）不部署到生产服务器。
    rsync -a --delete \
        --exclude='.git' \
        --exclude='node_modules' \
        --exclude='/AGENTS.md' \
        --exclude='/docs/' \
        --exclude='/report/' \
        --exclude='/data/' \
        --exclude='/etc/' \
        --exclude='/run*/' \
        --exclude='/log/' \
        --exclude='/backup/' \
        --exclude='/problem_pdf/' \
        --exclude='/client*.pid' \
        --exclude='*.swp' \
        --exclude='*.swo' \
        --exclude='/src/web/include/db_info.inc.php' \
        --exclude='/src/web/upload/' \
        --exclude='/src/web/admin/msg/' \
        --exclude='/src/web/image/bg.url' \
        --exclude='/src/web/SaaS/' \
        "${SOURCE_ROOT}/" "${INSTALL_HOME}/"

    # upload/ 整体排除以保护用户上传内容，仅补防目录列表的空 index.html
    if [[ ! -f "${INSTALL_HOME}/src/web/upload/index.html" ]]; then
        install -D -m 644 "${SOURCE_ROOT}/src/web/upload/index.html" \
            "${INSTALL_HOME}/src/web/upload/index.html"
    fi

    # 排除项不会触发删除，旧部署落地的开发期产物需定点清理
    rm -rf -- "${INSTALL_HOME}/AGENTS.md" "${INSTALL_HOME}/docs" "${INSTALL_HOME}/report"
}

check_source_tree() {
    local required_paths=(
        "${SOURCE_ROOT}/src/web/include/db_info.inc.php.example"
        "${SOURCE_ROOT}/src/install/db.sql"
        "${SOURCE_ROOT}/src/install/judge.conf"
        "${SOURCE_ROOT}/src/install/java0.policy"
        "${SOURCE_ROOT}/src/core/make.sh"
    )
    local path
    for path in "${required_paths[@]}"; do
        [[ -e "${path}" ]] || die "项目文件不完整，缺少: ${path}"
    done
}

prepare_apt() {
    export DEBIAN_FRONTEND=noninteractive
    run apt-get update
    run apt-get install -y software-properties-common ca-certificates curl wget gnupg lsb-release
    add-apt-repository -y universe >/dev/null 2>&1 || true
    add-apt-repository -y multiverse >/dev/null 2>&1 || true
    add-apt-repository -y restricted >/dev/null 2>&1 || true
    run apt-get update
}

install_packages() {
    local required_packages=(
        bzip2
        build-essential
        clang
        cron
        flex
        fp-compiler
        gcc
        g++
        gnucobol
        gnustep-make
        golang-go
        gfortran
        guile-3.0
        libgnustep-base-dev
        lua5.4
        make
        mariadb-client
        mariadb-server
        memcached
        mono-devel
        nginx
        nodejs
        octave
        perl
        php-apcu
        php-cli
        php-common
        php-curl
        php-fpm
        php-gd
        php-intl
        php-mbstring
        php-memcache
        php-memcached
        php-mysql
        php-soap
        php-xml
        php-yaml
        php-zip
        pkg-config
        python3
        python3-bs4
        python3-requests
        r-base
        rsync
        ruby
        sqlite3
        unzip
        zip
    )

    run apt-get install -y "${required_packages[@]}"
    
    if apt-get install -y libmariadb-dev >/dev/null 2>&1; then
    	log "已安装 libmariadb-dev。"
    elif apt-get install -y default-libmysqlclient-dev >/dev/null 2>&1; then
        log "已安装 default-libmysqlclient-dev。"
    else
        die "数据库客户端开发包安装失败，请检查 apt 源或 held packages。"
    fi


    if apt-get install -y similarity-tester >/dev/null 2>&1; then
        log "已安装 similarity-tester。"
    else
        warn "similarity-tester 安装失败，将使用源码编译的相似度工具。"
    fi
}

ensure_commands() {
    if [[ -x /usr/bin/mcs && ! -e /usr/bin/gmcs ]]; then
        ln -sf /usr/bin/mcs /usr/bin/gmcs
    fi

    if [[ ! -x /usr/bin/lua && -x /usr/bin/lua5.4 ]]; then
        ln -sf /usr/bin/lua5.4 /usr/bin/lua
    fi
    if [[ ! -x /usr/bin/luac && -x /usr/bin/luac5.4 ]]; then
        ln -sf /usr/bin/luac5.4 /usr/bin/luac
    fi
    if [[ ! -x /usr/bin/f95 && -x /usr/bin/gfortran ]]; then
        ln -sf /usr/bin/gfortran /usr/bin/f95
    fi
}

ensure_judge_user() {
    if id -u "${JUDGE_USER}" >/dev/null 2>&1; then
        local current_uid
        current_uid="$(id -u "${JUDGE_USER}")"
        # judge_client 沙箱硬编码 setuid(1536)，UID 不一致会把选手代码切到错误用户
        [[ "${current_uid}" == "${JUDGE_UID}" ]] || die "judge 用户当前 UID 为 ${current_uid}，判题核心要求 ${JUDGE_UID}。请先手工调整 UID 后重试。"
        usermod -s /usr/sbin/nologin "${JUDGE_USER}" || true
        return
    fi

    if getent passwd "${JUDGE_UID}" >/dev/null 2>&1; then
        die "UID ${JUDGE_UID} 已被其他用户占用（$(getent passwd "${JUDGE_UID}" | cut -d: -f1)），判题核心要求 judge 用户 UID 为 ${JUDGE_UID}。请先释放该 UID 后重试。"
    fi
    run useradd -m -u "${JUDGE_UID}" -s /usr/sbin/nologin "${JUDGE_USER}"
}

prepare_directories() {
    mkdir -p \
        "${INSTALL_HOME}/etc" \
        "${INSTALL_HOME}/data" \
        "${INSTALL_HOME}/backup" \
        "${INSTALL_HOME}/log" \
        "${INSTALL_HOME}/problem_pdf" \
        "${INSTALL_HOME}/src/web/upload" \
        /var/log/hustoj

    local cpu_count
    cpu_count="$(nproc)"
    for ((i = 0; i < cpu_count; i++)); do
        mkdir -p "${INSTALL_HOME}/run${i}"
        chown "${JUDGE_USER}:${JUDGE_USER}" "${INSTALL_HOME}/run${i}"
    done

    chown -R root:root "${INSTALL_HOME}/etc"
    chown -R "${WEB_USER}:${WEB_USER}" "${INSTALL_HOME}/src/web"
    chown -R "${WEB_USER}:${WEB_USER}" "${INSTALL_HOME}/problem_pdf"
    # judge 用户（选手代码运行身份）不得读取测试数据；SPJ 需要的临时授权由 judge_client 按需授予并回收
    chown "${WEB_USER}:${WEB_USER}" "${INSTALL_HOME}/data"
    chmod 751 "${INSTALL_HOME}/data"
    if [[ -d "${INSTALL_HOME}/data" ]]; then
        find "${INSTALL_HOME}/data" -mindepth 1 -type d -exec chmod 751 {} +
        find "${INSTALL_HOME}/data" -type f -exec chmod 640 {} +
        find "${INSTALL_HOME}/data" -mindepth 1 -exec chgrp "${WEB_USER}" {} +
    fi
    chown -R "${WEB_USER}:${WEB_USER}" /var/log/hustoj
    chmod 750 "${INSTALL_HOME}/problem_pdf"
    chmod 700 "${INSTALL_HOME}/backup"
    chmod +x "${INSTALL_HOME}"/src/install/*.sh
    chmod +x "${INSTALL_HOME}/src/core/make.sh"
}

configure_php_runtime() {
    PHP_VER="$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')"
    PHP_SOCKET="/run/php/php${PHP_VER}-fpm.sock"
    if [[ ! -S "${PHP_SOCKET}" ]]; then
        local detected_socket
        detected_socket="$(find /run/php -maxdepth 1 -name 'php*-fpm.sock' | head -n 1 || true)"
        if [[ -n "${detected_socket}" ]]; then
            PHP_SOCKET="${detected_socket}"
        fi
    fi

    local php_ini="/etc/php/${PHP_VER}/fpm/php.ini"
    local www_conf="/etc/php/${PHP_VER}/fpm/pool.d/www.conf"

    sed -i "s#^upload_max_filesize = .*#upload_max_filesize = 500M#g" "${php_ini}"
    sed -i "s#^post_max_size = .*#post_max_size = 500M#g" "${php_ini}"
    sed -i "s#^;date.timezone =#date.timezone = Asia/Shanghai#g" "${php_ini}"
    grep -q '^cgi.fix_pathinfo=0$' "${php_ini}" || echo 'cgi.fix_pathinfo=0' >> "${php_ini}"
    grep -q '^opcache.jit_buffer_size=' "${php_ini}" || echo 'opcache.jit_buffer_size=16M' >> "${php_ini}"

    sed -i "s#^;request_terminate_timeout = .*#request_terminate_timeout = 128#g" "${www_conf}"
    sed -i "s#^pm.max_children = .*#pm.max_children = 128#g" "${www_conf}"
    sed -i "s#^;listen.backlog = .*#listen.backlog = 4096#g" "${www_conf}"
}

configure_nginx() {
    cat > /etc/nginx/sites-available/hustoj.conf <<EOF
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    root ${INSTALL_HOME}/src/web;
    index index.php index.html;
    client_max_body_size 500m;

    access_log /var/log/nginx/hustoj.access.log;
    error_log /var/log/nginx/hustoj.error.log;

    location / {
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:${PHP_SOCKET};
        fastcgi_buffer_size 256k;
        fastcgi_buffers 32 64k;
    }

    location ~ /\.(?!well-known).* {
        deny all;
    }
}
EOF

    rm -f /etc/nginx/sites-enabled/default
    ln -sf /etc/nginx/sites-available/hustoj.conf /etc/nginx/sites-enabled/hustoj.conf
}

ensure_database() {
    systemctl enable mariadb >/dev/null 2>&1 || true
    systemctl start mariadb

    local db_exists
    db_exists="$(mysql -Nse "SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME='${DB_NAME}'" || true)"
    if [[ "${db_exists}" != "${DB_NAME}" ]]; then
        DATABASE_CREATED="1"
        log "首次初始化数据库 ${DB_NAME}。"
        sed \
            -e "s/^create database if not exists jol[[:space:]]*;/create database if not exists \`${DB_NAME}\` ;/I" \
            -e "s/^use jol[[:space:]]*;/use \`${DB_NAME}\`;/I" \
            "${INSTALL_HOME}/src/install/db.sql" | mysql
    else
        log "数据库 ${DB_NAME} 已存在，跳过原始导入。"
    fi

    local db_user_exists
    db_user_exists="$(mysql -Nse "SELECT User FROM mysql.user WHERE User='${DB_USER}' AND Host='localhost'" || true)"
    if [[ "${db_user_exists}" != "${DB_USER}" ]]; then
        DB_USER_CREATED="1"
    fi

    mysql <<EOF
CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY '${DB_PASS}';
GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost';
FLUSH PRIVILEGES;
EOF
}

apply_schema_fixes() {
    mysql "${DB_NAME}" <<'EOF'
ALTER TABLE users ADD COLUMN IF NOT EXISTS employee_num varchar(30) NOT NULL DEFAULT '' AFTER school;
UPDATE solution SET result=0, pass_rate=0 WHERE result=14 AND problem_id>0;
DELETE FROM news WHERE title="题单模板" OR content LIKE "%[plist=%";
EOF
}

configure_judge_conf() {
    cp -f "${INSTALL_HOME}/src/install/java0.policy" "${INSTALL_HOME}/etc/java0.policy"
    cp -f "${INSTALL_HOME}/src/install/judge.conf" "${INSTALL_HOME}/etc/judge.conf"

    local cpu_count
    cpu_count="$(nproc)"
    local compensation
    compensation="$(awk -F: '/cpu MHz/ {sum += $2; cnt += 1} END {if (cnt > 0) printf "%.2f", (sum / cnt) / 2500; else print "1.00"}' /proc/cpuinfo)"
    [[ -n "${compensation}" ]] || compensation="1.00"

    sed -i "s#^OJ_HOST_NAME=.*#OJ_HOST_NAME=127.0.0.1#g" "${INSTALL_HOME}/etc/judge.conf"
    sed -i "s#^OJ_USER_NAME=.*#OJ_USER_NAME=${DB_USER}#g" "${INSTALL_HOME}/etc/judge.conf"
    sed -i "s#^OJ_PASSWORD=.*#OJ_PASSWORD=${DB_PASS}#g" "${INSTALL_HOME}/etc/judge.conf"
    sed -i "s#^OJ_DB_NAME=.*#OJ_DB_NAME=${DB_NAME}#g" "${INSTALL_HOME}/etc/judge.conf"
    sed -i "s#^OJ_PORT_NUMBER=.*#OJ_PORT_NUMBER=3306#g" "${INSTALL_HOME}/etc/judge.conf"
    sed -i "s#^OJ_RUNNING=.*#OJ_RUNNING=${cpu_count}#g" "${INSTALL_HOME}/etc/judge.conf"
    # 编译子进程已 setuid 到 judge，且测试数据对 judge 不可读，故不启用编译 chroot（扩展语言兼容性差）
    sed -i "s#^OJ_COMPILE_CHROOT=.*#OJ_COMPILE_CHROOT=0#g" "${INSTALL_HOME}/etc/judge.conf"
    # Python chroot 运行时拷贝已适配现代 Ubuntu，但尚未在部署实例实测，默认保持免 chroot；验证后可改 OJ_PYTHON_FREE=0
    sed -i "s#^OJ_PYTHON_FREE=.*#OJ_PYTHON_FREE=1#g" "${INSTALL_HOME}/etc/judge.conf"
    sed -i "s#^OJ_LANG_SET=.*#OJ_LANG_SET=${SUPPORTED_LANG_SET}#g" "${INSTALL_HOME}/etc/judge.conf"
    sed -i "s#^OJ_CPU_COMPENSATION=.*#OJ_CPU_COMPENSATION=${compensation}#g" "${INSTALL_HOME}/etc/judge.conf"
    sed -i "s#^OJ_USE_DOCKER=.*#OJ_USE_DOCKER=0#g" "${INSTALL_HOME}/etc/judge.conf"
    sed -i "s#^OJ_INTERNAL_CLIENT=.*#OJ_INTERNAL_CLIENT=0#g" "${INSTALL_HOME}/etc/judge.conf"
    sed -i "s#^OJ_DOCKER_PATH=.*#OJ_DOCKER_PATH=/usr/bin/docker#g" "${INSTALL_HOME}/etc/judge.conf"

    chmod 700 "${INSTALL_HOME}/etc/judge.conf"
}

configure_web_config() {
    if [[ ! -f "${INSTALL_HOME}/src/web/include/db_info.inc.php" ]]; then
        cp "${INSTALL_HOME}/src/web/include/db_info.inc.php.example" "${INSTALL_HOME}/src/web/include/db_info.inc.php"
    fi

    if php -m | grep -qi '^memcache$'; then
        MEMCACHE_ENABLED="1"
    else
        MEMCACHE_ENABLED="0"
    fi

    sed -i "s#static \$DB_HOST = '.*';#static \$DB_HOST = '127.0.0.1';#g" "${INSTALL_HOME}/src/web/include/db_info.inc.php"
    sed -i "s#static \$DB_NAME = '.*';#static \$DB_NAME = '${DB_NAME}';#g" "${INSTALL_HOME}/src/web/include/db_info.inc.php"
    sed -i "s#static \$DB_USER = '.*';#static \$DB_USER = '${DB_USER}';#g" "${INSTALL_HOME}/src/web/include/db_info.inc.php"
    sed -i "s#static \$DB_PASS = '.*';#static \$DB_PASS = '${DB_PASS}';#g" "${INSTALL_HOME}/src/web/include/db_info.inc.php"
    sed -i "s#static \$OJ_DATA = '.*';#static \$OJ_DATA = '${INSTALL_HOME}/data';#g" "${INSTALL_HOME}/src/web/include/db_info.inc.php"
    if [[ "${MEMCACHE_ENABLED}" == "1" ]]; then
        sed -i "s#static \$OJ_MEMCACHE = .*;#static \$OJ_MEMCACHE = true;#g" "${INSTALL_HOME}/src/web/include/db_info.inc.php"
    else
        sed -i "s#static \$OJ_MEMCACHE = .*;#static \$OJ_MEMCACHE = false;#g" "${INSTALL_HOME}/src/web/include/db_info.inc.php"
    fi
    sed -i "s#static \$OJ_MEMSERVER = '.*';#static \$OJ_MEMSERVER = '127.0.0.1';#g" "${INSTALL_HOME}/src/web/include/db_info.inc.php"
    sed -i "s#static \$OJ_MEMPORT = .*;#static \$OJ_MEMPORT = 11211;#g" "${INSTALL_HOME}/src/web/include/db_info.inc.php"

    chmod 640 "${INSTALL_HOME}/src/web/include/db_info.inc.php"
    chown "${WEB_USER}:${WEB_USER}" "${INSTALL_HOME}/src/web/include/db_info.inc.php"
}

create_admin_account() {
    local admin_exists
    admin_exists="$(mysql -Nse "SELECT user_id FROM \`${DB_NAME}\`.users WHERE user_id='${ADMIN_USER}' LIMIT 1" || true)"
    if [[ "${admin_exists}" == "${ADMIN_USER}" && -z "${OJ_ADMIN_PASS:-}" ]]; then
        log "管理员 ${ADMIN_USER} 已存在，保留原密码。"
    else
        local admin_hash
        admin_hash="$(php -r '$password = md5($argv[1]); $salt = substr(sha1(random_bytes(16)), 0, 4); echo base64_encode(sha1($password . $salt, true) . $salt);' "${ADMIN_PASS}")"

        mysql "${DB_NAME}" <<EOF
INSERT INTO users (
    user_id, email, submit, solved, defunct, ip, accesstime, volume, language, password,
    reg_time, expiry_date, nick, school, employee_num, group_name, activecode
) VALUES (
    '${ADMIN_USER}', '${ADMIN_EMAIL}', 0, 0, 'N', '127.0.0.1', NOW(), 1, 1, '${admin_hash}',
    NOW(), '2099-01-01', 'Administrator', '', '${ADMIN_EMPLOYEE_NUM}', '', ''
)
ON DUPLICATE KEY UPDATE
    email=VALUES(email),
    password=VALUES(password),
    employee_num=VALUES(employee_num),
    defunct='N',
    expiry_date='2099-01-01';

DELETE FROM privilege WHERE user_id='${ADMIN_USER}' AND rightstr IN ('administrator', 'source_browser');
INSERT INTO privilege(user_id, rightstr, valuestr, defunct) VALUES
    ('${ADMIN_USER}', 'administrator', 'true', 'N'),
    ('${ADMIN_USER}', 'source_browser', 'true', 'N');
EOF
    fi
}

build_core() {
    (
        cd "${INSTALL_HOME}/src/core"
        ./make.sh
    )
}

install_systemd_service() {
    # 单元文件使用 zh_CN.UTF-8，需先生成 locale，否则 judged 中文日志乱码
    if command -v locale-gen >/dev/null 2>&1; then
        locale-gen zh_CN.UTF-8 >/dev/null 2>&1 || warn "zh_CN.UTF-8 locale 生成失败，judged 日志中文可能显示异常。"
    fi

    cat > /etc/systemd/system/hustoj-judged.service <<EOF
[Unit]
Description=HUSTOJ Judge Daemon
After=network.target mariadb.service
Requires=mariadb.service

[Service]
Type=forking
PIDFile=${INSTALL_HOME}/etc/judge.pid
User=root
WorkingDirectory=${INSTALL_HOME}
Environment=HOME=${INSTALL_HOME}
Environment=LANG=zh_CN.UTF-8
Environment=LANGUAGE=zh_CN:zh
ExecStart=/usr/bin/judged
Restart=on-failure
RestartSec=2
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

    systemctl daemon-reload
    systemctl enable hustoj-judged
}

configure_cron() {
    cat > /etc/cron.d/hustoj <<EOF
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
1 0 * * * root ${INSTALL_HOME}/src/install/bak.sh >/dev/null 2>&1
0 * * * * root ${INSTALL_HOME}/src/install/oomsaver.sh >/dev/null 2>&1
0 0 * * * root /usr/bin/php ${INSTALL_HOME}/src/install/settle.php >/dev/null 2>&1
EOF
}

restart_services() {
    systemctl enable cron nginx "php${PHP_VER}-fpm" mariadb memcached >/dev/null 2>&1 || true
    systemctl restart "php${PHP_VER}-fpm"
    systemctl restart nginx
    systemctl restart mariadb
    systemctl restart memcached || true
    systemctl restart cron
    systemctl restart hustoj-judged
}

print_summary() {
    local ip_addr
    ip_addr="$(hostname -I 2>/dev/null | awk '{print $1}')"
    [[ -n "${ip_addr}" ]] || ip_addr="127.0.0.1"

    cat <<EOF

========================================
安装完成
========================================
项目目录: ${INSTALL_HOME}
访问地址: http://${ip_addr}/
数据库名: ${DB_NAME}
数据库用户: ${DB_USER}
数据库密码: ${DB_PASS}
管理员账号: ${ADMIN_USER}
管理员密码: ${ADMIN_PASS}
判题模式: 本机判题

已自动做的兼容处理:
1. 当前仓库已强制部署到 /home/judge。
2. 已补齐 OJ 基础字段和数据表。
3. 已自动创建管理员账号，无需再手工注册 admin。
4. 默认只开放脚本已补齐运行时的语言集合；FreeBasic、Scratch3、Cangjie 未默认启用。

建议检查:
1. systemctl status hustoj-judged --no-pager
2. systemctl status nginx mariadb php${PHP_VER}-fpm --no-pager
3. tail -n 50 /var/log/nginx/hustoj.error.log

EOF
}

main() {
    require_root
    check_platform
    validate_inputs
    check_source_tree
    capture_deployment_state
    prepare_apt
    install_packages
    ensure_commands
    sync_project
    cd "${INSTALL_HOME}"
    ensure_judge_user
    prepare_directories
    configure_php_runtime
    configure_nginx
    ensure_database
    apply_schema_fixes
    configure_judge_conf
    configure_web_config
    create_admin_account
    build_core
    install_systemd_service
    configure_cron
    restart_services
    write_deployment_state
    print_summary
}

main "$@"
