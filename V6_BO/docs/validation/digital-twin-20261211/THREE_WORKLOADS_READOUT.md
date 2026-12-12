# 原66.a/c/d：这次实际运行说明了什么

本次仅一次人工数据的有限组件竞争组，状态为`passed-limited-three-actual-workloads`，exit0、未超时、没有业务重试。原始计划、运行结果、stdout/stderr及工具身份原字节保留；此页只是把已有结果解释成中文，新增业务计算0。

|原编号|实际输入处理|实际结果|
|---|---|---|
|66.a 实时行情资源竞争|32次真实localhost HTTP人工Tencent格式wire，原parse、validateSnapshot与analyze|32接受、0拒绝；手转股1000→100000，单路证据始终insufficient/canTrade=false|
|66.c 历史回测资源竞争|原replayPaperAccount，6只人工股票各96根自然日bar，原默认参数/费用/风控/原扫描器|65个真实signals、65条equity；0订单/0成交；原provenance及账户对账通过，不称真实收益|
|66.d 学习任务资源竞争|12份原fixture输入经原判断生成、原journal保存、原知识登记及原知识消费|12判断/12知识登记/12有效消费；每个消费保留4条反证，journal24事件；训练与自动晋级均0|

行情没有跑完整`createPublicMarket.sync`，没有伪造response.url绕redirect门禁，localhost人工wire不代表供应商或正式实时接通。它在orchestrator处理；backtest映射原research槽256MiB，知识任务映射原learning-runtime槽192MiB，都是新私有preload中的实验角色映射，不证明正式caller已这样接线。

原知识fixture的源码本身声明synthetic only。其接口provider字段沿原合同保持，未移除任何原负面标记或改变原准入/时钟/CAS；原实际函数接受了本次人工数据并形成知识引用，绝不据此称12个真实市场学习样本或训练效果。未知、反证和无成交都保留。

## 实际时间与资源观察

原算法任务区间包含调用前输入指纹、原函数执行与结果序列化/保存，不是函数专属纯CPU性能。启动barrier仅协调开工，不计工作量。所有时标为同一机器hrtime纳秒，原记录如下：

|任务|开始ns|结束ns|实际CPU观察|
|---|---|---|---|
|行情处理组|116257340240454|116258261366447|orchestrator user57191µs/system25711µs，包含transport、IPC、采样，不是纯parser成本|
|原历史回放任务|116257348497367|116257846817049|线程user14/system3 ticks|
|原判断/知识任务|116257344085136|116259505491773|线程user122/system31 ticks|

**16次完整quote操作落在两个worker实际任务区间内**，每次quote之后的原budget与原任务状态采样也实际看到background active2、两个算法已经开始且尚无结果。不是仅把进程名字放在同一个配置中。

两worker就绪时原共享预算为2槽/声明448MiB；第三个public-factor准入探测被原规则拒绝。这个探测发生在barrier释放前，只证明原预算边界，不当CPU负载。最终research/learning及risk active均0。没有改变原预算/正式默认规则。

服务RSS采样262次，最大171592KiB；orchestrator最大89076KiB，分别保存。服务512MiB采样停止阈值未触发，不是硬RSS上限或生产峰值。wait4 maxRSS172076KiB为另一个退出后口径，不能与两个进程采样相加冒同时峰值。进程观测跨度3.562156385秒，退出后取证核对另计0.075828299秒；Node实际UTC15:05:39.743—15:05:43.219。

没有空载对照，不能量化CPU竞争引起的净延迟，也不认证所有生产SLA。人工自然日不是交易所日历；声明未认证的人工成员区间不是完整PIT证券主数据；没有真实交易、行情收益、正式成熟复盘或统计显著性结论。

## 原件与可复用入口

- [原计划](three-workloads-baseline-plan.json)、[实际结果](three-workloads-baseline-result.json)、[原运行回执](three-workloads-baseline-run-receipt.json)。
- [原始生成的中文](THREE_WORKLOADS_BASELINE.md)保留原哈希；本页另存，不修改已跑工具或原件。
- 只读核验：`python3 V6_BO/docs/validation/digital-twin-20261211/three-workloads.py --check baseline`。只读取已有hash/trace，不再次启动Node、服务或原算法。
- `--run baseline`不可覆盖已有run-id；没有自动重试或调参找结果机制。

Git基线`80621b1ceee3683159f8a98e9d1514f4997a878b`；1739份所选源代码/静态资产在实际副本启动前及清理前核对，源文件前后不变，不冒任意动态依赖/内存的全闭包认证。原helper/core/test和当前f55/受检树未改。

fresh user+network namespace只有lo up、无外网路由且实际ENETUNREACH负控通过；原server仍保seccomp出站禁令。原始wire、人工回放报告、知识journal、完整stdout/stderr与copy差异只存0700私有档案。80成员本地包的size/hash见[元数据](three-workloads-baseline-private-package.json)，未上传远端、服务下载解包或跨机恢复，不承诺Cloud停止后的持久性。

本次外API0、真实数据0、付费/模型调用0、Feishu0、真实交易0、生产动作0，原正式策略、权重、权限和门禁均保持。源码/必要语法与既有源身份检查完成，未把全仓API静态审计或全量CI塞进业务预算；正式组合门禁由原root/C统一执行。
