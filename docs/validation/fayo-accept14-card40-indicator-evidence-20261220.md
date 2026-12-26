# 验收14/20 40卡逐张逐指标证据核对（2026-12-20）

本地源 `~/workspace/fayo-frontend-wiring-src`，只 #1149，未推送/未合并/未部署。剩余309不变，转完整0，正式签收453/1229新增0，responseVerified 0/40。

## 新鲜实跑（不沿用旧数）
- `node V6_BO/public/nova/muse-real-cards-d.mjs` 00:38 CST 完成（tradeDay 2026-12-18）：有值91/缺失200/未判定6（297逐卡实例），唯一有值绑定49，真达8卡 C01/C02/C03/C05/C06/C07/C17/C38，全指标仅C05。
- 降级如实：sourceErrors=[tencent-quote TimeoutError]，scan total=null TimeoutError，searchItems=4。较00:32复跑100有值少9、较110基线少19，未用旧数据补。
- 少9根因定位：C06 `/api/analyze` 整路由未喂（code/name/price/pct/asOf/ma5/ma10/ma20/flowWhy），kline 回退批次A致 n、dataQuality.priceBasis 缺失，C06 11/25。数分钟后单独复跑 `fetchRealSupplyB()` 已恢复：gaps=[]、analyze/kline 均喂、7报价双源交叉 verified=true、日K60根末根2026-12-18。属腾讯源瞬时超时，非代码回归；但 runBatchD 输出不透传 bSupply.gaps，9字段掉线在回执里无原因登记——证据链缺口，建议中央攒批时补透传（本线只验收不改码）。
- 两融沪市2026-12-18真实（融资余额1152846083868、融券18025044138、合计1170871128006，单市partial、深市null不借旧日、sourceQuoteAt=null）；adapter元数据有值9、margin有值24（6字段×4卡共享重复计数）。
- 专项合跑30/30 pass：card-evidence、card-gap、card-contract18、real-cards-d、card-evidence-display、card-tier-verify、wiring-cards。

## 计数口径核对（本线新发现，防误读）
- 297=逐卡GET指标实例合计；唯一GET绑定181，共享重复116（64个绑定被多卡共享，最多4卡）。auditAllCards 的 uniqueContractBindings=268 混入87条POST绑定（51条与GET同路由同字段、36条POST独有：test-push/lock系/auth/code/holdings写），sharedDuplicateCount=29 是 297-268 的混算，不可当共享重复数。POST 87条不在297分母内，写路由证据未被逐指标计数覆盖。
- 有值91同理含共享重复：唯一有值仅49；margin 24/91、adapter元数据9/91。
- 路由105条：有绑定字段32（GET 23+POST独有9）、无绑定73；但73中52条已被 contract18 契约覆盖、与POST覆盖去重后真正三层皆无字段证据的路由24条（mobile-digest/kline-marks/holdings/ops/risk-workbench×2/lock/unlock/lock/trust/decision-sector-context/reference-indexes/learn×3/research/workspace/research/shortline/settings/feishu/system/readiness/decision-center×2/opportunity-radar/fast-stock-moves/signals/evidence/close-review-evidence/research/automatic-evidence/research/deep）。报「73条无字段路由」须注明未计 contract18 层。
- 语义字典：唯一绑定253/268已知、15未知（test-push 4、kline 7、analyze ma×3+paperHidden）；逐卡口径未知仅C06 11项，test-push 4项因POST不在逐卡分母而不可见。
- 18卡「待补契约」命名已滞后：contract18 已补99字段（backend74/explicit-write19/public4/local2，空载荷valued0），但未并入 registry 297分母，adjudicate 仍以 total=0 判 blocked-no-contract。两层证据未统一，中央集成时须合并口径或改名「契约已补·待供数」。

## 逐卡总表（40卡）
|卡|名称|证据层|路由(无字段)|契约指标|新鲜有值/缺失/未判定|note|contract18|裁决|
|---|---|---|---|---|---|---|---|---|
|C01|刷新与时点状态胶囊|contract|2(0)|27|13/13/1|-|-|组装中|
|C02|市场脉冲|contract|2(1)|20|13/6/1|-|-|组装中|
|C03|机会池（七池）|contract|7(0)|65|17/48/0|-|-|组装中|
|C04|竞价复盘|note|3(3)|0|0/0/0|4|6|待供数(contract18已补)|
|C05|全局搜索|contract|1(0)|5|5/0/0|-|-|离线组装完成|
|C06|个股详情|contract|4(2)|25|11/12/2|-|-|组装中|
|C07|自动推送偏好与实发|contract|4(1)|21|3/18/0|-|-|组装中|
|C08|持仓资产簿|contract|2(1)|12|0/12/0|-|-|外部登录真值|
|C09|风控巡检|contract|3(2)|12|0/12/0|-|-|外部登录真值|
|C10|模拟盘|note|4(4)|0|0/0/0|3|6|待供数(contract18已补)|
|C11|推送记录与回执|contract|3(2)|5|0/5/0|-|-|外部登录真值|
|C12|检测中心|contract|1(0)|7|0/7/0|-|-|外部登录真值|
|C13|身份与访问|contract|3(2)|6|0/6/0|-|-|外部登录真值|
|C14|口令安全（修改密码）|note|4(4)|0|0/0/0|2|6|待供数(contract18已补)|
|C15|设备授权与管理|contract|5(4)|5|0/5/0|-|-|外部登录真值|
|C16|找回手机|contract|4(3)|3|0/3/0|-|-|外部登录真值|
|C17|板块主线与指数|contract|3(2)|20|13/6/1|-|-|组装中|
|C18|ETF 及大资金|contract|1(0)|5|0/5/0|-|-|外部登录真值|
|C19|政策事件与新闻公告|note|2(2)|0|0/0/0|5|7|待供数(contract18已补)|
|C20|策略竞争|none|3(3)|0|0/0/0|-|5|待供数(contract18已补)|
|C21|AI 研究与因子|none|3(3)|0|0/0/0|-|5|待供数(contract18已补)|
|C22|历史回测|note|3(3)|0|0/0/0|4|7|待供数(contract18已补)|
|C23|复盘进化与学习|contract|4(3)|7|0/7/0|-|-|外部登录真值|
|C24|研究档案|contract|3(2)|3|0/3/0|-|-|外部登录真值|
|C25|通知路由与通道|contract|3(2)|5|0/5/0|-|-|外部登录真值|
|C26|数据采集与研究证据|none|9(9)|0|0/0/0|-|12|待供数(contract18已补)|
|C27|权威账本|note|2(2)|0|0/0/0|1|4|待供数(contract18已补)|
|C28|风险证据导入|note|1(1)|0|0/0/0|1|4|待供数(contract18已补)|
|C29|36 规则|note|2(2)|0|0/0/0|1|3|待供数(contract18已补)|
|C30|自适应与完整实验|note|3(3)|0|0/0/0|1|6|待供数(contract18已补)|
|C31|缓存磁盘实验|note|6(6)|0|0/0/0|4|9|待供数(contract18已补)|
|C32|模型运行与容量检测|note|3(3)|0|0/0/0|1|4|待供数(contract18已补)|
|C33|系统就绪与版本|contract|2(1)|6|0/6/0|-|-|外部登录真值|
|C34|受控源码|none|2(2)|0|0/0/0|-|3|待供数(contract18已补)|
|C35|发布收件箱|none|4(4)|0|0/0/0|-|5|待供数(contract18已补)|
|C36|外观与本机偏好|none|0(0)|0|0/0/0|-|2|待供数(contract18已补)|
|C37|决策中心与每日选股复盘|contract|3(2)|7|0/7/0|-|-|外部登录真值|
|C38|机会雷达与异动盯盘|contract|5(2)|28|16/11/1|-|-|组装中|
|C39|投资助手|note|2(2)|0|0/0/0|4|5|待供数(contract18已补)|
|C40|证据工作台与深度研究|contract|5(4)|3|0/3/0|-|-|外部登录真值|

裁决分布：真正完整0、离线组装完成1(C05)、组装中7(C01 13/27、C02 13/20、C03 17/65、C06 11/25降级、C07 3/21、C17 13/20、C38 16/28)、外部登录真值14(C08/C09/C11/C12/C13/C15/C16/C18/C23/C24/C25/C33/C37/C40)、待供数18(C04/C10/C14/C19/C20/C21/C22/C26/C27/C28/C29/C30/C31/C32/C34/C35/C36/C39)。gap层：contract-full 5/partial 17/note-only 12/no-evidence 5/local 1。

## 逐指标附录
### C01 刷新与时点状态胶囊（组装中，13/27）
- 有值: /api/state marketClock.day; /api/state marketClock.trading; /api/state snapshotDay; /api/state dashboard.observedAt; /api/state dashboard.indices[]; /api/state dashboard.rows[]; /api/state opportunityRadar.items[]; /api/state external.items.margin.note; /api/state external.items.margin.rzBalance; /api/state external.items.margin.rqBalance; /api/state external.items.margin.totalBalance; /api/state external.items.margin.date; /api/state external.items.margin.partial
- 未判定: /api/state external.items.margin.sourceQuoteAt(ok-null)
- 缺失: /api/state snapshotSchemaVersion; /api/state sessionRole; /api/state dashboard.mood.upRatio; /api/state closeSession; /api/state closeSession.cards; /api/state configRevisionHint; /api/diag ok; /api/diag at; /api/diag ts; /api/diag backoff; /api/diag dayGuard; /api/diag financial; /api/diag notificationArchive.receiverDeliveryCertified
### C02 市场脉冲（组装中，13/20）
- 有值: /api/state marketClock.day; /api/state marketClock.trading; /api/state snapshotDay; /api/state dashboard.observedAt; /api/state dashboard.indices[]; /api/state dashboard.rows[]; /api/state opportunityRadar.items[]; /api/state external.items.margin.note; /api/state external.items.margin.rzBalance; /api/state external.items.margin.rqBalance; /api/state external.items.margin.totalBalance; /api/state external.items.margin.date; /api/state external.items.margin.partial
- 未判定: /api/state external.items.margin.sourceQuoteAt(ok-null)
- 缺失: /api/state snapshotSchemaVersion; /api/state sessionRole; /api/state dashboard.mood.upRatio; /api/state closeSession; /api/state closeSession.cards; /api/state configRevisionHint
### C03 机会池（七池）（组装中，17/65）
- 有值: /api/wash-trend items[]; /api/wash-trend count; /api/wash-trend boardFallback; /api/wash-trend note; /api/wash-trend marketFrozen; /api/wash-trend freezeUnavailable; /api/wash-trend snapshotRetained; /api/wash-trend snapshotDay; /api/shortline candidates[]; /api/shortline generatedAt; /api/shortline marketFrozen; /api/shortline freezeUnavailable; /api/shortline snapshotRetained; /api/shortline snapshotDay; /api/v6/matches snapshotId; /api/v6/matches totalSignals; /api/v6/matches items[]
- 缺失: /api/quant-picks items[]; /api/quant-picks count; /api/quant-picks boardFallback; /api/quant-picks note; /api/quant-picks items[].currentCardObservation.quote; /api/quant-picks marketFrozen; /api/quant-picks freezeUnavailable; /api/quant-picks snapshotRetained; /api/quant-picks snapshotDay; /api/auction-resonance items[]; /api/auction-resonance count; /api/auction-resonance boardFallback; /api/auction-resonance note; /api/auction-resonance items[].currentCardObservation.quote; /api/auction-resonance marketFrozen; /api/auction-resonance freezeUnavailable; /api/auction-resonance snapshotRetained; /api/auction-resonance snapshotDay; /api/intraday-strong items[]; /api/intraday-strong count; /api/intraday-strong boardFallback; /api/intraday-strong note; /api/intraday-strong items[].currentCardObservation.quote; /api/intraday-strong marketFrozen; /api/intraday-strong freezeUnavailable; /api/intraday-strong snapshotRetained; /api/intraday-strong snapshotDay; /api/preseal day; /api/preseal sealedN; /api/preseal preN; /api/preseal preRate; /api/preseal items[].code; /api/preseal items[].via; /api/preseal items[].result; /api/preseal marketFrozen; /api/preseal freezeUnavailable; /api/preseal snapshotRetained; /api/preseal snapshotDay; /api/shortline timing; /api/shortline cycle; /api/v6/matches totalScanned; /api/v6/matches totalStocks; /api/v6/matches hasMore; /api/v6/matches nextCursor; /api/v6/matches items[].hit[].id; /api/v6/matches items[].hit[].text; /api/v6/matches completeForScope; /api/v6/matches liveCertified
### C04 竞价复盘（待供数(contract18已补)，0/0）
- contract18 6字段(空载荷valued0): /api/auction-log items(backend); /api/auction-review code(backend); /api/auction-review date(backend); /api/auction-review signal(backend); /api/auction-review outcome(backend); /api/review-detail missingReason(backend)
- note字段名: code, date, signal, outcome
### C05 全局搜索（离线组装完成，5/5）
- 有值: /api/search items[]; /api/search items[].code; /api/search items[].name; /api/search items[].price; /api/search items[].pct
### C06 个股详情（组装中，11/25）
- 有值: /api/kline code; /api/kline rows[].date; /api/kline rows[].open; /api/kline rows[].close; /api/kline rows[].high; /api/kline rows[].low; /api/kline rows[].volume; /api/kline hasMore; /api/kline nextEnd; /api/kline dataQuality.learningEligible; /api/kline dataQuality.amountMethod
- 未判定: /api/kline rows[].amount(ok-null); /api/kline dataQuality.quoteAt(invalid)
- 缺失: /api/analyze code; /api/analyze name; /api/analyze price; /api/analyze pct; /api/analyze asOf; /api/analyze ma.ma5; /api/analyze ma.ma10; /api/analyze ma.ma20; /api/analyze flowWhy; /api/analyze paperHidden; /api/kline n; /api/kline dataQuality.priceBasis
### C07 自动推送偏好与实发（组装中，3/21）
- 有值: /api/fast-stock-moves/watch items[].code; /api/fast-stock-moves/watch items[].name; /api/fast-stock-moves/watch limit
- 缺失: /api/config revision; /api/config writable; /api/config investmentAssistant; /api/config cfgSet; /api/config cfgRange; /api/holdings items[]; /api/holdings valuationStatus; /api/holdings summary.capital; /api/holdings summary.positionPct; /api/holdings summary.market; /api/holdings summary.profit; /api/holdings cfg.maxPosPct; /api/holdings cfg.stopPct; /api/holdings cfg.reducePct; /api/holdings cfg.takePct; /api/holdings brokerVerified; /api/holdings canTrade; /api/fast-stock-moves/watch items[].condition
### C08 持仓资产簿（外部登录真值，0/12）
- 缺失: /api/holdings items[]; /api/holdings valuationStatus; /api/holdings summary.capital; /api/holdings summary.positionPct; /api/holdings summary.market; /api/holdings summary.profit; /api/holdings cfg.maxPosPct; /api/holdings cfg.stopPct; /api/holdings cfg.reducePct; /api/holdings cfg.takePct; /api/holdings brokerVerified; /api/holdings canTrade
### C09 风控巡检（外部登录真值，0/12）
- 缺失: /api/holdings items[]; /api/holdings valuationStatus; /api/holdings summary.capital; /api/holdings summary.positionPct; /api/holdings summary.market; /api/holdings summary.profit; /api/holdings cfg.maxPosPct; /api/holdings cfg.stopPct; /api/holdings cfg.reducePct; /api/holdings cfg.takePct; /api/holdings brokerVerified; /api/holdings canTrade
### C10 模拟盘（待供数(contract18已补)，0/0）
- contract18 6字段(空载荷valued0): /api/paper sim(backend); /api/paper paper.pool(backend); /api/paper paper.pre(backend); /api/paper/ledger items(backend); /api/paper/execution-score score(backend); /api/paper/execution-report recordedAt(backend)
- note字段名: sim, paper.pool, paper.pre
### C11 推送记录与回执（外部登录真值，0/5）
- 缺失: /api/push-log log[]; /api/push-log count; /api/push-log shown; /api/push-log sentToday; /api/push-log result
### C12 检测中心（外部登录真值，0/7）
- 缺失: /api/diag ok; /api/diag at; /api/diag ts; /api/diag backoff; /api/diag dayGuard; /api/diag financial; /api/diag notificationArchive.receiverDeliveryCertified
### C13 身份与访问（外部登录真值，0/6）
- 缺失: /api/lock/status role; /api/lock/status hasPassword; /api/lock/status hasViewPassword; /api/lock/status hasBoundPhone; /api/lock/status boundPhone; /api/lock/status appVer
### C14 口令安全（修改密码）（待供数(contract18已补)，0/0）
- contract18 6字段(空载荷valued0): /api/lock/change ok(explicit-write); /api/lock/change purpose(explicit-write); /api/lock/forgot ticket(explicit-write); /api/lock/otp-delivery deliveryStatus(explicit-write); /api/lock/verify-code verified(explicit-write); /api/lock/verify-code otpToken(explicit-write)
- note字段名: ticket, otpToken
### C15 设备授权与管理（外部登录真值，0/5）
- 缺失: /api/lock/devices items[].id; /api/lock/devices items[].role; /api/lock/devices items[].ts; /api/lock/devices items[].idleLeftHours; /api/lock/devices viewIdleHours
### C16 找回手机（外部登录真值，0/3）
- 缺失: /api/lock/phone bound; /api/lock/phone masked; /api/lock/phone ownershipVerified
### C17 板块主线与指数（组装中，13/20）
- 有值: /api/state marketClock.day; /api/state marketClock.trading; /api/state snapshotDay; /api/state dashboard.observedAt; /api/state dashboard.indices[]; /api/state dashboard.rows[]; /api/state opportunityRadar.items[]; /api/state external.items.margin.note; /api/state external.items.margin.rzBalance; /api/state external.items.margin.rqBalance; /api/state external.items.margin.totalBalance; /api/state external.items.margin.date; /api/state external.items.margin.partial
- 未判定: /api/state external.items.margin.sourceQuoteAt(ok-null)
- 缺失: /api/state snapshotSchemaVersion; /api/state sessionRole; /api/state dashboard.mood.upRatio; /api/state closeSession; /api/state closeSession.cards; /api/state configRevisionHint
### C18 ETF 及大资金（外部登录真值，0/5）
- 缺失: /api/research/deep/capital-policy result; /api/research/deep/capital-policy result.mode; /api/research/deep/capital-policy result.researchOnly; /api/research/deep/capital-policy result.canNotify; /api/research/deep/capital-policy result.canTrade
### C19 政策事件与新闻公告（待供数(contract18已补)，0/0）
- contract18 7字段(空载荷valued0): /api/research/news-evidence symbol(backend); /api/research/news-evidence asOf(backend); /api/research/news-evidence items(backend); /api/research/news-evidence retrievalCoverage(backend); /api/stock-news-risk publishedAt(public); /api/stock-news-risk knownAt(public); /api/stock-news-risk riskLevel(backend)
- note字段名: symbol, asOf, offset, limit, retrievalCoverage
### C20 策略竞争（待供数(contract18已补)，0/0）
- contract18 5字段(空载荷valued0): /api/strategy/dashboard strategies(backend); /api/strategy/dashboard sampleSize(backend); /api/reference-strategy-stats version(backend); /api/reference-strategy-stats calibrated(backend); /api/reference-strategy-research status(explicit-write)
### C21 AI 研究与因子（待供数(contract18已补)，0/0）
- contract18 5字段(空载荷valued0): /api/research/agent-status model(backend); /api/research/agent-status configured(backend); /api/research/public-factors factors(explicit-write); /api/research/public-factors missingFactors(backend); /api/research/learning-runtime oosValidated(backend)
### C22 历史回测（待供数(contract18已补)，0/0）
- contract18 7字段(空载荷valued0): /api/backtest taskId(explicit-write); /api/backtest status(backend); /api/backtest/result pending(backend); /api/backtest/result empty(backend); /api/backtest/result error(backend); /api/backtest/result recordedAt(backend); /api/research/paper-account accountId(backend)
- note字段名: pending, empty, error, recordedAt
### C23 复盘进化与学习（外部登录真值，0/7）
- 缺失: /api/decision-center/pick-review result.day; /api/decision-center/pick-review result.status; /api/decision-center/pick-review result.asOf; /api/decision-center/pick-review result.rows[].code; /api/decision-center/pick-review result.rows[].freezeHash; /api/decision-center/pick-review result.rows[].price; /api/decision-center/pick-review result.rows[].windows[]
### C24 研究档案（外部登录真值，0/3）
- 缺失: /api/research/evidence-workbench ok; /api/research/evidence-workbench result; /api/research/evidence-workbench result.templates[]
### C25 通知路由与通道（外部登录真值，0/5）
- 缺失: /api/config revision; /api/config writable; /api/config investmentAssistant; /api/config cfgSet; /api/config cfgRange
### C26 数据采集与研究证据（待供数(contract18已补)，0/0）
- contract18 12字段(空载荷valued0): /api/research/stock-observation-status code(backend); /api/research/stock-observation-status provider(backend); /api/research/stock-observation-status hasArchive(backend); /api/research/stock-observations items(backend); /api/research/stock-memory updatedAt(backend); /api/research/observe-stock accepted(explicit-write); /api/research/public-sectors items(backend); /api/research/sector-capture-relations relations(backend); /api/research/eastmoney-breadth upCount(public); /api/research/eastmoney-breadth downCount(public); /api/research/decision-pipeline status(backend); /api/research/import-workbook imported(explicit-write)
### C27 权威账本（待供数(contract18已补)，0/0）
- contract18 4字段(空载荷valued0): /api/research/order-account action(backend); /api/research/order-account accountKind(backend); /api/research/order-account items(backend); /api/paper/ledger items(backend)
- note字段名: action
### C28 风险证据导入（待供数(contract18已补)，0/0）
- contract18 4字段(空载荷valued0): /api/research/order-account action(backend); /api/research/order-account riskEvidenceStatus(backend); /api/research/order-account previewId(backend); /api/research/order-account batchVersion(backend)
- note字段名: action
### C29 36 规则（待供数(contract18已补)，0/0）
- contract18 3字段(空载荷valued0): /api/research/strategy36 catalog(backend); /api/research/strategy36/observe evaluatedAt(explicit-write); /api/research/strategy36/observe hitCount(explicit-write)
- note字段名: catalog
### C30 自适应与完整实验（待供数(contract18已补)，0/0）
- contract18 6字段(空载荷valued0): /api/research/adaptive-latest stale(backend); /api/research/adaptive-latest updatedAt(backend); /api/research/adaptive-market regime(backend); /api/research/complete-run taskId(explicit-write); /api/research/complete-run progress(backend); /api/research/complete-run finishedAt(backend)
- note字段名: stale
### C31 缓存磁盘实验（待供数(contract18已补)，0/0）
- contract18 9字段(空载荷valued0): /api/research/cache-scan scanned(backend); /api/research/cache-scan skipped(backend); /api/research/cache-ledger items(backend); /api/research/disk-save verifiedLive(explicit-write); /api/research/disk-scan scanned(backend); /api/research/disk-ledger items(backend); /api/research/history-refresh status(explicit-write); /api/research/cache-scan codes(backend); /api/research/cache-scan limit(backend)
- note字段名: codes, limit, skipped, verifiedLive
### C32 模型运行与容量检测（待供数(contract18已补)，0/0）
- contract18 4字段(空载荷valued0): /api/research/learning-runtime capacity(backend); /api/research/learning-runtime lastSuccessAt(backend); /api/research/agent-status model(backend); /api/research/capabilities items(backend)
- note字段名: probeModel
### C33 系统就绪与版本（外部登录真值，0/6）
- 缺失: /api/lock/status role; /api/lock/status hasPassword; /api/lock/status hasViewPassword; /api/lock/status hasBoundPhone; /api/lock/status boundPhone; /api/lock/status appVer
### C34 受控源码（待供数(contract18已补)，0/0）
- contract18 3字段(空载荷valued0): /api/source authorized(backend); /api/source restricted(backend); /api/source-all files(backend)
### C35 发布收件箱（待供数(contract18已补)，0/0）
- contract18 5字段(空载荷valued0): /api/release/requests items(backend); /api/release/requests queueState(backend); /api/release/command authorized(explicit-write); /api/release/update authorized(explicit-write); /api/release/publish authorized(explicit-write)
### C36 外观与本机偏好（待供数(contract18已补)，0/0）
- contract18 2字段(空载荷valued0): local theme(local); local syncClaim(local)
### C37 决策中心与每日选股复盘（外部登录真值，0/7）
- 缺失: /api/decision-center/pick-review result.day; /api/decision-center/pick-review result.status; /api/decision-center/pick-review result.asOf; /api/decision-center/pick-review result.rows[].code; /api/decision-center/pick-review result.rows[].freezeHash; /api/decision-center/pick-review result.rows[].price; /api/decision-center/pick-review result.rows[].windows[]
### C38 机会雷达与异动盯盘（组装中，16/28）
- 有值: /api/state marketClock.day; /api/state marketClock.trading; /api/state snapshotDay; /api/state dashboard.observedAt; /api/state dashboard.indices[]; /api/state dashboard.rows[]; /api/state opportunityRadar.items[]; /api/state external.items.margin.note; /api/state external.items.margin.rzBalance; /api/state external.items.margin.rqBalance; /api/state external.items.margin.totalBalance; /api/state external.items.margin.date; /api/state external.items.margin.partial; /api/fast-stock-moves/watch items[].code; /api/fast-stock-moves/watch items[].name; /api/fast-stock-moves/watch limit
- 未判定: /api/state external.items.margin.sourceQuoteAt(ok-null)
- 缺失: /api/state snapshotSchemaVersion; /api/state sessionRole; /api/state dashboard.mood.upRatio; /api/state closeSession; /api/state closeSession.cards; /api/state configRevisionHint; /api/opportunity-radar/receiver result.receiver.status; /api/opportunity-radar/receiver result.receiver.revision; /api/opportunity-radar/receiver result.receiver.focus; /api/opportunity-radar/receiver result.receiver.preferences.minimumPriority; /api/fast-stock-moves/watch items[].condition
### C39 投资助手（待供数(contract18已补)，0/0）
- contract18 5字段(空载荷valued0): /api/investment-assistant preferences(backend); /api/investment-assistant deliveryReadiness(backend); /api/investment-assistant runtime(backend); /api/investment-assistant/history historyCoverage(backend); /api/investment-assistant/history items(backend)
- note字段名: preferences, deliveryReadiness, runtime, historyCoverage
### C40 证据工作台与深度研究（外部登录真值，0/3）
- 缺失: /api/research/evidence-workbench ok; /api/research/evidence-workbench result; /api/research/evidence-workbench result.templates[]

## 差最后一步/外部
登录真实回包逐卡（40卡共同，responseVerified 0/40）；腾讯源恢复后同命令复跑应回100+（scan恢复回110基线）；18卡74 backend+19 explicit-write字段真值（public4/local2可先供）；24条三层无证据路由补契约；POST 87绑定纳入逐指标分母或明示排除；runBatchD透传bSupply.gaps；深市两融同日、盘中、真机。候选0新增。

> 历史标注（2026-12-20 307口径防重门滚动复核）：本文 308/309 为写作时点历史记录，保留原值不改历史事实；现行剩余307（中央台账§16：FD025 309→308、C31 308→307，307=ready100+blocked207），不得以本文 308/309 作现行分母/重复销账。
