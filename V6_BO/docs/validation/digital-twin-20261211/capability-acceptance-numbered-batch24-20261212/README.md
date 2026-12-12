# 原编号第24批：29.a四类状态辨别方法

本批继承准确旧CI与已保存原74控制，新增业务、测试、市场计算、消费者执行均为0。原329条/452原文字及审计parent23保留；新增29.a，累计330/452、39/80，新增整项29。原40.a不变：量/参与率/流动性已有方法，但未研究股票规模与容量的关系；委托资本不等股票市值，35.d相对规模风格分组不自动补容量研究。

|原29.a类别|原实际控制及可读消费|
|---|---|
|正式条件下的有效零入选|e10 CI4801：原buildDecisionCenter读取同publication回执observed=2、prescreened/scored/currentHistory=0、evidenceMissing=0，得到finished/screened-empty，真实freezeBoard保存screened-empty；变更publication或缺identity则stale/incomplete且freeze unavailable。仅收到范围的零，非全市场真行情判断。|
|数据不足|CI4811真实调用原decisionSelectionSummary，unconfirmed/stale/source-unavailable/partial即使伪带screened-empty仍count=null；finished screened-empty/risk-blocked才0，disabled显示“未运行”。原decision-brief消费显示“扫描完成情况未知/部分数据缺失/上次扫描已过期/行情源未取得样本”，不将未知当0。CI2189原缺覆盖封存零在重启后仍unknown。|
|策略/计算故障|CI1029真实server intradayStrongScan：有输入但无命中为empty、无市场输入为unavailable、sectorOfStock抛错为error；异常注入明确是人工依赖故障，不冒真实事故根因。CI4782真实requirePoolReady拒绝行情未就绪、计算失败、error/failed/computing等，保留“原始采集故障”原理由，empty/ready接受；错误不会在消费端变成功空池。|
|异常漏扫/范围缩水|原74已运行的scan-range组保留originalInputs=100、相同inputFingerprint；仅进程内把扫描输入切去最后一条，原scanUniverse真实输出total=99，原断言SCAN_RANGE_REDUCED实际红（99 !== 100）。磁盘源码未改。正常100对照后在61c45b固定3/3过，完整存档JSON相等；100 usable/fresh、eligible=0、rejected=0，各五策略evaluated=100/passed=0，说明合法零与漏1条不同。|

这些是独立实际组组成的区分方法，不声称一个统一四态分类器或同次历史完整业务链。原74初轮普通对照另有undefined与JSON表示比较失败，原日志保留；后修只作JSON投影兼容，负控未重跑。range反例固定31a0e0b2，正常对照固定61c45b57，不借后者通过覆盖前者失败。

原funnel CI11690/11691/11693另验证独占阶段与守恒：4个有效身份=1评分+1无价+1未预筛+1未评分，越界评分/重复评分/无预筛评分分别记录。其rejectionCauseVerified=false，中文原说明“阶段未抵达与实际拒绝原因分开”；not-scored不被冒认异常漏扫原因，更不冒成功拒绝、漏失收益或真实机会。

数据均人工/合成控制或原已封存研究输入。source snapshot保存e10精确Git/blob/SHA，CI摘录绑定原passed-lines压缩原件，不复制6MB日志；原74产物只按当前字节绑定，不重写其plan/receipt。无真实账户、交易、飞书、正式策略或生产改动，零新增费用。主集成统一渲染、独立审阅与准确组合门禁另核。
