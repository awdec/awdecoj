# 判题测试夹具

用于本地 D3 验收的诊断提交，全部提交到 P1001（A + B Problem）：

| 文件 | 期望 verdict | 说明 |
|---|---|---|
| `ac.cpp` | AC | 正确求和，通过全部测试点 |
| `wa.cpp` | WA | 正常退出但没有输出 |
| `ce.cpp` | CE | 语法错误，展示截断后的编译日志 |
| `tle.cpp` | TLE | 无限循环，触发 CPU/时钟限制 |
| `mle.cpp` | MLE | 写入超过 256 MiB，触发内存限制 |
| `re.cpp` | RE | 空指针写入，进程异常结束 |

启动完整开发环境（go-judge + Worker + API）后运行：

```bash
make verify-judge
```

脚本会使用同一个匿名会话创建提交并轮询到 FINISHED；只有 6 个 verdict 全部匹配才返回成功。
这些夹具只用于本地诊断，不是练习题的一部分。
