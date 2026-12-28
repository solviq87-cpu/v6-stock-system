import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const V6 = path.resolve(HERE, '..');
const ROOT = path.resolve(V6, '..');
const audit = require(path.join(V6, 'src/core/wb129-baseline-p0-audit.cjs'));
const core = name => require(path.join(V6, 'src/core', name + '.js'));
const { aShareCalendarDate, assessDailyBarFinality, SAME_DAY_DAILY_BAR_CUTOFF_MINUTES } = core('a-share-calendar');
const { assessCalendarAlignment } = core('pit-calendar-alignment');
const { quoteObservationView } = core('quote-observation-view');
const { resolveEvidenceUpstream, registeredSourceRows } = core('data-source-lineage');
const { diagnosticImplementationManifest, SEEDS } = core('evolution-diagnostic-version');
const { buildSignalRuleSourceManifest } = core('signal-rule-manifest');
const { aShareIdentity } = require(path.join(V6, 'src/strategy/kline-bar-validation.js'));

const wb122 = JSON.parse(readFileSync(path.join(ROOT, audit.EVIDENCE.wb122Bars), 'utf8'));
const dailyZero = JSON.parse(readFileSync(path.join(ROOT, audit.EVIDENCE.dailyZero), 'utf8'));
const quant184 = JSON.parse(readFileSync(path.join(ROOT, audit.EVIDENCE.quant184), 'utf8'));
const pool183 = JSON.parse(readFileSync(path.join(ROOT, audit.EVIDENCE.pool183), 'utf8'));
const cash159 = JSON.parse(readFileSync(path.join(ROOT, audit.EVIDENCE.cash159), 'utf8'));
const calendar = JSON.parse(readFileSync(path.join(ROOT, audit.EVIDENCE.calendar), 'utf8'));
const REPORT = audit.auditBaselineP0({ root: ROOT, now: audit.DEFAULT_NOW });
const NOW = audit.DEFAULT_NOW;

test('WB129 阶段①：WB122 真实档案 24 只 × 389 日 = 9336 根逐根/逐日重算', () => {
  const item = REPORT.items.originalMarketTruth;
  assert.equal(item.source, 'sina-kline-unadjusted');
  assert.equal(item.priceAdjustment.mode, 'unadjusted');
  assert.equal(item.stocks, 24);
  assert.equal(item.tradeDates, 389);
  assert.equal(item.days, 389);
  assert.equal(item.bars, 9336);
  assert.equal(item.expectedBars, 9336);
  assert.equal(item.completeOHLCV, 9336);
  assert.equal(item.ohlcBounds, 9336);
  assert.equal(item.adverseBars, 0);
  assert.equal(item.zeroVolumeBars, 0);
  assert.equal(item.unadjustedBars, 9336);
  assert.equal(item.declaredClosedBars, 9336);
  assert.equal(item.knownAtEqualsObservedAt, 9336);
  assert.equal(item.knownAtSameChinaDay, 9336);
  assert.equal(item.firstKnownBeforeBarDate, 0);
  assert.equal(item.realZeroOrUnknownBars, 0);
  assert.equal(item.limitations.length, 2);
  assert.ok(item.limitations.some(x => x.includes('exactLimitPrices')));
  assert.equal(item.byExchange.SSE + item.byExchange.SZSE, 24);
  assert.equal(item.byDay.length, 389);
  for (const day of item.byDay) {
    assert.equal(day.bars, 24, '每个真实交易日必须恰有 24 只证券');
    assert.equal(day.declaredClosed, 24);
    assert.equal(day.finalityCertified, 0, 'closed:true 不得升级为最终性认证');
    assert.equal(day.researchUsable, day.date < '2026-12-25' ? 24 : 0);
  }
  // 逐根独立重算 OHLC 边界、首次可知时点与所属交易所，非自报布尔。
  for (const stock of wb122.stocks) {
    for (const bar of stock.bars) {
      assert.ok(bar.low <= bar.open && bar.open <= bar.high && bar.low <= bar.close && bar.close <= bar.high);
      assert.equal(aShareCalendarDate(Date.parse(bar.knownAt)), bar.date);
      assert.equal(bar.knownAt, bar.observedAt);
      assert.ok(['SSE', 'SZSE'].includes(aShareIdentity(stock.symbol).exchange));
    }
  }
});

test('真实反例 A：既有最终性门把 9336 根全部判 intraday-unfinished；纯函数修复红→绿且不降低标准', () => {
  const item = REPORT.items.originalMarketTruth;
  assert.deepEqual(item.rawExistingGateStates, { 'intraday-unfinished': 9336 });
  assert.deepEqual(item.finalityStates, {
    'prior-market-date-not-certified': 9312, 'intraday-unfinished': 24 });
  assert.deepEqual(item.fixGateInputStates, {
    'not-applicable-historical-day': 9312, 'observed-at': 24 });
  assert.equal(item.finalityCertified, false);
  assert.equal(SAME_DAY_DAILY_BAR_CUTOFF_MINUTES, 910);
  // 逐根红态：既有门用 15:00 observedAt 全部不可用于研究。
  let rawUnusable = 0, fixedUsable = 0;
  for (const stock of wb122.stocks) for (const bar of stock.bars) {
    const at = Date.parse(bar.observedAt);
    const raw = assessDailyBarFinality(bar.date, { observedAt: at, now: NOW });
    if (!raw.usable) rawUnusable++;
    const fixed = audit.assessArchivedBarFinality(bar, { now: NOW });
    if (fixed.researchUsable) fixedUsable++;
    assert.equal(fixed.finalityCertified, false);
    assert.equal(fixed.providerConfirmed, false);
    assert.equal(fixed.declaredClosed, true);
  }
  assert.equal(rawUnusable, 9336);
  assert.equal(fixedUsable, 9312);
  const c = REPORT.counterexamples.find(x => x.id === 'archived-bar-finality-gate');
  assert.equal(c.fix, 'assessArchivedBarFinality');
  assert.deepEqual(c.raw, { 'intraday-unfinished': 9336 });
  assert.deepEqual(c.fixed, { 'prior-market-date-not-certified': 9312, 'intraday-unfinished': 24 });
});

test('assessArchivedBarFinality：没有输入/不适用/真正通过/失败闭合，15:10 门不放宽', () => {
  const noInput = audit.assessArchivedBarFinality(null, { now: NOW });
  assert.equal(noInput.verdict, 'no-input');
  assert.equal(noInput.status, 'no-input');
  assert.equal(noInput.researchUsable, false);
  assert.equal(audit.assessArchivedBarFinality({ date: 'not-a-date' }, { now: NOW }).status, 'invalid-date');
  const base = wb122.stocks[0].bars.at(-1);
  assert.equal(audit.assessArchivedBarFinality({ ...base, date: '2026-12-26' }, { now: NOW }).status, 'future-date');
  assert.equal(audit.assessArchivedBarFinality({ ...base, knownAt: '2026-12-20T15:00:00+08:00' }, { now: NOW }).status,
    'untrusted-first-known');
  const historical = audit.assessArchivedBarFinality(wb122.stocks[0].bars[0], { now: NOW });
  assert.equal(historical.verdict, 'passed');
  assert.equal(historical.gateInput, 'not-applicable-historical-day');
  assert.equal(historical.gateStatus, 'prior-market-date');
  assert.equal(historical.finalityCertified, false);
  const sameDay = audit.assessArchivedBarFinality(base, { now: NOW });
  assert.equal(sameDay.verdict, 'failed');
  assert.equal(sameDay.status, 'intraday-unfinished');
  assert.equal(sameDay.gateStatus, 'intraday-unfinished');
  // 当日 15:11 的观测可过 15:10 门，但仍不认证最终性。
  const afterCutoff = audit.assessArchivedBarFinality({ ...base, knownAt: '2026-12-25T15:11:00+08:00',
    observedAt: '2026-12-25T15:11:00+08:00' }, { now: NOW + 3600000 });
  assert.equal(afterCutoff.verdict, 'passed');
  assert.equal(afterCutoff.status, 'after-close-time-gate-not-certified');
  assert.equal(afterCutoff.finalityCertified, false);
});

test('真实反例 B：PIT 日历桥证券身份格式与真实 6 位代码冲突，无损映射后 24/24 对齐', () => {
  const item = REPORT.items.batchOriginal;
  assert.deepEqual(item.calendarIssues, []);
  assert.equal(item.calendarLength, 389);
  assert.equal(item.rawAlignment.status, 'misaligned');
  assert.equal(item.rawAlignment.misalignedStockCount, 24);
  assert.equal(item.rawAlignment.firstMismatch.kind, 'invalid-code');
  assert.equal(item.rawAlignment.totalRows, 9336);
  assert.equal(item.fixedAlignment.status, 'aligned');
  assert.equal(item.fixedAlignment.alignedStockCount, 24);
  assert.equal(item.fixedAlignment.misalignedStockCount, 0);
  assert.equal(item.fixedAlignment.totalRows, 9336);
  assert.equal(item.fixedAlignment.expectedRows, 9336);
  assert.equal(item.fixedAlignment.certifiesFullMarket, false);
  assert.equal(item.normalizedExchanges.SSE + item.normalizedExchanges.SZSE, 24);
  const normalized = audit.toPitCalendarStocks(wb122);
  assert.equal(normalized.length, 24);
  assert.equal(normalized[0].code, 'sh.600000');
  assert.equal(normalized.find(s => s.code === 'sz.000001').exchange, 'SZSE');
  const replay = assessCalendarAlignment({ tradeDates: wb122.tradeDates,
    stocks: normalized.map(s => ({ code: s.code, rowDates: s.rowDates })), stockCount: 24 });
  assert.equal(replay.fingerprint, item.fixedAlignment.fingerprint);
  // 未知交易所身份必须拒绝，禁止靠顺序猜交易所。
  assert.throws(() => audit.toPitCalendarStocks({ stocks: [{ symbol: '830001', bars: wb122.stocks[0].bars }] }),
    /禁止猜测/);
});

test('批次原件与首次可知时间：cash159 三根均为 late，发表日期不晚于首次观察', () => {
  const item = REPORT.items.firstKnownAndFinality;
  assert.equal(item.cash159FirstKnown.length, 3);
  for (const bar of item.cash159FirstKnown) {
    assert.equal(bar.firstDailyObservation, 'late');
    assert.equal(bar.dailyEvidenceAvailable, true);
    assert.equal(bar.knownDay, '2026-12-20');
    assert.equal(bar.basis, 'unadjusted');
    assert.ok(bar.knownDay > bar.date, '首次可知日期不得倒填到 K 线日期之前');
  }
  assert.equal(item.cash159MetadataValid, true);
  assert.equal(item.cash159ExplicitlySimulated, true);
  assert.equal(item.calendar.status, 'available');
  assert.equal(item.calendar.tradeDates, calendar.sessions.filter(s => s.open).length);
  assert.equal(item.calendar.sha256, createHash('sha256').update(readFileSync(path.join(ROOT, audit.EVIDENCE.calendar))).digest('hex'));
  assert.equal(item.publicationAnomalies, 0);
  assert.equal(item.publicationEvidence.length, calendar.sourceEvidence.length);
  assert.equal(item.publicationObserved, calendar.sourceEvidence.length - 1);
  assert.equal(item.publicationNoInput, 1, '缺发表日期的原件只能单列没有输入，不能算通过');
  for (const p of item.publicationEvidence) {
    assert.equal(p.anomaly, false);
    assert.equal(p.publicationStatus, p.sourcePublicationDate === null ? 'no-input' : 'observed');
    if (p.publicationStatus === 'observed') assert.ok(p.sourcePublicationDate <= p.firstObservedChinaDay);
  }
});

test('389 共同交易日的 7 处长间隔：3 处由 2026 官方日历证明为合法休市，4 处覆盖外单列未知', () => {
  const g = REPORT.items.batchOriginal.calendarGaps;
  assert.equal(g.status, 'observed');
  assert.equal(g.archiveDates, 389);
  assert.equal(g.officialOpenSessions, calendar.sessions.filter(s => s.open).length);
  assert.equal(g.calendarFrom, '2026-01-01');
  assert.equal(g.calendarTo, '2026-12-31');
  assert.equal(g.longGaps, 7);
  assert.equal(g.verifiedLegalClosures, 3);
  assert.equal(g.unverifiableOutsideCoverage, 4);
  assert.equal(g.suspiciousGaps, 0);
  assert.equal(g.archiveDatesInCoverage, 238);
  assert.deepEqual(g.missingWithinArchiveWindow, [], '档案窗口内不得缺官方交易日');
  assert.deepEqual(g.officialSessionsAfterArchiveEnd, ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  assert.deepEqual(g.archiveDatesNotOfficialOpen, []);
  assert.equal(g.exchangeCalendarVerified, false);
  for (const gap of g.gaps.filter(x => x.calendarCoverage === 'official-2026')) {
    assert.deepEqual(gap.officialOpenSessionsBetween, []);
    assert.equal(gap.suspicious, false);
  }
  // 逐日独立复算长间隔，禁止用「日历无 issue」冒充交易所日历已认证。
  const recomputed = [];
  for (let i = 1; i < wb122.tradeDates.length; i++) {
    const days = (Date.parse(wb122.tradeDates[i] + 'T00:00:00Z') - Date.parse(wb122.tradeDates[i - 1] + 'T00:00:00Z')) / 86400000;
    if (days > 4) recomputed.push({ from: wb122.tradeDates[i - 1], to: wb122.tradeDates[i], calendarDays: days });
  }
  assert.equal(recomputed.length, 7);
  assert.deepEqual(recomputed, g.gaps.map(x => ({ from: x.from, to: x.to, calendarDays: x.calendarDays })));
  assert.equal(audit.auditTradeCalendarGaps(audit.readArchive(ROOT, audit.EVIDENCE.wb122Bars),
    audit.readArchive(ROOT, audit.EVIDENCE.calendar)).longGaps, 7);
});

test('单位/复权/交易所身份/真零：688065 六根逐根 lots×100=股 与 CNY 成交额', () => {
  const item = REPORT.items.unitsAndAdjustment;
  assert.equal(item.code, '688065');
  assert.equal(item.exchange, 'SSE');
  assert.equal(item.volumeUnit, 'lots');
  assert.equal(item.sharesPerLot, 100);
  assert.equal(item.amountUnit, 'CNY');
  assert.equal(item.adjust, 'qfq');
  assert.equal(item.rawBasis, 'unadjusted');
  assert.equal(item.rows, dailyZero.sample.length);
  assert.equal(item.lotsTimesSharesPerLot, dailyZero.sample.length);
  assert.equal(item.trueZeroVolumeBars, 4);
  assert.equal(item.zeroAmountBars, 4);
  assert.equal(item.identityConfirmed, dailyZero.sample.length);
  assert.equal(item.adverseArchive, false);
  assert.equal(item.qfqMetadataValid, true);
  for (const [i, row] of dailyZero.sample.entries()) {
    assert.equal(item.details[i].computedShares, row.reportedVolumeShares);
    assert.equal(row.volume * 100, row.reportedVolumeShares);
  }
  const q = item.wb122AmountEvidence;
  assert.equal(q.status, 'incomplete-evidence');
  assert.equal(q.evidenceCompletenessScore, 40);
  assert.equal(q.maxWithoutExternalCertification, 85);
  assert.equal(q.amountCoverageComplete, false);
  assert.ok(q.findings.includes('TURNOVER_COVERAGE_INCOMPLETE'));
  assert.ok(q.findings.includes('UPSTREAM_IDENTITY_NOT_CATALOGUED'));
  assert.equal(q.canTrade, false);
  assert.equal(q.releaseReady, false);
});

test('名册覆盖、空集与真零三态：24 只实名册真通过，空集/真零不得冒充覆盖', () => {
  const item = REPORT.items.rosterCoverage;
  assert.equal(item.roster.size, 24);
  assert.equal(item.roster.bound, true);
  assert.equal(item.roster.identity.exchange, 'SSE');
  assert.equal(item.roster.identity.upstreamGroup, 'sina');
  assert.equal(item.roster.identity.imputed, false);
  assert.equal(item.roster.coverage.covered, 24);
  assert.equal(item.roster.coverage.missing, 0);
  assert.equal(item.roster.coverage.invalid, 0);
  assert.equal(item.roster.coverage.duplicates, 0);
  assert.equal(item.roster.coverage.complete, true);
  assert.equal(item.roster.coverage.canTrade, false);
  assert.equal(item.triState.noInput.status, 'no-input');
  assert.deepEqual(item.triState.noInput.states, {});
  assert.equal(item.triState.noInput.missing, 24);
  assert.equal(item.triState.noInput.complete, false);
  assert.deepEqual(item.triState.trueZero.states, { 'true-zero': 24 });
  assert.equal(item.triState.trueZero.covered, 0);
  assert.equal(item.triState.trueZero.complete, false);
  assert.equal(item.triState.passed.status, 'passed');
  assert.deepEqual(item.triState.passed.states, { observed: 24 });
  assert.equal(item.triState.passed.denominator, 24);
});

test('偏置样本与全集分母：5582 名册、2877 判定、24 只样本不得冒全市场', () => {
  const b = REPORT.items.biasedSample.bias;
  assert.equal(b.declaredUniverse, 5582);
  assert.equal(b.receivedRows, 5582);
  assert.equal(b.excludedByPolicy, 2568);
  assert.equal(b.evaluated, 2877);
  assert.equal(b.priorArchiveUsed, 2739);
  assert.equal(b.missingSector, 2851);
  assert.equal(b.missingTurnoverRank, 2877);
  assert.equal(b.count, 373);
  assert.equal(b.displayedItems, 50);
  assert.equal(b.instant, 0, 'instant=0 是即时合格真零，不是没有输入');
  assert.equal(b.rule5, 'not-evaluated', '没判不等于都不满足');
  assert.equal(b.completeForScope, false);
  assert.equal(b.fullMarketCertified, false);
  assert.equal(b.zeroHitsVerified, false);
  assert.equal(b.wholeMarketCertified, false);
  assert.ok(Math.abs(b.wb122RosterShare - 24 / 5582) < 1e-15);
  assert.ok(Math.abs(b.evaluatedShare - 2877 / 5582) < 1e-15);
  assert.ok(Math.abs(b.displayedShare - 50 / 373) < 1e-15);
});

test('假新鲜/旧数据撤权：50 条真实报价在 15 秒门外 stale，16 条开盘观察不得冒集合竞价', () => {
  const item = REPORT.items.fakeFreshness;
  const q = item.quoteTime;
  assert.equal(q.day, '2026-12-21');
  assert.equal(q.asOf, quant184.rows[0].data.asOf);
  assert.deepEqual(q.states, { 'recent-source-unverified': 50 });
  assert.deepEqual(q.snapshotCounts, { 'recent-source-unverified': 50 });
  assert.equal(q.recentSourceTimeCount, 50);
  assert.equal(q.receiptTimeStatus, 'observed-unverified');
  assert.equal(q.captureWindow.invalidStart, false);
  assert.equal(q.captureWindow.originalRetrievedAt, q.asOf);
  assert.equal(q.exchangeVerified, false);
  assert.equal(q.canTrade, false);
  assert.deepEqual(q.observationStates, { stale: 50 });
  assert.equal(item.openingObservations.count, 16);
  assert.equal(item.openingObservations.source, 'tencent');
  assert.deepEqual(item.openingObservations.states, { 'stale-source-time': 16 });
  assert.equal(item.openingObservations.firstQuoteAtDay, '2026-12-21');
  assert.ok(item.openingObservations.minAgeMs >= 600000);
  assert.equal(item.openingObservations.auctionWindowCertified, false);
  assert.equal(item.staleRevocation.quoteNotifyMaxAgeMs, 15000);
  assert.equal(item.staleRevocation.withdrawnQuoteStatus, 'unknown');
  assert.equal(item.staleRevocation.withdrawnMissingReason, 'observation-only-source');
  assert.equal(item.staleRevocation.marketEvidenceAdverseOnWithdrawal, true);
  // 逐条独立复算：以更晚的 GET 时点评价真实 quoteAt 不能变新。
  for (const it of quant184.rows[0].items) {
    const view = quoteObservationView({ code: it.code, price: it.price, quoteAt: it.quoteAt,
      quoteSource: 'eastmoney', receivedAt: q.asOf, tradeDate: q.day }, q.laterGetAt);
    assert.equal(view.quoteStatus, 'stale');
    assert.equal(view.missingReason, 'stale-original-time');
    assert.equal(view.canTrade, false);
  }
});

test('评分准入与原消费者失败单列：无私有评分原件即无分，四条消费者各自单列', () => {
  const item = REPORT.items.scoreAdmission;
  assert.equal(item.scoreAdmission.status, 'no-input');
  assert.equal(item.scoreAdmission.scoreFileSupplied, false);
  assert.equal(item.scoreAdmission.scanMarketScoresResult, null);
  assert.equal(item.scoreAdmission.snapshotVersion, quant184.rows[0].data.stockSnapshotVersion);
  assert.equal(item.consumerFailures.length, 4);
  assert.deepEqual(item.consumerFailures.map(x => x.key), [
    'fund-flow-receipt', 'extreme-session-coverage', 'index-breadth-same-window', 'recovery-dimension-series']);
  for (const c of item.consumerFailures) assert.equal(c.status, 'original-input-reference-missing');
});

test('三态准入：2 项真实通过、1 项不适用、27 项没有输入，关键门仍 unverified', () => {
  const t = REPORT.items.appendixCFirstTier.triState;
  assert.equal(t.status, 'distinguished');
  assert.equal(t.coverage.total, 30);
  assert.equal(t.coverage.passed, 2);
  assert.equal(t.coverage.failed, 0);
  assert.equal(t.coverage.unknown, 27);
  assert.equal(t.coverage.notApplicable, 1);
  assert.equal(t.criticalReview.state, 'unverified');
  assert.deepEqual(t.passedMetrics.map(m => m.id), ['point-in-time-isolation', 'valid-data-coverage']);
  for (const m of t.passedMetrics) assert.equal(m.value, 1);
  assert.equal(t.notApplicable[0].id, 'oos-net-return');
  assert.equal(t.noInput, 27);
  assert.equal(t.evidenceSha256,
    createHash('sha256').update(readFileSync(path.join(ROOT, audit.EVIDENCE.wb122Bars))).digest('hex'));
});

test('源能力谱系与许可独立：efinance/adata 同源东财，许可声明不等于授权或免费', () => {
  const g = REPORT.items.appendixCFirstTier;
  assert.equal(g.sourceLineage.registry.routeCount, registeredSourceRows().length);
  assert.equal(g.sourceLineage.registry.underlyingProvidersVerified, 0);
  assert.equal(g.sourceLineage.registry.authorizedLiveFeedsVerified, 0);
  assert.deepEqual(g.sourceLineage.sameEastmoneyUpstream.sort(), [
    'cnequity-em', 'eastmoney-public-history', 'efinance', 'stock-data-hub-efinance']);
  assert.equal(g.sourceLineage.adataRegistered, false);
  assert.equal(resolveEvidenceUpstream('adata').ok, false);
  assert.equal(g.sourceLineage.ashareAmbiguous, true);
  assert.equal(g.licence.registeredRouteCount, 126);
  assert.equal(g.licence.reportedLicenseRouteCount, 0);
  assert.equal(g.licence.reportedCostRouteCount, 0);
  assert.equal(g.licence.actualAuthorizationVerifiedCount, 0);
  assert.equal(g.licence.unknownCostRoutes, 126);
  assert.equal(g.licence.autoEnableNewProviders, false);
  assert.equal(g.licence.canTrade, false);
  const b = g.boards;
  assert.deepEqual(b.explicitIdentities, ['industry|BK0475', 'industry|BK0478']);
  assert.equal(b.unified.status, 'observed');
  assert.equal(b.unified.explicit, 4);
  assert.equal(b.unified.byCategory.industry, 3);
  assert.equal(b.unified.byCategory.concept, 1);
  assert.equal(b.unified.rows[0].unified, '行业');
  assert.equal(b.unified.verifiedRoster, false);
  assert.equal(b.positionalAmbiguous, 2);
  assert.equal(b.positionalRows, 0);
  assert.equal(b.boardSelection.length, 2);
  assert.equal(audit.unifyBoardCategories([{ code: 'BK0475' }]).missingField, 1);
  assert.equal(audit.unifyBoardCategories([]).status, 'no-input');
});

test('冻结指纹 456/25、SEEDS=26 与既有合同未变，新文件未进入闭包', () => {
  const {root} = versions.historical();
  const {diagnostic,signal:currentSignal} = versions.verifyCurrent();
  assert.deepEqual(REPORT.frozen,{
    closureFiles:diagnostic.files.length, closureFingerprint:diagnostic.fingerprint,
    signalFiles:currentSignal.files.length, signalFingerprint:currentSignal.fingerprint,
    seeds:26, signalStatus:'complete', newAuditModuleInClosure:false, newTestInClosure:false
  });
  const oldAudit = require(path.join(root,'src/core/wb129-baseline-p0-audit.cjs'));
  const archive = audit.loadArchives(ROOT);
  const f = oldAudit.auditTriStateSourcesLicence(archive.wb122Bars,archive.sectorScope,archive.sector153).frozen;
  assert.equal(f.closureFiles, 456);
  assert.equal(f.closureFingerprint, '76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
  assert.equal(f.seeds, 26);
  assert.equal(f.signalFiles, 25);
  assert.equal(f.signalStatus, 'complete');
  assert.equal(f.signalFingerprint, 'c39f3884a1ee7275944a88556a954baca9e4ce96bf44cb83b366d96f60e1513e');
  assert.equal(f.newAuditModuleInClosure, false);
  assert.equal(f.newTestInClosure, false);
  const manifest = diagnosticImplementationManifest({ root });
  assert.equal(manifest.files.length, 456);
  assert.equal(manifest.fingerprint, f.closureFingerprint);
  assert.equal(SEEDS.length, 26);
  const signal = buildSignalRuleSourceManifest(root);
  assert.equal(signal.files.length, 25);
  assert.equal(signal.status, 'complete');
});

test('核证总入口：14 项逐项真实结果、3 个真实反例、5 个未闭合条件、只读无权限扩张', () => {
  assert.equal(REPORT.mode, 'wb129-baseline-p0-audit');
  assert.equal(Object.keys(REPORT.items).length, 14);
  for (const [key, item] of Object.entries(REPORT.items)) {
    assert.equal(item.status, 'observed', key + ' 必须是真实核证结果');
    assert.ok(Array.isArray(item.evidence) ? item.evidence.length > 0 : typeof item.evidence === 'string', key);
    assert.equal(item.canTrade, false);
    assert.equal(item.canNotify, false);
    assert.equal(item.readOnly, true);
    assert.equal(item.writes, 0);
    assert.equal(item.network, false);
    assert.equal(item.acceptanceClaimed, false);
    assert.equal(item.formalWeightsChanged, false);
    assert.equal(item.additionalDenominator, false);
  }
  assert.equal(REPORT.counterexamples.length, 3);
  assert.equal(REPORT.openConditions.length, 5);
  assert.ok(REPORT.openConditions.some(x => x.id === 'half-open-probe' && x.status === 'no-input'));
  assert.ok(REPORT.openConditions.some(x => x.id === 'five-level-order-book' && x.status === 'no-input'));
  assert.ok(REPORT.openConditions.some(x => x.id === 'dated-roster-replay' && x.status === 'no-input'));
  assert.ok(REPORT.openConditions.some(x => x.id === 'exchange-finality-certification' && x.status === 'not-certified'));
  // 同一输入重复调用必须给出相同逐根结果，不因重复执行增加分母或证书。
  const again = audit.auditBaselineP0({ root: ROOT, now: NOW });
  assert.deepEqual(again.items.originalMarketTruth.finalityStates, REPORT.items.originalMarketTruth.finalityStates);
  assert.deepEqual(again.frozen, REPORT.frozen);
  assert.equal(again.items.biasedSample.bias.declaredUniverse, 5582);
});
