'use strict';
/**
 * WB-129 阶段② · 全市场原 10 分钟实时门 / 重点原 15 秒实时门分别核证专项。
 * 断言全部针对真实档案的时间/覆盖计算结果与既有真实模块的函数输出；
 * 不以自报布尔、哈希、文件存在、计数或重复报告冒充功能通过。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const V6 = path.dirname(HERE);
const ROOT = path.dirname(V6);
const G = require(path.join(V6, 'src/core/wb129-realtime-gates.cjs'));
const cadence = require(path.join(V6, 'src/core/refresh-cadence'));
const { classifyQuoteTime } = require(path.join(V6, 'src/core/market-snapshot-quote-time'));
const intraday = require(path.join(V6, 'src/core/intraday-quote-runtime.cjs'));

const A = G.loadArchives(ROOT);
const TEN = G.evaluateTenMinuteGate(A);
const FIF = G.evaluateFifteenSecondGate(A);
const IDENT = G.evaluateIdentitySeparation(A);
const CAP = G.evaluateSourceCapability(A);
const CACHE = G.evaluateCacheAndHistory(A);
const PREFIX = G.perStockPrefixTimeline(A);
const RATE = await G.evaluateRateLimitSafety(A);
const REPORT = await G.buildRealtimeGatesReport(ROOT);
const readJson = rel => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const i108 = readJson(G.ARCHIVES.intraday108);
const age = readJson(G.ARCHIVES.publishedAge);
const order = readJson(G.ARCHIVES.focusOrder);
const cmp = readJson(G.ARCHIVES.focusComparison);
const daily = readJson(G.ARCHIVES.daily);
const minute = readJson(G.ARCHIVES.minute);

test('一、可被既有真实调用链 require 的纯函数集合，且只依赖只读真实档案', () => {
  assert.equal(typeof G.buildRealtimeGatesReport, 'function');
  assert.equal(typeof G.evaluateTenMinuteGate, 'function');
  assert.equal(typeof G.evaluateFifteenSecondGate, 'function');
  assert.equal(typeof G.quoteFreshnessIdentity, 'function');
  assert.equal(typeof G.perStockPrefixTimeline, 'function');
  assert.equal(G.GATES.allMarket10m.producerMs, 600000);
  assert.equal(G.GATES.allMarket10m.maxAgeMs, 600000);
  assert.equal(G.GATES.focus15s.maxAgeMs, 15000);
  assert.equal(G.GATES.focus15s.focusMs, 5000);
  assert.equal(G.GATES.focus15s.focusMaxGapMs, 10000);
  assert.equal(cadence.REFRESH_LAYERS.allMarket.producerMs, 600000);
  assert.equal(cadence.REFRESH_LAYERS.focus.producerMs, 5000);
  assert.equal(A.daily.stocks.length, 24);
  assert.equal(A.daily.tradeDates.length, 389);
  assert.equal(A.daily.stocks.reduce((s, x) => s + x.bars.length, 0), 9336);
  assert.equal(A.minute.symbols.length, 2);
  assert.equal(A.minute.totalSessionBars, 484);
  assert.equal(A.runtime.summary.replayRows, 50);
  assert.equal(A.intraday108.observations.length, 3);
  // 纯函数性：同一输入重复求值必须逐值一致
  const again = G.evaluateTenMinuteGate(A);
  assert.deepEqual(again.perRound, TEN.perRound);
  assert.deepEqual(G.focusWindows(A), G.focusWindows(A));
  // 全同步入口可被既有真实调用链直接 require（不依赖 Promise）
  const core = G.buildRealtimeGateCore(ROOT);
  assert.equal(typeof core.then, 'undefined');
  assert.deepEqual(core.tenMinuteGate.perRound, TEN.perRound);
  assert.deepEqual(core.fifteenSecondGate.windows, FIF.windows);
  assert.equal(core.sourceCapability.dailyNotIntraday.totalBars, 9336);
});

test('二、全市场原10分钟门：5 轮真实同批名册逐股原报价10分钟覆盖与时间门逐值复算', () => {
  assert.equal(TEN.gateId, 'all-market-10m');
  assert.equal(TEN.verdict, '未通过');
  assert.equal(TEN.rounds.length, 5);
  assert.deepEqual(TEN.rounds.map(r => r.expected), [5582, 5582, 5582, 5582, 5582]);
  assert.deepEqual(TEN.rounds.map(r => r.covered), [5582, 2400, 2400, 5582, 5582]);
  assert.deepEqual(TEN.rounds.map(r => r.missing), [0, 3182, 3182, 0, 0]);
  assert.deepEqual(TEN.rounds.map(r => r.eligible), [5582, 2400, 2400, 5582, 5582]);
  assert.deepEqual(TEN.rounds.map(r => r.expired), [0, 0, 0, 0, 0]);
  assert.deepEqual(TEN.rounds.map(r => r.unverified), [0, 3182, 3182, 0, 0]);
  assert.deepEqual(TEN.rounds.map(r => r.priorReceipt), [0, 0, 0, 0, 0]);
  assert.deepEqual(TEN.rounds.map(r => r.maxAgeMs), [600000, 600000, 600000, 600000, 600000]);
  assert.deepEqual(TEN.rounds.map(r => r.baseMs), [600000, 600000, 600000, 600000, 600000]);
  // 逐股原报价15秒时效诊断三分之和等于当轮同批报价分母（eligible），
  // 不等于冻结名册 5582；10分钟覆盖三分之和等于名册分母。不得补零或丢弃
  for (const r of TEN.rounds) {
    assert.equal(r.usableTime + r.beforeReceipt + r.afterReceipt, r.eligible, r.snapshotVersion);
    assert.equal(r.eligible + r.expired + r.unverified, r.expected, r.snapshotVersion);
    assert.equal(r.checkedAt, r.publishedAt);
    assert.equal(r.complete, 0);
    assert.equal(r.missingSpeed, r.eligible);
    assert.equal(r.continuousTradingWindowHint, true);
  }
  assert.deepEqual(TEN.rounds.map(r => r.usableTime), [2586, 2317, 2185, 2312, 2259]);
  assert.deepEqual(TEN.rounds.map(r => r.beforeReceipt), [72, 17, 40, 208, 545]);
  assert.deepEqual(TEN.rounds.map(r => r.afterReceipt), [2924, 66, 175, 3062, 2778]);
  // 同段连续轮的真实发布间隔 <= 600000ms，午休跨段单列不冒充漏轮
  assert.deepEqual(TEN.gaps.map(g => g.gapMs), [551334, 598518, 559235, 13287635]);
  assert.equal(TEN.checks[1].observed.consecutiveSameSessionGaps, 3);
  assert.equal(TEN.checks[1].observed.withinSlot, 3);
  assert.equal(TEN.checks[1].observed.crossSessionGaps[0].fromWindow, 'morning-continuous-window');
  assert.equal(TEN.checks[1].observed.crossSessionGaps[0].toWindow, 'afternoon-continuous-window');
  assert.equal(TEN.checks[1].met, true);
  assert.equal(TEN.checks[0].met, true);
  // 未通过的三项必须是真实计算缺口，不是自报布尔
  assert.equal(TEN.checks[2].met, false);
  assert.equal(TEN.checks[3].met, false);
  assert.equal(TEN.checks[4].met, false);
  assert.equal(TEN.checks[2].observed.unverifiedTotal, 6364);
  assert.equal(TEN.checks[2].observed.fullCoverageRounds, 3);
  assert.deepEqual(TEN.checks[3].observed.complete, [0, 0, 0, 0, 0]);
  assert.deepEqual(TEN.checks[3].observed.missingSpeed, [5582, 2400, 2400, 5582, 5582]);
  assert.equal(TEN.checks[4].observed.continuousCoverageCertified, false);
  assert.deepEqual(TEN.checks[4].observed.diagnosticDenominator, [5582, 2400, 2400, 5582, 5582]);
  assert.deepEqual(TEN.reasons, TEN.checks.filter(c => !c.met).map(c => c.name));
  assert.equal(TEN.minimalRealSample.rosterExpected, 5582);
  assert.equal(TEN.minimalRealSample.fullCoverageRounds, 3);
  assert.equal(TEN.minimalRealSample.maxEligible, 5582);
  assert.equal(TEN.minimalRealSample.unverifiedTotal, 6364);
  assert.equal(TEN.minimalRealSample.nativeRiseSpeedFields, 0);
  assert.equal(TEN.minimalRealSample.derivedRiseSpeedRealMinuteBars, 484);
  assert.ok(TEN.stillMissing.length >= 4);
  for (const e of TEN.evidence) assert.equal(fs.existsSync(path.join(ROOT, e)), true, e);
  // 与既有分层调度的真实时点计算一致
  assert.equal(cadence.baseCollectionSlot(i108.observations[0].publishedAt, true), 1797903000000);
  assert.equal(cadence.nextBaseDelay(i108.observations[0].publishedAt), 539624);
  const cd = cadence.countdownState('allMarket', { lastStartedAt: i108.observations[0].startedAt, now: i108.observations[0].publishedAt });
  assert.equal(cd.ageMs, 53088);
  assert.equal(cd.remainingMs, 546912);
  assert.equal(cd.producerMs, 600000);
});

test('三、重点原15秒门：40 个真实重点窗口、78 定向复取、17 轮提名、同证券双源15秒交叉', () => {
  assert.equal(FIF.gateId, 'focus-15s');
  assert.equal(FIF.verdict, '未通过');
  assert.deepEqual(FIF.focusColumns, ['readAt', 'asOf', 'batches', 'requested', 'adjacent', 'advancedReceived5To10', 'maxGapMs']);
  assert.equal(FIF.windows.length, 40);
  assert.equal(FIF.windows.filter(w => w.within15s).length, 27);
  assert.equal(FIF.windows.filter(w => !w.within15s).length, 13);
  assert.equal(Math.max(...FIF.windows.map(w => w.ageMs)), 426161);
  assert.equal(FIF.windows.filter(w => w.withinFocusGap).length, 1);
  assert.equal(FIF.windows.filter(w => !w.withinFocusGap).length, 39);
  assert.equal(Math.max(...FIF.windows.map(w => w.maxGapMs)), 12647);
  assert.deepEqual(FIF.checks[1].observed.latest, { requested: 78, auditable: 78, eligible15s: 78 });
  assert.equal(FIF.minimalRealSample.targetedEligible15s, 78);
  assert.equal(FIF.minimalRealSample.targetedRequested, 78);
  // 逐源同证券 15 秒交叉：真实原报价时点与收件时点的年龄，不是文件存在或状态字段
  assert.equal(FIF.comparison.code, '600519');
  assert.deepEqual(FIF.comparison.eligibleSources.map(s => s.provider), ['tencent', 'sina']);
  assert.deepEqual(FIF.comparison.eligibleSources.map(s => s.ageMs), [4373, 4753]);
  assert.deepEqual(FIF.comparison.eligibleSources.map(s => s.checkedAgeMs), [5440, 5440]);
  assert.equal(FIF.comparison.canTrade, false);
  assert.equal(FIF.comparison.certifiedLive, false);
  assert.equal(FIF.checks[3].observed.eastmoneyFailure, 'redirect-refused');
  assert.equal(FIF.checks[0].observed.singleMaxAgeMs, 15000);
  assert.equal(FIF.checks[0].observed.comparisonMaxAgeMs, 15000);
  assert.equal(A.focusSingle.status, 'insufficient-comparable-sources');
  assert.equal(A.focusSingle.maxAgeMs, 15000);
  // 真实定向复取逐笔：4 条均 15 秒内，原报价时点严格早于收件时点
  assert.equal(FIF.example.code, '605318');
  assert.equal(FIF.example.rows.length, 4);
  assert.deepEqual(FIF.example.rows.map(r => r.receiptAgeMs), [4488, 4339, 5364, 1652]);
  for (const r of FIF.example.rows) {
    assert.ok(r.receivedAt - r.quoteAt <= 15000);
    assert.ok(r.checkedAt >= r.receivedAt);
    assert.ok(r.checkedAt - r.quoteAt <= 15000);
  }
  // 17 轮 1360 提名，无正式即时准入正例、无原模型带分事件
  assert.deepEqual(FIF.nomination, { rounds: 17, nominated: 1360, admitted: 0, pending: 1360, laterFresh: 1360, missingSpeed: 1360 });
  assert.deepEqual(FIF.orderStats, { requested: 1590, returned: 1589, verified: 1589, eligible: 1589, repeats: 33, older: 0, advances: 1471, noDispatch: 0 });
  assert.equal(FIF.checks[2].observed.factorScoreVerifier.status, 'not-evaluable');
  assert.equal(intraday.verifyFactorScore(null).status, 'not-evaluable');
  assert.equal(FIF.checks[2].met, false);
  assert.equal(FIF.checks[1].met, false);
  assert.deepEqual(FIF.reasons, FIF.checks.filter(c => !c.met).map(c => c.name));
  for (const e of FIF.evidence) assert.equal(fs.existsSync(path.join(ROOT, e)), true, e);
});

test('四、两门分别核证：不拿两票分钟或全市场10分钟层冒充全市场/15秒门', () => {
  assert.notEqual(REPORT.gates.allMarket10m, REPORT.gates.focus15s);
  assert.notEqual(TEN.gateId, FIF.gateId);
  assert.equal(REPORT.gates.allMarket10m.verdict, '未通过');
  assert.equal(REPORT.gates.focus15s.verdict, '未通过');
  assert.equal(FIF.checks[4].met, true); // 分离不变量：如实登记全市场发布时 15 秒诊断不足
  assert.deepEqual(FIF.checks[4].observed.usableTime, [2586, 2317, 2185, 2312, 2259]);
  assert.equal(age.continuousCoverageCertified, false);
  assert.deepEqual(FIF.minimalRealSample.twoVoteCodes, ['sh600000', 'sh600519']);
  assert.equal(FIF.minimalRealSample.realMinuteBars, 484);
  assert.equal(FIF.minimalRealSample.crossSourceCodes.length, 1);
  assert.equal(FIF.minimalRealSample.formallyAdmitted, 0);
  // 全市场分母 5582 与两票分钟/24 股日线严格区分
  assert.equal(TEN.minimalRealSample.rosterExpected, 5582);
  assert.equal(minute.symbols.length, 2);
  assert.equal(daily.stocks.length, 24);
  assert.ok(TEN.stillMissing.some(s => /原生涨速/.test(s)));
  assert.ok(FIF.stillMissing.some(s => /发布前 15 秒重核正例/.test(s)));
});

test('五、旧报价不能以 GET 时点变新；时效锚点恒为原报价时点', () => {
  const x = IDENT.oldQuoteCannotBecomeNewAtGet;
  assert.equal(x.oldQuoteAt, 1797903645000);
  assert.equal(x.firstReceiptAt, 1797903649373);
  assert.equal(x.laterGetAt, 1797904348951);
  assert.equal(x.atFirstReceipt.ageMs, 4373);
  assert.equal(x.atFirstReceipt.withinGate, true);
  assert.equal(x.atFirstReceipt.quoteTimeStatus, 'recent-source-unverified');
  assert.equal(x.atLaterGet.ageMs, 703951);
  assert.equal(x.atLaterGet.withinGate, false);
  assert.equal(x.atLaterGet.quoteTimeStatus, 'stale-source-time');
  assert.equal(x.tenMinuteReadAtSameLaterGet.withinGate, false); // 连 600000ms 也已过期
  for (const r of [x.atFirstReceipt, x.atLaterGet, x.tenMinuteReadAtSameLaterGet]) {
    assert.equal(r.freshnessAnchorMs, x.oldQuoteAt);
    assert.equal(r.restampedWithReadTime, false);

    assert.equal(r.canTrade, false);
  }
  // 既有真实模块独立复核同一时点
  const c = classifyQuoteTime({ vendorQuoteAt: x.oldQuoteAt },
    { requestDate: '2026-12-22', retrievedAt: x.laterGetAt, originalRetrievedAt: x.firstReceiptAt, maxAgeMs: 15000 });
  assert.equal(c.quoteTimeStatus, 'stale-source-time');
  assert.equal(c.quoteAgeMs, 703951);
  assert.equal(c.sourceTimeVerified, false);
  // 若用 GET 时点重标为新报价，锚点必被检出不同
  const restamp = G.quoteFreshnessIdentity({ quoteAt: x.laterGetAt, readAt: x.laterGetAt, maxAgeMs: 15000 });
  assert.notEqual(restamp.freshnessAnchorMs, x.oldQuoteAt);
  assert.equal(x.lateOldQuoteCacheAction.action, 'hold');
  assert.equal(x.lateOldQuoteCacheAction.olderOriginalQuoteRejected, true);
  assert.equal(G.quoteFreshnessIdentity({ quoteAt: null, readAt: 1 }).valid, false);
});

test('六、原合法源实时调用与冻结档案回看身份分开；来源缺始知时间不进正式策略', () => {
  assert.equal(IDENT.liveCall.identity, 'original-legal-source-live-call');
  assert.equal(IDENT.frozenReplay.identity, 'frozen-archive-replay');
  assert.equal(IDENT.liveCall.authorizedLiveFeedsVerified, 0);
  assert.equal(IDENT.liveCall.runtimeSummary.notProductionLive, true);
  assert.equal(IDENT.liveCall.runtimeSummary.formallyAcceptedNew, 0);
  assert.equal(IDENT.liveCall.runtimeSummary.newHttpRoutes, 0);
  assert.equal(IDENT.liveCall.runtimeSummary.serverJsModified, false);
  assert.equal(IDENT.frozenReplay.replayRows, 50);
  assert.equal(IDENT.frozenReplay.backupRecovered, 50);
  assert.equal(IDENT.frozenReplay.unrecovered, 0);
  assert.equal(IDENT.frozenReplay.sampleLive, false);
  assert.equal(IDENT.frozenReplay.sampleStale, true);
  assert.equal(IDENT.frozenReplay.sampleSnapshotDay, '20261225');
  const gate = IDENT.sourceFirstKnownTimeGate;
  assert.deepEqual(gate.archiveBarFields, ['time', 'price', 'cumulativeVolumeLots', 'cumulativeAmountYuan']);
  assert.deepEqual(gate.missingSourceTimeFields, ['firstKnownAt', 'originClock', 'receivedAt', 'sourceTime']);
  assert.equal(gate.quoteIdentityWithoutFirstKnownAt, null);
  assert.notEqual(gate.identityPositiveControl, null);
  assert.equal(gate.rejectCauseIsolatedToFirstKnownAt, true);
  assert.equal(gate.classifyWithoutSourceQuoteTime, 'unknown');
  assert.equal(gate.sourceTimeVerified, false);
  assert.equal(gate.admittedToFormalStrategy, false);
});

test('七、逐源能力与真实限流安全：日线成功不得当盘中可用（附录B A5）', () => {
  assert.deepEqual(CAP.perDemandClass.map(x => x.needId), ['cn-quote', 'cn-daily-bars', 'cn-minute-bars']);
  assert.deepEqual(CAP.perDemandClass.map(x => x.period), ['single-quote', '1d', '5min']);
  assert.equal(CAP.distinctCapabilities, true);
  for (const c of CAP.perDemandClass) {
    assert.equal(c.dispatchAllowed, false);
    assert.equal(c.authorizationVerified, false);
    assert.equal(c.actualFieldCoverage, null);
    assert.ok(c.requiredFields.length >= 3);
  }
  assert.equal(CAP.registry.routeCount, 126);
  assert.equal(CAP.registry.authorizedLiveFeedsVerified, 0);
  assert.equal(CAP.registry.underlyingProvidersVerified, 0);
  const d = CAP.dailyNotIntraday;
  assert.equal(d.source, 'sina-kline-unadjusted');
  assert.equal(d.priceAdjustment.mode, 'unadjusted');
  assert.equal(d.stocks, 24);
  assert.equal(d.tradeDates, 389);
  assert.equal(d.totalBars, 9336);
  assert.equal(d.closedBars, 9336);
  assert.equal(d.closeKnownAtBars, 9336);
  assert.equal(d.intradayQuoteFieldsPresent, 0);
  // 逐源冷却复用、时钟倒退 fail-closed、熔断分类器均为既有模块真实输出
  assert.equal(RATE.cooldownReuse.reused, true);
  assert.equal(RATE.cooldownReuse.supplierCalls, 2);
  assert.equal(RATE.cooldownReuse.rollbackStatus, 'rejected');
  assert.equal(RATE.cooldownReuse.clockRollbackBypassesCooldown, false);
  assert.equal(RATE.cooldownReuse.evidenceVerified, false);
  assert.equal(RATE.cooldownReuse.canTrade, false);
  assert.equal(RATE.restrictionClassifier.isMarketRestrictionErrorOnPlainTimeout, false);
  assert.equal(RATE.restrictionClassifier.isMarketRestrictionErrorOnRestriction, true);
  // 落盘真实限流/主备回执逐值
  assert.equal(RATE.realRateLimitReceipts.readTimingRows, 5);
  assert.equal(RATE.realRateLimitReceipts.providerSnapshots, 10);
  assert.equal(RATE.realRateLimitReceipts.cooldownRejected, 247);
  assert.equal(RATE.realRateLimitReceipts.responses429, 0);
  assert.equal(RATE.realRateLimitReceipts.circuitOpenings, 9);
  assert.deepEqual(RATE.realRateLimitReceipts.lastFailureStatuses.sort(), [502, 503]);
  assert.equal(RATE.primaryBackupDispatch.batchCount, 22);
  assert.equal(RATE.primaryBackupDispatch.eastmoneyReturned, 0);
  assert.equal(RATE.primaryBackupDispatch.tencentReturned, 11164);
  assert.equal(RATE.primaryBackupDispatch.circuitHeldRounds, 2);
  assert.deepEqual(RATE.primaryBackupDispatch.outcomes.sort(), ['circuit-held', 'failed', 'returned']);
  assert.deepEqual(RATE.primaryBackupDispatch.realTimeoutRecords,
    [{ id: 'FN029', error: 'TimeoutError' }, { id: 'FD209-1440', error: 'TimeoutError' }]);
  const sc = RATE.primaryBackupDispatch.sourceComparison[0];
  assert.equal(sc.outcome, 'failed');
  assert.equal(sc.absent, 5582);
  assert.equal(sc.primaryFresh, 0);
  assert.equal(sc.backupRescued, 2312);
  assert.equal(sc.backupPublished, 2312);
  assert.equal(sc.primaryPublished, 0);
  assert.equal(sc.conflicts, 0);
  // 独立从原档案复算主备净救回与 11 批腾讯派发
  assert.equal(age.observations[0].batches.filter(b => b.provider === 'tencent').length, 10);
  assert.equal(age.observations[0].batches.reduce((s, b) => s + (b.returned || 0), 0), 5582);
});

test('八、缓存及历史补齐与逐股前缀时点：GET 读不生成倒计时，不补零不用未来数据', () => {
  assert.equal(CACHE.panelBudgetMs, 600000);
  assert.equal(CACHE.strategyCardsBudgetMs, 15000);
  assert.equal(CACHE.unknownCountdownOnPageRead.status, 'unknown');
  assert.equal(CACHE.unknownCountdownOnPageRead.remainingMs, null);
  assert.equal(CACHE.realProducerCountdown.status, 'waiting');
  assert.equal(CACHE.realProducerCountdown.ageMs, 53088);
  assert.equal(CACHE.realProducerCountdown.remainingMs, 546912);
  assert.equal(CACHE.baseCollectionSlot.slot, 1797903000000);
  assert.equal(CACHE.panelAdmission.first.allowed, true);
  assert.equal(CACHE.panelAdmission.second.reason, 'budget-exceeded');
  assert.equal(CACHE.panelAdmission.third.allowed, true);
  assert.equal(CACHE.panelAdmission.budgetExceededDegradesToCache, true);
  assert.equal(CACHE.historyBackfill.tradeDates, 389);
  assert.equal(CACHE.historyBackfill.monotone, true);
  assert.equal(CACHE.historyBackfill.splitDay, 280);
  assert.deepEqual(CACHE.historyBackfill.horizons, [1, 5, 20, 60]);
  assert.equal(CACHE.historyBackfill.totalDailyBars, 9336);
  assert.equal(CACHE.historyBackfill.zeroOrInterpolatedBars, 0);
  assert.deepEqual(CACHE.historyBackfill.perStockBarCounts, [389]);
  assert.equal(CACHE.minuteArchive.totalSessionBars, 484);
  assert.equal(CACHE.minuteArchive.sumSymbolBars, 484);
  assert.equal(CACHE.minuteArchive.postCloseRepeatedBars, 50);
  assert.equal(PREFIX.dailyRows.length, 24);
  assert.equal(PREFIX.minuteRows.length, 2);
  assert.equal(PREFIX.totalPrefixDailyBars, 9336);
  assert.equal(PREFIX.totalPrefixMinuteBars, 484);
  assert.equal(PREFIX.futureBarsUsed, 0);
  assert.equal(PREFIX.imputed, 0);
  for (const r of PREFIX.dailyRows) {
    assert.equal(r.bars, 389);
    assert.equal(r.prefixBars, 389);
    assert.equal(r.futureBarsUsed, 0);
    assert.equal(r.excludedBars, 0);
    assert.equal(r.imputed, 0);
    assert.ok(r.lastPrefixClose > 0);
  }
  for (const r of PREFIX.minuteRows) assert.equal(r.originalQuoteTimeFieldPresent, false);
  // 更早的前缀时点：真实分钟 bar 严格递减、日线不使用未来 knownAt
  const early = G.perStockPrefixTimeline(A, { atMinute: '1000', at: Date.parse('2025-12-31T15:00:00+08:00') });
  assert.ok(early.totalPrefixMinuteBars < 484);
  assert.ok(early.totalPrefixDailyBars < 9336);
  assert.equal(early.excludedDailyBars, 9336 - early.totalPrefixDailyBars);
  assert.equal(early.excludedMinuteBars, 484 - early.totalPrefixMinuteBars);
  assert.equal(early.futureBarsUsed, 0);
  assert.equal(early.imputed, 0);
  for (const r of early.minuteRows) assert.ok(r.lastPrefixMinute <= '1000');
  for (const r of early.dailyRows) assert.ok(Date.parse(r.lastPrefixKnownAt) <= early.cutoff);
});

test('九、逐项真实覆盖数字、时间门结果与证据路径；弱判据不得单独构成通过', () => {
  assert.equal(REPORT.schemaVersion, 1);
  assert.equal(REPORT.mode, 'wb129-realtime-gates-separate-verification');
  assert.equal(REPORT.items.length, 7);
  assert.deepEqual(REPORT.items.map(i => i.id), ['TIMING-10M', 'TIMING-15S', 'NATIVE-RISE-SPEED',
    'FACTOR-SCORE', 'MISSING-PAGE-RECOVERY', 'PRIMARY-BACKUP-RATE-LIMIT', 'CACHE-HISTORY-PREFIX']);
  for (const item of REPORT.items) {
    assert.ok(item.observed && typeof item.observed === 'object');
    const numeric = Object.values(item.observed).filter(v => typeof v === 'number' || Array.isArray(v));
    assert.ok(numeric.length >= 3, item.id + ' 须给出多个真实覆盖/时间数字');
    assert.ok(Array.isArray(item.evidence) && item.evidence.length >= 2, item.id);
    for (const e of item.evidence) assert.equal(fs.existsSync(path.join(ROOT, e)), true, item.id + '/' + e);
    assert.ok(item.verdict.length >= 3);
    assert.match(item.verdict, /未通过|离线真实|真实档案/);
  }
  const timing10 = REPORT.items[0].observed;
  assert.deepEqual(timing10.eligible, [5582, 2400, 2400, 5582, 5582]);
  assert.deepEqual(timing10.unverified, [0, 3182, 3182, 0, 0]);
  assert.deepEqual(timing10.usableTimeAtPublication, [2586, 2317, 2185, 2312, 2259]);
  const timing15 = REPORT.items[1].observed;
  assert.deepEqual([timing15.focusWindows, timing15.within15s, timing15.maxAgeMs, timing15.eligible15s],
    [40, 27, 426161, 78]);
  const speed = REPORT.items[2].observed;
  assert.equal(speed.derivedRiseSpeedPct, -0.18315);
  assert.equal(speed.isExchangeNativeRiseSpeed, false);
  assert.equal(speed.notDailyPctChange, true);
  assert.deepEqual(speed.allMarketComplete, [0, 0, 0, 0, 0]);
  const recovery = REPORT.items[4].observed;
  assert.deepEqual([recovery.replayRows, recovery.primaryMissing, recovery.timedOut,
    recovery.backupRecovered, recovery.unrecovered], [50, 48, 2, 50, 0]);
  assert.equal(recovery.publishedAgeBackupRescued[3], 2312);
  for (const e of REPORT.evidence) assert.equal(fs.existsSync(path.join(ROOT, e)), true, e);
  assert.equal(REPORT.formallyAcceptedNew, 0);
  assert.equal(REPORT.newHttpRoutes, 0);
  assert.equal(REPORT.serverJsModified, false);
  assert.equal(REPORT.notProductionLive, true);
  assert.equal(REPORT.noExternalRequest, true);
  assert.equal(REPORT.zeroAddedCost, true);
  assert.ok(REPORT.boundaries.some(s => /不拿 600000\/600519/.test(s)));
  // 组装报告与分项函数逐值一致，不是重复报告冒充功能
  assert.deepEqual(REPORT.gates.allMarket10m.verdict, TEN.verdict);
  assert.deepEqual(REPORT.gates.focus15s.verdict, FIF.verdict);
  assert.deepEqual(REPORT.tenMinuteGate.perRound, TEN.perRound);
  assert.deepEqual(REPORT.fifteenSecondGate.windows, FIF.windows);
  assert.deepEqual(REPORT.rateLimitSafety.cooldownReuse, RATE.cooldownReuse);
  assert.deepEqual(REPORT.cacheAndHistory.historyBackfill, CACHE.historyBackfill);
});
