'use strict';
import versions from './versioned-source.cjs';
// WB-129 · 盘中 8 项「原编号真实条件 + 原消费者实际输出 + 原档实数」专项复验。
// 不接受自报布尔、哈希、文件存在、常量 true、重复报告或计数单独冒充功能：
// 每个编号独立复算原消费者与原档数值，并与模块回执逐值对照。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const V = path.join(ROOT, 'docs/validation');
const C = require('../src/core/wb129-intraday-consumers.cjs');
const DASH = require('../src/core/dashboard-view.js');
const QUOTE = require('../src/core/quote-observation-view.js');
const AUCTION = require('../src/core/auction-source-rows.js');
const SCORE = require('../src/core/scan-market-scores.js');
const RUNTIME = require('../src/core/intraday-quote-runtime.cjs');
const read = f => JSON.parse(fs.readFileSync(path.join(V, f), 'utf8'));
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const R = C.buildConsumerReport(ROOT);
const byId = Object.fromEntries(R.items.map(x => [x.id, x]));
const EXPECT = ['FD182', 'FD191', 'FD200', 'FD209', 'FD229', 'R17', 'MD14', 'MD15'];
const WEAK = ['hash', 'file-exists', 'self-reported-passed', 'count-only', 'boolean', 'status-field', 'constant-true'];
const KINDS = ['real-archive-value', 'real-consumer-output', 'real-recompute'];
// 测试直接读取的原档（与模块 FILES 相互独立地校验数值）
const q184 = read('fayo-1149-quant184.json');
const poolCheck = read('fayo-1149-poolCheck256.json');
const quantPost = read('fayo-1149-quant-post-20261223.json');
const pool183 = read('fayo-1149-pool183.json');
const i108 = read('fayo-1149-intraday-108.json');
const pm = read('fayo-1149-pm-20261223.json');
const pageRepair = read('fayo-1149-page-repair.json');
const radar230 = read('fayo-1149-radar230.json');
const radar240 = read('fayo-1149-radar240.json');
const wb125Runtime = read('fayo-wb125-intraday-runtime-20261226.json');
const minute = read('fayo-wb125-real-minute-input-20261225.json');
const daily = read('fayo-wb122-real-market-input-20261225.json');

test('一、8 个原编号各自绑定原条件、真实消费者调用与真实档案证据', () => {
  assert.equal(R.schemaVersion, 1);
  assert.deepEqual(R.ids, EXPECT);
  assert.deepEqual(C.IDS, EXPECT);
  assert.equal(R.conditionsMet, R.conditionsTotal);
  assert.equal(R.conditionsTotal, 33);
  assert.deepEqual(C.CONSUMER_MODULES.map(x => path.basename(x)).sort(),
    ['auction-source-rows.js', 'dashboard-view.js', 'intraday-quote-runtime.cjs',
      'quote-observation-view.js', 'scan-market-scores.js'].sort());
  for (const m of C.CONSUMER_MODULES) assert.equal(fs.existsSync(path.join(ROOT, m)), true, m);
  for (const id of EXPECT) {
    const it = byId[id];
    assert.ok(it.originalCondition.length > 20 && it.originalGap.length > 10 && it.releaseCondition.length > 10, id);
    assert.ok(it.retainedNaturalWindow.length > 20, id + ' 须单列真实自然窗口');
    assert.ok(it.consumerCalls.length >= 1, id + ' 须真实调用原消费者');
    for (const c of it.consumerCalls) {
      assert.ok(C.CONSUMER_MODULES.includes(c.module), id + '/' + c.fn);
      assert.ok(typeof c.fn === 'string' && c.args && typeof c.args === 'object', id + '/' + c.fn);
      assert.ok(c.output !== true && c.output !== undefined, id + '/' + c.fn + ' 不得只给 true');
    }
    assert.ok(it.realConditions.length >= 4, id + ' 至少 4 项真实条件');
    for (const c of it.realConditions) {
      assert.ok(c.required.length > 10 && c.name.length > 6, id + '/' + c.name);
      assert.ok(KINDS.includes(c.kind) && !WEAK.includes(c.kind), id + '/' + c.name + ' 弱判据');
      assert.ok(c.observed && typeof c.observed === 'object' && Object.keys(c.observed).length >= 2,
        id + '/' + c.name + ' 不得只给单一计数或布尔');
      assert.equal(c.met, true, id + '/' + c.name + ' 必须经真实条件求值');
      assert.ok(c.evidence.length >= 1);
      for (const e of c.evidence) assert.equal(fs.existsSync(path.join(ROOT, e)), true, id + '/' + e);
    }
    assert.ok(it.evidence.length >= 3, id + ' 不得用同一份通用证据替代');
  }
  // 证据链指纹可由原档复算，但指纹本身不单独构成任何通过判据。
  for (const a of R.inputArchives) assert.equal(sha(path.join(ROOT, a.file)), a.sha256, a.file);
  assert.equal(R.clock.value, pm.end);
  assert.equal(R.clock.fromArchiveOnly, true);
  assert.equal(R.clock.noCurrentTimeForOriginalQuoteAt, true);
  assert.equal(R.clock.noCurrentTimeForFirstKnownAt, true);
  assert.equal(R.boundaries.newDenominators, false);
  assert.equal(R.boundaries.serverJsModified, false);
  assert.equal(R.boundaries.formallyAcceptedNew, 0);
  assert.equal(R.boundaries.notProductionLive, true);
  assert.equal(R.boundaries.externalRequests, 0);
  assert.equal(R.boundaries.notifications, 0);
  assert.equal(R.boundaries.newFees, 0);
  // 历史 WB126 和当前凤凰服务端各自核对，不复用旧版本的回执
  const declared = read('fayo-wb126-production-http-integration-20261226.json').productionChain.serverJsSha256;
  assert.equal(declared, '10ebdc32675f2e25090714bfeb222be13a1edff057cf518b18e1fb7cebb4d1a2');
  assert.equal(sha(path.join(ROOT, 'V6_BO/server.js')), versions.CANDIDATE.serverSha256);
  assert.equal(sha(path.join(versions.historical().root, 'server.js')), 'f578fef289f06e00642ceab9d01ce0556dc0084a6e1ee158af43c9a5350accd3');
});

test('二、FD182/FD191：原量化池 GET/POST 消费者输出同股即时价、可用时间与参照分母', () => {
  const o = poolCheck.observations.find(x => x.postReceipt && x.postReceipt.rows.length === 50);
  const raw = o.postReceipt.raw;
  const value = { ok: true, status: 'ready', count: raw.count, board: raw.board, asOf: raw.asOf,
    stockSnapshotAt: raw.stockSnapshotAt, stockSnapshotVersion: raw.stockSnapshotVersion,
    snapshotDay: raw.snapshotDay, marketFrozen: false, freezeUnavailable: false,
    snapshotRetained: false, boardFallback: false,
    items: o.postReceipt.rows.map(x => ({ code: x.code, price: x.record, current: x.current })) };
  const state = { stocksAt: raw.stockSnapshotAt, stocksVersion: raw.stockSnapshotVersion, stocks: [], klines: new Map() };
  const out = DASH.projectMarketCardQuotes('quant', value, state, o.at);
  const obs = out.items.map(x => x.currentCardObservation);
  assert.equal(out.items.length, 50);
  assert.equal(obs.filter(x => x.quote === null).length, 50);
  assert.equal(obs.filter(x => x.quote !== null).length, 0);
  assert.equal(obs[0].publishedAt, raw.stockSnapshotAt);
  assert.equal(obs[0].snapshotVersion, raw.stockSnapshotVersion);
  const elig = QUOTE.quoteUseEligibility({ code: value.items[0].code, price: value.items[0].price,
    quoteAt: raw.stockSnapshotAt }, o.at);
  assert.equal(elig.quoteStatus, 'unknown');
  assert.equal(elig.missingReason, 'missing-source');
  assert.ok(elig.quoteAgeMs === 253034 && elig.quoteAgeMs > QUOTE.QUOTE_NOTIFY_MAX_AGE_MS);
  assert.equal(elig.canTrade, false);
  assert.equal(elig.canNotify, false);
  // 模块回执与原消费者独立复算逐值一致
  const a = byId.FD182.observed, b = byId.FD191.observed;
  assert.equal(a.quoteNullRows, 50);
  assert.equal(a.instantQualified, 0);
  assert.equal(a.publishedAtFromOriginalConsumer, raw.stockSnapshotAt);
  assert.equal(a.originalQuoteAt, null);
  assert.equal(a.getAtAdoptedAsQuoteAt, false);
  assert.equal(a.quoteStatus, elig.quoteStatus);
  assert.equal(a.quoteAgeMs, elig.quoteAgeMs);
  assert.equal(a.maxAgeMs, 15000);
  assert.ok(a.getAt.every(x => x > q184.rows[0].data.stockSnapshotAt));
  assert.equal(a.getRows, 3);
  assert.equal(a.postRows, 2);
  assert.equal(a.candidateCount, 373);
  assert.equal(a.totalScanned, 2877);
  assert.equal(a.receivedRows, 5582);
  assert.equal(a.evaluated, 2877);
  assert.equal(a.excludedByPolicy, 2568);
  assert.equal(a.missing, 5);
  assert.equal(a.expired, 28);
  assert.deepEqual(a.realTimeoutRecords.map(x => x.error), ['TimeoutError', 'TimeoutError']);
  assert.deepEqual(a.realTimeoutRecords.map(x => x.id).sort(), ['FD209-1440', 'FN029']);
  // POST 三次 50 行、七字段、同批同股、原回包逐批对账
  assert.deepEqual(b.screenRows, [50, 50, 50]);
  assert.deepEqual(b.counts, [255, 232, 242]);
  assert.equal(b.width, 390);
  assert.equal(b.fieldComparisons, 7);
  assert.equal(b.allFieldComparisonsTrue, true);
  assert.equal(b.instantVerified, false);
  assert.ok(b.sameBatch.every(Boolean) && b.sameCodes.every(Boolean));
  assert.deepEqual(b.missing, [50, 50, 50]);
  assert.deepEqual(b.expired, [0, 0, 0]);
  assert.equal(b.bodyLinks.length, 3);
  assert.ok(b.bodyLinks.every(x => x.sameArchiveBatch));
  assert.deepEqual(b.bodyLinks.map(x => x.recordedBodySha256), quantPost.batches.map(x => x.recordedBodySha256));
  assert.deepEqual(b.bodyLinks.map(x => x.gapBodySha256), pm.postGaps.FD191.filter(x => x.post).map(x => x.post.bodySha256));
  assert.equal(b.instantQualified, 0);
  assert.equal(b.originalQuoteAt, null);
});

test('三、FD200/FD209：原集合竞价源与竞价池 GET/POST 的即时价、竞价数据及原报价时点', () => {
  const d = pool183.rows[0].data, ev = d.auctionEvidence, tape = d.auctionObservations;
  const rows = pool183.checked.map(x => ({ code: x.code, quoteSource: x.opening.source,
    open: x.opening.price, price: x.opening.price, quoteAt: x.opening.quoteAt,
    receivedAt: x.opening.receivedAt, amount: x.opening.amount, canTrade: false, canNotify: false }));
  const src = AUCTION.auctionSourceRows(rows, ev.phase, ev.capturedAt, tape);
  const src2 = AUCTION.auctionSourceRows(rows, 2, tape.matchAt, tape);
  assert.equal(src.length, 0);
  assert.equal(src2.length, 0);
  assert.equal(rows.map(x => QUOTE.publicationQuote(x, tape.day, ev.capturedAt)).filter(Boolean).length, 0);
  const atCap = rows.map(x => QUOTE.quoteUseEligibility(x, ev.capturedAt));
  const atPub = rows.map(x => QUOTE.quoteUseEligibility(x, ev.publishedAt));
  assert.ok(atCap.every(x => x.quoteStatus === 'recent-unverified' && x.missingReason === 'observation-only-source'));
  assert.ok(atCap.every(x => x.canTrade === false && x.canNotify === false));
  assert.ok(atPub.every(x => x.quoteStatus === 'stale' && x.quoteAgeMs > 15000));
  const a = byId.FD200.observed, b = byId.FD209.observed;
  assert.equal(a.auctionSourceRows, 0);
  assert.equal(a.phase2Rows, 0);
  assert.equal(a.publicationQuoteTrue, 0);
  assert.equal(a.cardQuoteNonNull, 0);
  assert.equal(a.cardQuoteNull, 16);
  assert.equal(a.cardPublishedAt, d.stockSnapshotAt);
  assert.equal(a.getRows, 3);
  assert.equal(a.postRows, 2);
  assert.equal(a.codes, 16);
  assert.equal(a.totalScanned, 4605);
  assert.equal(a.providerQuoteAt, null);
  assert.equal(a.verifiedLive, false);
  assert.equal(a.executedAmountCertified, false);
  assert.equal(a.printCount, 0);
  assert.equal(a.indicativeObserved, 0);
  assert.equal(a.cutoffReceipt, null);
  assert.deepEqual(a.matchAt, Date.parse('2026-12-21T09:25:00+08:00'));
  assert.equal(a.openingOriginalQuoteAt.length, 16);
  assert.equal(a.openingPrices.length, 16);
  assert.equal(a.scores.length, 16);
  assert.ok(a.reasonsPerCandidate.every(x => x === 4));
  assert.equal(a.quoteFieldStatus, 'missing');
  assert.equal(a.retrospective, 18);
  assert.equal(a.amProof, false);
  assert.equal(a.firstKnownAt, pm.auction.firstKnownAt);
  assert.deepEqual(a.gapReasons, ['empty-or-unavailable', 'empty-or-unavailable', 'empty-or-unavailable']);
  // 16 只原报价时点全部早于采集时点、评分报价时点晚于发布时点，均非系统当前时间
  assert.ok(a.openingOriginalQuoteAt.every(x => x < ev.capturedAt));
  assert.ok(a.scoredQuoteAt.every(x => x > ev.publishedAt));
  assert.equal(b.realTimeout, 'TimeoutError');
  assert.equal(b.realErrors['FD209-1440'], 'TimeoutError');
  assert.equal(b.cardQuoteNull, 16);
  assert.equal(b.cardQuoteNonNull, 0);
  assert.equal(b.sameCodesAsGet, true);
  assert.deepEqual(b.postCodes, [16, 16]);
  assert.equal(b.noCurrentTimeSubstitution, true);
  assert.equal(b.auctionSourceRows, 0);
  assert.equal(b._pmErrors.market, 'ValueError');
});

test('四、FD229：强势池原消费者有效入选行、原生涨速门与真实行情底数', () => {
  const s = minute.symbols[0];
  const native = QUOTE.nativeSpeedEvidence({ code: s.code, price: s.bars.at(-1).price }, pm.end);
  const derived = RUNTIME.computeRiseSpeed(s.bars, s.bars.length - 1, 5);
  assert.equal(native, null);
  assert.equal(derived.riseSpeedPct, -0.18315);
  assert.equal(derived.minute, '1500');
  assert.equal(derived.baseMinute, '1455');
  assert.equal(derived.isExchangeNativeRiseSpeed, false);
  assert.equal(derived.notDailyPctChange, true);
  const a = byId.FD229.observed;
  assert.equal(a.projectedItems, 0);
  assert.equal(a.effectiveSelectedRows, 0);
  assert.equal(a.gapStatus, 'unavailable');
  assert.equal(a.gapReason, 'empty-or-unavailable');
  assert.equal(a.nativeSpeedEvidence, null);
  assert.equal(a.exchangeNativeRiseSpeedAvailable, false);
  assert.equal(a.derivedRiseSpeedPct, derived.riseSpeedPct);
  assert.equal(a.runtimeRealRiseSpeedPct, wb125Runtime.realRiseSpeed.riseSpeedPct);
  assert.deepEqual(a.baseInputs.map(x => x.sameRound), [5582, 2400, 2400]);
  assert.deepEqual(a.baseInputs.map(x => x.missingSpeed), [5582, 2400, 2400]);
  assert.ok(a.baseInputs.every(x => x.complete === 0));
  assert.deepEqual(a.snapshotOnlyMissingSpeed, [5583, 5583]);
  assert.equal(a.snapshotOnlyPublicationVerified, false);
  assert.equal(a.minuteSymbols, 2);
  assert.equal(a.sessionBars, 484);
  assert.equal(a.dailySymbols, 24);
  assert.equal(a.dailyTradeDates, daily.tradeDates.length);
  assert.equal(a.dailyBars, daily.stocks.reduce((n, x) => n + x.bars.length, 0));
  assert.equal(a.dailyBars, 9336);
});

test('五、R17：原评分消费者、7 条真实雷达命中逐因子核验与原时点', () => {
  const scored = SCORE.scanMarketScores({ stocks: [], stocksAt: pm.scans[0].stockSnapshotAt,
    stocksVersion: pm.scans[0].snapshotVersion, candidatePool: [], candidateScanReceipt: null },
  null, { codes: new Set() });
  assert.equal(scored, null);
  const hits = Object.entries(radar240.hits);
  const verdicts = hits.map(([, v]) => RUNTIME.verifyFactorScore({ factors: v.factors }));
  assert.ok(verdicts.every(x => x.status === 'not-evaluable' && x.totalScore === null && x.factorSum === null));
  const a = byId.R17.observed;
  assert.equal(a.scoreConsumerResult, null);
  assert.equal(a.publicRadarRecords, 215);
  assert.equal(a.withOriginalModelScores, 0);
  assert.equal(a.realHits, 7);
  assert.deepEqual(a.ruleIds, ['radar/limit-observation']);
  assert.equal(a.factorCount, 0);
  assert.ok(a.factorVerifier.every(x => x.status === 'not-evaluable'));
  assert.equal(a.runtimeFactorScoreVerifier.status, 'not-evaluable');
  assert.match(a.quantPostLimits, /未重算评分/);
  assert.equal(a.originalQuoteAt.length, 7);
  assert.equal(a.originalFirst.length, 7);
  assert.equal(a.sameBatchTrue, 6, '7 条命中中 6 条同批，1 条不同批须如实保留');
  for (const [, v] of hits) assert.ok(v.quoteAt <= v.receivedAt && v.receivedAt <= v.discoveredAt);
  assert.equal(a.radar230ProcessedListed, 5583);
  assert.equal(a.radar230FullMarketCertified, false);
  assert.deepEqual(a.radar230RisingFallingFlat, [688, 4831, 55, 9]);
  assert.equal(a.radar240PushCalls, 0);
  assert.match(a.radar240Scope, /隔离历史回放/);
  assert.equal(radar230.pushCalls, 0);
});

test('六、MD14：同名册失败页增量补采、原去重消费者实际输出与自然缺页', () => {
  const events = pageRepair.affected.map(([page, status, returned]) => ({
    symbol: 'page-' + page, tradeDay: pageRepair.day, minute: status + '|' + returned, page, status, returned }));
  const dedup = RUNTIME.dedupeRows(events);
  const repeats = minute.symbols.flatMap(s => (s.postCloseRepeatedBars || [])
    .map(b => ({ symbol: s.symbol, tradeDay: s.tradeDay, minute: b.time, bar: b })));
  const sameDedup = RUNTIME.dedupeSameValueBars(minute, repeats);
  const a = byId.MD14.observed;
  assert.equal(dedup.rows.length, 6);
  assert.equal(dedup.removed, 0);
  assert.equal(repeats.length, 50);
  assert.equal(sameDedup.removed, 40);
  assert.equal(sameDedup.rows.length, 10);
  assert.equal(a.dedupeRowsIn, dedup.rows.length);
  assert.equal(a.dedupeRemoved, dedup.removed);
  assert.equal(a.sameValueDedupRemoved, sameDedup.removed);
  assert.equal(a.sameValueDedupKept, sameDedup.rows.length);
  assert.deepEqual(pageRepair.repeated, [7, 24, 44]);
  assert.equal(a.pages, 56);
  assert.equal(a.requests, 59);
  assert.equal(a.publications, 1);
  assert.equal(a.incrementalRows, 201);
  assert.equal(a.rowsGainedFromFailedPages, 201);
  assert.equal(a.recovered, 5574);
  assert.equal(a.counts.roster, 5582);
  assert.equal(a.counts.observed + a.counts.unobserved, 5582);
  assert.equal(a.counts.outsideBoard, 0);
  assert.equal(a.rosterCheck, true);
  assert.equal(a.requestCheck, true);
  assert.match(a.controls, /44 duplicate of 43/);
  assert.equal(a.state, 'historical-snapshot');
  assert.equal(a.live, false);
  assert.equal(a.sameRosterShaAcross108Rounds.length, 1);
  assert.deepEqual(a.naturalMissingPages.map(x => x.missing), [0, 3182, 3182]);
  assert.equal(a.pmSnapshotOnly.publicationVerified, false);
  assert.equal(a.pmSnapshotOnly.pageVerified, false);
});

test('七、MD15：真实主备派发、故障、净恢复去重与熔断未派发不计', () => {
  const scans = pm.scans;
  const dispatched = scans.filter(x => x.sourceComparison);
  const skipped = scans.filter(x => x.primarySkipped === 'transport-circuit' && !x.sourceComparison);
  const rows = dispatched.map(x => ({ symbol: x.rosterSha256, tradeDay: '2026-12-23',
    minute: x.snapshotVersion + '|' + x.publishedAt }));
  const dedup = RUNTIME.dedupeRows(rows);
  const a = byId.MD15.observed;
  assert.equal(a.scans, 7);
  assert.equal(a.dispatched, 3);
  assert.equal(a.notDispatched, 4);
  assert.equal(a.primaryFailures, 3);
  assert.deepEqual(a.primaryReturned, [0, 0, 0]);
  assert.deepEqual(a.primaryAbsent, [5583, 5583, 5583]);
  assert.deepEqual(a.primaryPublished, [0, 0, 0]);
  assert.deepEqual(a.backupRescued, [2009, 753, 2453]);
  assert.deepEqual(a.backupPublished, [2009, 753, 2453]);
  assert.deepEqual(a.backupBaseRecovered, [5583, 5583, 5583]);
  assert.equal(a.netRecovered, 5215);
  assert.equal(a.netRecovered, dispatched.reduce((n, x) => n + x.sourceComparison.backupRescued, 0));
  assert.equal(dedup.removed, 0);
  assert.equal(a.dedupeRemoved, dedup.removed);
  assert.ok(a.duplicatePrimary.every(x => x === 0));
  assert.ok(a.conflicts.every(x => x === 0));
  assert.ok(a.outsidePublished.every(x => x === 0));
  assert.ok(a.sourceCounts.every(x => x.tencent === 5583 && Object.keys(x).length === 1));
  assert.equal(a.sameRoster, true);
  assert.equal(a.rosterSha[0], scans[0].rosterSha256);
  assert.ok(skipped.every(x => x.base10m.backupRecovered === null && x.base10m.primaryEligible === null));
  assert.equal(a.circuitNotDispatchedNotCounted, true);
  assert.equal(a.errors['market'], 'ValueError');
  assert.equal(a.errorsFrom108['FN029'], 'TimeoutError');
  assert.match(a.license, /公开免费行情接口/);
  assert.equal(minute.sources.primaryMinute.license, a.license);
});

test('八、真实回执自动保存、纯函数可复算且边界不越权', () => {
  const again = C.buildConsumerReport(ROOT);
  assert.deepEqual(again.items.map(x => [x.id, x.verdict, x.realConditions.map(c => c.met)]),
    R.items.map(x => [x.id, x.verdict, x.realConditions.map(c => c.met)]));
  assert.deepEqual(again.conditionsMet, R.conditionsMet);
  const s = C.summary(ROOT);
  assert.equal(s.intradayItems, 8);
  assert.equal(s.conditionsMet, s.conditionsTotal);
  assert.equal(s.quantInstantQualified, 0);
  assert.equal(s.quantPostInstantQualified, 0);
  assert.equal(s.auctionCodes, 16);
  assert.equal(s.auctionInstantQualified, 0);
  assert.equal(s.strongEffectiveRows, 0);
  assert.equal(s.nativeSpeedAvailable, false);
  assert.equal(s.radarScoredEvents, 0);
  assert.equal(s.incrementalRows, 201);
  assert.equal(s.netRecovered, 5215);
  assert.equal(s.notDispatched, 4);
  assert.equal(s.formallyAcceptedNew, 0);
  // 本地只读 JSON 回执自动保存；不写任何源码、不发请求。
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb129-intraday-'));
  const target = C.receiptPath(ROOT, { dir });
  assert.equal(fs.existsSync(target), false);
  const out = C.runIntradayConsumers(ROOT, { dir });
  assert.equal(out.receipt.persisted, true);
  assert.equal(fs.existsSync(target), true);
  const saved = JSON.parse(fs.readFileSync(target, 'utf8'));
  assert.equal(saved.conditionsMet, R.conditionsTotal);
  assert.deepEqual(saved.ids, EXPECT);
  assert.equal(sha(target), out.receipt.sha256);
  assert.equal(out.receipt.bytes, fs.statSync(target).size);
  assert.equal(C.persistReceipt(ROOT, { dir, name: 'none.json', persist: false }).persisted, false);
  assert.equal(fs.existsSync(path.join(dir, 'none.json')), false);
  // 8 项真实自然窗口条件逐号单列，未到窗口不造证据。
  assert.equal(R.naturalWindowConditions.length, 8);
  assert.deepEqual(R.naturalWindowConditions.map(x => x.id), EXPECT);
  for (const n of R.naturalWindowConditions) {
    assert.ok(n.required.length > 10 && n.retained.length > 20 && n.evidence.length >= 3, n.id);
  }
  assert.equal(R.boundaries.naturalWindowEvidenceFabricated, false);
  assert.equal(R.boundaries.strategyWeightsOrThresholdsChanged, false);
  assert.equal(R.boundaries.newHttpRoutes, 0);
});
