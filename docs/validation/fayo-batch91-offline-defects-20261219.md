# batch91 本地攒批统一收口（2026-12-19 晚）

基线远端 head `cd2a47832461f40bff3d986f994627bc7cb4a13e`
（分支 `feat/muse-frontend-wiring-20261218`，草稿 PR #1149，
台账 #168，正式签收 453/1229）。本地攒 14 组离线缺陷
统一测试审查、单次推送，禁止小批；未扩 research、
未扩指标。对象为 batch90 新落地模块的红队探针实证缺陷，
原反例复跑留永久回归（muse-batch91-offline-defects）。
不自报转完整、不改分布。

## 本批 14 组（9 模块 + 专项测试 + 本凭据）

1. 判定门（market-scheduling decisionGate/gateAndRequeue）：
   无代码/负价新鲜行此前 canSignal、maxAgeMs 放大把昨日价
   洗新鲜 → 未判定、决策窗钳制；同股多行复核去重。
2. K 线缓存（KlineCache.merge）：time='zzz'/负开盘/高低倒挂/
   负量照常 accepted → 逐根时点与 OHLC 域验；已闭合根冲突
   标记此前被后续干净增量静默清掉 → 须显式 fullRefetch
   全量对账才解除。
3. 覆盖核验（verifyCoverage/reportOutcome）：判定真源拒绝行
   此前计入到齐 complete、空名册报覆盖 100% → 拒绝行不计、
   空名册覆盖率 null；过期计数按期望代码去重，重复/外来行
   不稀释全过期判定，负延迟不冒充快响应。
4. K 线业务日历（kline-business）：2026-02-30 99:99:99 形态
   合法即整档 ok → barEnd/signalAt/asOf 真实日历时刻校验。
5. 挂载形状（attach*）：十四计数负数/合计≠14、36 规则
   null 代码行、22 任意伪造池 id/负计数、Radar 异股事件、
   伪造 cardRows 此前照常 attached → 逐项拒绝，cardRows
   按 perScaleState 重算比对，trendAligned 与档位一致。
6. 证据分离（separateNativeCalculated）：at=-5/未来天文/
   value=1e30 冒充 native、windowMs=-5 冒充 calculated、
   空值 estimated → 域外降级未判定/缺失。
7. 封单核验（assessSealEvidence）：盘口无 source 自报单位
   即 verified、同价重复档封单量双计、tickTolerance=100
   把远离涨停价判 sealed、sealFreshMs 天文把昨日盘口判
   已核验 → 源必填、重复档未判定、容忍/新鲜窗钳制。
8. 突破状态机（evaluateBreakoutHoldPullback）：holdMs=0/
   回踩带 1000%/有效期 1e15 配置掏空结构定义直接产提示
   → 研究口径可覆盖但钳制在结构语义内。
9. 主力归一（source-mainflow）：source='constructor' 原型链
   冒充源 usable、负流入/负流出派生净额、分钟自称
   daily-total、聚合累计与增量混加 → 全部拒绝/分组隔离，
   聚合组带 semantics。
10. 工作台（workbench-market）：搜索 sz600000/sh000001 冒充
    股票、刷新守卫时点倒退与无时点算刷新成功、负阈值必
    触发异动、异股/无时距历史冒充 short-3m、movingAverage
    n=0/负数/null 抛错或造值 → 逐项守卫。
11. 统一供数（source-supply）：asOf=0 哨兵算陈旧实测、未知
    场景静默套 15 秒、东财空行计成功报 healthy、quoteBatch
    非数组抛错/重复与外来行计覆盖、分钟主力伪日期与乱序
    取末行、ashare 额度 UTC 日界 08:00 CST 误重置且
    now=NaN 抛错 → 逐项整改，额度日界改上海日。
12. 真实批次 A（real-batch-a）：空字段 Number('')=0 填零
    冒充真实零价、腾讯行内代码与 symbol 矛盾串股、
    price=null 算涨跌幅 -100%、intraday count 硬编码 8、
    异日报价成交额挂当日 K 线标 reported、池行空价变 0
    → 缺失如实 null、串股剔除、计数与额按真实日期。
13. 真实批次 B（real-batch-b）：mergeRouteTable null/畸形
    kline 抛错、summarize326 重复 id 双计且 ok 真值字符串
    冒充 → 守卫不抛、去重、ok 严格 true。
14. 真实卡 B（real-cards-b）：tencentTexts=null 抛错、日 K
    末根非交易日仍喂 analyze/kline、双源价差冲突仍供数
    挑赢家、verify 无 provenance 抛错、ctx 可覆盖
    role/tradeDay 冒充编辑身份 → 陈旧日 K 不喂、冲突不供、
    只读核验身份不可覆盖。

## 三计数（分开，不混）

- 专项测试：本批新增原反例 14/14；受影响模块复跑
  88/88；本地全量 2432 pass / 2433，fail 0、
  cancelled 0、skipped 1（LIVE 小量公开请求，离线跳过）。
  fail/cancelled 为 0 才推送。
- 功能完成：本批为离线缺陷整改，不自报新增完成数，
  1229 分布不变（453+362+390+24）。
- 正式签收：453/1229，新增 0；未合并、未部署、
  不签收、不申请交付。

## API 小审查

整批单次 gpt-5.6-sol 小审查，消耗 496 tokens
（prompt 252 + completion 244），非空返回，未重试。
残余风险登记：skipped 1 仍为未验证盲区；全量为离线
测试，真实源乱序/重复/跨日界/并发刷新仍可能触发
串股与时点回退；冲突标记与批次合并的崩溃/部分写入
原子性与幂等未体现。以上如实登记，不冒充已闭环。

## 未验

真实回包逐卡、正式入口实测、真机双端、自然盘中实收、
飞书实发、真实写闭环、CI 终态均未验，待主工程集成
审查与统一回归。
