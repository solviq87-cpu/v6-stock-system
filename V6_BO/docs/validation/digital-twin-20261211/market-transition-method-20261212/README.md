# 原26.a：状态转换最小方法组（仅静态准备）

原句“研究强转弱、弱转强及其他状态转换”。当前状态是**未执行，等待root与独立静态审核冻结**，不是通过报告或执行批准。

现有7517原CI已实际跑强/弱环境比较、未来/缺知时拒绝、缺上一交易日不称恢复；原测试没有previousMarketEvidence，故未覆盖两交易日正向转换。原prepareStrategyResearch真实递归分类previous.snapshot/scores，按prior.decisionAt和同来源/紧邻交易日决定transition。新组只补这一方法路径，不造分类器、调度器、工作台或真实行情。

拟固定人工5股、声明交易日2026-11-26和27，共7控制：

1. 原分类器从全涨/低风险数值与全跌/高风险数值计算broad-advance→weak，防御暂停。
2. 反方向weak→broad-advance，reversalRecovery=true，但仍limited-observation且进攻caps=.5，不称已完全恢复。
3. broad-advance→structural：2/5上涨且趋势90、非risk_off，由原分类分支产生其他转换。
4. 前态缺riskScore：当前可用、transition未知。
5. 前态knownAt晚于其原决策、虽早于当前决策：不得回填前态，当前可用、transition未知。
6. 当前knownAt晚于当前决策：当前整体unknown。
7. 显式snapshot.simulated=true：原门禁拒绝，不删除负标记为其放行。

人工性质在fixture外层及输出醒目标明。原API内部declared-market/index是原CI的未认证合同标签，不能证明真实供应商、牛熊或全市场。本组从人工numeric pctChange与五scores真实调用原分类，不喂state/regime标签作为结果，不修改或清洗真实原件。真prepare产生的WeakSet context再由compareStrategyEnsemble与evaluateMultiStrategy实际消费，断言原正式结果不变及不可交易/通知/改权重。

[plan.json](plan.json)绑定原静态require闭包、工具、fixture、原内核拒网helper和固定Node字节。仅复用原deny-network-connect内核seccomp及其ENETUNREACH负控，无失败回退、外部依赖、HTTP、账户或真实数据。单次固定runId目录O_EXCL式mkdir，0700/0600，单CPU/nice10，CPU5秒、墙钟15秒、Node128MiB、core0、每文件2MiB；无自动重试。源码/输入前后SHA与实际require.cache身份校验均写回执；失败保留原stdout/stderr/receipt，不冒PASS。新source base09fe为后继工具commit的祖先，实际执行HEAD单列记录，所有业务闭包字节必须精确匹配计划。

默认调用study.py会拒绝执行。仅root与独审另行确认冻结计划SHA并授权后，才可显式传--execute和精确--approved-plan-sha256；本目录本次没有启动Node、研究消费者、测试、服务或checker。
