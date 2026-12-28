# wave20 第4路：P2-A 模块 hub/入口接线缺口核查（2026-12-19）

> 范围：#1149 本地源 `~/workspace/fayo-frontend-wiring-src`，只读核查，
> 只新建本文件；未改共享代码、未推送/合并/部署，零新增费用，API 消耗 0。
> 快照约 2026-12-19 12:32 UTC（并行线仍在改 hub/候选页，行号以快照为准）。
> 口径：`模块已成 ≠ hub 可达 ≠ 入口真展示 ≠ 真实回包验收 ≠ 签收`；
> 正式签收仍 453/1229，本核查新增 0，1229 分布不自报变更。

## 结论

- **hub 层已接通（离线口径）**：`muse-integration-hub` 已 import
  `muse-p2a-fdget158` + `muse-p2a52-card-candidate`（→complex52）+
  `muse-p2a-quote`；FD158（简单34/中等72/复杂52）经
  `dispatchIntegrated` 全可达，复杂52 走 p2a52 聚合行判定
  （quote3=FD182/FD200/FD229 走三池深消费），候选10字段带全域判定；
  `p2a52CardView/formatP2a52CardView` 逐卡视图已导出。
  wave20 台账「P2-A45 差中央 import」已被中央集成3 消除，不再是缺口。
- **入口层只接通一半**：候选页 `muse-candidate.html` 423 区经
  `muse-live-entry.dispatchLive`（三派发唯一真源，FD158 owner 全为
  integrated）+ 逐卡/40卡总览直调 `p2a52CardView`，且已补
  tradeDay/roster ctx、页面已取回包默认喂入、改输入清旧结果、
  40卡总览与导航（旧入口核查 D1–D6 主体已整改，见 §3 复跑）。
  但正式入口（muse-live）本地源不存在、预览页零 P2-A 引用，
  且下述 G1–G7 使「入口展示真实逐卡状态」仍不成立。
- **真实层未验**：52 条全待登录真实回包逐卡；内部7
  （FD004/FD005/FD017/FD091/FD118/FD119/FD261）仅隔离内键契约
  （`muse-isolated-v1`，countsAsReal=false）离线 consumed，
  生产真值/非 null 真样本待后端，不因接线升级。

## 1. 接线现状图（实测）

| 环节 | 事实 |
|---|---|
| hub import | hub L8–10 三模块；`P2A52_WIRING`=complex52/candidate10/quote3，signoffDelta=0 |
| hub 派发 | 空载荷 158/158 `state=missing,wired=true`（node 实测）；复杂49 route=`p2a52-card-candidate`、quote3 route=`p2a-quote`、简单/中等106 route=各自 `/api/...` 路由 |
| 逐卡视图 | 空回包 40 卡：undetermined 21 / no-complex-fields 19，落卡合计 91（唯一字段52）；未知卡不拼凑全域结论 |
| 候选页 423 | `liveEntry.dispatchLive` 带 `{now,tradeDay,roster}`（checkCtx，可信交易日=上海今日+取数日今日）；载荷优先级 手动>宿主注入>页面已取>空 |
| 候选页逐卡 | btnCard/btnCardAll 直调 `p2a52CardView(id,payload,{now,tradeDay,roster})`；载荷=手动粘贴或页面已取回包表 |
| 正式入口 | 本地源无 muse-live.html；`muse-live-entry` 仅候选页挂载 `window.__FAYO_LIVE_ENTRY__` 注入面，宿主未接 |
| 预览页 | `muse-wiring-preview.html` P2-A/FD 引用 0，不展示逐卡状态 |
| server | `V6_BO/server/` 无 P2-A/FD 引用，判定全在前端离线层 |

## 2. 缺口清单（按严重度）

- **G1（高）宿主注入回包不进逐卡/40卡总览。**
  `resolveCardPayload()`（候选页 L1209）只认手动粘贴/页面已取回包，
  不读 `liveEntry` 注入表；注入回调 `onPayloadsChanged`（L384）
  只清 `out423`，不清 `outCard`。后果：正式入口将来注入全路由
  真实回包后，423 区能判、逐卡区仍看不到，旧逐卡结果也不失效，
  两区同页结论可来自不同回包。修复：逐卡载荷解析与 423 共用
  liveEntry 来源解析（手动>注入>已取），注入/清除时同步清 outCard
  并递增 card 代际。
- **G2（高）页面自动取数只覆盖 FD 路由小半，逐卡默认回包先天缺档。**
  `fetchedPayloadByRoute()`=state+池路由+matches；view 角色
  5/22 路由、58/158 字段、复杂12/52，edit 角色 8/22 路由、
  85/158 字段、复杂16/52（node 按名册计数）。其余 14 路由
  （diag/watch/kline/analyze/evidence-workbench/capital-policy/
  receiver/holdings/push-log/pick-review/lock×3/config）逐卡默认
  恒 missing，只能靠手动粘贴或 G1 注入。其中 push-log/pick-review/
  holdings/receiver/capital-policy 核心链其实已 grab（33 字段/
  复杂8）但结果不存入已取回包表，白取。lock/config 19 条复杂
  属敏感面，不应为凑覆盖在候选页自动取数，须主工程定注入/权限口径。
- **G3（中）roster 未提供时降级只写文案，计数判定仍 consumed。**
  实测无 roster 注入新鲜三池 quote：`dispatchLive('FD182')`
  displayState=`consumed`、gate.usable=true，候选页仅在下方附
  「入口降级…按未判定看待」；FD160 错名无 roster 同样 consumed
  （带 roster 才 invalid）。单卡区同理先报「本卡结论
  consumed-offline」再附降级句，仅 40卡总览把 verdict 改写为
  undetermined。三处口径不一致，速读/自动化按首行计数会高报。
  修复：降级下沉到 liveEntry/hub 展示态（displayState/verdict），
  或入口首行即改写，与总览统一。
- **G4（中）简单/中等106条入口不显 P2-A ctx 与降级。**
  候选页以 `integrated.route?.startsWith('p2a')` 决定是否附
  ctxNote/roster 降级（L1107/L1109），但简单/中等 route 是
  `/api/...`，永不触发。实测 FD159（中等，watch code）错名
  无 roster 判 `ok` 且页面无绑定未核提示（带 roster 判 invalid）。
  修复：hub 给 FD158 统一 `bucket:'p2a'`/route 前缀，或入口按
  FD 编号段判定，不靠 route 字符串猜。
- **G5（中）逐卡候选 gate 字段名错位，恒显「gate可用=否」。**
  入口读 `cand.gate?.usable` 与 `cand.undatedCodes`
  （候选页 L369–371），hub `p2a52CardView` 只给
  `gateUsable` 且不透传 undatedCodes（hub L271）。gate 真可用时
  页面仍报否，无带日期来源代码清单永不展示。修复二选一并加
  契约测试锁字段名（hub 补 `gate:{usable}`+undatedCodes，或入口
  改读 gateUsable）。
- **G6（中）ctx 在入口被裁剪，totalStocks 永不达判定层。**
  hub `p2aCtx` 透传 totalStocks，complex52 FD119 coverage
  对账/coveragePct 依赖它；但候选页 checkCtx 与 liveEntry opts
  只传 now/tradeDay/roster，全仓入口无 totalStocks 来源。
  经入口判定 FD119 coveragePct 恒 null、sampleSize≤totalStocks
  不核。修复：checkCtx 从已取 matches 回包取 totalStocks 透传，
  liveEntry opts 白名单补 totalStocks（只认宿主 ctx，不认载荷自报）。
- **G7（低）形状与性能。** FD158 派发结果 `ok` 恒 undefined
  （空载荷实测 158/158），`success/responseVerified` 仅复杂52
  恒 false、简单/中等只有 success；`muse-hub-shape` 归一层
  入口未用，消费方须按 state 判、不得读 ok。性能：node 空载荷
  派发158 约1.7s、40卡约1.0s；合成全路由逐卡专项单测约20s
  （每卡重跑 complex52+quote+候选全域）。入口已有忙碌态/逐卡
  让帧，但正式入口挂载前须做结果缓存（同 payload+ctx 只算一次
  全域三路），否则真机总览不可用（真机耗时未验）。

## 3. 已整改复跑（旧缺陷不重复报）

- 昨日 quote（tradeDay=前日、at 新鲜）：ctx 交易日为当日、
  null、undefined 三种口径现均判 `stale/invalid`、gate 不可用
  （旧 D1/D2 假新鲜已消除）。
- 423/逐卡均带 tradeDay+roster、逐卡默认喂已取回包、40卡总览、
  导航入口、改输入清旧结果、consumed 逐条列名、本卡/全域分列
  均已落地（旧 D3–D6 主体关闭；残留即 G1/G3/G5）。
- 专项复跑 45/45：p2a52-central-integration、p2a-quote、
  p2a-complex52、p2a-card-candidate、p2a-fdget158、live-entry、
  candidate-entry-d2d6（node --test，约28s）。全量回归/CI 未跑，
  归中央攒批。

## 4. 剩余与建议顺序（交中央集成/主工程，本路未改代码）

1. G1+G2：逐卡共用注入来源 + 核心链已 grab 五路由存入已取表；
   lock/config 19 条敏感复杂字段的取数/注入权限口径由主工程定，
   前端不自动取、不匿名复用。
2. G3+G4+G5+G6：降级下沉展示态、FD 统一 bucket 标识、
   gate 字段契约、totalStocks 透传；修后以无 roster 新鲜 quote、
   FD160/FD159 错名、gate 可用全路由、FD119 coverage 四反例
   经候选页 onclick 复跑，不得只验 hub 直调。
3. G7：全域三路按 payload+ctx 缓存后，再谈正式入口挂载；
   muse-live 宿主注入、真实回包逐卡（52 条+内部7 真样本）、
   盘中 quote 新鲜度、浏览器/iOS/桌面真机、roster 权威全名册
   （现仅已取回包 code-name 汇总，非权威）全部未验。
4. 三计数分开：hub 可达 158/158（复杂52/52）；入口真展示
   仅候选页离线口径（自动取数覆盖复杂 view12/edit16 of 52）；
   正式签收 453/1229 新增 0，不申请交付。
