# 原24执行契约静态补正（未运行）

root/next只读复核7b571308后发现：旧launcher在业务child退出0但绑定源码前后不同的情况下，仅记录sourceUnchanged=false，外层仍return0。此为准备工具执行契约缺口，尚无业务运行，不能说实验已经出现过该失败。

本次只修改launcher：

- 保留原实际child `exitCode`，另存同值 `businessExitCode`；原业务非零仍原样返回。
- 原业务0且源码不同，保存 `effectiveExitCode=1` 与 `BOUND_SOURCE_CHANGED_DURING_GROUP`，外层返回1拒收；不能用业务0掩盖身份失配。
- 新私有写入前 `os.umask(0o077)`；清洁环境字典去掉HOME字段，既不继承其正文也不覆盖系统HOME，其他任务变量保持。

原7b launcher确定性gzip、原plan原字节分别存 `study-v1.py.gz` / `plan-draft-v1.json`，SHA在 `execution-contract-revision.json`；更早语法红v0仍原样保留。child、804006字节人工fixture、192源绑定、原server片段、阈值、资源/网络隔离与同窗条件均未改，没有新控制。

当前只执行Python语法解析及静态摘要核对，业务/命名空间/网络预检0；不是源码变动负控或实验已通过。需要root与next按本次新plan/launcher摘要重新静审并发唯一组批准后，才可启动一次有界组。原批准与旧摘要不能复用。
