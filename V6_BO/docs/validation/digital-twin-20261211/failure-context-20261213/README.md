# 原43.b/c/e：失败上下文的有限保存方法准备

本目录只准备原市场环境、策略条件、风险状态的保存/读回控制。唯一共享认领为#168/7665546846；不新增专项、案例库、采集器或工作台，不改原core、策略、门禁、验收表或旧L33原件。**尚未运行Node、控制、网络守卫或实验；三个原条件均不预签。** 原源基线为dev a5f3dbe2，准确执行Git头须root统一冻结后由批准文件指定、由启动器实际核验/记录，不能将基线冒作本工具已提交的执行版本。

## 原合同实际支持什么

- 原`freezeBoard`保存`market.day/metrics/basis/missing`及weather。人工非空环境有明确role=selection-context、knownAt、sourceHash；不称失败发生当天的真实行情，也不冒生产环境识别。
- 策略id/label沿原`resonanceStrategies`，版本、逐条件内容及来源引用沿原`conclusion.evidence`和`lineage`保存。原顶层`strategyVersion`不是被支持的输出字段；控制用哨兵明确断言它会被丢弃，不能据字段存在虚报已保存。
- 显式risk-state（caution、原因、knownAt/sourceHash）沿原evidence；原opposition保原label/vote/missing。原顶层`riskState`会丢弃，stop价位不是风险状态。来源是原私有journal的diagnostic，上下文只保存原引用与人工内容，不冒供应商认证或正式风险结论。
- 引用真实贯穿原source事件hash→freezeHash→原dailyReview facts→案例索引。这里只验证原已有保存合同，不向原module增加自定义类型解释或强行接新字段。

## 原资格门禁与明确预期

所有人工来源、计划、结果与上下文均明确synthetic/testSample/researchOnly，canTrain/canTrade/canNotify/productionApproved=false。人工analysis的synthetic/testSample保持**原顶层**，不转入fixtureMetadata以逃避原资格检查。原`stockWindow`调用`declaredObservationProblem`应拒绝该人工行情：负价观察本身不等于qualified window-loss，五窗口预期invalid-bar/changePct=null，index.loss=0。不得把unknown当fail，不改provider或加入认证flag强行通过；tencent仅原L33接口fixture的身份标签，未外联且不证明供应商原始资料。

因此，即使全部控制成立，本组也只是原上下文保存/历史读回与负面门禁方法；**合格真实失败案例正向仍未执行**。不将三个保存方法自动等同整43、43.a/f新增真实样本或41四类研究。

## 唯一拟定3项控制

1. 原0700私有workspace用原appendEvent登记带人工标记的非空来源；原freezeBoard持久保存市场环境、策略版本/条件、显式风险及知时/来源。原读取精确比对，并报告不支持的顶层字段确实丢弃。
2. 提交明确人工负价格观察，不清synthetic/testSample。真实原dailyReview/stockWindow应拒为invalid-bar，持久保存五个unknown质量事实及freeze引用；真实原buildReviewCaseIndex应为0 loss。与此同时原freeze上下文完整保留，不把价格负值硬归失败。
3. 原journal追加晚到的不同上下文，不改原freeze。按原cutoff读回、原dailyReview save=false及原index结果与已存合同一致；新Node进程再用原读取链确认相同freeze/review/index和上下文hash。晚到背景不能倒填旧freeze，原picks journal及原source前缀不得被读回改写。

本组的analysis/archive只是人工方法夹具，不训练、不变策略、不真实交易/账户/通知/生产，不调用市场、模型或任何外部API，费用0。存储使用原research-workspace-store、原锁/hash/原字段预算，不造第二库。

## 单次受限执行合同（等待准确批准）

`plan.json`固定新run-id/0700独占输出，文件0600/O_EXCL。`study.py`要求root和独审双批准、准确planSHA、maximumGroups=1及sourceExecutionHead=实际当前HEAD；无默认执行、无自动重试。原deny-network-connect.py先安装内核seccomp并做ENETUNREACH负控，不支持就失败，不降级；外层15秒/CPU5秒、单核nice10/core0、Node128MiB、每文件2MiB。新进程读回4秒timeout属同组预算，继承父seccomp，无新业务负载。wait4仅退出后子进程树资源，不冒主机峰值/生产SLA。

工具/Node/冻结公开源码前后核字节；源码漂移、实际加载不在闭包、断言失败均有效非零，完整stdout/stderr/result/receipt保存。不修改实际失败、不换run-id找绿。准确源码闭包和Node身份见plan，不读取私有配置、凭据、生产档案或已有行情原件。仅Python AST/hash准备不构成实验结果。
