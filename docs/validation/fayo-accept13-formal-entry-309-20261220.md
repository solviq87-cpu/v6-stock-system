# 验收13/20 正式入口实跑批量验收候选登记（剩余309）

- 日期：2026-12-20（Asia/Shanghai）；范围：只 #1149 本地源，未推送/未合并/未部署，零新增费用。
- 正式入口：`V6_BO/public/nova/muse-live.html` 页面脚本真执行（假 DOM 宿主 + fetch 桩：仅 `/api/state` 返回 view 会话当日样本，其余路由 500；**无真实后端/本人登录/真实回包/真机**，故只证页面流程可达与判定渲染，不计真实、不签收）。
- 流程：页面初始化 2803ms → 壳流程（btnTheme click ok；openSearch/closeSearch ok；renderCardDir(C01) outCardDir len=255；renderRadar24/renderReview13 ok）→ 309 逐号 `in423Id→btn423→out423` 点击实跑 20583ms → `dispatchLiveSummary(309, expectedTotal=309, fetchedByRoute=页面已取 /api/state 同源)` 批量交叉核对 26619ms。
- 初始化证据：身份：查看（服务端会话）；22 池：有数据 1 · 真实空池 1 · 缺档/锁定/无权 20（不计 0）。点有数据池查看行，点代码进入个股。
- 页面 fetch 路由：/api/state、/api/quant-picks、/api/auction-resonance、/api/intraday-strong、/api/v6/matches；派发真源自洽 verifyDispatchTruth.ok=true；assembly18 命名空间 18 件、underlying 契约 ok=true。
- 文件 sha256：muse-live.html=63833c65c66acd46…；muse-live-entry.mjs=f3cfce9edd86c8f3…；muse-309-asset-graph.mjs=e71453870726a221…；muse-accept13-formal309.mjs=4a052202e41e63cb…

## 结论（候选逐号登记汇总）

- 页面流程可达（owner 唯一 + UI 渲染判定）：**309/309**；UI 判定与批量派发不一致：0（无）；登记完整性 issues：0。
- **candidate-now（可送中央批量验收复裁）：0**——无真实回包供数时 ok 恒 false，如实不造绿。
- 分档：page-flow-local-next=101；page-flow-blocked-external=208。
- 计数判定分布：missing=158；rejected=80；partial=1；incomplete-denominator=30；consumed=1；ok-empty=1；classified-isolated-contract=38；批量汇总 verdict=rejected、allGreen=false。
- countsAsReal=false、signoffDelta=0、acceptance=not-formally-accepted；剩余仍以中央台账 309 为准，本登记不销账。
- 下一步：local-next 101 号先做本地组装/归档/handler/解锁材料后同链复跑；blocked-external 208 号等对应外部根（登录会话76/后端样本/治理/研究样本/生产注入/40卡回包/真机/授权）解除后同图复跑，外部根只挡下游。

## 逐号登记（309）

| 编号 | 分组 | 依赖根 | 根状态 | owner | 计数判定 | UI判定 | 分档 | 首要原因 |
|---|---|---|---|---|---|---|---|---|
| ACT01 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：query、generation、displayedGeneration、items |
| ACT02 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：filters、beforeCount、afterCount、items |
| ACT03 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：quoteAtBefore、quoteAtAfter、receivedAt、claimedRefreshed |
| ACT06 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：from、to、stack |
| ACT07 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：stack、restoredState、savedState |
| ACT08 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：selectedDay、displayedDay、generation、displayedGeneration |
| ACT09 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：historyDay、today、isHistoricalLabel |
| ACT10 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：code、period、barPeriod、bars |
| ACT12 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：mode、displayedMode、dataDay、displayedDay |
| ACT13 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：sequence、displayedCode、lastCode、staleShown |
| UI07 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：accountId、ledgerRows、rejectedRows、page、pageSize、total |
| REPORT01 | A18-P3BC | root-archive-report | ready | integrated | rejected | rejected | page-flow-local-next | 架构体检存在 40 个问题，未达标（不计通过） |
| REPORT02 | A18-P3BC | root-archive-report | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：sources[{id,coveragePct,staleRatePct,conflictRatePct}] |
| REPORT03 | A18-P3BC | root-card40-return | blocked-external | integrated | partial | partial | page-flow-blocked-external | 未达标（不计通过）：卡片未逐项查完（34/40，未查 6） |
| REPORT07 | A18-P3BC | root-archive-report | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：flows[{name,steps,passedSteps,ranAt}] |
| REPORT12 | A18-P3BC | root-archive-report | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：issues[{id,rootCause,fix,verified}] |
| 80.i | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：categories[{kind,count}]（四类样本） |
| OUT01 | A18-P3BC | root-archive-act | ready | integrated | missing | missing | page-flow-local-next | 必需入参缺失：version、packageHash、testedSteps、rollbackPlan、testedRevision、packageRevision |
| 11.a | B1-P1B9 | root-governance | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 11.b | B1-P1B9 | root-governance | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 13.a | B1-P1B9 | root-governance | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 30.d | B1-P1B9 | root-governance | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 30.f | B1-P1B9 | root-governance | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 30.g | B1-P1B9 | root-governance | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 40.a | B1-P1B9 | root-governance | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| STR04 | B1-P1B9 | root-governance | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| STR09 | B1-P1B9 | root-governance | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| RT073 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT016 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT003 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT019 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT049 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT105 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT088 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT072 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT081 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT082 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT017 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT018 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT078 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT079 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT091 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT092 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT005 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT009 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT029 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT032 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT033 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT035 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT053 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT054 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT055 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT056 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT097 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT098 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT102 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT077 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| RT103 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN051 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN052 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN054 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN056 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN057 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN058 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN059 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN060 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN061 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN062 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| FN064 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| C14 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| C34 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| C35 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 宿主会话身份缺失，入口不以载荷自报身份组装 |
| SYS11 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：backgroundRunning、lastScanAt（不以路由表/自报字段冒充） |
| SYS25 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：editSession、viewSession（不以路由表/自报字段冒充） |
| SYS26 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：deviceA、deviceB、decision（不以路由表/自报字段冒充） |
| SYS27 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：deviceId、actorRole（不以路由表/自报字段冒充） |
| REPORT09 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：checks（不以路由表/自报字段冒充） |
| STATE07 | B2-P2B51 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：injectedState、role、route、method、denied、leakedFields、trace（不以路由表/自报字段冒充） |
| REPORT04 | B3-P3BC3 | root-governance | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：indicatorsTotal、indicatorsChecked、evidenceMissing |
| REPORT11 | B3-P3BC3 | root-governance | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：featuresBefore、featuresAfter、removed |
| SITE05 | B3-P3BC3 | root-governance | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：entryKind、steps、productionTouched |
| FD006 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD140 | B4-P2A45 | root-backend-sample | blocked-external | integrated | consumed | consumed | page-flow-blocked-external | success/responseVerified 非明确真值，离线判定最高 partial |
| FD141 | B4-P2A45 | root-backend-sample | blocked-external | integrated | ok-empty | ok-empty | page-flow-blocked-external | 未知 state=ok-empty，未判定不冒充正常 |
| FD149 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD150 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD161 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD116 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD173 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD178 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD196 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD225 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD243 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD025 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD092 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD096 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD126 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD101 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD105 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD013 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD157 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD158 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD048 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD049 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD050 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD051 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD052 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD053 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD077 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD078 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD079 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD080 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD081 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD082 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD083 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD084 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD259 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD260 | B4-P2A45 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD262 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD263 | B4-P2A45 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD064 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD065 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD085 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD086 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN055 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD059 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD060 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD061 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD062 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD063 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN086 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN087 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD093 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD094 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD095 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN093 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN108 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN101 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN105 | B5-P3A19 | root-unlock-b5 | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| C03 | C1-P1A17 | root-handler-c03 | ready | integrated | missing | missing | page-flow-local-next | state=missing 属未判定/缺数据，不报正常 |
| EV09 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| EV10 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| C04 | C1-P1A17 | root-handler-c04 | ready | integrated | missing | missing | page-flow-local-next | state=missing 属未判定/缺数据，不报正常 |
| R14 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| R15 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| R18 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| C22 | C1-P1A17 | root-handler-c22 | ready | integrated | missing | missing | page-flow-local-next | state=missing 属未判定/缺数据，不报正常 |
| C31 | C1-P1A17 | root-handler-c31 | ready | integrated | missing | missing | page-flow-local-next | state=missing 属未判定/缺数据，不报正常 |
| C37 | C1-P1A17 | root-handler-c37 | ready | integrated | missing | missing | page-flow-local-next | state=missing 属未判定/缺数据，不报正常 |
| C39 | C1-P1A17 | root-handler-c39 | ready | integrated | missing | missing | page-flow-local-next | state=missing 属未判定/缺数据，不报正常 |
| REVIEW09 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| REVIEW11 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| REVIEW13 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| R20 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| REVIEW12 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| C26 | C1-P1A17 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| 09.a | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 09.o | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 09.p | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 09.r | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 41.c | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 41.d | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 42.b | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 44.a | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 45.a | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 45.b | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 48.c | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 48.e | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 49.b | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 49.e | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 49.g | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 51.a | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 51.b | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 51.c | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 51.d | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 53.e | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| 16.a | C2a-research38 | root-research-sample | blocked-external | batch72 | rejected | rejected | page-flow-blocked-external | 独立守卫拦截：source 须为非空字符串（对象/数字/空白不算来源）；firstKnownAt/decisionAt 须为 2000 年后 epoch ms 整数（负数/小数不算时点）；auctionThresholdPct 须在 [-30,30]（竞价涨幅物理域）；weakD |
| 16.b | C2a-research38 | root-research-sample | blocked-external | batch72 | rejected | rejected | page-flow-blocked-external | 独立守卫拦截：source 须为非空字符串（对象/数字/空白不算来源）；firstKnownAt/decisionAt 须为 2000 年后 epoch ms 整数（负数/小数不算时点） |
| 20.a | C2a-research38 | root-research-sample | blocked-external | batch72 | rejected | rejected | page-flow-blocked-external | 独立守卫拦截：source 须为非空字符串（对象/数字/空白不算来源）；firstKnownAt/decisionAt 须为 2000 年后 epoch ms 整数（负数/小数不算时点）；轮动段 0 < 最小段数 5，平均持续不具置信；strategyLagMinutes 须在  |
| 21.a | C2a-research38 | root-research-sample | blocked-external | batch72 | rejected | rejected | page-flow-blocked-external | 独立守卫拦截：source 须为非空字符串（对象/数字/空白不算来源）；firstKnownAt/decisionAt 须为 2000 年后 epoch ms 整数（负数/小数不算时点）；groups.large 超出 (-100,100]；groups.small 超出 (-1 |
| 21.b | C2a-research38 | root-research-sample | blocked-external | batch72 | rejected | rejected | page-flow-blocked-external | 独立守卫拦截：source 须为非空字符串（对象/数字/空白不算来源）；firstKnownAt/decisionAt 须为 2000 年后 epoch ms 整数（负数/小数不算时点） |
| 22.b | C2a-research38 | root-research-sample | blocked-external | batch72 | rejected | rejected | page-flow-blocked-external | 独立守卫拦截：source 须为非空字符串（对象/数字/空白不算来源）；firstKnownAt/decisionAt 须为 2000 年后 epoch ms 整数（负数/小数不算时点）；dropThresholdPct 须在 (0,100]；分类段 0 < 最小段数 10 |
| 25.a | C2a-research38 | root-research-sample | blocked-external | batch72 | rejected | rejected | page-flow-blocked-external | 独立守卫拦截：source 须为非空字符串（对象/数字/空白不算来源）；firstKnownAt/decisionAt 须为 2000 年后 epoch ms 整数（负数/小数不算时点）；indexPct20d 超出 (-100,100]；volatilityPct 须在 [0, |
| 17.a | C2a-research38 | root-research-sample | blocked-external | batch72 | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| 27.a | C2a-research38 | root-research-sample | blocked-external | batch72 | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| 28.a | C2a-research38 | root-research-sample | blocked-external | batch72 | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| 31.a | C2a-research38 | root-research-sample | blocked-external | batch72 | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| 31.b | C2a-research38 | root-research-sample | blocked-external | batch72 | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| 32.j | C2a-research38 | root-research-sample | blocked-external | batch72 | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| STR05 | C2a-research38 | root-research-sample | blocked-external | integrated | incomplete-denominator | incomplete-denominator | page-flow-blocked-external | state=incomplete-denominator 属未判定/缺数据，不报正常 |
| MD17 | C2a-research38 | root-industry-auth | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：sources[] |
| 14.b | C2a-research38 | root-research-sample | blocked-external | batch72 | missing | missing | page-flow-blocked-external | sample extra 缺失：repeatCount |
| 12.a | C2a-research38 | root-research-sample | blocked-external | integrated | rejected | rejected | page-flow-blocked-external |  |
| FN095 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN096 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN099 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN103 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN104 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN106 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN109 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN111 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN113 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN116 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN117 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN090 | C2c-researchHandler16 | root-unlock-c2c | ready | batch72 | rejected | rejected | page-flow-local-next |  |
| FN115 | C2c-researchHandler16 | root-unlock-c2c | ready | batch72 | rejected | rejected | page-flow-local-next |  |
| FN110 | C2c-researchHandler16 | root-unlock-c2c | ready | batch72 | missing | missing | page-flow-local-next | state=missing 属未判定/缺数据，不报正常 |
| FN114 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN107 | C2c-researchHandler16 | root-unlock-c2c | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN022 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN023 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN024 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN025 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN026 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN027 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN028 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN029 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN030 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN031 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN032 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN035 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN036 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN037 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN038 | C2d-ledgerRoute28 | root-unlock-c2d | ready | batch72 | missing | missing | page-flow-local-next | 必需入参缺失：account、positions[]、ledger |
| FN039 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN040 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN042 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN043 | C2d-ledgerRoute28 | root-unlock-c2d | ready | batch72 | missing | missing | page-flow-local-next | 结算勾稽必需入参缺失：account、date、equity、cash、marketValue（仅 equity+date 不构成勾稽） |
| FN044 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN045 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FN046 | C2d-ledgerRoute28 | root-unlock-c2d | ready | batch72 | missing | missing | page-flow-local-next | 齐备核对必需入参缺失：account、requiredEvidence[]（齐备清单真源）、evidence[]、asOf（合法日期，判证据时效）（仅 account 不构成齐备结论） |
| FN097 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| RT041 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| RT042 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| RT011 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| RT065 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| RT071 | C2d-ledgerRoute28 | root-unlock-c2d | ready | integrated | classified-isolated-contract | classified-isolated-contract | page-flow-local-next | 后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程 |
| FD005 | C3-P2A7 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD118 | C3-P2A7 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD119 | C3-P2A7 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD091 | C3-P2A7 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD261 | C3-P2A7 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD017 | C3-P2A7 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FD004 | C3-P2A7 | root-backend-sample | blocked-external | integrated | missing | missing | page-flow-blocked-external | state=missing 属未判定/缺数据，不报正常 |
| FN068 | C4-P2B7 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：purpose（不以路由表/自报字段冒充） |
| FN069 | C4-P2B7 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：purpose、deviceId（不以路由表/自报字段冒充） |
| FN070 | C4-P2B7 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：purpose、confirm（不以路由表/自报字段冒充） |
| FN071 | C4-P2B7 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：purpose（不以路由表/自报字段冒充） |
| FN073 | C4-P2B7 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：purpose、masked（不以路由表/自报字段冒充） |
| FN074 | C4-P2B7 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：purpose、ticket（不以路由表/自报字段冒充） |
| FN075 | C4-P2B7 | root-login-session | blocked-external | integrated | missing | missing | page-flow-blocked-external | 业务字段缺失：purpose、ticket（不以路由表/自报字段冒充） |
| FD187 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD188 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD189 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD190 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD191 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD192 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD193 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD194 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD195 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD205 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD206 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD207 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD208 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD209 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD210 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD211 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD212 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD213 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD234 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD235 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD236 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD237 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD238 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD239 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD240 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD241 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD242 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD251 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD252 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD253 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD254 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD255 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD256 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD257 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD258 | C5a-pool35 | root-governance | blocked-external | integrated | rejected | rejected | page-flow-blocked-external | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN078 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN082 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN083 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FN077 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD054 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD055 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD056 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD058 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD088 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD089 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD264 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD265 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD266 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD267 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| FD268 | C5b-sensitive15 | root-unlock-c5b | ready | integrated | rejected | rejected | page-flow-local-next | opts 的 role 声明非 edit（或非字符串），零调用拒绝 |
| STATE01 | C6-P3BC8 | root-production-injection | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：injectedState（须为 normal）、trace[{stage,state}] |
| STATE02 | C6-P3BC8 | root-production-injection | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：injectedState（须为 missing）、trace、displayedValue |
| STATE03 | C6-P3BC8 | root-production-injection | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：injectedState、trace、ageMs、ttlMs、labeledRealtime |
| STATE04 | C6-P3BC8 | root-production-injection | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：injectedState、trace、sourceValues |
| STATE05 | C6-P3BC8 | root-production-injection | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：injectedState、trace、retryBackoffMs、queuePreserved、freshClaimed |
| STATE06 | C6-P3BC8 | root-production-injection | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：injectedState、trace、httpStatus、fallbackLabeled |
| STATE08 | C6-P3BC8 | root-production-injection | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：injectedState、beforeState、afterState、failureAt、recoveryAt、backlogBefore、backlogAfter、trace |
| UI05 | C6-P3BC8 | root-formal-device | blocked-external | integrated | missing | missing | page-flow-blocked-external | 必需入参缺失：marketDay、poolDay、stockCode、klineCode、klineDay |

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
