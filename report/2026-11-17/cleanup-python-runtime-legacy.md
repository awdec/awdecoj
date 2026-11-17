# 清理 Python 判题的 CentOS 时代遗留

## 任务目标

移除 `judge_client` 中 Python 运行时的旧时代遗物：CentOS 专用路径、python2 支持及其探测开关，使 `copy_python_runtime` 适配现代 Ubuntu。

## 所做改动

### src/core/judge_client/judge_client.cc

- **重写 `copy_python_runtime`**（约 83 行 → 16 行）：
  - 删除 CentOS7 abrt 配置拷贝（`/etc/abrt`、`/usr/share/abrt`）。
  - 删除 python2 分支、`/usr/lib64/python3.6`、`/usr/local/lib/python*`、`/usr/include/python*`（运行期不需要头文件）。
  - 删除 lapack/blas/libgfortran.so.3/.4/quadmath 等旧数值库拷贝与 mips glibc-2.27 固定版本拷贝、大段注释掉的死代码。
  - 保留并精简为：`copy_shell_runtime`（提供 /lib、/lib64 绑定挂载，覆盖 libpython 与多架构库目录）+ python3 二进制 + `/usr/lib/python3*` 标准库 + judge 的 passwd 条目 + /dev 只读绑定。
- **移除 `py2` 机制**（三处联动）：
  - 删除 `static int py2=1` 声明。
  - 删除 `get_solution` 中「源码含 python2 字样则切换 python2」的 grep 探测——Ubuntu 22.04/24.04 无 python2，该启发式只会误伤（如注释或字符串中出现 python2 就切到不存在的解释器）。同一块中的 `sed 's/import.*os//g'` 行属现有安全行为，未改动。
  - 运行分支简化为直接 `execle("/usr/bin/python3", ...)`。

### install.sh

- 更新 `OJ_PYTHON_FREE=1` 行的注释：运行时拷贝已适配现代 Ubuntu，默认仍免 chroot，待在部署实例实测后可切换 `OJ_PYTHON_FREE=0` 启用 Python chroot 隔离。

## 验证方式与结果

- `make`（judge_client，MySQL 与 HTTP 两个变体）编译通过，产物已清理。
- grep 确认源码中无 `py2`/`python2` 残留；`CP_Y` 编译命令本就使用 python3，无需改动。
- 在本机 Ubuntu 22.04 验证新函数的路径假设：`/usr/bin/python3*`、`/usr/lib/python3*` 存在；`libpython3.10.so.1.0` 位于 `/lib/x86_64-linux-gnu/`，而 `/lib → usr/lib`，由 `copy_shell_runtime` 的绑定挂载覆盖。
- 挂载清理路径核对：新函数产生的 /dev 与 lib/lib64 挂载均在现有 `umount()` 清理范围内。
- `bash -n install.sh` 通过。

## 遗留问题与后续建议

- `OJ_PYTHON_FREE` 仍为 1（免 chroot）。切换为 0 前需在部署实例实测：Python 提交 AC/WA/RE、标准库与第三方包导入、判题耗时（每次提交需拷贝约数十 MB 标准库到工作目录）。
- `get_solution` 中 `sed 's/import.*os//g'` 是另一处粗糙遗留（会误删含 "os" 子串的合法 import，且拦不住 `from os import ...`）；因涉及现有安全行为，本次未动，建议后续单独评估（ptrace 白名单本就限制 execve，该行价值有限）。
- `copy_shell_runtime` 自身仍有 mips/i386 旧路径与 loongarch 空分支，aarch64/arm 无库拷贝逻辑——本次仅清理 Python 部分，其余语言的运行时拷贝清理可另行安排。