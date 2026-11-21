#!/bin/bash
set -euo pipefail

# 安装目录可覆盖：默认 /usr/bin（生产部署行为不变）；
# 开发第二实例时用 INSTALL_DIR=/usr/local/bin，避免覆盖生产判题二进制。
INSTALL_DIR="${INSTALL_DIR:-/usr/bin}"

cd judged
make
chmod +x judged
cp judged "${INSTALL_DIR}/"
cd ../judge_client
make
chmod +x judge_client
cp judge_client "${INSTALL_DIR}/"

# 相似度检测仅生产部署需要，开发实例装到自定义目录时跳过（不改动系统软件包）
if [[ "${INSTALL_DIR}" == "/usr/bin" ]]; then
    cd ../sim/sim_3_01
    if ! DEBIAN_FRONTEND=noninteractive apt-get install -y similarity-tester; then
        make fresh
        make exes
        chmod +x sim*
        cp sim_c.exe /usr/bin/sim_c
        cp sim_c++.exe /usr/bin/sim_cc
        cp sim_java.exe /usr/bin/sim_java
        cp sim_pasc.exe /usr/bin/sim_pas
        cp sim_text.exe /usr/bin/sim_text
        cp sim_lisp.exe /usr/bin/sim_scm
    fi
    cd ..
    cp sim.sh /usr/bin
    chmod +x /usr/bin/sim.sh
    #ln -fs /usr/bin/sim_c /usr/bin/sim_cc 2>&1 > /dev/null
fi

echo "done! installed to ${INSTALL_DIR}"
