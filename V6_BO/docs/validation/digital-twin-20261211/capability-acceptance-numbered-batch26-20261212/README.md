# 原编号第26批：成交约束、评分分层及相似案例展示

本批仅登记12.b、50.a、47.g/h四条，累计340/452，整项仍40/80。原336已签对象、452字句及旧audit不改；12.a、50.e、47.b/c继续各自未验收，容量40.a准备不在本批。登记本身0业务/实验/市场/统计/旧测试/consumer，允许的一次projection-only仅维护投影，不是完整canonical或CI成功。

|原条件|准确已执行范围与限制|
|---|---|
|12.b 模拟收益考虑真实可成交性|原e10 CI9658–9662/9665实际原participationPlan回放：越界/涨停/停牌/低量/未知单位阻止入场，T+1/跌停/停牌保pending至后来可成交开盘，同bar歧义保netPnl=null或风险优先。原39唯一16人工配对控制继续用原成交/费用模块：1000股/5bps，T+1→跌停→停牌→低量阻断，11月6日才模型退出，买费5.10/卖费10.21/总15.31。签模拟收益实际考虑可成交约束的方法；completed-bar-volume-hypothesis-not-known-at-open是假设，模型成交/费用并非真实成交或盘口队列，39内存研究版未采用、非实际股票失败/策略收益。12.a真实千股研究仍未完成，不附在本方法上。|
|47.g 展示失败案例|原HTTP唯一人工展示组实际调用原similarCaseReadout/ui.js真Chromium DOM，mixed2条中负价变-3.25%与未知null并列，原可见文本/DOM/PNG由root及独审目视；4/4控制通过，API callback0，3个白名单GET各1且意外0，namespace only-lo/no-route/ENETUNREACH及前后source/fixture守卫通过。只签原renderer展示失败形状案例的机制；人工负价变不是实际failed-stock/引擎历史/真实策略收益或G17正式身份。两次旧file组仍失败保原字节，不改成PASS；非D全站/多设备验收。|
|47.h 展示不确定性|同原HTTP组原renderer实际显示matched2/mature1/unavailable1、未知结果和非概率/非净收益/缺G17引用说明；zero0原文不推断全市场无相似，abort同node隐藏清空且旧按钮不增回调，viewer拒绝0articles/API0；4/4及3白名单GET/namespaceguard实原件、PNG独审支持。签人工输入下展示不确定性的机制，不认真实样本分布、小样本显著性、真实收益/首次可知身份或D全站验收；两旧file失败保留。|
|50.a 研究评分分层|原e10 CI1046/1049真调用analysis.backtest/backtestAsync，经历史prefix的原scoreStock按0–39/40–59/60–79/80–100四档返回样本数/事件数/frequencyPct；1股人工60根的实际断言9样本/9日，未知末后效时8样本/unknown1，逐桶空值null或事件数/样本数频率公式通过。原每桶n未由stdout单独保存，不杜撰桶值/高分优势；历史资金/横截面缺项未知。签原综合评分分层研究方法，非校准概率、成交净收益、真实全市场或50.e高分历史统计优势认证。|

## 原执行身份

方法证据固定e10ffff165ddfa5db4e9c57930ea8613c149f957，原CI run48746821447/job149852928363；公开passed-lines解压SHA912448cf68e2f03721083524a0aa89f815178d67b94b4683f506989bd8bd4d13。8条精确原通过行见ci-excerpt.json。source-manifest只引用已存5份源码gzip，无重复拷贝。

原39唯一人工组16/16及全部旧负控照旧；result-summary/publication/stdout及公开receipt直接绑定。其内存失效研究版未采用，成交/费用方法仍为原模型；完成bar成交量并非开盘已知，不能藏掉近似或认证真实成交。

HTTP owner a736977bfc0ed20e4b495d12a389e31f2c22dac9、独审ef2a56814d69ea97c051548a32d959de80555816已由root正常吸收。原plan/result/receipt/publication、3 GET、namespace与独审41身份0差异、DOM/text/两PNG直接复用；API0指ctx.api回调0，不是HTTP0。新HTTP组使用新user/netns仅lo无外route，不能冒旧全connect-deny组。

两旧file组分别在建页前Socket path过长、renderer前ERR_BLOCKED_BY_ADMINISTRATOR失败，原receipt SHA82625d7afe046ac41aef4f85347ffc5f93ad429fa13ba090fdb5a6f6547d2b00与10633e0d8a11cd2d04203feec6559bc19546044a321acac59ae03c9bf4e79fce完整保留，不改作通过。后来的HTTP展示不能认证真实引擎case、失败股票、净收益、G17引用或D全站视觉。
