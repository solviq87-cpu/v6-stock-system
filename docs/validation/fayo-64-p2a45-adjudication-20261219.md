# P2-A45 裁决：45 consumed 编号经 hub 可达/状态/不冒充（2026-12-19）

#1149 本地源裁决凭据。本次只新建本文件，未改共享文件、未推送、未合并、
未部署、不签收。裁决对象为「差 import 的 64 条」中的 P2-A45，即
P2-A 复杂 52 条在离线合成全路由回包下记 `consumed` 的 45 条；
其余 7 条（1 ok-null / 5 needs-backend / 1 missing）不在本裁决
计数内，仅在文末作边界对照，防止把 52 条整块冒充 45 条结论。

## 裁决结论（先行）

- **可达：45/45。** 45 条逐条经集成 hub
  `muse-integration-hub.mjs:dispatchIntegrated(id, payloadByRoute, opts)`
  派发，全部 `wired=true`、落卡清单非空；其中 42 条走
  `route=p2a52-card-candidate`，3 条 quote（FD182/FD200/FD229）走
  `route=p2a-quote`。`P2A52_WIRING={complex52:52, candidateFields:10,
  quoteFields:3, acceptance:'not-formally-accepted', signoffDelta:0}`，
  `INTEGRATION_WIRED.p2aComplex52=52`。
- **状态：45/45 `state=consumed`（仅离线子键消费）。** 全路由合成回包
  与单路由回包（只喂本字段 `fieldRoute` 的回包）两种入参下均为
  consumed；编号小写加首尾空格变体（`' fd006 '` 式）45/45 归一回
  canonical 编号且仍 consumed。
- **不冒充：45/45 封顶 partial。** 每条返回恒
  `level=partial / success=false / responseVerified=false /
  acceptance=not-formally-accepted`，返回键中无 `ok`、无签收增量字段；
  consumed 不等于真实回包已验、不等于转完整、不计正式签收
  （签收新增 0）。空载荷 45/45 如实 `missing`（不填零），
  拒绝包 `{ok:false}` 45/45 在进字段消费前被判定真源拦为
  `rejected/truth-source-gate`。
- **全域判定不借本条升级：** 候选 10 字段 + quote 3 条在全路由齐备时
  全域 `verdict/candidateVerdict=consumed-offline`（quote 三池
  `gate.usable=true`、各 1 条可用报价）；只喂单路由时本条仍 consumed，
  但全域判定如实降为 `undetermined`（13/13），不因本字段 consumed
  把缺失的其余候选字段/其余两池冒充齐备。
- **保留事项明示：** 权限/配置标量 16 条 consumed 附带
  issues「类型/一致性已消费；后端真值待登录真实回包」，不得读作
  后端真值已核；其余 29 条 issues 为空。45 条 hub 返回 JSON 不含
  合成回包中的脱敏电话值与设备 id 值（只给 `evidenceKeys` 键名，
  候选/持仓类另给代码清单）。

据此裁决：P2-A45 可记「经 hub 可达、离线 consumed、partial 封顶」；
**不得**据此转 full、不得计入正式签收、不得宣称真实回包/盘中/
正式入口/真机已验。是否调整 390/1229 分桶由中央/主工程另行裁定，
本凭据不自报分布变化。

## 验证方法（可复跑口径）

- 基线名册：`consumeComplex52(PAYLOADS, OPT)` 先确认
  total 52、byState `{consumed:45, ok-null:1, needs-backend:5,
  missing:1}`，取其 `consumedIds` 为本裁决 45 条，不手抄名册。
- 合成回包：复用 `V6_BO/test/muse-p2a52-central-integration.test.mjs`
  的 `PAYLOADS` 全路由合成回包（离线合成，非真实回包），
  `OPT={now:2026-12-19T10:00:00Z, tradeDay:'2026-12-19', roster}`。
- 逐条五路派发（45×5=225 次 `dispatchIntegrated`）：全路由表 /
  单路由回包 / 空载荷 `{}` / 拒绝包 `{ok:false,error:'denied'}` /
  小写加空格编号变体；逐条核 `wired/route/state/level/success/
  responseVerified/acceptance/cards/issues` 与全域 verdict。
- 对照组：剩余 7 条同法经 hub 派发（见文末）；未知编号 NOPE99
  返回 `undecided/wired=false`；非复杂 FD001 不走 p2a52 叠加
  （仍 fdget158 原判定），无双轨判定同字段。
- 关联测试：`node --test` 跑
  `muse-p2a-complex52.test.mjs` + `muse-p2a52-card-candidate.test.mjs`
  + `muse-p2a52-central-integration.test.mjs`，12/12 通过
  （fail/cancelled 0）。未跑全量，待中央攒批统一全量+CI。

## 逐条结果（45 条）

下表每行均为：全路由 `consumed` / 单路由 `consumed` /
空载荷 `missing` / 拒绝包 `rejected` / 变体编号归一 consumed，
且 `wired=true, level=partial, success=false,
responseVerified=false, acceptance=not-formally-accepted`。
「备注」列只记该条特有口径：候选=候选 10 字段之一（全域判定见上），
quote=三池报价深消费，标量=附带「后端真值待登录真实回包」issues。

| 编号 | fieldRoute / path | hub route | 落卡 | 备注 |
| --- | --- | --- | --- | --- |
| FD006 | /api/diag · financial | p2a52-card-candidate | C01/C12 | |
| FD138 | /api/state · dashboard.indices[] | p2a52-card-candidate | C01/C02/C17/C38 | |
| FD140 | /api/state · dashboard.rows[] | p2a52-card-candidate | C01/C02/C17/C38 | 候选 |
| FD141 | /api/state · opportunityRadar.items[] | p2a52-card-candidate | C01/C02/C17/C38 | 候选 |
| FD149 | /api/state · closeSession | p2a52-card-candidate | C01/C02/C17/C38 | |
| FD150 | /api/state · closeSession.cards | p2a52-card-candidate | C01/C02/C17/C38 | |
| FD160 | /api/fast-stock-moves/watch · items[].name | p2a52-card-candidate | C07/C38 | |
| FD161 | /api/fast-stock-moves/watch · items[].condition | p2a52-card-candidate | C07/C38 | 候选 |
| FD116 | /api/shortline · candidates[] | p2a52-card-candidate | C03 | 候选 |
| FD173 | /api/v6/matches · items[] | p2a52-card-candidate | C03 | 候选 |
| FD178 | /api/quant-picks · items[] | p2a52-card-candidate | C03 | 候选 |
| FD182 | /api/quant-picks · items[].currentCardObservation.quote | p2a-quote | C03 | quote |
| FD196 | /api/auction-resonance · items[] | p2a52-card-candidate | C03 | 候选 |
| FD200 | /api/auction-resonance · items[].currentCardObservation.quote | p2a-quote | C03 | quote |
| FD225 | /api/intraday-strong · items[] | p2a52-card-candidate | C03 | 候选 |
| FD229 | /api/intraday-strong · items[].currentCardObservation.quote | p2a-quote | C03 | quote |
| FD243 | /api/wash-trend · items[] | p2a52-card-candidate | C03 | 候选 |
| FD024 | /api/kline · rows[].volume | p2a52-card-candidate | C06 | |
| FD025 | /api/kline · rows[].amount | p2a52-card-candidate | C06 | |
| FD092 | /api/research/evidence-workbench · result.templates[] | p2a52-card-candidate | C24/C40 | |
| FD096 | /api/research/deep/capital-policy · result | p2a52-card-candidate | C18 | |
| FD126 | /api/opportunity-radar/receiver · result.receiver.focus | p2a52-card-candidate | C38 | 候选 |
| FD101 | /api/holdings · items[] | p2a52-card-candidate | C07/C08/C09 | |
| FD105 | /api/holdings · summary.market | p2a52-card-candidate | C07/C08/C09 | |
| FD013 | /api/push-log · log[] | p2a52-card-candidate | C11 | 受理≠实收口径不变 |
| FD157 | /api/decision-center/pick-review · result.rows[].price | p2a52-card-candidate | C23/C37 | |
| FD158 | /api/decision-center/pick-review · result.rows[].windows[] | p2a52-card-candidate | C23/C37 | |
| FD048 | /api/lock/status · role | p2a52-card-candidate | C13/C33 | 标量 |
| FD049 | /api/lock/status · hasPassword | p2a52-card-candidate | C13/C33 | 标量 |
| FD050 | /api/lock/status · hasViewPassword | p2a52-card-candidate | C13/C33 | 标量 |
| FD051 | /api/lock/status · hasBoundPhone | p2a52-card-candidate | C13/C33 | 标量 |
| FD052 | /api/lock/status · boundPhone | p2a52-card-candidate | C13/C33 | 标量，不回显值 |
| FD053 | /api/lock/status · appVer | p2a52-card-candidate | C13/C33 | 标量 |
| FD077 | /api/lock/phone · bound | p2a52-card-candidate | C16 | 标量 |
| FD078 | /api/lock/phone · masked | p2a52-card-candidate | C16 | 标量，不回显值 |
| FD079 | /api/lock/phone · ownershipVerified | p2a52-card-candidate | C16 | 标量，恒 false 口径 |
| FD080 | /api/lock/devices · items[].id | p2a52-card-candidate | C15 | 标量，不回显值 |
| FD081 | /api/lock/devices · items[].role | p2a52-card-candidate | C15 | 标量 |
| FD082 | /api/lock/devices · items[].ts | p2a52-card-candidate | C15 | 标量 |
| FD083 | /api/lock/devices · items[].idleLeftHours | p2a52-card-candidate | C15 | 标量 |
| FD084 | /api/lock/devices · viewIdleHours | p2a52-card-candidate | C15 | 标量 |
| FD259 | /api/config · revision | p2a52-card-candidate | C07/C25 | 标量 |
| FD260 | /api/config · writable | p2a52-card-candidate | C07/C25 | 标量 |
| FD262 | /api/config · cfgSet | p2a52-card-candidate | C07/C25 | |
| FD263 | /api/config · cfgRange | p2a52-card-candidate | C07/C25 | |

计数核对：42（p2a52-card-candidate）+ 3（p2a-quote）= 45；
候选 10 = FD140/FD141/FD161/FD116/FD173/FD178/FD196/FD225/
FD243/FD126；标量 16 = FD048–FD053、FD077–FD084、FD259/FD260。

## 边界对照：剩余 7 条经 hub 不冒充 consumed

同合成回包经 `dispatchIntegrated`：FD004 `ok-null`（backoff=null
合契约；非 null 内键仍待样本）、FD005/FD118/FD119/FD091/FD261
`needs-backend`（子键契约无现有代码依据，待后端真回包样本）、
FD017 `missing`（列表回包无 result 不冒充回执）；7 条同为
`wired=true / level=partial / success=false /
responseVerified=false / not-formally-accepted`。即 hub 可达面为
复杂 52/52，但 consumed 只成立 45 条，剩余 7 条不因接线升级。

## 未验与剩余（不计完成）

- 45 条均为离线合成回包消费：登录真实回包逐卡、盘中 quote 新鲜度
  与三池一致性实测、正式入口集成、真机双端、全量回归+CI 均未验，
  归中央攒批/主工程。
- 标量 16 条后端真值、剩余 7 条后端样本，待真实回包/样本到位后
  按原编号原标准复跑，不提前升级状态。
- 本裁决只证明 hub 派发面可达与状态口径不冒充；候选页/正式入口
  的页面级呈现不在本次逐条范围内，不以 hub 结果冒充页面已验。
