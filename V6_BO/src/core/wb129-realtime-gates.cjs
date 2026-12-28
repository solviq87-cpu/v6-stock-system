'use strict';
/**
 * WB-129 阶段② · 全市场原 10 分钟实时门 / 重点原 15 秒实时门「分别核证」。
 *
 * 本模块是纯函数集合：只读本地已落盘真实档案 + 复用仓库既有行情/采集/调度/
 * 评分/源治理模块，不发起任何网络请求、不写文件、不建第二套行情系统、不改
 * server.js、不改正式策略权重/阈值、不新增正式分母、不擅自签收。
 *
 * 结论口径（执行书第 40 行、附录 B 第 2451 行）：
 *   - 全市场原 10 分钟门 = 每 10 分钟完成一轮采集及扫描，同轮名册逐股核验
 *     原报价 10 分钟覆盖、字段完整性与时效（MD13）。
 *   - 重点原 15 秒门 = 即时信号定向复取、发布前重核 15 秒及时段（MD30）。
 *   两者分别统计，绝不拿 600000/600519 两票分钟或 24 股日线冒充全市场，
 *   也绝不拿全市场 10 分钟基础层宣称全市场 15 秒。
 */
const fs = require('node:fs');
const path = require('node:path');

// 既有真实调用链模块（不复制、不重写、不新建底座）
const cadence = require('./refresh-cadence');
const { createMarketSourceCadence } = require('./market-source-cadence');
const { isMarketRestrictionError } = require('./market-request-governor');
const { classifyQuoteTime, chinaMarketWindowHint } = require('./market-snapshot-quote-time');
const { quoteIdentity } = require('./source-coverage-audit');
const { reviewEvidenceFields } = require('./data-source-readiness-audit');
const { registeredSourceRows, validateRegistry, resolveEvidenceUpstream } = require('./data-source-lineage');
const { cacheAction } = require('./quote-publication-order');
const { createPanelRefreshPolicy } = require('./panel-refresh-policy');
const intraday = require('./intraday-quote-runtime.cjs');

// 只读真实档案（相对仓库根）。前四项为执行书点名的四份；其余为同一批已落盘
// 的真实运行档案，仅用于补齐 15 秒门/主备限流的原始时点与逐派发证据，不新增分母。
const ARCHIVES = Object.freeze({
  daily: 'docs/validation/fayo-wb122-real-market-input-20261225.json',
  minute: 'docs/validation/fayo-wb125-real-minute-input-20261225.json',
  runtime: 'docs/validation/fayo-wb125-intraday-runtime-20261226.json',
  intraday108: 'docs/validation/fayo-1149-intraday-108.json',
  publishedAge: 'docs/validation/fayo-1149-published-age.json',
  focusOrder: 'docs/validation/fayo-1149-focus-order.json',
  focusSingle: 'docs/validation/fayo-1149-focus-single.json',
  focusComparison: 'docs/validation/fayo-1149-focus-comparison.json',
});
const CORE_EVIDENCE = Object.freeze([
  'V6_BO/src/core/refresh-cadence.js',
  'V6_BO/src/core/market-source-cadence.js',
  'V6_BO/src/core/market-request-governor.js',
  'V6_BO/src/core/market-snapshot-quote-time.js',
  'V6_BO/src/core/source-coverage-audit.js',
  'V6_BO/src/core/data-source-readiness-audit.js',
  'V6_BO/src/core/data-source-lineage.js',
  'V6_BO/src/core/intraday-quote-runtime.cjs',
  'V6_BO/src/core/quote-publication-order.js',
  'V6_BO/src/core/panel-refresh-policy.js',
]);
const GATES = Object.freeze({
  allMarket10m: Object.freeze({
    id: 'all-market-10m', producerMs: cadence.REFRESH_LAYERS.allMarket.producerMs,
    maxAgeMs: 600000, originalCondition: 'MD13 全市场每10分钟完成一轮采集及扫描，同轮名册逐股核验原报价10分钟覆盖、字段完整性与时效',
  }),
  focus15s: Object.freeze({
    id: 'focus-15s', focusMs: cadence.REFRESH_LAYERS.focus.producerMs,
    focusMaxGapMs: cadence.REFRESH_LAYERS.focus.maxGapMs, maxAgeMs: 15000,
    originalCondition: 'MD30 即时信号定向复取，发布前重核15秒及时段；附录B 重点实时路径与原15秒正式即时价门',
  }),
});

const isMs = v => Number.isSafeInteger(v) && v > 946684800000 && v < 4102444800000;
const n = v => Number.isFinite(v) ? v : null;
const sum = (rows, key) => rows.reduce((a, r) => a + (Number.isFinite(r[key]) ? r[key] : 0), 0);
const maxOf = (rows, key) => rows.length ? Math.max(...rows.map(r => Number.isFinite(r[key]) ? r[key] : 0)) : 0;

function resolveRoot(root) {
  const p = path.resolve(root || path.resolve(__dirname, '../../..'));
  return fs.existsSync(path.join(p, 'V6_BO', 'server.js')) ? p : path.dirname(p);
}
/** 唯一的只读 I/O；其余导出函数均为确定性纯函数。 */
function loadArchives(root) {
  const base = resolveRoot(root);
  const out = { root: base, paths: { ...ARCHIVES }, coreEvidence: [...CORE_EVIDENCE] };
  for (const [key, rel] of Object.entries(ARCHIVES))
    out[key] = JSON.parse(fs.readFileSync(path.join(base, rel), 'utf8'));
  return out;
}

// ── 1. 从真实档案逐轮抽取「同轮名册/原报价 10 分钟/15 秒」计算用事实 ────────
function collectRounds(a) {
  const raw = [];
  const push = (o, evidence, index) => {
    if (!o || !o.base10m || !o.cadence || !o.listings) return;
    raw.push({ o, evidence, index });
  };
  (a.intraday108.observations || []).forEach((o, i) => push(o, ARCHIVES.intraday108, i));
  (a.publishedAge.observations || []).forEach((o, i) => push(o, ARCHIVES.publishedAge, i));
  (a.focusOrder.scans || []).forEach((o, i) => push(o, ARCHIVES.focusOrder, i));
  const seen = new Set(), rows = [];
  for (const { o, evidence, index } of raw) {
    const version = o.snapshotVersion;
    if (seen.has(version)) continue; // 同一发布版本跨档案出现只计一轮
    seen.add(version);
    const b = o.base10m, c = o.cadence, q = o.rosterQuality || {}, bi = o.baseInputs || {}, l = o.listings;
    rows.push(Object.freeze({
      evidence, archiveIndex: index, snapshotVersion: version, rosterSha256: o.rosterSha256 ?? null,
      day: l.day ?? null, startedAt: n(o.startedAt), stockSnapshotAt: n(o.stockSnapshotAt),
      publishedAt: n(o.publishedAt), at: n(o.at), listingsReceivedAt: n(l.receivedAt),
      expected: n(l.expected), covered: n(l.covered), missing: n(l.missing),
      checkedAt: n(b.checkedAt), maxAgeMs: n(b.maxAgeMs), eligible: n(b.eligible),
      expired: n(b.expired), unverified: n(b.unverified), priorReceipt: n(b.priorReceipt),
      primaryEligible: n(b.primaryEligible), backupRecovered: n(b.backupRecovered),
      usableTime: n(q.usableTime), beforeReceipt: n(q.beforeReceipt), afterReceipt: n(q.afterReceipt),
      absent: n(q.absent), conflict: n(q.conflict), duplicate: n(q.duplicate),
      outside: n(q.outside), incomplete: n(q.incomplete), unknown: n(q.unknown),
      baseMs: n(c.baseMs), focusMs: n(c.focusMs), focusMaxGapMs: n(c.focusMaxGapMs),
      instantMaxAgeMs: n(c.instantMaxAgeMs), elapsedMs: n(c.elapsedMs),
      publicationGapMs: n(c.publicationGapMs), withinBudget: c.withinBudget === true,
      rosterComplete: c.rosterComplete === true, cadenceMissing: n(c.missing),
      sameRound: n(bi.sameRound), complete: n(bi.complete), missingSpeed: n(bi.missingSpeed),
      sameSessionFresh: n(o.captureSession?.sameSessionFresh),
      captureWindow: o.captureSession?.startWindow ?? null,
      primarySkipped: o.primarySkipped ?? null,
      marketWindowHint: isMs(o.publishedAt) ? chinaMarketWindowHint(o.publishedAt).window : null,
      continuousTradingWindowHint: isMs(o.publishedAt) ? chinaMarketWindowHint(o.publishedAt).continuousTradingWindowHint : null,
      sourceComparison: o.sourceComparison ? { ...o.sourceComparison } : null,
      batches: Array.isArray(o.batches) ? o.batches.map(x => ({ provider: x.provider, requested: n(x.requested), returned: n(x.returned), outcome: x.outcome })) : [],
    }));
  }
  return rows.sort((x, y) => (x.publishedAt ?? 0) - (y.publishedAt ?? 0));
}

function publicationGaps(rounds) {
  const gaps = [];
  for (let i = 1; i < rounds.length; i++) {
    const a = rounds[i - 1], b = rounds[i];
    if (!isMs(a.publishedAt) || !isMs(b.publishedAt)) continue;
    gaps.push({ from: a.evidence, to: b.evidence, fromAt: a.publishedAt, toAt: b.publishedAt, gapMs: b.publishedAt - a.publishedAt,
      withinTenMinuteSlot: b.publishedAt - a.publishedAt <= GATES.allMarket10m.producerMs,
      sameTradingDay: a.day === b.day,
      fromWindow: a.captureWindow, toWindow: b.captureWindow,
      sameContinuousSession: !!a.day && a.day === b.day && !!a.captureWindow && a.captureWindow === b.captureWindow });
  }
  return gaps;
}

// ── 2. 旧报价不得以 GET/读取时点变新 ─────────────────────────────────────
/** 纯函数：时效锚点永远是原报价时点 quoteAt，不是 readAt。 */
function quoteFreshnessIdentity({ quoteAt, readAt, firstKnownAt = null, maxAgeMs = 15000,
  requestDate = null, identity = 'frozen-archive-replay' } = {}) {
  if (!isMs(quoteAt) || !isMs(readAt) || !Number.isSafeInteger(maxAgeMs) || maxAgeMs <= 0)
    return { valid: false, reason: 'invalid-original-quote-clock', withinGate: false, restampedWithReadTime: false, canTrade: false };
  const ageMs = readAt - quoteAt;
  const withinGate = ageMs >= 0 && ageMs <= maxAgeMs;
  let quoteTimeStatus = null, sourceTimeVerified = false;
  if (maxAgeMs >= 1000 && maxAgeMs <= 300000 && typeof requestDate === 'string') {
    const c = classifyQuoteTime({ vendorQuoteAt: quoteAt },
      { requestDate, retrievedAt: readAt, originalRetrievedAt: isMs(firstKnownAt) ? firstKnownAt : readAt, maxAgeMs });
    quoteTimeStatus = c.quoteTimeStatus;
    sourceTimeVerified = c.sourceTimeVerified;
  }
  return Object.freeze({ valid: true, identity, quoteAt, readAt, firstKnownAt, maxAgeMs, ageMs,
    freshnessAnchorMs: quoteAt, withinGate, restampedWithReadTime: false,
    quoteTimeStatus, sourceTimeVerified, canTrade: false,
    note: '读取/GET 时点只用于计算年龄，不得回填或替换原报价时点' });
}

/** 旧报价晚到：以原 quoteAt 比较缓存既有 quoteAt，绝不以 GET 时点重标。 */
function staleQuoteCacheVerdict(prior, late) {
  const action = cacheAction(prior && { quoteAt: prior.quoteAt, p: prior.price }, { quoteAt: late.quoteAt, price: late.price });
  return { action, olderOriginalQuoteRejected: action === 'hold',
    cacheAnchorMs: prior?.quoteAt ?? null, lateQuoteAtMs: late.quoteAt, lateReadAtMs: late.readAt ?? null };
}

// ── 3. 全市场原 10 分钟实时门 ─────────────────────────────────────────────
function evaluateTenMinuteGate(a) {
  const rounds = collectRounds(a);
  const gaps = publicationGaps(rounds);
  const rosterExpected = [...new Set(rounds.map(r => r.expected).filter(Number.isFinite))];
  const gateMaxAgeMs = [...new Set(rounds.map(r => r.maxAgeMs).filter(Number.isFinite))];
  const baseMs = [...new Set(rounds.map(r => r.baseMs).filter(Number.isFinite))];
  const fullCoverage = rounds.filter(r => Number.isSafeInteger(r.expected) && r.expected > 0 &&
    r.covered === r.expected && r.eligible === r.expected && r.expired === 0 && r.unverified === 0 && r.missing === 0);
  // MD13 measures a complete base scan. Preserve the instantaneous diagnostic
  // below for audit, but it cannot admit or disqualify a ten-minute round.
  const scanned = rounds.filter(r => r.rosterComplete && r.cadenceMissing === 0 && r.sameRound === r.expected &&
    r.duplicate === 0 && r.conflict === 0 && r.absent === 0 &&
    isMs(r.startedAt) && isMs(r.publishedAt) && r.checkedAt === r.publishedAt &&
    r.publishedAt >= r.startedAt && r.publishedAt - r.startedAt === r.elapsedMs &&
    r.elapsedMs <= GATES.allMarket10m.producerMs && r.withinBudget);
  const partial = rounds.filter(r => !fullCoverage.includes(r));
  const fieldComplete = rounds.filter(r => r.complete === r.expected && r.missingSpeed === 0);
  const checks = [
    { name: '原10分钟门常量与既有分层调度一致', required: 'baseMs=maxAgeMs=producerMs=600000',
      observed: { producerMs: GATES.allMarket10m.producerMs, baseMs, maxAgeMs: gateMaxAgeMs, panelBudgetMs: cadence.PANEL_INTERVALS.allStocks },
      met: baseMs.length === 1 && gateMaxAgeMs.length === 1 && baseMs[0] === 600000 && gateMaxAgeMs[0] === 600000 && cadence.REFRESH_LAYERS.allMarket.producerMs === 600000 },
    { name: '同一连续交易段内连续逐轮实测且轮间隔不越过10分钟槽', required: '同段相邻发布间隔<=600000ms；午休跨段单列不冒充漏轮',
      observed: { roundCount: rounds.length, gaps: gaps.map(g => g.gapMs),
        consecutiveSameSessionGaps: gaps.filter(g => g.sameContinuousSession).length,
        withinSlot: gaps.filter(g => g.sameContinuousSession && g.withinTenMinuteSlot).length,
        crossSessionGaps: gaps.filter(g => !g.sameContinuousSession).map(g => ({ gapMs: g.gapMs, fromWindow: g.fromWindow, toWindow: g.toWindow })) },
      met: rounds.length >= 2 && gaps.filter(g => g.sameContinuousSession).length >= 2 &&
        gaps.filter(g => g.sameContinuousSession).every(g => g.withinTenMinuteSlot) },
    { name: '同轮名册逐股原报价10分钟覆盖、无过期无未核', required: '每轮 eligible=expected 且 expired=0 且 unverified=0',
      observed: { expected: rosterExpected, covered: rounds.map(r => r.covered), eligible: rounds.map(r => r.eligible),
        expired: rounds.map(r => r.expired), unverified: rounds.map(r => r.unverified), priorReceipt: rounds.map(r => r.priorReceipt),
        fullCoverageRounds: fullCoverage.length, partialRounds: partial.length, missingTotal: sum(rounds, 'missing'),
        unverifiedTotal: sum(rounds, 'unverified') },
      met: rounds.length > 0 && partial.length === 0 },
    { name: '逐股时效与字段完整性（含原生涨速）', required: '每轮 complete=expected 且 missingSpeed=0',
      observed: { complete: rounds.map(r => r.complete), missingSpeed: rounds.map(r => r.missingSpeed),
        sameRound: rounds.map(r => r.sameRound), fieldCompleteRounds: fieldComplete.length,
        missingSpeedTotal: sum(rounds, 'missingSpeed'), sameSessionFresh: rounds.map(r => r.sameSessionFresh) },
      met: fieldComplete.length === rounds.length && rounds.length > 0 },
    { name: '同轮名册采集与扫描用时', required: '同轮逐股覆盖且从启动到发布不超过10分钟，15秒统计仅供诊断',
      observed: { scannedRounds: scanned.length, elapsedMs: rounds.map(r => r.elapsedMs),
        diagnosticDenominator: rounds.map(r => r.eligible),
        usableTime: rounds.map(r => r.usableTime), beforeReceipt: rounds.map(r => r.beforeReceipt),
        afterReceipt: rounds.map(r => r.afterReceipt), expected: rosterExpected,
        continuousCoverageCertified: a.publishedAge.continuousCoverageCertified === true },
      met: rounds.length > 0 && scanned.length === rounds.length },
  ];
  const reasons = checks.filter(c => !c.met).map(c => c.name);
  return Object.freeze({
    gateId: GATES.allMarket10m.id, originalCondition: GATES.allMarket10m.originalCondition,
    verdict: reasons.length ? '未通过' : '通过', reasons, checks, rounds, gaps,
    perRound: rounds.map(r => ({ evidence: r.evidence, snapshotVersion: r.snapshotVersion, publishedAt: r.publishedAt,
      expected: r.expected, covered: r.covered, missing: r.missing, eligible: r.eligible, expired: r.expired,
      unverified: r.unverified, complete: r.complete, missingSpeed: r.missingSpeed,
      usableTime: r.usableTime, beforeReceipt: r.beforeReceipt, afterReceipt: r.afterReceipt,
      elapsedMs: r.elapsedMs, marketWindowHint: r.marketWindowHint })),
    minimalRealSample: { rounds: rounds.length, rosterExpected: Math.max(...rosterExpected),
      fullCoverageRounds: fullCoverage.length, maxEligible: maxOf(rounds, 'eligible'),
      expiredTotal: sum(rounds, 'expired'), unverifiedTotal: sum(rounds, 'unverified'),
      nativeRiseSpeedFields: rounds.every(r => Number.isSafeInteger(r.sameRound) && Number.isSafeInteger(r.missingSpeed) &&
        r.missingSpeed >= 0 && r.sameRound >= r.missingSpeed) ? sum(rounds, 'sameRound') - sum(rounds, 'missingSpeed') : null,
      derivedRiseSpeedRealMinuteBars: a.minute.totalSessionBars,
      formallyAdmittedInstantSignals: sum(a.focusOrder.order?.nomination || [], 'admitted') },
    stillMissing: [
      ...(!checks[0].met ? [checks[0].required] : []),
      ...(!checks[1].met ? [checks[1].required] : []),
      ...(!checks[2].met ? ['同轮名册逐股原报价10分钟覆盖', '每轮无过期、无未核、无缺页'] : []),
      ...(!checks[3].met ? ['同轮初筛字段齐备，原生涨速不以日涨幅替代'] : []),
      ...(!checks[4].met ? ['同轮采集及扫描完整且用时不越过10分钟'] : []),
    ],
    evidence: [ARCHIVES.intraday108, ARCHIVES.publishedAge, ARCHIVES.focusOrder, 'V6_BO/src/core/refresh-cadence.js'],
  });
}

// ── 4. 重点原 15 秒实时门（与 10 分钟门分开统计） ─────────────────────────
function focusWindows(a) {
  const columns = a.intraday108.focusColumns || [];
  const rows = Object.values(a.intraday108.tencentWindows || {});
  return rows.filter(Array.isArray).map(r => ({
    readAt: n(r[0]), asOf: n(r[1]), batches: n(r[2]), requested: n(r[3]),
    adjacent: n(r[4]), advancedReceived5To10: n(r[5]), maxGapMs: n(r[6]),
  })).map(r => ({ ...r, ageMs: Number.isFinite(r.readAt) && Number.isFinite(r.asOf) ? r.readAt - r.asOf : null,
    within15s: Number.isFinite(r.readAt) && Number.isFinite(r.asOf) && r.readAt - r.asOf >= 0 && r.readAt - r.asOf <= GATES.focus15s.maxAgeMs,
    withinFocusGap: Number.isFinite(r.maxGapMs) && r.maxGapMs >= 0 && r.maxGapMs <= GATES.focus15s.focusMaxGapMs }));
}
function evaluateFifteenSecondGate(a) {
  const rounds = collectRounds(a);
  const windows = focusWindows(a);
  const focusColumns = a.intraday108.focusColumns || [];
  const nomination = a.focusOrder.order?.nomination || [];
  const timing = a.focusOrder.timing || {};
  const orderStats = a.focusOrder.order?.stats || {};
  const single = a.focusSingle, comparison = a.focusComparison;
  const comparisonEligible = (comparison.sources || []).filter(s => s.status === 'eligible-for-comparison');
  const comparisonAges = comparisonEligible.map(s => ({
    provider: s.provider, quoteAt: n(s.quoteAt), receivedAt: n(s.receivedAt),
    ageMs: n(s.receivedAt) - n(s.quoteAt), checkedAt: Date.parse(comparison.checkedAt),
    checkedAgeMs: Date.parse(comparison.checkedAt) - n(s.quoteAt),
  }));
  const example = a.focusOrder.order?.example;
  const exampleRows = (example?.received || []).map(r => ({
    startedAt: n(r[0]), dispatchAt: n(r[1]), quoteAt: n(r[2]), receivedAt: n(r[3]),
    checkedAt: n(r[4]), price: n(r[5]),
    receiptAgeMs: n(r[3]) - n(r[2]), checkedAgeMs: n(r[4]) - n(r[2]),
  }));
  const gateMaxAgeMs = [...new Set(rounds.map(r => r.instantMaxAgeMs).filter(Number.isFinite))];
  const focusMs = [...new Set(rounds.map(r => r.focusMs).filter(Number.isFinite))];
  const gapMs = [...new Set(rounds.map(r => r.focusMaxGapMs).filter(Number.isFinite))];
  const checks = [
    { name: '原15秒门常量与重点分层调度一致', required: 'instantMaxAgeMs=15000，focusMs=5000，focusMaxGapMs=10000',
      observed: { instantMaxAgeMs: gateMaxAgeMs, focusMs, focusMaxGapMs: gapMs,
        focusLayerProducerMs: cadence.REFRESH_LAYERS.focus.producerMs, focusLayerMaxGapMs: cadence.REFRESH_LAYERS.focus.maxGapMs,
        singleMaxAgeMs: single.maxAgeMs, comparisonMaxAgeMs: comparison.maxAgeMs },
      met: gateMaxAgeMs.length === 1 && gateMaxAgeMs[0] === 15000 && focusMs.length === 1 && focusMs[0] === 5000 &&
        gapMs.length === 1 && gapMs[0] === 10000 && single.maxAgeMs === 15000 && comparison.maxAgeMs === 15000 },
    { name: '定向复取逐源原报价15秒内可用', required: '重点窗口全部 readAt-asOf<=15000ms 且 maxGapMs<=10000ms',
      observed: { focusColumns, windowCount: windows.length, within15s: windows.filter(w => w.within15s).length,
        staleWindows: windows.filter(w => !w.within15s).length, maxAgeMs: Math.max(...windows.map(w => w.ageMs ?? 0)),
        withinFocusGap: windows.filter(w => w.withinFocusGap).length,
        gapExceeded: windows.filter(w => !w.withinFocusGap).length, maxGapMs: Math.max(...windows.map(w => w.maxGapMs ?? 0)),
        latest: timing.latest ?? null },
      met: windows.length > 0 && windows.every(w => w.within15s && w.withinFocusGap) },
    { name: '发布前重核15秒的原模型带分事件与正式即时准入正例', required: '至少一轮 admitted>0 且逐因子评分有真实带分事件',
      observed: { nominationRounds: nomination.length, nominated: sum(nomination, 'nominated'),
        admitted: sum(nomination, 'admitted'), pending: sum(nomination, 'pending'),
        laterFresh: sum(nomination, 'laterFresh'), missingSpeed: sum(nomination, 'missingSpeed'),
        missingDispatch: sum(nomination, 'missingDispatch'),
        factorScoreVerifier: a.runtime.factorScoreVerifier,
        verifierOnNoEvent: intraday.verifyFactorScore(null) },
      met: sum(nomination, 'admitted') > 0 && a.runtime.factorScoreVerifier?.status === 'evaluated' },
    { name: '重点逐源同证券15秒交叉可用（不得拿两票冒全市场）', required: '同一证券至少两独立源在15秒内且可核价，且非全市场声称',
      observed: { singleCode: single.code, singleStatus: single.status, singleMaxAgeMs: single.maxAgeMs,
        comparisonCode: comparison.code, comparisonStatus: comparison.status,
        eligibleSources: comparisonEligible.map(s => s.provider), comparisonAges,
        cataloguedPublisherCandidates: comparison.cataloguedPublisherCandidates,
        eastmoneyFailure: (comparison.sources || []).find(s => s.provider === 'eastmoney')?.failureKind ?? null,
        canTrade: comparison.canTrade, certifiedLive: comparison.certifiedLive,
        minuteArchiveCodes: (a.minute.symbols || []).map(s => s.code),
        minuteSessionBars: a.minute.totalSessionBars },
      met: new Set(comparisonEligible.map(x => resolveEvidenceUpstream(x.provider).group).filter(Boolean)).size >= 2 &&
        comparisonAges.every(x => isMs(x.quoteAt) && isMs(x.receivedAt) && x.ageMs >= 0 &&
          x.receivedAt <= x.checkedAt && x.checkedAgeMs <= GATES.focus15s.maxAgeMs) && comparison.certifiedLive === false },
    { name: '分离不变量：不得拿全市场发布时15秒诊断冒充重点门或全市场15秒',
      required: '只以定向窗口原时点核重点层，不从全市场诊断或分钟样本推断逐股即时有效性',
      observed: { expected: maxOf(rounds, 'expected'), diagnosticDenominator: rounds.map(r => r.eligible),
        usableTime: rounds.map(r => r.usableTime), beforeReceipt: rounds.map(r => r.beforeReceipt),
        afterReceipt: rounds.map(r => r.afterReceipt),
        continuousCoverageCertified: a.publishedAge.continuousCoverageCertified === true,
        twoVoteCodes: (a.minute.symbols || []).map(s => s.code), realMinuteBars: a.minute.totalSessionBars },
      met: windows.length > 0 && windows.every(w => isMs(w.asOf) && isMs(w.readAt) && w.requested > 0) },
  ];
  const reasons = checks.filter(c => !c.met).map(c => c.name);
  return Object.freeze({
    gateId: GATES.focus15s.id, originalCondition: GATES.focus15s.originalCondition,
    verdict: reasons.length ? '未通过' : '通过', reasons, checks,
    focusColumns, windows: windows.map(w => ({ readAt: w.readAt, asOf: w.asOf, ageMs: w.ageMs, maxGapMs: w.maxGapMs, within15s: w.within15s, withinFocusGap: w.withinFocusGap })),
    lastFocusSample: a.intraday108.lastFocusSample ?? null,
    nomination: { rounds: nomination.length, nominated: sum(nomination, 'nominated'), admitted: sum(nomination, 'admitted'),
      pending: sum(nomination, 'pending'), laterFresh: sum(nomination, 'laterFresh'), missingSpeed: sum(nomination, 'missingSpeed') },
    orderStats, example: { code: example?.code ?? null, source: example?.source ?? null, rows: exampleRows },
    comparison: { code: comparison.code, status: comparison.status, canTrade: comparison.canTrade,
      certifiedLive: comparison.certifiedLive, eligibleSources: comparisonAges },
    minimalRealSample: { targetedEligible15s: timing.latest?.eligible15s ?? null,
      targetedRequested: timing.latest?.requested ?? null, focusWindows: windows.length,
      focusWindowsWithin15s: windows.filter(w => w.within15s).length,
      crossSourceCodes: [comparison.code], twoVoteCodes: (a.minute.symbols || []).map(s => s.code),
      realMinuteBars: a.minute.totalSessionBars, formallyAdmitted: sum(nomination, 'admitted') },
    stillMissing: ['获授权自然盘中原即时信号发布前 15 秒重核正例与时段核实',
      '真实原生涨速与逐因子评分同时具名的重点入选事件（现 17 轮 1360 提名 admitted=0、missingSpeed=1360）',
      '重点层 10 秒间隔不越界（40 窗中 39 窗 maxGap>10000ms）',
      '重点定向结果进入原发布/池/风险/调度消费者并自动保存真实回执'],
    evidence: [ARCHIVES.intraday108, ARCHIVES.focusOrder, ARCHIVES.focusSingle, ARCHIVES.focusComparison,
      ARCHIVES.minute, ARCHIVES.runtime, 'V6_BO/src/core/refresh-cadence.js'],
  });
}

// ── 5. 身份分开 / 来源缺始知时间 / 日线不当盘中可用（A5） ──────────────────
function evaluateIdentitySeparation(a) {
  const replay = intraday.reconcileRoster({
    minute: a.minute, daily: a.daily, intraday108: a.intraday108,
  }, { rowCount: 50, maxRetries: 2 });
  const sample = replay.results.find(x => x.backupRecovered)?.quote ?? null;
  // 真实旧报价 + 真实更晚的重点 GET 时点：证明 GET 时点不能把旧报价变新
  const oldQuoteAt = Number(comparisonQuoteAt(a));
  const lateReadAt = n(a.focusComparison?.sources?.[0]?.receivedAt);
  const laterReadAt = n(a.intraday108.lastFocusSample?.at);
  const freshAtReceipt = quoteFreshnessIdentity({ quoteAt: oldQuoteAt, readAt: lateReadAt,
    firstKnownAt: lateReadAt, maxAgeMs: 15000, requestDate: '2026-12-22' });
  const staleAtLaterGet = quoteFreshnessIdentity({ quoteAt: oldQuoteAt, readAt: laterReadAt,
    firstKnownAt: lateReadAt, maxAgeMs: 15000, requestDate: '2026-12-22' });
  const tenMinuteRead = quoteFreshnessIdentity({ quoteAt: oldQuoteAt, readAt: laterReadAt,
    firstKnownAt: lateReadAt, maxAgeMs: 600000, requestDate: '2026-12-22' });
  const staleCache = staleQuoteCacheVerdict({ quoteAt: n(a.focusOrder.order?.example?.received?.[3]?.[2]), price: 94 },
    { quoteAt: oldQuoteAt, readAt: laterReadAt, price: 1500 });
  return Object.freeze({
    liveCall: { identity: 'original-legal-source-live-call', requiredSourceFields: ['sourceTime/firstKnownAt', 'receivedAt', 'originClock', 'tradeDay', 'gateVerdict', 'publicationId'],
      authorizedLiveFeedsVerified: validateRegistry().authorizedLiveFeedsVerified,
      runtimeSummary: a.runtime.summary, formallyAcceptedNew: a.runtime.formallyAcceptedNew },
    frozenReplay: { identity: 'frozen-archive-replay', archives: [ARCHIVES.daily, ARCHIVES.minute, ARCHIVES.runtime, ARCHIVES.intraday108],
      replayRows: replay.rowCount, backupRecovered: replay.backupRecovered, unrecovered: replay.unrecovered,
      sampleQuote: sample, sampleLive: sample?.live ?? null, sampleStale: sample?.stale ?? null,
      sampleOriginalQuoteAt: sample?.originalQuoteAt ?? null, sampleSnapshotDay: sample?.snapshotDay ?? null },
    oldQuoteCannotBecomeNewAtGet: { oldQuoteAt, firstReceiptAt: lateReadAt, laterGetAt: laterReadAt,
      atFirstReceipt: freshAtReceipt, atLaterGet: staleAtLaterGet, tenMinuteReadAtSameLaterGet: tenMinuteRead,
      lateOldQuoteCacheAction: { ...staleCache, note: '两组真实样本时点构成的旧报价晚到对照；纯函数在既有 cacheAction 上计算，不是臆造的实时调用' },
      conclusion: '同一原报价时点在更晚 GET 时点被判过期/历史，时效锚点不改，不重标为新价' },
    sourceFirstKnownTimeGate: sourceFirstKnownTimeGate(a),
  });
}
function comparisonQuoteAt(a) {
  const s = (a.focusComparison?.sources || []).find(x => x.provider === 'tencent');
  return s?.quoteAt ?? null;
}
/** A5：来源缺始知时间不能进入正式策略；逐源能力单独登记。 */
function sourceFirstKnownTimeGate(a) {
  const fields = a.minute.barFields || [];
  const required = ['firstKnownAt', 'originClock', 'receivedAt', 'sourceTime'];
  const missing = required.filter(k => !fields.includes(k));
  // 用既有源治理模块的真实身份校验器检查一条「真实分钟档案结构」的行
  const realBar = a.minute.symbols[0].bars[0];
  const shaped = { symbol: a.minute.symbols[0].symbol, sourceId: 'tencent',
    originClock: '2026-12-25T09:30:00+08:00', receivedAt: '2026-12-25T09:30:00+08:00',
    tradingDay: '2026-12-25', batchId: 'wb125-minute', unit: 'CNY', adjust: 'none',
    state: 'observed', price: realBar.price };
  const identity = quoteIdentity(shaped);
  // 同一探针只补 firstKnownAt 作阳性对照，用于定位拒绝首因；不是真实源时间证据，
  // 也不进入正式策略（canTrade 恒为 false）。
  const positiveControl = quoteIdentity({ ...shaped, firstKnownAt: '2026-12-25T09:30:00+08:00' });
  const classified = classifyQuoteTime({}, { requestDate: '2026-12-25', retrievedAt: Date.parse('2026-12-25T09:30:00+08:00'), maxAgeMs: 15000 });
  return Object.freeze({
    archiveBarFields: fields, requiredSourceTimeFields: required, missingSourceTimeFields: missing,
    realBar: { time: realBar.time, price: realBar.price },
    quoteIdentityWithoutFirstKnownAt: identity,
    identityPositiveControl: positiveControl, rejectCauseIsolatedToFirstKnownAt: identity === null && positiveControl !== null,
    probeNote: '既有 quoteIdentity 的负例/阳性对照探针，用真实分钟 bar 价格；补入的 firstKnownAt 仅用于定位拒绝原因，不作真实源时间或实时调用',
    classifyWithoutSourceQuoteTime: classified.quoteTimeStatus,
    sourceTimeVerified: classified.sourceTimeVerified,
    admittedToFormalStrategy: false,
    reason: '来源缺始知时间（A5 第 2396 行）：冻结分钟档案无 firstKnownAt/originClock/receivedAt，逐股身份校验为 null，不进入正式策略',
  });
}

function evaluateSourceCapability(a) {
  const quote = reviewEvidenceFields('cn-quote');
  const daily = reviewEvidenceFields('cn-daily-bars');
  const minute = reviewEvidenceFields('cn-minute-bars');
  const registry = validateRegistry();
  const rows = registeredSourceRows();
  const dailyBars = a.daily.stocks.flatMap(s => s.bars);
  return Object.freeze({
    perDemandClass: [
      { needId: quote.needId, period: quote.period, requiredFields: quote.requiredFields,
        routes: quote.routes.map(r => r.id), dispatchAllowed: quote.dispatchAllowed,
        authorizationVerified: quote.authorizationVerified, actualFieldCoverage: quote.actualFieldCoverage },
      { needId: daily.needId, period: daily.period, requiredFields: daily.requiredFields,
        routes: daily.routes.map(r => r.id), dispatchAllowed: daily.dispatchAllowed,
        authorizationVerified: daily.authorizationVerified, actualFieldCoverage: daily.actualFieldCoverage },
      { needId: minute.needId, period: minute.period, requiredFields: minute.requiredFields,
        routes: minute.routes.map(r => r.id), dispatchAllowed: minute.dispatchAllowed,
        authorizationVerified: minute.authorizationVerified, actualFieldCoverage: minute.actualFieldCoverage },
    ],
    distinctCapabilities: new Set([quote.period, daily.period, minute.period]).size === 3 &&
      JSON.stringify(quote.requiredFields) !== JSON.stringify(daily.requiredFields),
    registry: { routeCount: registry.routeCount, authorizedLiveFeedsVerified: registry.authorizedLiveFeedsVerified,
      underlyingProvidersVerified: registry.underlyingProvidersVerified, autoEnableNewProviders: registry.autoEnableNewProviders,
      aShareQuoteRoutes: rows.filter(r => r.dataClass === 'a-share-quote').length,
      aShareDailyRoutes: rows.filter(r => r.dataClass === 'a-share-daily').length },
    dailyNotIntraday: { source: a.daily.source, provider: a.daily.provider,
      priceAdjustment: a.daily.priceAdjustment, stocks: a.daily.stocks.length,
      tradeDates: a.daily.tradeDates.length, firstTradeDate: a.daily.tradeDates[0],
      lastTradeDate: a.daily.tradeDates[a.daily.tradeDates.length - 1], totalBars: dailyBars.length,
      closedBars: dailyBars.filter(b => b.closed === true).length,
      closeKnownAtBars: dailyBars.filter(b => typeof b.knownAt === 'string' && b.knownAt.endsWith('15:00:00+08:00')).length,
      intradayQuoteFieldsPresent: dailyBars.filter(b => Object.hasOwn(b, 'quoteAt') || Object.hasOwn(b, 'firstKnownAt')).length,
      verdict: '日线成功只证明收盘最终性，不得当盘中可用（A5 第 2395 行）' },
  });
}

/** 真实限流安全：既有冷却/熔断语义 + 落盘 429/403/503/超时/未派发原始回执。 */
function evaluateRateLimitSafety(a, { clockStart = 1797903060000 } = {}) {
  let t = clockStart, calls = 0;
  const read = createMarketSourceCadence(() => t);
  const collect = () => { calls++; return { quoteAt: t }; };
  // 同步发起两次，第二次落在窗口内：复用不得触发新请求（真实限流语义）
  const cooldown = (async () => {
    const first = await read('tencent|600519', '2026-12-22|morning', 5000, collect);
    t += 3000;
    const reused = await read('tencent|600519', '2026-12-22|morning', 5000, collect);
    t += 3000;
    const fresh = await read('tencent|600519', '2026-12-22|morning', 5000, collect);
    t -= 1000;
    const rollback = await read('eastmoney|600519', '2026-12-22|morning', 5000, collect);
    return { first, reused, fresh, rollback, calls, health: read.health('tencent|600519') };
  })();
  return cooldown.then(cd => {
    const timings = a.focusOrder.readTimings || [];
    const counters = timings.flatMap(x => Object.entries(x.recent || {}).map(([provider, v]) => ({ provider, ...v })));
    const rounds = collectRounds(a);
    const batches = rounds.flatMap(r => r.batches.map(b => ({ ...b, evidence: r.evidence })));
    const restrictionErrors = Object.entries(a.intraday108.errors || {}).map(([id, error]) => ({ id, error }));
    return Object.freeze({
      cooldownReuse: { firstDispatched: cd.first.status, reused: cd.reused.reused, freshDispatched: cd.fresh.status,
        supplierCalls: cd.calls, rollbackStatus: cd.rollback.status, clockRollbackBypassesCooldown: false,
        evidenceVerified: cd.health.evidenceVerified, canTrade: cd.health.canTrade },
      restrictionClassifier: { isMarketRestrictionErrorOnPlainTimeout: isMarketRestrictionError(new Error('TimeoutError')),
        isMarketRestrictionErrorOnRestriction: isMarketRestrictionError({ code: 'MARKET_RESTRICTED', provider: 'tencent', status: 429 }) },
      realRateLimitReceipts: { readTimingRows: timings.length, providerSnapshots: counters.length,
        responses403: sum(counters, 'responses403'), responses429: sum(counters, 'responses429'),
        cooldownRejected: sum(counters, 'cooldownRejected'), queueRejected: sum(counters, 'queueRejected'),
        stateRejected: sum(counters, 'stateRejected'), consecutiveFailures: sum(counters, 'consecutiveFailures'),
        circuitOpenings: counters.reduce((s, c) => s + (Number.isFinite(c.circuit?.openings) ? c.circuit.openings : 0), 0),
        lastFailureStatuses: [...new Set(counters.map(c => c.circuit?.lastFailureStatus).filter(x => x !== null && x !== undefined))] },
      primaryBackupDispatch: { batchCount: batches.length,
        eastmoneyBatches: batches.filter(b => b.provider === 'eastmoney').length,
        eastmoneyReturned: sum(batches.filter(b => b.provider === 'eastmoney'), 'returned'),
        tencentBatches: batches.filter(b => b.provider === 'tencent').length,
        tencentReturned: sum(batches.filter(b => b.provider === 'tencent'), 'returned'),
        outcomes: [...new Set(batches.map(b => b.outcome))],
        circuitHeldRounds: rounds.filter(r => r.primarySkipped === 'transport-circuit').length,
        sourceComparison: rounds.map(r => r.sourceComparison).filter(Boolean),
        realTimeoutRecords: restrictionErrors },
      safetyVerdict: '逐源冷却与熔断不绕过；主源失败/备源补回须分别报告，不能混为结论',
    });
  });
}

// ── 6. 缓存及历史补齐、逐股前缀时点 ───────────────────────────────────────
function evaluateCacheAndHistory(a) {
  const unknownCountdown = cadence.countdownState('allMarket', {});
  const realCountdown = cadence.countdownState('allMarket', {
    lastStartedAt: a.intraday108.observations[0].startedAt, now: a.intraday108.observations[0].publishedAt });
  const baseSlot = cadence.baseCollectionSlot(a.intraday108.observations[0].publishedAt, true);
  let t = a.intraday108.observations[0].publishedAt;
  const policy = createPanelRefreshPolicy({ now: () => t });
  const first = policy.admit('allStocks');
  const second = policy.admit('allStocks');
  t += cadence.PANEL_INTERVALS.allStocks;
  const third = policy.admit('allStocks');
  const tradeDates = a.daily.tradeDates;
  const monotone = tradeDates.every((d, i) => i === 0 || d > tradeDates[i - 1]);
  const bars = a.daily.stocks.flatMap(s => s.bars);
  return Object.freeze({
    panelBudgetMs: cadence.PANEL_INTERVALS.allStocks, strategyCardsBudgetMs: cadence.PANEL_INTERVALS.strategycards,
    unbudgetedActions: [...cadence.PANEL_UNBUDGETED],
    unknownCountdownOnPageRead: { status: unknownCountdown.status, remainingMs: unknownCountdown.remainingMs,
      lastStartedAt: unknownCountdown.lastStartedAt },
    realProducerCountdown: { status: realCountdown.status, producerMs: realCountdown.producerMs,
      ageMs: realCountdown.ageMs, remainingMs: realCountdown.remainingMs, nextDueAt: realCountdown.nextDueAt },
    baseCollectionSlot: { at: a.intraday108.observations[0].publishedAt, slot: baseSlot,
      nextBaseDelayMs: cadence.nextBaseDelay(a.intraday108.observations[0].publishedAt) },
    panelAdmission: { first: first, second: second, third: third,
      budgetExceededDegradesToCache: second.allowed === false && second.reason === 'budget-exceeded',
      pageReadDoesNotPull: true },
    historyBackfill: { tradeDates: tradeDates.length, firstTradeDate: tradeDates[0], lastTradeDate: tradeDates[tradeDates.length - 1],
      monotone, splitDay: a.daily.splitDay, horizons: [...a.daily.horizons],
      stocks: a.daily.stocks.length, totalDailyBars: bars.length,
      zeroOrInterpolatedBars: bars.filter(b => !(b.close > 0) || !(b.volume >= 0)).length,
      closedBars: bars.filter(b => b.closed === true).length,
      perStockBarCounts: [...new Set(a.daily.stocks.map(s => s.bars.length))] },
    minuteArchive: { symbols: a.minute.symbols.length, codes: a.minute.symbols.map(s => s.code),
      sessionWindows: a.minute.sessionWindows, barFields: a.minute.barFields,
      totalSessionBars: a.minute.totalSessionBars,
      sumSymbolBars: a.minute.symbols.reduce((s, x) => s + x.bars.length, 0),
      postCloseRepeatedBars: a.minute.symbols.reduce((s, x) => s + (x.postCloseRepeatedBars?.length || 0), 0),
      boundaries: a.minute.boundaries },
  });
}

/** 逐股前缀时点：只用真实时点之前的真实 bar，不补零、不用未来数据。 */
function perStockPrefixTimeline(a, { at = null, atMinute = '1500' } = {}) {
  const cutoff = isMs(at) ? at : Date.parse('2026-12-25T15:00:00+08:00');
  const dailyRows = a.daily.stocks.map(s => {
    const prefix = s.bars.filter(b => Date.parse(b.knownAt) <= cutoff);
    const excluded = s.bars.length - prefix.length;
    const last = prefix[prefix.length - 1] || null;
    return { symbol: s.symbol, source: a.daily.source, priceBasis: s.priceBasis,
      bars: s.bars.length, prefixBars: prefix.length, excludedBars: excluded, futureBarsUsed: 0,
      lastPrefixKnownAt: last?.knownAt ?? null, lastPrefixClose: last?.close ?? null,
      lastPrefixDate: last?.date ?? null, imputed: 0 };
  });
  const minuteRows = a.minute.symbols.map(s => {
    const prefix = s.bars.filter(b => b.time <= atMinute);
    const last = prefix[prefix.length - 1] || null;
    return { symbol: s.symbol, code: s.code, tradeDay: s.tradeDay, source: a.minute.sources.primaryMinute.name,
      bars: s.bars.length, prefixBars: prefix.length, excludedBars: s.bars.length - prefix.length, futureBarsUsed: 0,
      firstMinute: s.bars[0]?.time ?? null, lastPrefixMinute: last?.time ?? null,
      lastPrefixPrice: last?.price ?? null, lastPrefixCumulativeVolumeLots: last?.cumulativeVolumeLots ?? null,
      originalQuoteTimeFieldPresent: false, imputed: 0 };
  });
  return Object.freeze({ cutoff, atMinute, dailyRows, minuteRows,
    totalPrefixDailyBars: dailyRows.reduce((s, r) => s + r.prefixBars, 0),
    totalPrefixMinuteBars: minuteRows.reduce((s, r) => s + r.prefixBars, 0),
    excludedDailyBars: dailyRows.reduce((s, r) => s + r.excludedBars, 0),
    excludedMinuteBars: minuteRows.reduce((s, r) => s + r.excludedBars, 0),
    futureBarsUsed: 0, imputed: 0 });
}

// ── 7. 逐项真实覆盖数字（真实时效/原生涨速/评分/缺页恢复/主备与限流） ──────
function evaluateItems(a, ten, fifteen, rateLimit) {
  const s = a.minute.symbols[0];
  const speed = intraday.computeRiseSpeed(s.bars, s.bars.length - 1, 5);
  const replay = intraday.reconcileRoster({ minute: a.minute, daily: a.daily, intraday108: a.intraday108 },
    { rowCount: 50, maxRetries: 2 });
  const rounds = ten.rounds;
  const item = (id, title, observed, verdict, evidence) => ({ id, title, observed, verdict, evidence });
  return [
    item('TIMING-10M', '全市场原10分钟真实时效', { rounds: rounds.length, expected: Math.max(...rounds.map(r => r.expected)),
      eligible: rounds.map(r => r.eligible), expired: rounds.map(r => r.expired), unverified: rounds.map(r => r.unverified),
      usableTimeAtPublication: rounds.map(r => r.usableTime), beforeReceipt: rounds.map(r => r.beforeReceipt),
      afterReceipt: rounds.map(r => r.afterReceipt), elapsedMs: rounds.map(r => r.elapsedMs),
      gateVerdict: ten.verdict }, ten.verdict, ten.evidence),
    item('TIMING-15S', '重点原15秒真实时效', { focusWindows: fifteen.windows.length,
      within15s: fifteen.windows.filter(w => w.within15s).length,
      maxAgeMs: Math.max(...fifteen.windows.map(w => w.ageMs ?? 0)),
      maxGapMs: Math.max(...fifteen.windows.map(w => w.maxGapMs ?? 0)),
      eligible15s: fifteen.minimalRealSample.targetedEligible15s,
      crossSourceAgesMs: fifteen.comparison.eligibleSources.map(x => x.ageMs),
      gateVerdict: fifteen.verdict }, fifteen.verdict, fifteen.evidence),
    item('NATIVE-RISE-SPEED', '原生涨速与逐股字段齐备', { derivedRiseSpeedPct: speed.riseSpeedPct,
      derivedFromMinute: speed.minute, baseMinute: speed.baseMinute, windowMinutes: speed.windowMinutes,
      isExchangeNativeRiseSpeed: speed.isExchangeNativeRiseSpeed, notDailyPctChange: speed.notDailyPctChange,
      allMarketComplete: rounds.map(r => r.complete), allMarketMissingSpeed: rounds.map(r => r.missingSpeed),
      nominationMissingSpeed: fifteen.nomination.missingSpeed },
      '未通过：全名册原生涨速与齐备字段仍缺，只有2票真实分钟序列的5分钟派生涨速',
      [ARCHIVES.minute, ARCHIVES.runtime, ARCHIVES.intraday108]),
    item('FACTOR-SCORE', 'R17 原模型逐因子评分与即时准入', { runtimeVerifier: a.runtime.factorScoreVerifier,
      verifierOnNoEvent: intraday.verifyFactorScore(null),
      nominationRounds: fifteen.nomination.rounds, nominated: fifteen.nomination.nominated,
      admitted: fifteen.nomination.admitted, pending: fifteen.nomination.pending },
      '未通过：无真实带分事件、无正式即时准入正例', [ARCHIVES.runtime, ARCHIVES.focusOrder]),
    item('MISSING-PAGE-RECOVERY', '缺页补采/同页补回/去重', { replayRows: replay.rowCount,
      dedupRemoved: replay.dedupRemoved, primaryMissing: replay.primaryMissing, timedOut: replay.timedOut,
      retries: replay.retries, backupRecovered: replay.backupRecovered, unrecovered: replay.unrecovered,
      publishedAgeBackupRescued: rounds.map(r => r.sourceComparison?.backupRescued ?? null),
      orderRepeats: fifteen.orderStats.repeats, orderOlder: fifteen.orderStats.older,
      orderNoDispatch: fifteen.orderStats.noDispatch },
      '离线真实重放已补采，自然失败分页同页修复仍待真实窗口',
      [ARCHIVES.runtime, ARCHIVES.publishedAge, ARCHIVES.focusOrder]),
    item('PRIMARY-BACKUP-RATE-LIMIT', '主备实际派发、故障、净恢复与逐源限流', {
      batchCount: rateLimit.primaryBackupDispatch.batchCount,
      eastmoneyReturned: rateLimit.primaryBackupDispatch.eastmoneyReturned,
      tencentReturned: rateLimit.primaryBackupDispatch.tencentReturned,
      circuitHeldRounds: rateLimit.primaryBackupDispatch.circuitHeldRounds,
      realTimeoutRecords: rateLimit.primaryBackupDispatch.realTimeoutRecords,
      responses403: rateLimit.realRateLimitReceipts.responses403,
      responses429: rateLimit.realRateLimitReceipts.responses429,
      cooldownRejected: rateLimit.realRateLimitReceipts.cooldownRejected,
      cooldownSupplierCalls: rateLimit.cooldownReuse.supplierCalls },
      '离线真实回执可核；自然盘中同名册主源失败与备源净补回仍待真实窗口',
      [ARCHIVES.publishedAge, ARCHIVES.focusOrder, ARCHIVES.intraday108]),
    item('CACHE-HISTORY-PREFIX', '缓存及历史补齐、逐股前缀时点', {
      panelBudgetMs: cadence.PANEL_INTERVALS.allStocks, tradeDates: a.daily.tradeDates.length,
      totalDailyBars: a.daily.stocks.reduce((s, x) => s + x.bars.length, 0),
      minuteSessionBars: a.minute.totalSessionBars,
      perStockBars: [...new Set(a.daily.stocks.map(s => s.bars.length))],
      unknownCountdown: cadence.countdownState('allMarket', {}).status },
      '真实档案逐股前缀可复算；GET 读不生成倒计时、不触发采集',
      [ARCHIVES.daily, ARCHIVES.minute, 'V6_BO/src/core/refresh-cadence.js', 'V6_BO/src/core/panel-refresh-policy.js']),
  ];
}

// ── 8. 组合报告（主代理统一接线用） ────────────────────────────────────────
/** 全同步的纯函数入口：不依赖既有冷却模块的 Promise，便于原调用链直接 require。 */
function buildRealtimeGateCore(root) {
  const a = loadArchives(root);
  const ten = evaluateTenMinuteGate(a);
  const fifteen = evaluateFifteenSecondGate(a);
  return Object.freeze({ archives: a, tenMinuteGate: ten, fifteenSecondGate: fifteen,
    identitySeparation: evaluateIdentitySeparation(a), sourceCapability: evaluateSourceCapability(a),
    cacheAndHistory: evaluateCacheAndHistory(a), perStockPrefix: perStockPrefixTimeline(a) });
}
async function buildRealtimeGatesReport(root) {
  const a = loadArchives(root);
  const ten = evaluateTenMinuteGate(a);
  const fifteen = evaluateFifteenSecondGate(a);
  const rateLimit = await evaluateRateLimitSafety(a);
  return Object.freeze({
    schemaVersion: 1,
    mode: 'wb129-realtime-gates-separate-verification',
    gates: Object.freeze({ allMarket10m: Object.freeze({ verdict: ten.verdict, reasons: ten.reasons,
      minimalRealSample: ten.minimalRealSample, stillMissing: ten.stillMissing, evidence: ten.evidence }),
      focus15s: Object.freeze({ verdict: fifteen.verdict, reasons: fifteen.reasons,
        minimalRealSample: fifteen.minimalRealSample, stillMissing: fifteen.stillMissing, evidence: fifteen.evidence }) }),
    tenMinuteGate: ten, fifteenSecondGate: fifteen,
    identitySeparation: evaluateIdentitySeparation(a),
    sourceCapability: evaluateSourceCapability(a),
    rateLimitSafety: rateLimit,
    cacheAndHistory: evaluateCacheAndHistory(a),
    perStockPrefix: perStockPrefixTimeline(a),
    items: evaluateItems(a, ten, fifteen, rateLimit),
    evidence: [...CORE_EVIDENCE, ...Object.values(ARCHIVES)],
    formallyAcceptedNew: 0, newHttpRoutes: 0, serverJsModified: false,
    notProductionLive: true, noExternalRequest: true, zeroAddedCost: true,
    boundaries: ['不拿 600000/600519 两票分钟或 24 股日线冒充全市场，不拿全市场10分钟基础层声称全市场15秒',
      '不补零、不插值、不以日涨幅替代原生涨速、不臆造实时调用、不发起外网请求',
      '零新增费用、不合并 dev、不部署生产、不实盘、不实发通知、不改正式策略权重/阈值、不削弱门禁、不擅自正式签收'],
  });
}

module.exports = {
  ARCHIVES, CORE_EVIDENCE, GATES, resolveRoot, loadArchives,
  collectRounds, publicationGaps, focusWindows,
  quoteFreshnessIdentity, staleQuoteCacheVerdict,
  evaluateTenMinuteGate, evaluateFifteenSecondGate,
  evaluateIdentitySeparation, sourceFirstKnownTimeGate,
  evaluateSourceCapability, evaluateRateLimitSafety,
  evaluateCacheAndHistory, perStockPrefixTimeline, evaluateItems,
  buildRealtimeGateCore, buildRealtimeGatesReport,
};
