# 账本26解锁清单（主工程交接格式，2026-12-19，08再下一波）

> 范围：本地源草稿 PR #1149，未合并、未部署、未推送、零新增费用。
> 机器可读真源：`muse-p1a-p1b-ledger26-supply.mjs` 导出
> `LEDGER26_HANDOFF` / `ledger26Handoff()`，本表由其生成防漂移，
> 专项 `muse-ledger26-handoff-08.test.mjs` 守卫路由/分母口径不漂移。
> 口径：解锁清单≠已解锁。26/26 真实回包/全集仍 0 条；真实供数按
> 下表落账复跑逐项转 candidate-pending-external，中央裁决+全量
> 回归后才可转完整。转完整 0/326，剩余 326，签收 453/1229 新增 0。

## 通用导出要求

- 分母指纹：manifest三指纹(sampleIdHash/denominatorIdHash/contentHash)+rowCount/denominator/excludedCount/duplicateCount+datasetId/source/window/exportRevision/asOf；排除行须inDenominator=false+exclusionReason，禁静默缩分母；行集变更旧manifest必mismatch停显
- B1每行另须sampleId/source/firstKnownAt/decisionAt;claimed对照容差0.011;单批rows<=50000须分片;meta{datasetId,source,window,asOf,ctx}串版拒绝
- 未登记路由（须主工程登记路由或直供载荷/账本证据）：EV09、EV10、R14、R15、R18、REVIEW09、REVIEW11、REVIEW13、R20、REVIEW12、C26
- 落账入口：正式入口挂载持久化实例 `ledger26Supply().c1/recon`
  （写面只认服务端 edit 会话）；合成全链复跑见下。

## 逐项清单（路由 / 分母口径 / 阈值 / 样本导出 / 落账入口）

| 编号 | 路由 | 分母口径 | 阈值 | 样本导出字段 | 落账入口 |
|---|---|---|---|---|---|
| C03 | /api/quant-picks /api/auction-resonance /api/intraday-strong /api/wash-trend /api/preseal /api/shortline /api/v6/matches | 七池路由行集(每池1行) | 无正式阈值;七池route/state/denominator齐备判定 | day, pools[].route(七池), pools[].state, pools[].denominator, pools[].codes[] | c1.recordLedger7(C03) |
| EV09 | 未登记 | poolId\|day单行 | 无正式阈值;学习档案时点不得未来 | poolId, day, modelVersion, learningProfileDay | c1.recordLedger7(EV09) |
| EV10 | 未登记 | inputCodes全集 | 无正式阈值;kept+invalidated须与input对账 | day, inputCodes[], keptCodes[], invalidatedCodes[] | c1.recordLedger7(EV10) |
| C04 | /api/auction-review | code\|auctionDay单行 | 无正式阈值;冻结信号哈希/时点须齐 | code, auctionDay, frozenSignal{signal,hash,frozenAt}, tradingDays[] | c1.recordLedger7(C04) |
| R14 | 未登记 | 运行日志行集(去重) | 无正式阈值;通知日志不冒充运行日志 | runId, startedAt, lines[].at, lines[].level, lines[].text | c1.recordLedger7(R14) |
| R15 | 未登记 | strategyId单行+显式denominator | 策略params.threshold由主工程定版(本层不自定);scannedCount<=denominator | strategyId, params{}, scanning, lastScanAt, scannedCount, denominator | c1.recordLedger7(R15) |
| R18 | 未登记 | 当日信号集 | 无正式阈值;hit三态(true/false/null未判定) | day, signals[].id, signals[].code, signals[].hit | c1.recordLedger7(R18) |
| C22 | /api/backtest/result | 回测结果行集 | 无正式阈值;取消≠停止,停止须status=stopped回读 | taskId, startedAt, rows[].id, rows[].returnPct, stoppedAt, status | c1.startC22→resultC22→stoppedC22 |
| C31 | /api/research/cache-ledger | 每次写入1行(key#n) | 无正式阈值;未确认不写,写后回读摘要须一致 | key, content, confirmed=true, at | c1.executeC31(confirmed) |
| C37 | /api/decision-center | 批次逐股行集(同批同股禁双计) | 无正式阈值;arrived仅selected可true,账本日非未来 | decisionId, batchId, version, day, rows[].code, rows[].outcome, rows[].arrived | c1.recordC37 |
| C39 | /api/investment-assistant | 保存/送达历史行集 | 无正式阈值;预览须绑configHash,送达回执绑配置不覆盖 | config, receiptId(真实送达回执), at | c1.previewC39→saveC39→deliverC39 |
| REVIEW09 | 未登记 | 批次逐股行集 | 无正式阈值;hit仅selected可true | day, batchId, rows[].code, rows[].selected, rows[].hit | c1.recordReview09 |
| REVIEW11 | 未登记 | strategyId\|day样本行集 | 样本量门槛待主工程定版;win与returnPct符号须一致 | day, strategyId, rows[].id, rows[].win\|returnPct | c1.recordReview11 |
| REVIEW13 | 未登记 | 档案行集 | 无正式阈值;archiveDay非未来 | day, archiveDay, source, archiveId, rows[].id, rows[].code | c1.recordReview13 |
| R20 | 未登记 | 逐样本行集(按strategy派生排行) | 排行/样本量门槛待主工程定版;样本日非未来 | rows[].id, rows[].strategyId, rows[].returnPct, rows[].day | c1.recordR20 |
| REVIEW12 | 未登记 | 明日计划行集 | watch score门槛待主工程定版;day<planDay,空watch须明示noWatch | day, planDay, planSource, rows[].code, rows[].watch, rows[].score, noWatch? | c1.recordReview12 |
| C26 | 未登记 | code档案行集 | 无正式阈值;close>0,行日非未来,同股不串 | code, provider, rows[].id, rows[].day, rows[].close | c1.archiveC26(capture/import另需授权) |
| 11.a | /api/research/recon-health-readback?id=11.a | rows | ctx.panicThresholdPct<0+ctx.tradeDate+ctx.minSamples(默认30)待主工程定版 | sampleId, source, firstKnownAt(epoch ms), decisionAt(epoch ms,>=firstKnownAt), code, tradeDate, sector, selected, returnPct\|buyPrice+sellPrice | recon.appendRows(11.a) |
| 11.b | /api/research/recon-health-readback?id=11.b | passed | ctx.minSamples(默认30,分母=passed集)待主工程定版;单策略exposure合计<=100% | sampleId, source, firstKnownAt(epoch ms), decisionAt(epoch ms,>=firstKnownAt), strategy, code, passedFilter, wrongPick, exposurePct | recon.appendRows(11.b) |
| 13.a | /api/research/recon-health-readback?id=13.a | hits | ctx.tradeDate;千股涨停=limitUpCount>=1000(描述口径非正式阈值) | sampleId, source, firstKnownAt(epoch ms), decisionAt(epoch ms,>=firstKnownAt), code, tradeDate, atLimitUp, hit, price/limitUp/volume或fillable | recon.appendRows(13.a) |
| 30.d | /api/research/recon-health-readback?id=30.d | rows | 无正式阈值;recoverDate>=troughDate | sampleId, source, firstKnownAt(epoch ms), decisionAt(epoch ms,>=firstKnownAt), sector, troughDate, recovered, recoverDate?, drawdownPct? | recon.appendRows(30.d) |
| 30.f | /api/research/recon-health-readback?id=30.f | rows | 无正式阈值;仅isCore=true入分母 | sampleId, source, firstKnownAt(epoch ms), decisionAt(epoch ms,>=firstKnownAt), code, isCore=true, troughDate, recovered, recoverDate? | recon.appendRows(30.f) |
| 30.g | /api/research/recon-health-readback?id=30.g | rows | 无正式阈值;recoverDate>=troughDate | sampleId, source, firstKnownAt(epoch ms), decisionAt(epoch ms,>=firstKnownAt), strategy, troughDate, recovered, recoverDate? | recon.appendRows(30.g) |
| 40.a | /api/research/recon-health-readback?id=40.a | rows | ctx.maxParticipationPct∈(0,100]+ctx.minSamples(默认30)待主工程定版 | sampleId, source, firstKnownAt(epoch ms), decisionAt(epoch ms,>=firstKnownAt), code, plannedAmount, avgDailyAmount, floatMarketCap?, price/limitUp/volume? | recon.appendRows(40.a) |
| STR04 | /api/research/recon-health-readback?id=STR04 | rows | ctx.minSamples(默认30/层)+regime>=2待主工程定版 | sampleId, source, firstKnownAt(epoch ms), decisionAt(epoch ms,>=firstKnownAt), regime, returnPct\|buyPrice+sellPrice | recon.appendRows(STR04) |
| STR09 | /api/research/recon-health-readback?id=STR09 | rows | ctx.asOfDay(当时名册时点);退市/停牌不得排除出研究 | sampleId, source, firstKnownAt(epoch ms), decisionAt(epoch ms,>=firstKnownAt), code, rosterStatus, includedInStudy, listedDate?, delistDate? | recon.appendRows(STR09) |

## 本地落账入口合成全链复跑（回包一到可转候选的证据）

- 路径：`createLiveEntryMount(edit)` → `ledger26Supply()` 26条
  合成样本 29 写（C1 20 含步序 + B1 9）全部 recorded+persisted，
  日志 29 条 → 新 mount(view) 同 storage 重启重放 ready →
  26 条回读/双读 → `ledger26Report` candidateCount=26、
  notCandidate=[]、countsAsReal=false、formallyAcceptedNew=0；
  正式入口 `dispatchLive('C03')` 账本 produced。
- 负例：缺 STR09 → 候选 25；空供数 → 0；apiKey 敏感键仍拒绝
  不落盘。合成只证明计算/落账/重启链，不冒充真实回包。
- **复跑发现并修复真缺陷**：敏感键子串正则 `/pass(word)?/`
  误杀 11.b 业务字段 `passedFilter`，致 11.b 经持久化入口永远
  落不了账（rejected: ledger26-secret-field-refused）。已改整键/
  后缀匹配，原反例（11.b 全链落账）+ apiKey 仍拒绝双向回归。
- 验证：新增专项 2/2；关联 ledger26 供数+持久化+live-entry
  合跑见 wave08 凭据续记。未跑全量（中央攒批）。

## 剩余阻断（外部）

真实回包/全集导出（上表逐项）、11 条未登记路由登记、正式阈值
定版（11.a/11.b/40.a/STR04 样本与容量门槛、R15 策略阈值等）、
C26 capture/import 授权、C39 真实送达回执、登录回包逐卡、真机、
中央裁决、全量回归+CI。未推送、未合并、未部署，待中央攒批 #1149。
