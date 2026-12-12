# 原编号第9批验收

本批10条，累计229/452；整项16/80。原文、旧审核和全部失败不改；只继承已有直接证据，无新实验或重复测试。

|条件|实际证据及范围|
|---|---|
|66.f 研究数据保存之间资源竞争|原CI12311→12545实际runWorkspaceJob/action research-disk：100次5ms慢save在worker，并发第二请求WORKSPACE_BUSY，主loop20ms timer在结束前推进，最终100文件。签真实worker的合成慢盘/缓存保存竞争，不冒生产磁盘SLA或行情HTTP同场。|
|66.g 低优先级研究不得阻核心实时业务|原CI15288→15591实际4CPU因子job、16核心/3高级读取，requestFailures0/riskAdmitted3；15289→15592 full-service两held占槽/六optional拒绝、HTTP入口/风险独立槽及释放恢复。签低优先级准入与核心HTTP隔离，held不冒CPU，不认证全部实时SLA。|
|69.f 研究交易阶段切换错误|原CI15110→15413实际原market module/sessionAt，VM clock精确13边界，09:25及午休关闭并09:30/13:00恢复意图，序列true/false/true/false/true。签合成时钟驱动原阶段切换研究，不冒真实盘口或交易所全部规则认证。|
|69.g 避免错误扫描|原CI15117→15420 actual boot非交易时scanCount0，闭市force scan/quote/history拒绝且fetch0；原scheduleBattleScan越15:00丢弃在途结果且不建后续timer。签实际原调度/发布门禁，Promise替身不冒CPU扫描负载/全系统扫描正确性。|
|69.h 避免错误复盘|原CI4166→4229原日历复盘门禁：目标日修订可见、缺目标bar不借更晚bar、日历坏/删/切换后旧标签无效。签合成日历下实际usableBars/validNext防错误复盘，不加市场效果条件或冒官方日历认证。|
|69.i 避免旧信号复活|原CI9069/9074→9261/9266真实temp journal Radar：撤回后重启/新quote与旧或未来identity仍invalid，16s旧价null，只有新合法occurrence可valid。对应原test body两版相同而整文件后来追加；签该原Radar持续身份门禁，不冒所有链路生命周期。|
|71.d 验证通知不退化|原CI13793/13789/13792→14076/14072/14075两版同断言通过：tickWebNotices实际本地私有notice及4固定seed参考schedule的backoff/dispatch/singleflight。原scheduler/fault测试及通知实现两版同字节；签本地通知调度回归，不冒飞书实发/收件确认/所有通道性能。|
|71.e 验证复盘不退化|原CI2187/2202/2189→2229/2244/2231：实际freeze/dailyReview/原scheduler对相邻session/旧receipt、五期后续/积压、矛盾零重启仍unknown回归。三个对应原test body两版相同，整文件后来追加不称整文件相同；不冒新真实成熟cohort/收益/全部复盘功能。|
|80.n 形成版本升级回归场景|三个旧golden由新入口实际回放，原输入/业务投影/计数3/3一致并进入原回归发现机制。签版本升级回归场景形成，不认证所有未来场景或真实市场。|
|80.o 形成长期实验运行机制|原5分钟timer、持久状态/断点恢复/缓存复用/容量背压已有实际自然轮运行。签现有资源内长期运行机制，不签长期现场稳定性、Cloud持久卷/实例重建、永久运行或收费资源。|

证据路径、逐文件SHA256和parent审核hash见[audit.json](audit.json)。未成熟、缺历史名册、未执行与失败继续分开保留，正式系统API零运行依赖、费用/隔离门禁不变。dev状态须另核准确PR门禁与正常合并。
