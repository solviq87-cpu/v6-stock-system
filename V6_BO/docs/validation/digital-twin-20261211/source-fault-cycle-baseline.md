# 原63/24：主备源故障与恢复的原消费者链

**本组实际状态：passed-limited-original-source-failure-cycle；child exit=0。** 原始失败如有保留，不重试、不扩大范围。

这是一组固定7轮合成响应的方法验证。原createMarketFailover→createMarketDataCenter→共享governor→readMarketDataAsOf实际消费原始字节/保存档案；没有替换原导入、质量、来源门禁。单股41个自然日期条目为人工构造，不是交易日历认证、腾讯120档案、新市场样本、收益或正式战绩。2个provider明确为dtl-synthetic，原始合成包内也含fixtureDeclaration；Eastmoney/Tencent地址仅用于原治理家族路由，未执行DNS/socket/供应商请求或许可认证，禁止复用入真实档案。

默认请求超时12000毫秒，默认家族间隔1000毫秒、429冷却60000毫秒及队列门禁保留；retries按计划合法设0。真实超时使用原AbortSignal.timeout，虚拟时间只通过原now接口单调前进，未改OS/ambient Date。每份新缓存仅seed后一次把mtime对齐合成时点，失败与恢复期间不触摸续期。

|轮|预声明阶段|实际mode|注入transport次数|资格|
|---|---|---|---|---|
|0|primary-seed|primary|1|stale=False / canTrade=False|
|1|backup-seed-after-primary-503|fallback|2|stale=False / canTrade=False|
|2|both-original-12s-timeouts|cached-degraded|2|stale=True / canTrade=False|
|3|both-supplier-429|cached-degraded|2|stale=True / canTrade=False|
|4|both-cooldowns-block-transport|cached-degraded|0|stale=True / canTrade=False|
|5|expired-cooldown-but-both-invalid-bytes|cached-degraded|2|stale=True / canTrade=False|
|6|valid-primary-recovery|primary|1|stale=False / canTrade=False|

整组耗时24.244327秒；退出后wait4最大RSS 46880KiB（不是逐时采样峰值或SLA）。真实已记录信号abort 2次。

第2轮 main原signal=TimeoutError，注入fetch入口至abort实际单调耗时 12000.148794毫秒；该轮虚拟时钟没有推进。

第2轮 backup原signal=TimeoutError，注入fetch入口至abort实际单调耗时 12000.147951毫秒；该轮虚拟时钟没有推进。

恢复后的原firstKnownAt保持最初合成入库时点，新恢复回执有自己的receivedAt；组前decisionAt读取仍不可得。{"original": 1739174400000, "recovered": 1739174400000, "recoveryReceipt": 1739174464000, "decisionBeforeGroupStatus": "unavailable-at-decision"}

## 复用与安全边界

旧503 HTTP三轮、主429切备、单源格式/来源错误与原档案完整性控制直接继承原e10已通过证据，不把本组seed或每一轮相加成新独立实验数量。41继承包没有这条完整组合。本组只覆盖顺序主备同轮失效，不称两源物理并发。缓存保留和历史研究资格不代表供数恢复认证，更不允许按旧价交易。

原kernel负控先于Node，所有连接/外传syscall被拒；自定义fetch仅创建内存响应流。HOME/状态目录/TMPDIR都在全新0700私有根内，原完整响应/回执/缓存/日志留600；不读取生产账户/配置，不调用paper、策略、模型、通知或外网。Node256MiB/CPU5/core0/whole55秒，单次执行，无自动retry；有界空闲timer只保持无socket的注入Promise等待真实原超时，不代表实算负载。

原63的全部供应源/格式类型/备用链/生产恢复，及原24全部极端波动和复合故障不签。合成条目与真实行情、正式样本和原120/600标签完全分开；原C/A/DAT责任不变。仅本地Git，私有Cloud文件不冒远端永久保全。

## 只读核验

```bash
python V6_BO/docs/validation/digital-twin-20261211/source-fault-cycle.py --check baseline
# 私有原档存在时另加：--private-root /原私有目录
```

该命令只校验已保存hash/Git身份、派生状态、注入计数与纳秒区间，不启动Node、服务、供应源或任何市场计算。
