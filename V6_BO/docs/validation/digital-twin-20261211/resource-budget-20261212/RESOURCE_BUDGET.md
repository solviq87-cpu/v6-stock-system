# 少做空算，保留可恢复的研究

建议收口后暂停没有新合法数据的隔离轮询，收到合格新证据再沿原单次入口恢复。此建议不修改正式策略、不减少原80项/452条件、不删除失败样本，也不新建watch、主机或服务。本文件只读源码和既有记录；没有发信号、运行业务/测试、查询行情或升级f55。随后root已沿原机制停止两隔离进程，实际回执另列如下；这不改变先前自然轮询记录的截点。

已停止隔离进程的固定版本为`f55d4b06d91a45575d09675e4e01d9be595cf2ee`。配置、实测记录和未实施建议在[resource-budget.json](resource-budget.json)分列，26份源/证据记录精确SHA；私有元数据仅保存身份与必要派生事实，未复制token、私有访问标识或行情正文。

## 哪些资源限制已经存在

| 资源 | 已有配置/规则 | 真实边界 |
|---|---|---|
| CPU | 两隔离进程启动记录均为nice10 | 调度优先级较低，不是硬CPU配额，也未证明生产宿主的资源保留；本轮不测当前CPU百分比 |
| 内存 | Node `--max-old-space-size=256` | 只限V8老生代，不限全部RSS、原生缓冲和子进程；无新峰值采样，不承诺进程总内存≤256MiB |
| 网络 | 既有启动记录标记原内核禁外联；研究服务只监听localhost，研究/交易/通知权限均关闭 | 不依赖外部模型API。允许本地只读服务并不代表供应商接通；本轮未发网络请求 |
| 历史任务 | 现有私有计划为5证券、每日上限5；实际一次tick最多1任务 | 保留原15分钟冷启动、失败退避15分钟至6小时、同taskKey最多3次预留；不通过重启清零预算 |
| 时间 | 归档监控300000ms轮询；因子agent一轮完成后再等300000ms | 现代码没有整轮硬超时。旧实验的15/30/55秒时限不适用于常驻进程，也不承诺SIGTERM固定秒数完成 |
| 并发 | monitor单inFlight、同输出目录持有原kernel guard；原history tick/因子执行有各自锁 | owner仍应只启一个对应实例。因子锁保护执行期间，不等于新建了跨所有业务的全局调度器 |
| 读取 | 监控行情输入30MiB、计划1MiB；源码观察单文件1MiB/总16MiB/最多1024项 | 原归档明确256MiB读取预算是另一条合同，不能扩大运行输入30MiB门槛 |
| 持久化 | 原workspace最多2000事件、单事件2MiB、总128MiB；知识记录500/撤回500；诊断目录256件 | 达限背压、留旧记录，不删历史求运行。agent目录原规则最多2000条目；本文件不提高任何额度 |

生产业务优先。隔离研究没有足够证据时应等待输入，而非降低门禁或扩大负载。nice10、低频和有界文件各解决一部分资源问题，不能合称完整生产SLA已经认证。

## 已有实测告诉了什么

f55保存的自然回执截至`2026-12-12T11:56:25.072Z`：检查3次、成功计算1次；最后一轮`consumerReused=true`，知识新增处理0、复用4。此前另一份更早回执也记录3次检查、新计算0。它们是各自记录截点，不是最新实时性能监测。

本次只读因子stdout已知前35977字节，前缀SHA为`0f5261862f4e54afaff9b0efa3399a0cb545b24f0eca70573c17c61ca4a2cf6f`：101条完整JSON中3条needs-data、98条unchanged，captureDays全部为0，没有ready/completed研究记录。原始日志可能继续追加，因此这里只绑定该前缀，不把当前整文件当永久不变。模型开关记录为disabled；没有新训练的结论来自本段状态和原门禁，不能由“关闭模型”推导所有未来研究都不会计算。

未变输入复用仍会唤醒timer、读取/校验档案和源码。`newComputations=0`不等于CPU、磁盘IO和内存成本为0；这正是暂停空轮询的价值。本文件没有新测稳态CPU、RSS峰值或每轮IO量。

## 停止和恢复沿原程序

- 归档监控的SIGTERM/SIGINT调用原`monitor.close()`：先停唯一timer/server，拒绝新runOnce，再等已开始的inFlight drain，即使server close失败也先等待任务收尾，最后释放writer guard。
- 因子agent的原stop清除下一次setTimeout；已启动异步任务继续按原流程结算，core在finally释放锁。它没有另一个强制取消或固定退出时限接口。中断时的pending意图保留；原恢复只对账该意图，不在同一次恢复里再派新工。
- `plan.paused=true`或`dailyLimit=0`只暂停归档工作，原timer仍醒，独立factor轮询也不会因此自动停。若目标是省掉空轮询，需由原owner按准确进程身份停止两个隔离进程；本文件不发送信号。

停止前后保留固定f55源码、原配置、预算、日志、状态、pending和原journal/失败记录，原`.guard`不删、旧`.lock`不绕过。恢复沿原`archive-monitor.main`的`--once`或既有watch合同，以及`factor-research-agent.js once|watch`的原配置/`--apply`合同；先通过原身份/权限/同日时点/成熟/OOS门禁，再由唯一owner启动。旧一次性激活脚本含“停旧PID”动作，不是可盲目重跑的恢复工具。

正式入口源码中未发现对这两个DTL CLI或localhost ops路径的直接引用；f55是独立Node进程、私有输入/输出和本地研究服务。暂停会使该隔离服务和研究更新停止，已落盘成果仍保留。本结论是明确源码范围，不冒真实生产全链运行认证。没有发现必须新增A工程才能沿原接口停止的阻断；真实宿主生产QoS、Cloud持久卷/资源期限与跨机恢复仍属原A/OPS边界，未由本文签认。

## 磁盘回收只退役可替代副本

既有归一化实际工具记录：[cloud-storage-headroom-20261212.json](https://github.com/solviq87-cpu/v6-stock-system/blob/280ada14/V6_BO/docs/validation/digital-twin-20261211/resume-20261212/cloud-storage-headroom-20261212.json)。新full checkout在可用空间显示233M时触发ENOSPC，失败checkout由Git自动移除。原owner先核重复review副本clean、无untracked且已是远端09fe祖先，再只退役工作目录；保留branch/Git objects/远端代码/全部实验raw及失败。另一个已核clean副本通过switch和rename复用，没有新full copy。回收后df显示538M，f55未改。显示值不是精确字节，原stderr未单独保存，本记录也不代表生产磁盘事故或存储压力实验。

后续继续复用已有工作树，低磁盘余量时不新建full checkout，不删除唯一证据、失败样本、活跃runtime或原档案换空间。新增实验仅按原有身份做增量保存，已单独保存的包不重复嵌套多份。

优先按需执行、事件到达后消费合格输入；这是一项未由本文实施的资源建议，不是新增调度服务。若仍需watch，沿原低频和门禁，不做无意义重复回测。会员/API权益变化不应影响离线程序本身，但Cloud停机、存储期限或主机停止仍会使本环境停止；不新增付费资源，不承诺会员到期后永久免费常驻。


## 原owner实际停止已另留证

root核对固定f55 HEAD/clean、两个进程的cwd/脚本/startTicks后，仅向这两个隔离进程发送原SIGTERM。原`value-closeout-runtime-stop-20261212/stop-receipt.json` SHA为`f4fb1303c3685582a7c796c5678a7fb69d2c7ff759fd5c6993df94535052c29a`；before/after身份回执SHA也独立登记在JSON。

两进程结果均为Linux状态Z、waitstatus/exitStatus/terminationSignal均0，表示已退出、待父进程回收，不能再称运行。没有强杀、重启、新计算、生产操作、token或环境读取。原74个workspace前缀SHA全保、新增0；仅保存4份stdout/stderr和1份ops状态，共5份可变原件。配置、预算、旧immutable记录仅按依赖保留。

恢复仍须原固定source/config/pending/预算及新合法输入或明确启用动作；不运行含旧PID停止动作的一次性launcher。本文没有自动恢复或另启服务。

## 旧档案覆盖到哪里

本次只读120成员、5,772,436字节旧74delta包的manifest，未下载或重包正文：包SHA为`21aacfd9a45c88bb67f74bf106de86535197ab79505e051b698d7424b5ccd44c`，manifest SHA为`46b7755c5d1197c214e834e9f918b7ed54530233ae583c18978c63295b667c23`。它直接包含workspace49–74，1–48是对两个前包的unchanged引用；完整74链是依赖并集，并非这个tar自己包含全部正文。

agent事件4–6在delta包内，1–3是前包引用。事件7 `event-00000007-b593586c06f3.json`不在该manifest或unchanged引用中，已立即通知原owner，随后它在新停止检查点只补存这一份原字节：1003字节、SHA `878948b204c622d8a1602742a160b615141d4eb672bbb87713ba053ba5c1c79f`，与停后身份记录严格匹配。补存回执`preservation-supplement-event7.json` SHA为`a9e607f8f1362527e9e9ff38c08881f2a1778608a6fdf3f8f39e541a10d31304`；原停止回执f4fb保持不变，没有第二次停止或实验。不能把7个事件全部写成已经被旧包覆盖，也不重复前6条或74份正文；此处不对尚未检查的其他档案作全局缺失断言。
