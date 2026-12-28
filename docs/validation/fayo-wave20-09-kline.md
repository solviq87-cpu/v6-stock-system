# Wave20 第9路：multitimeframe-kline 接核心链/卡片缺口（只读核查）

范围：本地源 `~/workspace/fayo-frontend-wiring-src`（非 git 仓库快照，
无分支/head 可核）。只读静态核查，未运行测试、未改共享文件、未推送。
旧文档 `fayo-multitimeframe-kline-20261219.md` 称「核心链共享入口
接线待统一集成、四档」已过时：现为七档且已接核心链（见下）。

## 已接通（静态证据）

- 模块 `V6_BO/public/nova/muse-multitimeframe-kline.mjs`（214 行）：
  新浪 scale 5/15/30/60/240/1200/7200 七档，拒绝未验证 scale；
  `adjust='sina-unverified'` 不与未复权混算；量统一
  volumeShares/volumeHands；forming 只观察；证据只用
  `barEnd<=signalAt` 已完成 K 线防未来；同族 `kline-structure`
  结构票恒 ≤1，`evidenceVotesAdded=0/canUpgradeVerdict=false/
  canCreatePoolMembership=false/canCreateRadarEvent=false`。
- 核心链 `muse-core-chain.mjs:43,681-703,1176,1241-1243`：注入
  `klineFetchImpl` 才七档取数（单档失败隔离），或调用方传
  `multiTimeframeBars` 复用不重拉；signalAt=报价时刻，无报价锚
  不取不算；ok 进 wired 摘要、否则 `missingInputs` 记
  `multiTimeframe`；stale 仍暴露核对并标注不进信号；结果含
  `multiTimeframe/multiTimeframeFetch/multiTimeframeCardRows`，
  并经 `multiTimeframeNative` 传 pipeline，时效分层
  （`muse-core-chain.mjs:515`）标 minute/daily 研究证据。
- pipeline `muse-pipeline.mjs:408-444,497,531,561`：严格校验
  形状/代码/日期/signalAt 秒级格式/okScales≤7/asOf≤signalAt/
  计票口径，伪造（自报 7 票、可升级、异股）整组隔离并记
  `multitimeframe-native-mismatch`；辅助位挂 market/evidence/
  pool/radar，不改形态/十四/36 计数、入池、雷达新鲜数、裁决。
- 候选页 `muse-candidate.html:992` 已注入
  `klineFetchImpl:(u,o)=>fetch(u,o)`，核心链摘要含
  「多周期:可用X/7档结构票N」行；换股/跨日有 staleCore 守卫
  防旧结果覆盖。
- 测试在场：`test/muse-multitimeframe-kline.test.mjs`（37 行）+
  `test/muse-multitimeframe-core.test.mjs`（139 行，5 例：单档
  失败隔离、七档 1 票不改计票/入池/雷达/裁决、预取复用/异股
  隔离、stale blocked、pipeline 伪造隔离）。本路未复跑，
  通过状态以统一代理 CI 为准，不冒充已验。

## 卡片缺口（主要）

1. **卡片行只产出不渲染**：`multiTimeframeCardRows` 全仓仅
   core-chain 两处产出 + 测试断言；候选页、wiring-preview、
   `muse-card-evidence*.mjs`、`muse-card-gap.mjs`、
   `muse-live-entry.mjs` 均零引用。用户实际只看到摘要一行
   （可用档数/结构票），看不到逐档压力/支撑/量比/假突破行。
   本地源无正式入口 `muse-live.html`，正式入口集成未验。
2. **缺失档静默消失**：`cardEvidenceRows` 只遍历 okScales，
   失败/样本不足档不占行、不显「未判定」；仅全缺时才一行
   「多周期K线 未判定」。6/7 时用户无从知哪档缺、为何缺
   （failedScales/perScale 在 fetch 结果里但卡片未用）。
3. **null 冒充「否」**：breakout/falseBreakout/rushFallRisk 为
   null（无摆动点）时三元渲染为「否」，与真判定为否不可分，
   违反缺失显未判定口径；resistance/support/volumeRatio20
   已正确显未判定，唯布尔三项漏。
4. **卡片字段不全**：行内只有压力/支撑/突破/量比/假突破/
   冲高回落；stood（站稳）、pullbackAccept（回踩承接）、
   trendUp、距压力/支撑 %、量比放量标记、asOf 有但
   adjust 未核实提示、crossChecked、incompleteLast 均不上卡，
   与模块宣称的结构证据面不一致。

## 核心链接线缺口

5. **缓存计划未接**：`planKlineFetch/backtestFromSignal` 全仓
   零调用（死代码）；核心链每次调用无条件并行拉 7 个新浪
   请求，无缓存/增量/去重，候选页每次刷新/换股重拉，
   限频与流量风险未控；换股只靠 staleCore 丢结果，
   在途请求不 abort（fetchImpl 未传页面级 signal，
   仅模块内 8 秒超时）。
6. **北交所前缀错**：候选页 `market:/^[69]/.test(code)?'sh':'sz'`
   无 bj 分支，920 开头北交所股会被拼成 sh920xxx 取数必失败
   （模块 SYM 本身支持 bj）；4/8 开头同理落 sz。核心链
   key=market+code 完全信任调用方，不校验市场-代码匹配。
7. **crossChecked 不设闸不上卡**：末根与报价交叉校验只写进
   perScale，核心链/pipeline/卡片均不读；复权未核实 +
   末根对不上报价时证据照常 ok，仅 wired 文案提一句
   「新浪复权未核实」。
8. **周/月末根未来日期风险（待实测）**：parse 对 scale≥240
   要求末根 `time<=now` 日期，否则整档 invalid；若新浪周K
   末根标周五、月K标月末（未来日期），盘中周/月两档将整档
   被拒而非标 forming。测试夹具周末根 2026-12-18、月末根
   2026-11-30 均避开此情形，未覆盖。需盘中真实回包核对
   末根 day 口径后再定性。
9. **consumers 宣称过宽**：证据对象写
   `consumers:{patterns6/fourteen/rules36/pools22/radar:
   'auxiliary',card:'evidence'}`，实际只有 pipeline 辅助位
   挂载，六形态/十四/36/22池模块本身零读取，卡片未渲染
   （见缺口 1）；按现状应降为 pipeline-auxiliary + card-pending，
   否则属编号/注册表式冒充接通。
10. **byScale 预取路径弱校验**：调用方传 `multiTimeframeBars`
    时证据层只滤 code/barState/barEnd，不验 source/adjust/
    数值形状；伪造 bars 可进 analyze（NaN 多落 null，但
    结构判定可被构造）。pipeline 只验证据形状不验 bars
    来源。当前无生产调用方传此参（仅测试），风险为预留口。
11. signalAt 依赖报价 `raw.time` 为 HH:MM:SS；pipeline 正则
    要求秒级，若上游某源 time 只到分钟，证据会被整组隔离
    且只报 mismatch，无降级拼接。现新浪报价为秒级，未触发。

## 未验（如实登记）

- 盘中真实七档回包（尤其 15 分钟/周/月末根口径、午休行、
  forming 切换）、除权样本复权核对、正式入口与真机卡片
  渲染、限频实测、正式阈值（量比 1.5/上影 0.5 等为描述性
  计算，归主工程）均未验；acceptance 仍
  `not-formally-accepted`，不计完成/签收。

## 建议修复顺序（供统一代理攒批，本路未改代码）

1. 卡片渲染接线：候选页/正式入口渲染 cardRows，缺失档占行
   显未判定+失败原因，布尔 null 显未判定，补 stood/回踩/
   趋势/距压力支撑/复权与 crossChecked 标注。
2. 候选页 market 前缀补 bj（920/4/8），核心链校验
   market-code 匹配。
3. 接 planKlineFetch 缓存或核心链内 TTL 缓存 + 页面 abort，
   控制七档请求量；删或接 backtestFromSignal。
4. 盘中抓周/月真实回包核末根 day，必要时 forming 化而非
   整档 invalid；crossChecked=false 时降级标注。
5. consumers 字段按实际挂载修正，byScale 预取补来源校验。
