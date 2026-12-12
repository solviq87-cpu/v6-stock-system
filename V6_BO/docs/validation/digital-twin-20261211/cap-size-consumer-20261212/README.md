# 原40.a：冻结特征容量消费者与缺数接续

本批完成一个实际可运行的薄消费者，复用原采集文件、研究日志、锁及容量函数，未新建采集器、数据库、常驻服务或工作台。一次新接线控制组12/12通过，退出0；**所有输入均为人工负面合同控制，容量模型调用0次，真实市场样本0，原40.a尚未验收**。原528d九行标签机制组仍未运行。

## 已实际接通的入口

`consumer.cjs`的`makeCapacityOperations({captureDir,signalDay,liquidityFile,journalRoot,settings})`返回单次`runOnce()`和`status()`。它读取原`factor-eod-capture.filesFor`指定的`cohort-日期.json`、`features-日期.json`、`receipt-日期.json`，并读取另一个明确指定的PIT量额输入文件。既有`factor-eod-capture once|watch`继续负责采集；本消费者不启动watch，不读取或改动f55。

原`continuous-research-ops.makeOperations`硬接`makeBundle/verifyBundle`四体系回放，原`runRegisteredExperiment`也强校验四体系报告，没有通用容量runner口。本消费者没有将容量报告伪装成四体系结果；仅复用其“单次消费/缺数等待/身份去重”交互形状。正式continuous runner/HTTP/UI/生产调度没有接入新类型，未来若需正式调度由原C执行线处理。

持久化直接使用原`research-workspace-store`的diagnostic事件、SHA链、requestId幂等、0700目录与0600原子事件发布；并发由原`account-process-lock`负责。不是第二套实验注册系统。版本身份同时绑定原`sourceObservation`指纹、新消费者源码SHA、配置及四份输入的原字节SHA；同一输入跨进程复用，文件新增或版本变化产生新身份，恢复原字节可找回原证据。任何已登记但无完整结果的身份会停止自动重放，保留给人工审查。

## 数据门禁与真正可补跑的分支

缺文件、原冻结特征/采集回执不通过、同源同日不一致、缺合格总市值、缺前日量额/单位、缺已知交易日历边、时点或修订不可用、完整规模分组不成立时，保存`needs-data`与明确原因，容量调用0。不用缺额补零，不借未来资料回填。符号链接及无效读取被拒绝，旧已保存状态不被伪装为新成功。

合格路径已经实现，但尚无符合条件的真实联合cohort供本批运行：

1. 原`verifyEpisode`与原`freezeCohort`重建核对原特征、信号身份及原采集回执。
2. 原`normalizeSizeEvidence`接受同source/dataset/day/knownAt的总市值CNY证据；人工/撤回/冲突标记保持拒绝。流通市值和委托资金不能改称总市值。
3. 同一来源的PIT量额与原信号连接，原`sizeReferenceDays`必须给出已知且无冲突的相邻交易日；原`dailyModelClock`检查完整、时点及已收修订。前日量为正整数股，成交额为正CNY，价格未复权，原source/dataVersion/evidenceId齐全。
4. 原完整cohort `buildSizePartition`按信号时点总市值分组；原最小数量、缺项与并列门禁不变。
5. 资格全部成立后才登记、逐原信号调用原`capacityScenarios`，价格取原冻结baselineClose。分组附在原容量结果外层，规模不是模型输入；显示费用、冲击、现金缓冲和估计数量，结果不称成交或收益。
6. 成功结果和失败部分输出保留在原日志；同identity/source version重复调用不再计算，输入补齐后可由同单次入口补跑。**该正向分支目前只有实现与静态检查，尚未用合格真实输入执行，不能冒实证。**

独立PIT量额文件合同为`schemaVersion:1`、`mode:dtl-capacity-point-in-time-input`、原`featureFingerprint`、`signalDay`、`feed`、原日历证据及`rows`。每行以`symbol+signalId`唯一连接，`prior`需明确`date/source/datasetId/dataVersion/evidenceId/volume/amount/volumeUnit/amountUnit/priceBasis/evidenceKind/firstKnownAt/knownAt/availableAt`。完整episode、cap及量额必须同源；跨来源不得静默拼接。没有新增供应商入口，合法来源由原供数执行线提供。

输出仍明确`originalModelConsumesSize=false`、分组在模型之外、观察性而非因果、真实规模效应不可识别。`capitalLevels`只是委托预算。数量估计即便等于目标数量，也必须检查原`cashBufferRequired`，不能称“已成交且付得起”。每次最多1000个“原信号×资金档”输出单元，仅为隔离日志容量预算，不修改原策略或成交门槛。

## 本次实际结果与中文解释

唯一新接线组实际2.2572924479900394秒，business/effective退出均0，未超时；89个固定Git依赖与新工具/计划前后字节未变化。退出后wait4记录maxRSS103968KiB、user1.388205秒、sys0.838207秒；这是该wrapper/Node子进程的口径，不是全主机或所有并行进程内存之和。

| 实际控制 | 观察结果 |
|---|---|
| 四输入尚未导入 | 原日志保存缺数原因，模型调用0 |
| 缺数输入重复 | 复用原事件，不追加重复事件 |
| 新Node进程重读 | 从原严格日志恢复同eventHash，不重新计算 |
| 原采集器运行人工六证券夹具 | 实际发布原三份文件，消费者识别只剩量额文件缺失 |
| 随后导入人工量额 | 产生新身份；仍缺六份合格总市值，人工标记与时点拒绝保留，调用0 |
| 重启后同不完整cohort | 复用原缺数证据 |
| 新数据版本且成交额缺失 | 新身份保存明确缺额，不补零 |
| 恢复原输入字节 | 找回较早原缺数事件，不重复研究 |
| 异源/错日/未知成交额 | 明确缺项，不调用模型 |
| 符号链接输入 | 发布前拒绝，原事件数量不变 |
| 输出指向源码树/参与率超原域 | 均拒绝，未写源码/未改原规则 |
| 最终原严格日志核验 | 5条全部needs-data，零容量结果/训练/真实样本 |

原采集器的`source=imported`是原测试合同字段；本次人工数据使用明确`dtl-synthetic-contract-only`来源身份和负面标记，不是供应商真实包、真实历史时点冻结或用途许可认证。没有删除人工市值标记来制造正向资格，没有运行旧1071容量、旧回放或原528d标签对照。

[summary.json](summary.json)是派生摘要。[publication.json](publication.json)逐件绑定六份原始输出和回执的确定性gzip。原退出、完整stdout/stderr、再次进程输出、原结果均未改写。原件私有保全入口见[preservation-receipt.json](preservation-receipt.json)，不含私有访问凭据。

## 复用与复核

在原合法feature episode及PIT量额齐备后，可由原操作方单次调用以下薄入口，或import后调用`runOnce`；它不是新常驻调度器：

```bash
node consumer.cjs once <原私有capture目录> <YYYY-MM-DD> <同源PIT量额JSON> <新隔离journal目录>
node consumer.cjs status <原私有capture目录> <YYYY-MM-DD> <同源PIT量额JSON> <同一隔离journal目录>
```

静态/原件复核（不跑Node或业务）：

```bash
python verify_public.py
python verify_public.py --git-source
```

`--git-source`额外读取固定528d历史Git blob，本地已验证；浅克隆若缺对象应先沿原历史源码归档机制恢复，不联网fetch或借当前不同版本追认。正式发布、生产、原C容量/调度接口、正式策略/权限/UI均未修改，费用和外部API调用为0。

后续最小显式原tick caller已追加并另做6个新控制，见[HOOK.md](HOOK.md)。这里的12组原件未重跑；没有长期部署或f55启用。

独审三类接续边界已另行修复及新增定向控制，见[BOUNDARY_REVIEW.md](BOUNDARY_REVIEW.md)。原v1源码/12与6组原件保留，未重跑。
