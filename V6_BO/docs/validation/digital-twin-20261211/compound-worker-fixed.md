# 原24/65/66/70：真实CPU、写盘失败与风险读取的有限组合

**实际状态：passed-limited-same-window-combination。** 本组只执行一次，不重跑B31原benchmark；不改原helper/core/test磁盘字节。只在原私有完整服务副本复制的preload加6处可核字节编辑：真实CPU开始/结束与消息区分、私有disk调度、仅指定disk worker临时文件fd的fsync EIO。

人工输入为原factorPayload(100)、1个真实public-factor worker重复128次原analyzePublicFactors；单股40根合成缓存仅用于写盘保护。不是行情、正式策略命中、真实账户或交易样本。原fixed双后台槽/独立risk槽和原worker old-generation192/384/128MiB不改；不使用held/no-op伪造CPU工作。

## 本组实际观测

|字段|实际值|
|---|---|
|主子进程退出|0|
|whole child秒|6.98081|
|退出后wait4 maxRSS KiB|221492|
|私有服务spawn|1|
|准备缓存任务|1|
|同场磁盘尝试|1|
|实际CPU组|1|
|风险HTTP请求|1|
|采样RSS超过512MiB|False|

|原控制条件|实际布尔|
|---|---|
|oneCpuRealFactorJob|True|
|oneDiskTargetEio|True|
|originalDiskBatchDistinguished|True|
|oldCacheBytesAndInode|True|
|noCacheTempRemains|True|
|riskHttpValidWithoutTrading|True|
|oneActualReservedRiskWorker|True|
|allLeasesReleased|True|
|strictSimultaneousFault|True|

重叠结果：`{"cpuAndDisk": true, "cpuAndRisk": true, "diskAndRisk": true, "threeOperationWindow": true, "faultInsideCpu": true, "faultInsideRiskRequest": true, "strictFaultDuringCpuAndRisk": true}`。CPU/磁盘/HTTP统一使用本机process.hrtime.bigint，不改clock；严格组合要求实际EIO瞬间同时落在CPU计算和风险request区间。未重叠保持partial，不能加长负载或重跑凑结果。

实际因子计算完成任务1个，原有效结果重复计数128；这些是合成CPU工作量，不是128个独立市场/策略效果样本。

原磁盘批次返回ok=True，实际saved=0、skipped=1。原API允许批次中逐项跳过，不能把ok:true称这次缓存写入成功；EIO是仅该fd的人工注入，不是生产磁盘根因，也不认证原主动报警已完成。

风险HTTP实际派生响应：`{"startNs": "19887462449216", "endNs": "19888023921093", "httpStatus": 200, "bodyOk": true, "cacheControl": "no-store", "advancedStatus": "observed", "canTrade": false, "writesAccount": false}`；原完整HTTP正文私有留存，未公开token、账户正文或权限资料。

## 安全、资源与保存边界

整体55秒外层、每进程CPU30秒/core0；原服务单CPU亲和，原worker资源声明保留。512MiB为10ms采样停止阈值，不是硬RSS上限、主机峰值或生产性能SLA；wait4是整个orchestrator及其已等待子树资源，不是每条worker单独峰值。

原server先经原kernel deny-network-connect负控制再exec，所有server workers继承外连拒绝；orchestrator只使用原helper硬编码的127.0.0.1/IPC通信，环境清除继承凭据。正常初始化可能尝试外连并被内核拒绝，不能声称从未尝试syscall；本组没有供应商采集成功、真实通知/账户操作、生产或新增费用。

限定copy代理只替换原helper正在复制到全新0700 fixture的preload；限定spawn代理保持原命令/环境/业务参数，仅附加完整stdout/stderr原字节捕获。helper自身last16KiB诊断不是本证据来源；完整原日志、代码前后原字节diff、生成guard、缓存原字节、HTTP全文/错误与源码manifest保留在0700私有归档。公开只派生计数、时点、哈希和标明的错误分类，未公开私密正文。

原fixture.cleanup的SIGKILL只用于结束本隔离服务，不冒人为崩溃研究或真实SIGABRT/OOM原因。若timeout/资源停止，外层仅按本组记录的PID启动tick/进程组身份清理本隔离服务，不接触其他进程。

本组即使limited通过，也只证明这个CPU+单次磁盘EIO+一次riskHTTP组合。没有极端全市场、网络限流、资金缺失、队列洪峰、cache过期、全部后台崩溃同轮；原24全部8故障、原65/66各业务和原70全系统不签。没有测试生产吞吐、用户收件或长期无人值守。

## 只读复核与接续

```bash
python V6_BO/docs/validation/digital-twin-20261211/compound-worker-fixed.py --check fixed
# 私有原档仍保留时额外核完整日志/缓存/注入字节：
python V6_BO/docs/validation/digital-twin-20261211/compound-worker-fixed.py --check fixed --private-parent /原私有目录
```

check仅核保存hash/Git、原stdout解析、布尔/时间区间及私有字节，不执行Node、服务、故障或新HTTP。原精确私有路径记录在本次交接和受限recovery.json；公开路径用token，不承诺Cloud过期仍存在。此批仅本地Git，远端保存/完整门禁另核。原C/A/D/QS/OPS责任和唯一#168保持。
