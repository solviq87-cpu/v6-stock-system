# 原编号第16批验收

本批15条，累计305/452；整项30/80。只继承准确e10原消费者实际执行，0新业务/实验/测试/checker。原文、旧审核/hash及全部失败保留；34/37/38/68旧metadata完整保priorMetadata。

|条件|实际证据及范围|
|---|---|
|34.a 多策略同时运行的组合效果|原CI3061/3062原fusionStudy消费四体系共同合成记录，40共同样本/8预设融合；8个不重叠日期纸面路径的等权敞口25%、成本拖累0.125%、净序列为原net/4，四单策略和融合均保。签该封存结果组合研究，不冒并发原eval、真实账户、全策略成熟或组合收益优胜。|
|34.b 分析风险集中|原CI228原previewPosition对同股first策略4000和second策略1000按费用后权益9995分别归属、和为总权重，未分类保留；已有同股资本集中暴露分析。仅隔离投影，不冒风格因子暴露、生产持仓或真实风险许可。|
|34.c 分析重复入选|原CI14354/14355真实旧账本与pair comparison共同已评估四格[1,1,1,1]、passOverlap0.333333、共同买入1；受阻时bothPass1保留而共同未买入1。签重复入选分析，不把重复信号当独立投票，unknown/未成交不填零收益。|
|34.d 分析机会冲突|原CI14439实际buildPaperIntentPlan对两体系同股同日pass只形成1意向，重复项保单股单日策略重叠上限拒绝；unknown/缺参考价另拒。签该机会重叠冲突研究，不冒全部机会冲突/真实下单。|
|37.a 研究信号生成时点|原CI14545原首次发现保存date/研究clock/原规则；10638原logSignal第一daily记录不改、5000ms后新观察另存lineage；10641实际tick归档后才入队。签有限信号生成时点研究，原未知时钟不倒填，不冒真实当时获知或正式盘中认证。|
|37.b 研究信号确认时点|原CI14546 d1首次、同日重扫不确认，d2 shared rule进入focus且confirmedDate=d2、confirmationDelayMs86400000；9658原确认now后模型下一开now+60000才入场。签研究确认时点，显式合成/研究时钟不冒生产分钟数据或真实成交。|
|37.c 研究信号通知时点|原CI9684/9693实际runtime→pushAll→private queue/调度，初次1调用、5分钟新阶段仍1，满60分钟后2；gateway-accepted明确非receiver-confirmed。签原通知时点/冷却等待研究，不冒外部真实交付、生产分钟SLA。使用e10旧vm夹具，不把current helper变更冒旧执行。|
|37.d 研究信号失效时点|原CI9673原计划expiresAt边界、信号撤回/替代/换代均invalid，修复观察不能复活；原失效时点独立于刷新。签该有效窗研究，不作永久运行或所有信号周期保证。|
|37.e 分析延迟对研究结果影响|原CI9671同一原计划中quote/confirmation age15000ms仍ready；15001ms或3600000ms即使receivedAt刷新仍observe/degraded。签延迟对研究判定影响，不冒重采数据、收益或所有延迟成因。|
|37.f 分析延迟对模拟表现影响|原CI9659结构stop触发当日actualSale=false且T+1不可卖，延至now+86400000后开9.7且exit.price<stop、risk-triggered、netPnl<0。签该执行延迟/跳空对模拟表现影响，非净因果估计/真实收益/生产分钟SLA；原可知/特殊执行gap门禁保留。CI3069原15变体含delay1/2只辅助，不强造单一因果。|
|38.b 区分首次入选|原CI13705实际原backtest.signals消费冻结checks A/B：d0 A首次，d1新增B而A suppressed.first=d0，d2无信号，d3 A依原cooldown再触。签有限原consumer首次入选区分，非technical lifecycle restart，合成checks不冒原生eval pass/真实推荐。|
|38.d 区分共振增强|原CI4786/4787原decisionBoard对同日独立strategy去重4共振优先于99分单策略；sharedQuoteGroups保共享报价，代理/失败/未来/旧列表不增共振。签共振增强状态/排序区分，非独立事实认证或收益增强。|
|38.e 区分真正新信号|原CI13705 d1实际仅新增原先未入选的B，原A被抑制且first锚定d0；未来K线更改不变cutoff；旧同A周期内持续和新B可区分，不靠进程重启或任意换ID。只签该冻结check→原signals合同，非真实推荐/原生allstrategy正选。|
|39.c 研究技术破坏退出条件|原CI9668/9659同一原结构计划从封存OHLC支撑/波动计算stop，破线记录condition-triggered但actualSale=false，T+1及后开/gap/费用约束保留，次日模型退出。签该技术破坏退出条件研究，不冒全技术形态/真实成交或已实现收益。|
|68.g 验证原始信号受到保护|原e10 CI10644实际0755 archive目录被拒，first evidenceArchiveStatus unavailable且diskfiles0；第二次同股同类12/80 logSignal后S.learn首个原始信号完整JSON逐字不变，600KiB超限归档也signalId null/unavailable。只签本组同进程内存原始信号内容保护及保存失败显式，不冒首信号上盘/重启恢复/Cloud持久保留或07.e。|

39.a仍单挂：持仓警示/入场invalid不冒退出条件审查。68.g只签实际归档失败下同进程内存首信号保护，0diskfiles不冒已上盘或Cloud。原CI行、逐文件原/压缩SHA、parent15 hash见audit及源manifest；旧push vm与统计源码明确保固定e10身份，不以current替旧执行。37.f仅执行延迟/跳空模型影响，不是净因果或真实收益。
