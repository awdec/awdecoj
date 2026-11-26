# 判题诊断夹具（`tests/judge-fixtures/`）

用于 `make verify-judge` 在真实 `go-judge` 沙箱中验证 C++20 与 Python 3 的全部判题结论及安全边界（针对 `P1001 A + B Problem`）：

## C++20 夹具
- `ac.cpp`：`AC`（6/6 通过）
- `wa.cpp`：`WA`（输出不一致）
- `ce.cpp`：`CE`（语法错误，验证去敏与 16 KiB 截断日志）
- `tle.cpp`：`TLE`（死循环触发 CPU 时间限制）
- `mle.cpp`：`MLE`（分配并写入 300 MiB 触发内存限制）
- `re.cpp`：`RE`（空指针解引用触发信号终止）
- `ole.cpp`：`OLE`（连续输出 20 MiB 触发 16 MiB 输出上限）
- `large-binary.cpp`：`AC`（编译产物大于日志限制 64 KiB，验证独立可执行上限）
- `nul-output.cpp`：`WA`（输出 12 MiB `\0` 字节，验证 `\u0000` JSON 转义解码预算）

## Python 3 夹具
- `ac.py`：`AC`（6/6 通过）
- `wa.py`：`WA`（输出错误答案）
- `ce.py`：`CE`（`py_compile` 字节码预检捕获 `SyntaxError`）
- `tle.py`：`TLE`（死循环触发 CPU 时间限制）
- `mle.py`：`MLE`（分配并触碰 300 MiB `bytearray` 触发内存限制）
- `re.py`：`RE`（未捕获异常非零退出）
- `ole.py`：`OLE`（连续输出 20 MiB 触发输出上限）

## `float-eps/` 浮点比较器夹具

用于 `make verify-judge` 在真实 `go-judge` 沙箱中验证 `float_eps` 比较器（`absEps = relEps = 1e-6`）。脚本首次运行时会创建并公开题目 `verify-float-eps`（读入 `a b`，输出 `a / b` 保留九位小数，两个测试点），之后复用：

- `ac.cpp` / `ac.py`：`AC`（2/2 通过，输出与标准答案一致到九位小数）
- `wa.cpp` / `wa.py`：`WA`（只保留四位小数，超出容差）
- `wa_nan.cpp`：`WA`（输出 `nan`，即使与预期同为非数也被拒绝）

> 安全约定：本目录仅存放公开诊断代码，严禁放入任何题目的隐藏测试点数据。
