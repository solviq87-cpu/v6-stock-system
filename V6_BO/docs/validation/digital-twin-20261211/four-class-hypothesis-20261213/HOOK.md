# 原54.a：同一归档监控周期的显式假设接线（一次控制已完成）

基线 `33ee0634c2e3241e6992a7baa47eb61a10959ea7`。已完成的10控制及其首轮失败沿[READOUT.md](READOUT.md)保存，本接线不重跑它们。此次仅修改原DTL `archive-monitor.cjs`，新增本目录4组控制/启动器/计划；未改C core、正式策略、权限、知识或容量合同，没有服务操作。

显式 `--hypotheses-input-manifest` 指向0600私有本地JSON，最大1MiB，仅接受schemaVersion=1、mode=`dtl54-hypotheses-monitor-input`、workspaceRoot及settings。settings复用原消费者窄合同：horizon、feeBps、slippageBps、sellTaxBps，不接受任意模块或runner。journal固定为该monitor输出下的 `hypotheses-workspace`，与原workspace/capacity-workspace并列，不能由manifest指定。

默认未传选项时，不加载/调用假设消费者、不创建假设journal，不向原结果或状态增加假设字段。显式启用时在原cycle中调用固定consumer，实例按manifest原字节复用；相同输入是否耐久复用仍由原consumer判定。暂停计划跳过该调用。非法manifest或消费者错误使用原diagnose保存经原规则脱敏的诊断，返回明确阻塞，不冒成功，也不把可选消费者错误变成原主tick错误；源码guard异常仍按原门禁拒绝。monitorFiles同时绑定本consumer字节，原公共源码身份核查未放宽。

状态只投影状态、updated/reused、identity/eventHash、计数及安全flags，不展开候选、证据引用或源路径。原workspaceView通用diagnostics可带完整payload的既有能力不因此改变。canTrain/autoPromotion/productionApproved固定false，不接K、forecast、timeline或正式训练。一个周期不新建watch、timer、scheduler或外部服务，不启动f55。

## 唯一拟运行4组薄控制

1. 默认：原monitor一次周期，不调用factory/consumer，无新字段或假设目录。
2. 显式：原monitor连续两个周期触达固定factory一次、stub consumer两次；确认只摘要输出和stub身份复用。
3. paused：原monitor一个周期，consumer新增调用0。
4. 失败隔离：原monitor两个周期分别拒非法manifest与明确stub异常，保存诊断，主周期仍返回awaiting-current-projection、lastError=null。

共4组/6周期，使用现有constructor dependencies机制。真实执行的是原createArchiveMonitor/runOnce/drain、pending/paused分支、bounded reader、diagnostic writer、锁和状态投影；history tick/status、native operations及hypothesis factory/consumer是醒目标明的stub。原native/model、实际hypothesis consumer、新行情/采集/API/模型费用均0。第2组的复用只证明hook调用和实例复用，不冒原consumer耐久复用或重启正向。

本组不调用CLI主入口、listen/timer，也不证明投影齐全后的原四体系成功分支或实际后台部署。测试sourceGuard为固定SHA夹具；外层启动器前后核完整冻结绑定，实际require.cache逐项验。完整clean-Git CLI guard另属原入口，本组不冒已运行。真实四类合格样本、候选正向保存及K/timeline正式接线仍未验证，54.a不验收。

计划 `hook-plan.json` 固定唯一run-id与新0700输出，0600文件/O_EXCL，无自动重试。沿原seccomp拒网络及ENETUNREACH负控，不降级；CPU5秒/整组15秒、单核/nice10/core0、Node堆128MiB、每文件2MiB。不是总RSS硬限或生产SLA。源/plan/Node前后漂移或实际加载未绑定源均使有效退出非零；真实失败完整保留。冻结准备时只有Python AST/文件hash元数据，Node/控制/kernel执行0。随后root与独审按准确计划另批唯一组，实际4/4成功，见[HOOK_READOUT.md](HOOK_READOUT.md)。原计划保留冻结时状态，不倒改为结果，也不授权重复运行。
