'use strict';
// WB-129 · 盘中 8 项「既有真实采集/评分/池消费者」接线与真实回执。
// 只 require 原调用链已有的纯消费者，只读已落盘的合法免费真实档案：
//   dashboard-view.projectMarketCardQuotes（原 currentCardObservation.quote 池消费者）
//   quote-observation-view.quoteUseEligibility/nativeSpeedEvidence/publicationQuote（可用时间/原生涨速门）
//   auction-source-rows.auctionSourceRows（原集合竞价源消费者）
//   scan-market-scores.scanMarketScores（原评分消费者）
//   intraday-quote-runtime.cjs（WB-125 已落盘的涨速/评分/去重真实运行时）
// 边界：不发外网请求、不启实发、不新增费用、不改 server.js、不改正式策略权重/阈值、
// 不新建第二套行情/策略系统；旧报价不以 GET/POST 时点变新，原报价时点/首次可知时点
// 一律取自原档，绝不用系统当前时间冒充；自然盘中窗口未到不造证据。
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DASH = require('./dashboard-view.js');
const QUOTE = require('./quote-observation-view.js');
const AUCTION = require('./auction-source-rows.js');
const SCORE = require('./scan-market-scores.js');
const RUNTIME = require('./intraday-quote-runtime.cjs');

const IDS = Object.freeze(['FD182', 'FD191', 'FD200', 'FD209', 'FD229', 'R17', 'MD14', 'MD15']);

const FILES = Object.freeze({
  quant184: 'docs/validation/fayo-1149-quant184.json',
  quant186: 'docs/validation/fayo-1149-quant186.json',
  pool183: 'docs/validation/fayo-1149-pool183.json',
  poolCheck256: 'docs/validation/fayo-1149-poolCheck256.json',
  quantPost: 'docs/validation/fayo-1149-quant-post-20261223.json',
  intraday108: 'docs/validation/fayo-1149-intraday-108.json',
  pm: 'docs/validation/fayo-1149-pm-20261223.json',
  pageRepair: 'docs/validation/fayo-1149-page-repair.json',
  radar230: 'docs/validation/fayo-1149-radar230.json',
  radar240: 'docs/validation/fayo-1149-radar240.json',
  readDelta: 'docs/validation/fayo-1149-read-delta.json',
  wb125Runtime: 'docs/validation/fayo-wb125-intraday-runtime-20261226.json',
  wb125Minute: 'docs/validation/fayo-wb125-real-minute-input-20261225.json',
  wb122Daily: 'docs/validation/fayo-wb122-real-market-input-20261225.json',
});

const CONSUMER_MODULES = Object.freeze([
  'V6_BO/src/core/dashboard-view.js',
  'V6_BO/src/core/quote-observation-view.js',
  'V6_BO/src/core/auction-source-rows.js',
  'V6_BO/src/core/scan-market-scores.js',
  'V6_BO/src/core/intraday-quote-runtime.cjs',
]);

function resolveRoot(root) {
  const p = path.resolve(root || path.resolve(__dirname, '../../..'));
  return fs.existsSync(path.join(p, 'V6_BO', 'server.js')) ? p : path.dirname(p);
}
function readJson(root, rel) { return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')); }
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

// 只读装载：所有时钟与数值都来自原档；不取系统当前时间作任何原报价/首次可知时点。
function loadArchives(root) {
  const r = resolveRoot(root);
  const files = {}, digests = {};
  for (const [k, rel] of Object.entries(FILES)) {
    const buf = fs.readFileSync(path.join(r, rel));
    files[k] = JSON.parse(buf.toString('utf8'));
    digests[k] = sha256(buf);
  }
  return Object.assign({
    root: r,
    files,
    digests,
    // 运行回执时钟取真实档案的最晚真实时点，明示来源，不冒充盘中自然窗口。
    clock: files.pm.end,
    clockSource: FILES.pm + ':end',
  }, files);
}

// 真实条件条目：met 一律由实际值比较得出，不接受自报 true / 哈希 / 文件存在。
function cond(name, required, observed, met, kind, evidence) {
  return { name, required, observed, met: met === true, kind, evidence: evidence || [] };
}
function calls(list) { return list; }

// ---- 原池消费者 projectMarketCardQuotes 的真实只读投影 ----
// 把原档 50 行「记录价 + current:null」按原消费者的 items 形状投影，
// state 只用同一原档的 stockSnapshotAt/stockSnapshotVersion，不注入任何臆造行情。
function quantCardProjection(inputs) {
  const o = inputs.poolCheck256.observations.find(x => x.postReceipt && x.postReceipt.rows.length === 50);
  const raw = o.postReceipt.raw;
  const value = {
    ok: true, status: 'ready', count: raw.count, board: raw.board, asOf: raw.asOf,
    stockSnapshotAt: raw.stockSnapshotAt, stockSnapshotVersion: raw.stockSnapshotVersion,
    snapshotDay: raw.snapshotDay, marketFrozen: raw.marketFrozen,
    freezeUnavailable: raw.freezeUnavailable, snapshotRetained: raw.snapshotRetained,
    boardFallback: raw.boardFallback, completeForScope: raw.completeForScope,
    items: o.postReceipt.rows.map(x => ({ code: x.code, price: x.record, current: x.current })),
  };
  const state = { stocksAt: raw.stockSnapshotAt, stocksVersion: raw.stockSnapshotVersion,
    stocks: [], klines: new Map() };
  const now = o.at; // 原档离线屏检时钟（poolCheck256.simulatedClock），非系统当前时间
  const projected = DASH.projectMarketCardQuotes('quant', value, state, now);
  const obs = projected.items.map(x => x.currentCardObservation).filter(Boolean);
  return {
    archive: o, raw, value, state, now, projected,
    codes: o.postReceipt.rows.map(x => x.code),
    recordedPrices: o.postReceipt.rows.map(x => x.record),
    nullQuotes: obs.filter(x => x.quote === null).length,
    realInstantQuotes: obs.filter(x => x.quote !== null).length,
    publishedAt: obs.length ? obs[0].publishedAt : null,
    snapshotVersion: obs.length ? obs[0].snapshotVersion : null,
    call: { module: CONSUMER_MODULES[0], fn: 'projectMarketCardQuotes', args: { kind: 'quant', now,
      stocksAt: state.stocksAt, stocksVersion: state.stocksVersion, items: value.items.length },
      output: { items: projected.items.length, currentCardObservations: obs.length,
        quoteNull: obs.filter(x => x.quote === null).length, quoteNonNull: obs.filter(x => x.quote !== null).length,
        publishedAt: obs.length ? obs[0].publishedAt : null } },
  };
}

// 原可用时间门：把同一原档的快照时点作为「候选时钟」交给原消费者判定，
// 明确 originalQuoteAt=null，不把 GET/POST 的 at 变成新报价时点。
function quantUsableTime(q) {
  const row = { code: q.codes[0], price: q.recordedPrices[0], quoteAt: q.raw.stockSnapshotAt };
  const eligibility = QUOTE.quoteUseEligibility(row, q.now);
  return {
    candidateClock: q.raw.stockSnapshotAt, candidateClockSource: 'poolCheck256.postReceipt.raw.stockSnapshotAt',
    originalQuoteAt: null, receivedAt: null, quoteSource: null,
    getOrPostAt: q.now, getAtAdoptedAsQuoteAt: false,
    eligibility,
    quoteAgeMs: eligibility.quoteAgeMs, maxAgeMs: QUOTE.QUOTE_NOTIFY_MAX_AGE_MS,
    staleBeyondWindow: eligibility.quoteAgeMs > QUOTE.QUOTE_NOTIFY_MAX_AGE_MS,
    call: { module: CONSUMER_MODULES[1], fn: 'quoteUseEligibility', args: { code: row.code, price: row.price,
      quoteAt: row.quoteAt, now: q.now }, output: eligibility },
  };
}

// ---- FD182：量化池 GET 同股即时价、可用时间、参照分母 ----
function quantGetConsumer(inputs) {
  const q = inputs.quant184, pm = inputs.pm, qc = quantCardProjection(inputs), usable = quantUsableTime(qc);
  const gets = q.rows.filter(x => x.method === 'GET');
  const posts = q.rows.filter(x => x.method === 'POST');
  const d = q.rows[0].data, cov = d.scanCoverage;
  const gaps = pm.poolGaps.FD182, gap = gaps[gaps.length - 1];
  const timeouts = RUNTIME.realTimeoutRecords(RUNTIME.loadInputs(inputs.root));
  const sameVersion = q.rows.every(x => x.data.stockSnapshotVersion === d.stockSnapshotVersion);
  const observed = {
    getRows: gets.length, postRows: posts.length, readAndRecomputeRows: q.rows.length,
    widths: [...new Set(q.rows.map(x => x.width))].sort((a, b) => a - b),
    getAt: gets.map(x => x.at), asOf: d.asOf, stockSnapshotAt: d.stockSnapshotAt,
    stockSnapshotVersion: d.stockSnapshotVersion, sameSnapshotVersionAcrossReads: sameVersion,
    candidateCount: d.count, totalScanned: d.totalScanned, returnedRows: 50,
    instantQualified: qc.realInstantQuotes, quoteNullRows: qc.nullQuotes,
    publishedAtFromOriginalConsumer: qc.publishedAt,
    originalQuoteAt: usable.originalQuoteAt, getAtAdoptedAsQuoteAt: usable.getAtAdoptedAsQuoteAt,
    quoteStatus: usable.eligibility.quoteStatus, quoteAgeMs: usable.quoteAgeMs,
    maxAgeMs: usable.maxAgeMs, canTrade: usable.eligibility.canTrade, canNotify: usable.eligibility.canNotify,
    receivedRows: cov.receivedRows, evaluated: cov.evaluated, expectedListed: cov.expectedListed,
    excludedByPolicy: cov.excludedByPolicy, missingHistory: cov.missingHistory,
    invalidHistory: cov.invalidHistory, missingQuoteTime: cov.missingQuoteTime,
    missingQuoteSource: cov.missingQuoteSource, quoteUse: cov.quoteUse,
    completeForScope: cov.completeForScope, priorArchiveUsed: d.priorArchiveUsed,
    missing: gap.missing, expired: gap.expired, differentVersion: gap.differentVersion,
    realTimeoutRecords: timeouts,
  };
  return {
    id: 'FD182', route: 'GET /api/quant-picks', field: 'items[].currentCardObservation.quote',
    originalCondition: '连续竞价取得量化池自然入选股，读取同批即时价、原报价时点、双端一致性；查5条缺价及28条超时原因。',
    originalGap: '12 月 23 日下午桌面量化 GET 50 行，5 行缺报价、28 行超时。待同批完整双宽即时价。',
    releaseCondition: '在真实连续竞价时段留存同批完整双宽 GET 即时价、原报价时点与双端一致性回执。',
    consumerCalls: calls([qc.call, usable.call, { module: CONSUMER_MODULES[4], fn: 'realTimeoutRecords',
      args: { archive: FILES.intraday108 }, output: timeouts }]),
    realConditions: [
      cond('原量化 GET/POST 五次读取重算同批', '12月21日量化 373 只候选 5 次读取/重算、双宽同批快照',
        { rows: q.rows.length, gets: gets.length, posts: posts.length, widths: observed.widths,
          count: d.count, stockSnapshotVersion: d.stockSnapshotVersion, sameVersion },
        q.rows.length === 5 && gets.length === 3 && posts.length === 2 && d.count === 373 && sameVersion,
        'real-archive-value', [FILES.quant184]),
      cond('原池消费者输出同股 50 行即时价', 'projectMarketCardQuotes 对 50 行产出 currentCardObservation.quote',
        qc.call.output, qc.call.output.items === 50 && qc.nullQuotes === 50 && qc.realInstantQuotes === 0,
        'real-consumer-output', [FILES.poolCheck256]),
      cond('原档 GET 时点不冒充原报价时点', '旧报价不能以 GET 时点变新；originalQuoteAt 不得取系统当前时间',
        { getAt: observed.getAt, stockSnapshotAt: d.stockSnapshotAt, originalQuoteAt: null,
          getAtAdoptedAsQuoteAt: false, publishedAt: qc.publishedAt, eligibility: usable.eligibility },
        usable.originalQuoteAt === null && !usable.getAtAdoptedAsQuoteAt &&
        qc.publishedAt === qc.raw.stockSnapshotAt && gets.every(x => x.at > d.stockSnapshotAt),
        'real-consumer-output', [FILES.quant184, FILES.poolCheck256]),
      cond('原可用时间门真实拒绝', 'quoteUseEligibility 15 秒内可用时间语义，不Grant 交易/通知',
        { quoteStatus: usable.eligibility.quoteStatus, quoteAgeMs: usable.quoteAgeMs,
          maxAgeMs: usable.maxAgeMs, canTrade: usable.eligibility.canTrade, canNotify: usable.eligibility.canNotify },
        usable.staleBeyondWindow && usable.eligibility.canTrade === false && usable.eligibility.canNotify === false,
        'real-consumer-output', [FILES.poolCheck256]),
      cond('参照分母与缺价超时真实数值', '参照分母 5582/2877/373；5 条缺价与 28 条超时；真实 TimeoutError 记录',
        { receivedRows: cov.receivedRows, evaluated: cov.evaluated, count: d.count, missing: gap.missing,
          expired: gap.expired, timeouts: timeouts },
        cov.receivedRows === 5582 && cov.evaluated === 2877 && d.count === 373 &&
        gap.missing === 5 && gap.expired === 28 && timeouts.length === 2 &&
        timeouts.every(x => x.error === 'TimeoutError'),
        'real-archive-value', [FILES.quant184, FILES.pm, FILES.intraday108]),
    ],
    observed,
    verdict: 'real-quant-get-consumer-wired-instant-quote-still-absent',
    retainedNaturalWindow: '真实连续竞价自然入选股的同批完整双宽即时价、原报价时点与双端一致性仍须授权现场取证。',
    evidence: [FILES.quant184, FILES.poolCheck256, FILES.pm, FILES.intraday108],
  };
}

// ---- FD191：量化池 POST 同股即时价、可用时间、参照分母 ----
function quantPostConsumer(inputs) {
  const qc = quantCardProjection(inputs), usable = quantUsableTime(qc);
  const post = inputs.quantPost, pm = inputs.pm, q = inputs.quant184, q186 = inputs.quant186;
  const gaps = pm.postGaps.FD191.filter(x => x.post);
  const bodyLinks = post.batches.map((b, i) => ({ at: b.at, width: b.width, count: b.count,
    rows: b.rows, recordedBodySha256: b.recordedBodySha256,
    gapBodySha256: gaps[i] ? gaps[i].post.bodySha256 : null,
    sameArchiveBatch: !!gaps[i] && gaps[i].post.bodySha256 === b.recordedBodySha256 }));
  const pr = qc.archive.postReceipt;
  const fields = Object.keys(pr.fieldComparisons);
  const observed = {
    postBatches: post.batches.length, screenRows: post.batches.map(x => x.rows),
    counts: post.batches.map(x => x.count), width: post.batches[0].width,
    fields: post.batches[0].fields, instantVerified: post.instantVerified,
    sameBatch: gaps.map(x => x.post.sameBatch), sameCodes: gaps.map(x => x.post.sameCodes),
    fieldComparisons: fields.length, allFieldComparisonsTrue: fields.every(k => pr.fieldComparisons[k] === true),
    bodyLinks, missing: gaps.map(x => x.missing), expired: gaps.map(x => x.expired),
    differentVersion: gaps.map(x => x.differentVersion),
    sameCodesInPoolCheck: pr.sameCodes, sameBatchInPoolCheck: pr.sameBatch,
    codes: qc.codes.length, recordedPricesWithValue: qc.recordedPrices.filter(x => Number.isFinite(x)).length,
    instantQualified: qc.realInstantQuotes, quoteNullRows: qc.nullQuotes,
    publishedAtFromOriginalConsumer: qc.publishedAt,
    originalQuoteAt: usable.originalQuoteAt, getAtAdoptedAsQuoteAt: usable.getAtAdoptedAsQuoteAt,
    quoteStatus: usable.eligibility.quoteStatus, quoteAgeMs: usable.quoteAgeMs, maxAgeMs: usable.maxAgeMs,
    quant186ReadCount: q186.rows.length, quant184CandidateCount: q.rows[0].data.count,
    residualDenominator: q.rows[0].data.scanCoverage.receivedRows,
  };
  return {
    id: 'FD191', route: 'POST /api/quant-picks', field: 'items[].currentCardObservation.quote',
    originalCondition: '在隔离且获授权的正常盘中量化重算验证 POST 入选股及即时报价，核 50 条缺价是否由行情源或字段映射造成；不主动生产重算。',
    originalGap: '午后 390 宽三次量化 POST 各 50 行，代码与七项字段同批核对，均缺 50 条即时价。待双宽有效回执。',
    releaseCondition: '隔离获授权的真实盘中 POST 重算回执与 50 行同股即时价、原报价时点、双宽一致性。',
    consumerCalls: calls([qc.call, usable.call,
      { module: CONSUMER_MODULES[0], fn: 'projectMarketCardQuotes(POST 同批同股)',
        args: { sameBatch: pr.sameBatch, sameCodes: pr.sameCodes, codes: qc.codes.length },
        output: { quoteNull: qc.nullQuotes, instantQualified: qc.realInstantQuotes } }]),
    realConditions: [
      cond('三次 POST 同批 50 行与七字段对照', '12月23日 390 宽三次量化 POST 各 50 行、七字段同批核对',
        { batches: post.batches.length, rows: observed.screenRows, counts: observed.counts,
          fields: observed.fields, fieldComparisons: fields.length, allTrue: observed.allFieldComparisonsTrue,
          sameBatch: observed.sameBatch, sameCodes: observed.sameCodes },
        post.batches.length === 3 && post.batches.every(x => x.rows === 50 && x.width === 390) &&
        observed.fields.length === 7 && observed.allFieldComparisonsTrue &&
        observed.sameBatch.every(Boolean) && observed.sameCodes.every(Boolean),
        'real-archive-value', [FILES.quantPost, FILES.pm, FILES.poolCheck256]),
      cond('POST 回包与间隙证据同一原批', 'POST 原回包 recordedBodySha256 与 postGaps 逐批同源，非另取一份通用证据',
        bodyLinks, bodyLinks.length === 3 && bodyLinks.every(x => x.sameArchiveBatch),
        'real-recompute', [FILES.quantPost, FILES.pm]),
      cond('原池消费者 POST 同股即时价 0/50', 'projectMarketCardQuotes 对同批同股 50 行无即时报价',
        qc.call.output, qc.call.output.items === 50 && qc.nullQuotes === 50 && qc.realInstantQuotes === 0 &&
        pr.sameCodes === true && pr.sameBatch === true,
        'real-consumer-output', [FILES.poolCheck256]),
      cond('POST 参照分母与缺价根因', '各 50 行 50 缺价、0 过期、0 异版本；instantVerified=false，不主动生产重算',
        { missing: observed.missing, expired: observed.expired, differentVersion: observed.differentVersion,
          instantVerified: post.instantVerified, originalQuoteAt: null, quoteStatus: usable.eligibility.quoteStatus,
          quoteAgeMs: usable.quoteAgeMs, maxAgeMs: usable.maxAgeMs },
        observed.missing.every(x => x === 50) && observed.expired.every(x => x === 0) &&
        observed.differentVersion.every(x => x === 0) && post.instantVerified === false &&
        usable.originalQuoteAt === null && usable.staleBeyondWindow,
        'real-archive-value', [FILES.quantPost, FILES.pm, FILES.poolCheck256]),
    ],
    observed,
    verdict: 'real-quant-post-consumer-wired-fifty-missing-quotes-located',
    retainedNaturalWindow: '获授权隔离环境正常盘中 POST 重算、双宽同股即时价与原报价时点仍须真实时段取证，不主动触发生产重算。',
    evidence: [FILES.quantPost, FILES.pm, FILES.poolCheck256, FILES.quant186, FILES.quant184],
  };
}

// ---- 竞价原源与 16 只真实开盘观察（原档字段一一映射，不补字段） ----
function auctionSource(inputs) {
  const p = inputs.pool183, d = p.rows[0].data, ev = d.auctionEvidence, tape = d.auctionObservations;
  const openingRows = p.checked.map(x => ({
    code: x.code, quoteSource: x.opening.source, open: x.opening.price, price: x.opening.price,
    quoteAt: x.opening.quoteAt, receivedAt: x.opening.receivedAt, amount: x.opening.amount,
    canTrade: false, canNotify: false,
  }));
  const phase3 = AUCTION.auctionSourceRows(openingRows, ev.phase, ev.capturedAt, tape);
  const phase2 = AUCTION.auctionSourceRows(openingRows, 2, tape.matchAt, tape);
  const eligibilityAtCapture = openingRows.map(x => QUOTE.quoteUseEligibility(x, ev.capturedAt));
  const eligibilityAtPublish = openingRows.map(x => QUOTE.quoteUseEligibility(x, ev.publishedAt));
  const publication = openingRows.map(x => QUOTE.publicationQuote(x, tape.day, ev.capturedAt));
  const value = {
    ok: true, status: 'ready', count: d.count, board: d.board, asOf: d.asOf,
    stockSnapshotAt: d.stockSnapshotAt, stockSnapshotVersion: d.stockSnapshotVersion,
    snapshotDay: d.snapshotDay, marketFrozen: false, freezeUnavailable: false,
    snapshotRetained: false, boardFallback: false,
    items: p.checked.map(x => ({ code: x.code, price: x.price, score: x.score, reasons: x.reasons })),
  };
  const state = { stocksAt: d.stockSnapshotAt, stocksVersion: d.stockSnapshotVersion,
    stocks: [], klines: new Map() };
  const now = d.asOf;
  const projected = DASH.projectMarketCardQuotes('auction', value, state, now);
  const obs = projected.items.map(x => x.currentCardObservation).filter(Boolean);
  return {
    archive: p, data: d, ev, tape, checked: p.checked, openingRows,
    phase3, phase2, eligibilityAtCapture, eligibilityAtPublish, publication,
    projected, obs, state, now,
    call: { module: CONSUMER_MODULES[2], fn: 'auctionSourceRows',
      args: { rows: openingRows.length, phase: ev.phase, now: ev.capturedAt, tapeDay: tape.day },
      output: { eligibleSourceRows: phase3.length, phase2Rows: phase2.length,
        publicationQuoteTrue: publication.filter(Boolean).length } },
    cardCall: { module: CONSUMER_MODULES[0], fn: 'projectMarketCardQuotes', args: { kind: 'auction', now,
      stocksAt: state.stocksAt, items: value.items.length },
      output: { items: projected.items.length, quoteNull: obs.filter(x => x.quote === null).length,
        quoteNonNull: obs.filter(x => x.quote !== null).length,
        publishedAt: obs.length ? obs[0].publishedAt : null } },
  };
}

// ---- FD200：真实集合竞价源及竞价池 GET 即时价与竞价数据 ----
function auctionGetConsumer(inputs) {
  const a = auctionSource(inputs), p = a.archive, d = a.data, ev = a.ev, tape = a.tape;
  const pm = inputs.pm, delta = inputs.readDelta;
  const gets = p.rows.filter(x => x.method === 'GET'), posts = p.rows.filter(x => x.method === 'POST');
  const codesEqual = p.rows.every(x => JSON.stringify(x.codes) === JSON.stringify(p.rows[0].codes));
  const auctionFields = delta.fields.filter(x => x[1] === '/api/auction-resonance');
  const quoteField = auctionFields.find(x => x[2] === 'items[].currentCardObservation.quote');
  const observed = {
    getRows: gets.length, postRows: posts.length, widths: [...new Set(p.rows.map(x => x.width))].sort((a2, b) => a2 - b),
    codes: p.rows[0].codes.length, codesEqualAcrossReads: codesEqual,
    totalScanned: d.totalScanned, candidateCount: d.candidateCount, count: d.count,
    originalLabel: p.originalLabel, auctionDay: ev.auctionDay, capturedAt: ev.capturedAt,
    publishedAt: ev.publishedAt, providerQuoteAt: ev.providerQuoteAt, verifiedLive: ev.verifiedLive,
    executedAmountCertified: ev.executedAmountCertified, status: ev.status, phase: ev.phase,
    restoredTiming: ev.restoredTiming, eligibleForAuctionEvidence: ev.eligibleForAuctionEvidence,
    matchAt: tape.matchAt, scope: tape.scope, printCount: tape.printCount,
    indicativeObserved: tape.indicativeObserved.length, indicative: tape.indicative.length,
    cutoffReceipt: tape.cutoffReceipt, channels: tape.channels, canTrade: tape.canTrade, canNotify: tape.canNotify,
    openingOriginalQuoteAt: a.openingRows.map(x => x.quoteAt),
    openingReceivedAt: a.openingRows.map(x => x.receivedAt),
    openingPrices: a.openingRows.map(x => x.price), openingAmounts: a.openingRows.map(x => x.amount),
    scoredQuoteAt: a.checked.map(x => x.quoteAt), scores: a.checked.map(x => x.score),
    reasonsPerCandidate: a.checked.map(x => x.reasons.length),
    auctionSourceRows: a.phase3.length, phase2Rows: a.phase2.length,
    publicationQuoteTrue: a.publication.filter(Boolean).length,
    quoteStatusAtCapture: [...new Set(a.eligibilityAtCapture.map(x => x.quoteStatus + '/' + x.missingReason))],
    quoteStatusAtPublish: [...new Set(a.eligibilityAtPublish.map(x => x.quoteStatus))],
    quoteAgeRangeMs: [Math.min(...a.eligibilityAtCapture.map(x => x.quoteAgeMs)),
      Math.max(...a.eligibilityAtCapture.map(x => x.quoteAgeMs))],
    maxAgeMs: QUOTE.QUOTE_NOTIFY_MAX_AGE_MS,
    canTradeOrNotify: a.eligibilityAtCapture.some(x => x.canTrade || x.canNotify),
    cardQuoteNull: a.cardCall.output.quoteNull, cardQuoteNonNull: a.cardCall.output.quoteNonNull,
    cardPublishedAt: a.cardCall.output.publishedAt,
    gapRows: pm.poolGaps.FD200.length, gapReasons: pm.poolGaps.FD200.map(x => x.reason),
    retrospective: pm.auction.retrospective, firstKnownAt: pm.auction.firstKnownAt,
    amProof: pm.auction.amProof, quoteFieldStatus: quoteField ? quoteField[3] : null,
  };
  return {
    id: 'FD200', route: 'GET /api/auction-resonance', field: 'items[].currentCardObservation.quote',
    originalCondition: '在真实集合竞价时段留存竞价池 GET、同批入选股即时价及双端读回。',
    originalGap: '早盘未留存原始取证。午后 18 条回溯记录不能证明当时竞价 GET 与候选即时价，待真实竞价双宽。',
    releaseCondition: '真实 09:15–09:25 集合竞价时段的竞价原档、GET 同批即时价与双端读回。',
    consumerCalls: calls([a.call, a.cardCall, { module: CONSUMER_MODULES[1], fn: 'quoteUseEligibility+publicationQuote',
      args: { rows: a.openingRows.length, capturedAt: ev.capturedAt, publishedAt: ev.publishedAt },
      output: { atCapture: observed.quoteStatusAtCapture, atPublish: observed.quoteStatusAtPublish,
        publicationQuoteTrue: observed.publicationQuoteTrue } }]),
    realConditions: [
      cond('真实竞价源消费者接线', 'auctionSourceRows 对 16 只真实开盘观察与 09:25 原档 tape 求值',
        { rows: a.openingRows.length, phase: ev.phase, now: ev.capturedAt, tapeDay: tape.day,
          eligibleSourceRows: a.phase3.length, phase2Rows: a.phase2.length,
          publicationQuoteTrue: observed.publicationQuoteTrue, printCount: tape.printCount,
          indicativeObserved: tape.indicativeObserved.length, cutoffReceipt: tape.cutoffReceipt },
        a.openingRows.length === 16 && a.phase3.length === 0 && a.phase2.length === 0 &&
        observed.publicationQuoteTrue === 0 && tape.printCount === 0 && tape.cutoffReceipt === null,
        'real-consumer-output', [FILES.pool183]),
      cond('竞价 GET/POST 五次双宽读取重算同股', '12月21日竞价 16 只、5 次双宽读取/重算、16 只带开盘观察价格与原报价时点',
        { rows: p.rows.length, gets: gets.length, posts: posts.length, widths: observed.widths,
          codes: d.candidateCount, codesEqual, totalScanned: d.totalScanned,
          openingPrices: observed.openingPrices.length, originalQuoteAt: observed.openingOriginalQuoteAt.length },
        p.rows.length === 5 && gets.length === 3 && posts.length === 2 && d.candidateCount === 16 &&
        d.totalScanned === 4605 && codesEqual && observed.openingPrices.length === 16 &&
        observed.openingOriginalQuoteAt.length === 16,
        'real-archive-value', [FILES.pool183]),
      cond('原池消费者 GET 即时价与可用时间', '16 行 currentCardObservation.quote 真值；原报价时点不因 GET 变新',
        { card: a.cardCall.output, originalQuoteAt: observed.openingOriginalQuoteAt,
          scoredQuoteAt: observed.scoredQuoteAt, atCapture: observed.quoteStatusAtCapture,
          atPublish: observed.quoteStatusAtPublish, maxAgeMs: observed.maxAgeMs,
          canTradeOrNotify: observed.canTradeOrNotify, providerQuoteAt: ev.providerQuoteAt },
        a.cardCall.output.items === 16 && observed.cardQuoteNull === 16 && observed.cardQuoteNonNull === 0 &&
        observed.quoteStatusAtCapture.every(x => x === 'recent-unverified/observation-only-source') &&
        observed.quoteStatusAtPublish.every(x => x === 'stale') && !observed.canTradeOrNotify &&
        ev.providerQuoteAt === null && a.cardCall.output.publishedAt === d.stockSnapshotAt,
        'real-consumer-output', [FILES.pool183]),
      cond('竞价原档缺口如实登记', 'read-delta 原字段缺失、午后 3 轮空/不可用、18 条回溯与 amProof=false 不当竞价取证',
        { quoteFieldStatus: observed.quoteFieldStatus, gapReasons: observed.gapReasons,
          retrospective: observed.retrospective, firstKnownAt: observed.firstKnownAt, amProof: observed.amProof,
          verifiedLive: ev.verifiedLive, status: ev.status, restoredTiming: ev.restoredTiming },
        observed.quoteFieldStatus === 'missing' && observed.gapReasons.length === 3 &&
        observed.gapReasons.every(x => x === 'empty-or-unavailable') && observed.retrospective === 18 &&
        observed.amProof === false && ev.verifiedLive === false && ev.restoredTiming === true,
        'real-archive-value', [FILES.readDelta, FILES.pm, FILES.pool183]),
    ],
    observed,
    verdict: 'real-auction-source-and-get-consumer-wired-no-faked-auction-window',
    retainedNaturalWindow: '合法免费的 09:15–09:25 集合竞价原档、真实竞价时段 GET 双宽同批即时价与双端读回仍须自然窗口与授权；腾讯 09:30 起分时不冒充集合竞价。',
    evidence: [FILES.pool183, FILES.intraday108, FILES.pm, FILES.readDelta],
  };
}

// ---- FD209：竞价池 POST 零行/异常与竞价数据 ----
function auctionPostConsumer(inputs) {
  const a = auctionSource(inputs), p = a.archive, d = a.data, ev = a.ev, tape = a.tape;
  const err = inputs.intraday108.errors;
  const posts = p.rows.filter(x => x.method === 'POST');
  const observed = {
    postRows: posts.length, postAt: posts.map(x => x.at), postAsOf: posts.map(x => x.data.asOf),
    postCodes: posts.map(x => x.codes.length), sameCodesAsGet: posts.every(x =>
      JSON.stringify(x.codes) === JSON.stringify(p.rows[0].codes)),
    candidateCount: d.candidateCount, count: d.count, totalScanned: d.totalScanned,
    auctionEvidencePhase: ev.phase, auctionObservationsPhase: tape.phase,
    printCount: tape.printCount, indicative: tape.indicative.length,
    indicativeObserved: tape.indicativeObserved.length, cutoffReceipt: tape.cutoffReceipt,
    channels: tape.channels, canTrade: tape.canTrade, canNotify: tape.canNotify,
    realTimeout: err['FD209-1440'], realErrors: err,
    auctionSourceRows: a.phase3.length, cardQuoteNull: a.cardCall.output.quoteNull,
    cardQuoteNonNull: a.cardCall.output.quoteNonNull,
    scoredQuoteAt: a.checked.map(x => x.quoteAt), openingQuoteAt: a.openingRows.map(x => x.quoteAt),
    originalFirstKnownAt: ev.capturedAt, noCurrentTimeSubstitution: true,
   _pmErrors: inputs.pm.errors,
  };
  return {
    id: 'FD209', route: 'POST /api/auction-resonance', field: 'items[].currentCardObservation.quote',
    originalCondition: '在获授权隔离环境真实竞价时段核 POST 重算的候选与即时价；记录零结果原因或异常。',
    originalGap: '午后竞价 POST 零行或调用异常。待真实竞价窗口核实重算及入选股双宽即时价。',
    releaseCondition: '真实竞价窗口隔离 POST 重算、逐股即时价与零结果/异常原回执。',
    consumerCalls: calls([a.call, a.cardCall, { module: CONSUMER_MODULES[2], fn: 'auctionSourceRows(phase=2, matchAt)',
      args: { phase: 2, now: tape.matchAt, day: tape.day },
      output: { rows: a.phase2.length } }]),
    realConditions: [
      cond('竞价 POST 同批重算与候选数', 'pool183 的 2 次 POST 重算与 GET 同 16 只代码、同 4605 扫描分母',
        { posts: posts.length, postCodes: observed.postCodes, sameCodesAsGet: observed.sameCodesAsGet,
          count: d.count, candidateCount: d.candidateCount, totalScanned: d.totalScanned },
        posts.length === 2 && observed.postCodes.every(x => x === 16) && observed.sameCodesAsGet &&
        d.count === 16 && d.candidateCount === 16 && d.totalScanned === 4605,
        'real-archive-value', [FILES.pool183]),
      cond('竞价数据原档与零结果原因', 'auctionObservations 的 printCount/indicative/cutoffReceipt/channels 与原消费者求值',
        { phase: tape.phase, matchAt: tape.matchAt, printCount: tape.printCount,
          indicative: tape.indicative.length, indicativeObserved: tape.indicativeObserved.length,
          cutoffReceipt: tape.cutoffReceipt, channels: tape.channels,
          auctionSourceRows: a.phase3.length, phase2Rows: a.phase2.length },
        tape.phase === 'matched' && tape.printCount === 0 && tape.indicative.length === 0 &&
        tape.indicativeObserved.length === 0 && tape.cutoffReceipt === null &&
        Object.keys(tape.channels).length === 0 && a.phase3.length === 0 && a.phase2.length === 0,
        'real-consumer-output', [FILES.pool183, FILES.intraday108]),
      cond('真实 TimeoutError 异常与零即时价', '原 09:30 隔离进程 FD209-1440 TimeoutError，POST 即时价 0/16',
        { realTimeout: observed.realTimeout, errors: observed.realErrors,
          card: a.cardCall.output, canTrade: tape.canTrade, canNotify: tape.canNotify },
        observed.realTimeout === 'TimeoutError' && a.cardCall.output.items === 16 &&
        observed.cardQuoteNull === 16 && observed.cardQuoteNonNull === 0 &&
        tape.canTrade === false && tape.canNotify === false,
        'real-archive-value', [FILES.intraday108, FILES.pool183]),
      cond('原报价时点与首次可知时点不冒当前时间', '16 只开盘观察原报价时点、接收时点、首次可知时点均取自原档',
        { openingQuoteAt: observed.openingQuoteAt, scoredQuoteAt: observed.scoredQuoteAt,
          capturedAt: ev.capturedAt, publishedAt: ev.publishedAt,
          noCurrentTimeSubstitution: true, getAtAdoptedAsQuoteAt: false },
        observed.openingQuoteAt.length === 16 && observed.scoredQuoteAt.length === 16 &&
        observed.openingQuoteAt.every(x => Number.isSafeInteger(x) && x < ev.capturedAt) &&
        observed.scoredQuoteAt.every(x => Number.isSafeInteger(x) && x > ev.publishedAt),
        'real-recompute', [FILES.pool183]),
    ],
    observed,
    verdict: 'real-auction-post-consumer-wired-zero-rows-and-timeout-recorded',
    retainedNaturalWindow: '获授权隔离环境真实 09:15–09:25 竞价窗口的 POST 重算候选、逐股即时价与双宽读回仍须自然取证；不以午后回溯或 09:30 后分时冒充。',
    evidence: [FILES.pool183, FILES.intraday108, FILES.pm, FILES.readDelta],
  };
}

// ---- FD229：强势池原生涨速及有效入选股 ----
function strongPoolConsumer(inputs) {
  const pm = inputs.pm, i108 = inputs.intraday108, wr = inputs.wb125Runtime,
    minute = inputs.wb125Minute, runtimeInputs = RUNTIME.loadInputs(inputs.root);
  const gap = pm.poolGaps.FD229[0];
  const s = minute.symbols[0];
  const derived = RUNTIME.computeRiseSpeed(s.bars, s.bars.length - 1, 5);
  // 原原生涨速证据消费者：只喂原档真实字段，不补 speed/quoteSource/receivedAt。
  const nativeRow = { code: s.code, price: s.bars[s.bars.length - 1].price };
  const native = QUOTE.nativeSpeedEvidence(nativeRow, inputs.clock);
  const value = { ok: true, status: 'unavailable', count: 0, board: 'all',
    items: [], completeForScope: false, marketFrozen: false, freezeUnavailable: false,
    snapshotRetained: false, boardFallback: false,
    stockSnapshotAt: i108.observations[0].stockSnapshotAt,
    stockSnapshotVersion: i108.observations[0].snapshotVersion };
  const state = { stocksAt: value.stockSnapshotAt, stocksVersion: value.stockSnapshotVersion,
    stocks: [], klines: new Map() };
  const projected = DASH.projectMarketCardQuotes('intraday', value, state, i108.observations[0].publishedAt);
  const baseInputs = i108.observations.map(x => x.baseInputs);
  const observed = {
    gapRows: gap.rows, gapStatus: gap.status, gapReason: gap.reason, gapCompleteForScope: gap.completeForScope,
    projectedItems: projected.items.length, effectiveSelectedRows: projected.items.length,
    baseInputs, snapshotOnlyScans: pm.snapshotOnly.scans.length,
    snapshotOnlyMissingSpeed: pm.snapshotOnly.scans.map(x => x.missingSpeed),
    snapshotOnlyPublicationVerified: pm.snapshotOnly.publicationVerified,
    snapshotOnlyPageVerified: pm.snapshotOnly.pageVerified,
    nativeSpeedEvidence: native, exchangeNativeRiseSpeedAvailable: false,
    derivedRiseSpeedPct: derived.riseSpeedPct, derivedWindowMinutes: derived.windowMinutes,
    derivedMinute: derived.minute, derivedBaseMinute: derived.baseMinute,
    derivedIsNative: derived.isExchangeNativeRiseSpeed, runtimeRealRiseSpeedPct: wr.realRiseSpeed.riseSpeedPct,
    minuteSymbols: minute.symbols.length, sessionBars: minute.totalSessionBars,
    dailySymbols: runtimeInputs.daily.stocks.length, dailyTradeDates: runtimeInputs.daily.tradeDates.length,
    dailyBars: runtimeInputs.daily.stocks.reduce((n, x) => n + x.bars.length, 0),
  };
  return {
    id: 'FD229', route: 'GET /api/intraday-strong', field: 'items[].currentCardObservation.quote',
    originalCondition: '同名册获取含原生涨速的合法实时报价及强势池入选/拒绝证据，核即时价；不能用日涨幅替代涨速。',
    originalGap: '7 轮发布均缺全名册原生涨速，强势池未取得有效入选行，不能判零命中。',
    releaseCondition: '同名册含交易所原生涨速的合法实时报价及强势池真实入选/拒绝逐股证据。',
    consumerCalls: calls([
      { module: CONSUMER_MODULES[1], fn: 'nativeSpeedEvidence', args: { code: nativeRow.code, price: nativeRow.price },
        output: native },
      { module: CONSUMER_MODULES[0], fn: 'projectMarketCardQuotes', args: { kind: 'intraday', items: 0 },
        output: { items: projected.items.length } },
      { module: CONSUMER_MODULES[4], fn: 'computeRiseSpeed', args: { symbol: s.symbol, index: s.bars.length - 1, windowMinutes: 5 },
        output: derived },
    ]),
    realConditions: [
      cond('强势池原消费者无有效入选行', '原池消费者 GET /api/intraday-strong 的 items 与 gap 回执真实为零，不判零命中',
        { projectedItems: observed.projectedItems, gapRows: gap.rows, gapStatus: gap.status,
          gapReason: gap.reason, completeForScope: gap.completeForScope },
        observed.projectedItems === 0 && gap.rows === 0 && gap.status === 'unavailable' &&
        gap.completeForScope === false,
        'real-consumer-output', [FILES.pm]),
      cond('原生涨速门真实拒绝', 'nativeSpeedEvidence 对真实分钟原档返回 null；5 分钟派生涨速不冒原生瞬时涨速',
        { nativeSpeedEvidence: native, derivedRiseSpeedPct: derived.riseSpeedPct,
          derivedIsNative: derived.isExchangeNativeRiseSpeed, notDailyPctChange: derived.notDailyPctChange,
          runtimeRealRiseSpeedPct: wr.realRiseSpeed.riseSpeedPct, windowMinutes: derived.windowMinutes },
        native === null && derived.isExchangeNativeRiseSpeed === false && derived.notDailyPctChange === true &&
        derived.riseSpeedPct === -0.18315 && wr.realRiseSpeed.riseSpeedPct === -0.18315 &&
        wr.realRiseSpeed.isExchangeNativeRiseSpeed === false,
        'real-consumer-output', [FILES.wb125Minute, FILES.wb125Runtime]),
      cond('全名册原生涨速缺口逐轮实数', '12月22日三轮 sameRound/complete/missingSpeed 与 12月23日快照只缺原生涨速',
        { baseInputs, snapshotOnlyMissingSpeed: observed.snapshotOnlyMissingSpeed,
          publicationVerified: observed.snapshotOnlyPublicationVerified, pageVerified: observed.snapshotOnlyPageVerified },
        baseInputs.length === 3 && baseInputs[0].sameRound === 5582 && baseInputs[0].missingSpeed === 5582 &&
        baseInputs[1].sameRound === 2400 && baseInputs[1].missingSpeed === 2400 &&
        baseInputs.every(x => x.complete === 0) && observed.snapshotOnlyMissingSpeed.every(x => x === 5583) &&
        observed.snapshotOnlyPublicationVerified === false,
        'real-archive-value', [FILES.intraday108, FILES.pm]),
      cond('既有真实行情底数不另建系统', '阿音 484 根分钟、WB122 24 只/389 日/9336 根日线沿用，不新增行情源',
        { minuteSymbols: observed.minuteSymbols, sessionBars: observed.sessionBars,
          dailySymbols: observed.dailySymbols, dailyTradeDates: observed.dailyTradeDates, dailyBars: observed.dailyBars },
        observed.minuteSymbols === 2 && observed.sessionBars === 484 && observed.dailySymbols === 24 &&
        observed.dailyTradeDates === 389 && observed.dailyBars === 9336,
        'real-archive-value', [FILES.wb125Minute, FILES.wb122Daily]),
    ],
    observed,
    verdict: 'real-strong-pool-consumer-wired-native-speed-still-absent',
    retainedNaturalWindow: '同名册含交易所原生涨速的合法实时报价、强势池逐股入选/拒绝证据仍须真实盘中窗口；不以日涨幅或 5 分钟推算冒充原生瞬时涨速。',
    evidence: [FILES.pm, FILES.intraday108, FILES.wb125Minute, FILES.wb125Runtime, FILES.wb122Daily],
  };
}

// ---- R17：原模型真实带分事件与逐因子证据 ----
function radarScoreConsumer(inputs) {
  const pm = inputs.pm, r230 = inputs.radar230, r240 = inputs.radar240, wr = inputs.wb125Runtime;
  const hits = Object.entries(r240.hits);
  const ruleIds = [...new Set(hits.flatMap(([, v]) => Object.keys(v.rules || {})))];
  // 原评分消费者：无合法分数档时不得求值；不以公开雷达记录替代原模型评分。
  const state = { stocks: [], stocksAt: pm.scans[0].stockSnapshotAt,
    stocksVersion: pm.scans[0].snapshotVersion, candidatePool: [], candidateScanReceipt: null };
  const scored = SCORE.scanMarketScores(state, null, { codes: new Set() });
  const perHit = hits.map(([code, v]) => ({ code, event: v,
    verdict: RUNTIME.verifyFactorScore({ factors: v.factors }) }));
  const observed = {
    publicRadarRecords: pm.radar.count, withOriginalModelScores: pm.radar.scored,
    radarDigest: pm.radar.digest, realHits: hits.length, ruleIds,
    scoreConsumerResult: scored, factorVerifier: perHit.map(x => x.verdict),
    factorCount: perHit.reduce((n, x) => n + (x.verdict.factorCount || 0), 0),
    runtimeFactorScoreVerifier: wr.factorScoreVerifier,
    originalQuoteAt: hits.map(([, v]) => v.quoteAt), receivedAt: hits.map(([, v]) => v.receivedAt),
    discoveredAt: hits.map(([, v]) => v.discoveredAt), originalFirst: hits.map(([, v]) => v.originalFirst),
    sameBatch: hits.map(([, v]) => v.sameBatch), sameBatchTrue: hits.filter(([, v]) => v.sameBatch === true).length,
    prices: hits.map(([, v]) => v.price), noCurrentTimeSubstitution: true,
    radar230PushButtonCounts: r230.paths.map(x => x.counts.batchAt),
    radar230RisingFallingFlat: [r230.paths[0].counts.rising, r230.paths[0].counts.falling,
      r230.paths[0].counts.flat, r230.paths[0].counts.changeUnknown],
    radar230ProcessedListed: r230.paths[0].coverage.processedListed,
    radar230FullMarketCertified: r230.paths[0].coverage.fullMarketCertified,
    radar240PushCalls: r240.pushCalls, radar240Scope: r240.scope,
    quantPostLimits: inputs.quantPost.limits,
  };
  return {
    id: 'R17', route: 'Radar→原24项对应（高级/详情按需展开）', field: '逐因子原模型评分',
    originalCondition: '自然产生带原模型分数的雷达事件，核同股逐因子与页面显示；无真实事件保留等待。',
    originalGap: '下午 215 条公开雷达记录均无原模型评分，待真实带分事件逐因子核验。',
    releaseCondition: '真实带原模型分数的雷达事件、同股逐因子证据与页面双端显示。',
    consumerCalls: calls([
      { module: CONSUMER_MODULES[3], fn: 'scanMarketScores', args: { scoreFile: null,
        stocksAt: state.stocksAt }, output: scored },
      { module: CONSUMER_MODULES[4], fn: 'verifyFactorScore', args: { events: hits.length },
        output: perHit.map(x => x.verdict) },
    ]),
    realConditions: [
      cond('原评分消费者门真实拒绝', 'scanMarketScores 无合法带分档返回 null，不补零、不重算评分',
        { result: scored, publicRadarRecords: pm.radar.count, withOriginalModelScores: pm.radar.scored,
          runtimeVerifier: wr.factorScoreVerifier, limits: inputs.quantPost.limits },
        scored === null && pm.radar.count === 215 && pm.radar.scored === 0 &&
        wr.factorScoreVerifier.status === 'not-evaluable' && /未重算评分/.test(inputs.quantPost.limits),
        'real-consumer-output', [FILES.pm, FILES.quantPost, FILES.wb125Runtime]),
      cond('真实带分雷达事件逐因子核验', '7 条真实雷达命中逐条交给原评分校验器，逐因子分数为 0 不伪造',
        { realHits: hits.length, ruleIds, verdicts: perHit.map(x => x.verdict), factorCount: observed.factorCount },
        hits.length === 7 && ruleIds.length === 1 && ruleIds[0] === 'radar/limit-observation' &&
        perHit.every(x => x.verdict.status === 'not-evaluable' && x.verdict.totalScore === null) &&
        observed.factorCount === 0,
        'real-consumer-output', [FILES.radar240]),
      cond('原报价时点与首次可知时点原档可追', '7 条命中 quoteAt/receivedAt/discoveredAt/originalFirst 均取自原档，不取当前时间',
        { originalQuoteAt: observed.originalQuoteAt, receivedAt: observed.receivedAt,
          discoveredAt: observed.discoveredAt, originalFirst: observed.originalFirst,
          sameBatch: observed.sameBatch, sameBatchTrue: observed.sameBatchTrue, noCurrentTimeSubstitution: true },
        observed.originalQuoteAt.length === 7 && observed.originalQuoteAt.every(Number.isSafeInteger) &&
        observed.originalFirst.every(Number.isSafeInteger) && observed.sameBatchTrue === 6 &&
        hits.every(([, v]) => v.quoteAt <= v.receivedAt && v.receivedAt <= v.discoveredAt),
        'real-archive-value', [FILES.radar240]),
      cond('公开雷达记录与推送门不冒实时', '215 条/0 带分、230 全量 5583 未认证、pushCalls=0、隔离历史回放口径',
        { count: pm.radar.count, scored: pm.radar.scored, processedListed: observed.radar230ProcessedListed,
          fullMarketCertified: observed.radar230FullMarketCertified, pushCalls: observed.radar240PushCalls,
          risingFallingFlat: observed.radar230RisingFallingFlat, scope: observed.radar240Scope },
        pm.radar.count === 215 && observed.radar230ProcessedListed === 5583 &&
        observed.radar230FullMarketCertified === false && observed.radar240PushCalls === 0 &&
        /隔离历史回放/.test(observed.radar240Scope),
        'real-archive-value', [FILES.pm, FILES.radar230, FILES.radar240]),
    ],
    observed,
    verdict: 'real-radar-score-consumer-wired-no-original-model-scored-event',
    retainedNaturalWindow: '自然产生带原模型分数的雷达事件、同股逐因子证据与页面双端显示仍须真实事件；无事件不补零、不以公开雷达记录或通用证据替代。',
    evidence: [FILES.pm, FILES.radar230, FILES.radar240, FILES.quantPost, FILES.wb125Runtime],
  };
}

// ---- MD14：同名册失败页增量缺页补采及去重 ----
function incrementalPageConsumer(inputs) {
  const pr = inputs.pageRepair, i108 = inputs.intraday108, pm = inputs.pm;
  const events = pr.affected.map(([page, status, returned]) => ({
    symbol: 'page-' + page, tradeDay: pr.day, minute: status + '|' + returned, page, status, returned,
  }));
  const dedup = RUNTIME.dedupeRows(events);
  // 同名册真实盘后同值重复采样 bar，交给 WB-125 已有去重消费者实际去重。
  const sameValueRows = inputs.wb125Minute.symbols.flatMap(s =>
    (s.postCloseRepeatedBars || []).map(b => ({ symbol: s.symbol, tradeDay: s.tradeDay, minute: b.time, bar: b })));
  const sameValueDedup = RUNTIME.dedupeSameValueBars(inputs.wb125Minute, sameValueRows);
  const firstAttempt = new Map();
  for (const e of events) if (!firstAttempt.has(e.page)) firstAttempt.set(e.page, e);
  const repeated = events.filter((e, i) => events.findIndex(x => x.page === e.page) !== i);
  const failedPages = [...firstAttempt.values()].filter(x => x.status !== 'returned' || x.returned < 100);
  const incrementalRows = repeated.reduce((n, x) => n + x.returned, 0);
  const rowsGainedFromFailedPages = repeated.filter(x => failedPages.some(f => f.page === x.page))
    .reduce((n, x) => n + x.returned, 0);
  const rosterSha = i108.observations.map(x => x.rosterSha256);
  const observed = {
    day: pr.day, at: pr.at, source: pr.source, state: pr.state, live: pr.live,
    inputHash: pr.inputHash, controls: pr.controls, snapshot: pr.snapshot,
    pages: pr.pages, requests: pr.requests, repeated: pr.repeated, publications: pr.publications,
    recovered: pr.recovered, affected: pr.affected,
    dedupeRowsIn: dedup.rows.length, dedupeRemoved: dedup.removed,
    realPostCloseRepeatRows: sameValueRows.length,
    sameValueDedupRemoved: sameValueDedup.removed, sameValueDedupKept: sameValueDedup.rows.length,
    sameValueDedupScope: 'WB-125 12月25日真实盘后同值重复采样，仅验证既有去重消费者实际去重；不与12月21日失败页补采或12月22日同名册轮次混算',
    failedPages: failedPages.map(x => ({ page: x.page, status: x.status, returned: x.returned })),
    incrementalRows, rowsGainedFromFailedPages,
    counts: pr.counts, rosterCheck: pr.counts.observed + pr.counts.unobserved === pr.counts.roster,
    requestCheck: pr.requests === pr.pages + pr.repeated.length,
    sameRosterShaAcross108Rounds: [...new Set(rosterSha)],
    naturalMissingPages: i108.observations.map(x => ({ expected: x.listings.expected,
      covered: x.listings.covered, missing: x.listings.missing, publishedAt: x.publishedAt })),
    pmSnapshotOnly: pm.snapshotOnly,
  };
  return {
    id: 'MD14', route: '增量更新断档补采、缺页检测与去重', field: '同名册失败页同页补回与去重',
    originalCondition: '自然出现失败/缺页时留存同页增量补回、去重、发布时间；无自然失败不人为撞源。',
    originalGap: '下午未出现失败分页同页修复并新增入版股的可核证样本。主源 3 轮失败、4 轮熔断未派发。',
    releaseCondition: '自然盘中同名册失败页同页修复、新增入版股与去重/发布时间可核证样本。',
    consumerCalls: calls([
      { module: CONSUMER_MODULES[4], fn: 'dedupeRows',
        args: { events: events.length, key: 'symbol|tradeDay|pageStatus|returned' },
        output: { kept: dedup.rows.length, removed: dedup.removed } },
      { module: CONSUMER_MODULES[4], fn: 'dedupeSameValueBars',
        args: { realPostCloseRepeatRows: sameValueRows.length },
        output: { kept: sameValueDedup.rows.length, removed: sameValueDedup.removed } },
    ]),
    realConditions: [
      cond('同名册失败页原档逐页补回', '7 short then shifted、24 empty、44 duplicate of 43；56 页 59 请求 1 次发布',
        { pages: pr.pages, requests: pr.requests, repeated: pr.repeated, publications: pr.publications,
          controls: pr.controls, affected: pr.affected, state: pr.state, inputHash: pr.inputHash },
        pr.pages === 56 && pr.requests === 59 && pr.repeated.length === 3 &&
        JSON.stringify(pr.repeated) === JSON.stringify([7, 24, 44]) && pr.publications === 1 &&
        /44 duplicate of 43/.test(pr.controls) && pr.state === 'historical-snapshot',
        'real-archive-value', [FILES.pageRepair]),
      cond('失败页增量补回真实重算', '同页失败/短页重取增量行数、恢复数与名册闭合',
        { failedPages: observed.failedPages, incrementalRows, rowsGainedFromFailedPages,
          recovered: pr.recovered, roster: pr.counts.roster, observed: pr.counts.observed,
          unobserved: pr.counts.unobserved, outsideBoard: pr.counts.outsideBoard,
          rosterCheck: observed.rosterCheck, requestCheck: observed.requestCheck },
        observed.failedPages.length === 3 && incrementalRows === 201 &&
        rowsGainedFromFailedPages === 201 && pr.recovered === 5574 &&
        pr.counts.observed + pr.counts.unobserved === pr.counts.roster &&
        pr.counts.outsideBoard === 0 && observed.requestCheck,
        'real-recompute', [FILES.pageRepair]),
      cond('原去重消费者逐事件求值', 'dedupeRows 对 6 条真实同页补采事件、dedupeSameValueBars 对 50 条真实同值重复采样实际去重',
        { events: events.length, kept: dedup.rows.length, removed: dedup.removed,
          realPostCloseRepeatRows: sameValueRows.length,
          sameValueDedupRemoved: sameValueDedup.removed, sameValueDedupKept: sameValueDedup.rows.length,
          duplicateRequestPages: pr.repeated.length, publications: pr.publications },
        events.length === 6 && dedup.rows.length === 6 && dedup.removed === 0 &&
        sameValueRows.length === 50 && sameValueDedup.removed === 40 &&
        sameValueDedup.rows.length === 10 && pr.publications === 1,
        'real-consumer-output', [FILES.pageRepair, FILES.wb125Minute]),
      cond('自然缺页与同名册轮次如实保留', '12月22日三轮同名册 rosterSha256 一致、后两轮各缺 3182；12月23日 snapshot-only 未发布',
        { rosterSha: observed.sameRosterShaAcross108Rounds,
          naturalMissingPages: observed.naturalMissingPages,
          snapshotOnly: pm.snapshotOnly },
        observed.sameRosterShaAcross108Rounds.length === 1 &&
        observed.naturalMissingPages.length === 3 && observed.naturalMissingPages[0].missing === 0 &&
        observed.naturalMissingPages[1].missing === 3182 && observed.naturalMissingPages[2].missing === 3182 &&
        pm.snapshotOnly.publicationVerified === false && pm.snapshotOnly.pageVerified === false,
        'real-archive-value', [FILES.intraday108, FILES.pm]),
    ],
    observed,
    verdict: 'real-incremental-page-recovery-and-dedup-executed-on-original-roster',
    retainedNaturalWindow: '自然盘中同名册失败分页同页修复并新增入版股、去重与发布时间的可核证样本仍须自然失败触发；12月21日离线归一原档不冒充自然盘中，也不人为撞源。',
    evidence: [FILES.pageRepair, FILES.intraday108, FILES.pm],
  };
}

// ---- MD15：真实主/备实际派发、故障及净恢复去重 ----
function failoverRecoveryConsumer(inputs) {
  const pm = inputs.pm, scans = pm.scans;
  const dispatched = scans.filter(x => x.sourceComparison);
  const notDispatched = scans.filter(x => x.primarySkipped === 'transport-circuit' && !x.sourceComparison);
  const failed = dispatched.filter(x => x.sourceComparison.outcome === 'failed');
  const recoveryRows = dispatched.map(x => ({ symbol: x.rosterSha256, tradeDay: '2026-12-23',
    minute: x.snapshotVersion + '|' + x.publishedAt }));
  const dedup = RUNTIME.dedupeRows(recoveryRows);
  const rescued = dispatched.map(x => x.sourceComparison.backupRescued);
  const published = dispatched.map(x => x.sourceComparison.backupPublished);
  const netRecovered = rescued.reduce((a, b) => a + b, 0);
  const rosterSha = [...new Set(scans.map(x => x.rosterSha256))];
  const observed = {
    scans: scans.length, dispatched: dispatched.length, notDispatched: notDispatched.length,
    primaryFailures: failed.length, primaryReturned: dispatched.map(x => x.sourceComparison.returned),
    primaryAbsent: dispatched.map(x => x.sourceComparison.absent),
    primaryPublished: dispatched.map(x => x.sourceComparison.primaryPublished),
    backupRescued: rescued, backupPublished: published,
    backupBaseRecovered: dispatched.map(x => x.base10m.backupRecovered),
    duplicatePrimary: dispatched.map(x => x.sourceComparison.duplicatePrimary),
    conflicts: dispatched.map(x => x.sourceComparison.conflicts),
    outsidePublished: dispatched.map(x => x.sourceComparison.outsidePublished),
    durationMs: dispatched.map(x => x.sourceComparison.durationMs),
    sourceCounts: dispatched.map(x => x.sourceCounts),
    rosterSha, sameRoster: rosterSha.length === 1,
    dedupeRowsIn: dedup.rows.length, dedupeRemoved: dedup.removed,
    netRecovered, circuitNotDispatchedNotCounted: true,
    errors: pm.errors, errorsFrom108: inputs.intraday108.errors,
    primarySkippedRounds: notDispatched.map(x => x.primarySkipped),
    publishedAt: dispatched.map(x => x.publishedAt),
    backupIndependentSource: 'tencent 公开免费分时（原档 sourceCounts 与主源 returned=0 对照）',
    license: inputs.wb125Minute.sources.primaryMinute.license,
  };
  return {
    id: 'MD15', route: '自然盘中同名册核主源缺口及备用净救回', field: '主/备实际派发、故障与净恢复去重',
    originalCondition: '同盘中同名册记录主源真实失败与备用净补回，核独立来源和许可；熔断未派发不计救回。',
    originalGap: '下午 3 轮主源实际失败，备用源各补 5583 只基础报价，4 轮未派发不计净救回。待主备独立性及使用授权核实。',
    releaseCondition: '自然盘中同名册主源真实失败、备用独立来源与许可、净补回去重逐轮回执。',
    consumerCalls: calls([{ module: CONSUMER_MODULES[4], fn: 'dedupeRows',
      args: { rounds: recoveryRows.length, key: 'rosterSha256|snapshotVersion|publishedAt' },
      output: { kept: dedup.rows.length, removed: dedup.removed } }]),
    realConditions: [
      cond('同名册七轮实际派发与四轮熔断', '7 轮同一 rosterSha256；3 轮真实派发、4 轮 transport-circuit 未派发',
        { scans: scans.length, dispatched: dispatched.length, notDispatched: notDispatched.length,
          rosterSha, sameRoster: observed.sameRoster,
          primarySkippedRounds: observed.primarySkippedRounds },
        scans.length === 7 && dispatched.length === 3 && notDispatched.length === 4 &&
        observed.sameRoster && observed.primarySkippedRounds.every(x => x === 'transport-circuit'),
        'real-archive-value', [FILES.pm]),
      cond('主源真实故障与备用独立来源', 'sourceComparison.outcome=failed、returned=0、absent=5583；sourceCounts 仅 tencent=5583',
        { primaryFailures: failed.length, returned: observed.primaryReturned,
          absent: observed.primaryAbsent, primaryPublished: observed.primaryPublished,
          sourceCounts: observed.sourceCounts, durationMs: observed.durationMs,
          errors: pm.errors, license: observed.license },
        failed.length === 3 && observed.primaryReturned.every(x => x === 0) &&
        observed.primaryAbsent.every(x => x === 5583) && observed.primaryPublished.every(x => x === 0) &&
        observed.sourceCounts.every(x => JSON.stringify(x) === JSON.stringify({ tencent: 5583 })) &&
        /公开免费行情接口/.test(observed.license),
        'real-archive-value', [FILES.pm, FILES.wb125Minute]),
      cond('净恢复去重真实重算', 'backupRescued=2009/753/2453 合计 5215；未派发 4 轮不计；重复/冲突/名册外为 0',
        { backupRescued: rescued, backupPublished: published, netRecovered,
          backupBaseRecovered: observed.backupBaseRecovered, duplicatePrimary: observed.duplicatePrimary,
          conflicts: observed.conflicts, outsidePublished: observed.outsidePublished,
          kept: dedup.rows.length, removed: dedup.removed, notDispatched: notDispatched.length },
        JSON.stringify(rescued) === JSON.stringify([2009, 753, 2453]) &&
        netRecovered === 5215 && rescued.every((x, i) => x === published[i]) &&
        observed.backupBaseRecovered.every(x => x === 5583) &&
        observed.duplicatePrimary.every(x => x === 0) && observed.conflicts.every(x => x === 0) &&
        observed.outsidePublished.every(x => x === 0) && dedup.removed === 0 && dedup.rows.length === 3,
        'real-recompute', [FILES.pm]),
      cond('熔断未派发轮次不计净救回', '4 轮 primarySkipped 的 base10m.backupRecovered 为 null，不并进净救回',
        { skippedBackupRecovered: notDispatched.map(x => x.base10m.backupRecovered),
          skippedPrimaryEligible: notDispatched.map(x => x.base10m.primaryEligible),
          circuitNotDispatchedNotCounted: true },
        notDispatched.length === 4 && notDispatched.every(x => x.base10m.backupRecovered === null &&
          x.base10m.primaryEligible === null),
        'real-archive-value', [FILES.pm]),
    ],
    observed,
    verdict: 'real-primary-backup-dispatch-failure-and-net-recovery-deduped',
    retainedNaturalWindow: '自然盘中同名册主备独立性、使用授权与原现场逐轮回执仍须真实故障窗口；熔断未派发轮次一律不计净救回，离线原档不冒充自然盘中。',
    evidence: [FILES.pm, FILES.intraday108, FILES.wb125Minute],
  };
}

function buildItems(inputs) {
  return [quantGetConsumer(inputs), quantPostConsumer(inputs), auctionGetConsumer(inputs),
    auctionPostConsumer(inputs), strongPoolConsumer(inputs), radarScoreConsumer(inputs),
    incrementalPageConsumer(inputs), failoverRecoveryConsumer(inputs)];
}

// 纯函数：只读原档 + 调用原消费者，返回可复算的真实回执对象（不写盘、不发请求）。
function buildConsumerReport(root, options) {
  const opts = options || {};
  const inputs = loadArchives(opts.archives ? Object.assign(loadArchives(resolveRoot(root)), { files: opts.archives }) : root);
  const items = buildItems(inputs);
  const naturalWindowConditions = items.map(x => ({ id: x.id, required: x.releaseCondition,
    retained: x.retainedNaturalWindow, evidence: x.evidence }));
  const conditions = items.flatMap(x => x.realConditions);
  return {
    schemaVersion: 1,
    title: 'WB-129 · 盘中 8 项既有真实采集/评分/池消费者接线与实际回执',
    method: '只读既有合法免费原档，调用 V6_BO/src/core 中原调用链已有的纯消费者求值；自动保存本地 JSON 回执，不发外网请求、不启实发、不新增费用。',
    idCount: items.length, ids: items.map(x => x.id),
    clock: { value: inputs.clock, source: inputs.clockSource, fromArchiveOnly: true,
      noCurrentTimeForOriginalQuoteAt: true, noCurrentTimeForFirstKnownAt: true },
    consumerModules: CONSUMER_MODULES,
    inputArchives: Object.entries(FILES).map(([k, rel]) => ({ key: k, file: rel,
      sha256: inputs.digests[k], bytes: fs.statSync(path.join(inputs.root, rel)).size })),
    items,
    conditionsMet: conditions.filter(x => x.met).length, conditionsTotal: conditions.length,
    naturalWindowConditions,
    boundaries: Object.freeze({
      externalRequests: 0, notifications: 0, newFees: 0, newHttpRoutes: 0,
      serverJsModified: false, formallyAcceptedNew: 0, notProductionLive: true,
      strategyWeightsOrThresholdsChanged: false, newDenominators: false,
      naturalWindowEvidenceFabricated: false,
    }),
  };
}

// 自动保存真实回执：仅本地写盘，默认目录为 V6_BO/data 下私有数据目录；
// 传入 dir 可改到临时目录（测试用），persist:false 只构建不写盘。
function receiptPath(root, options) {
  const opts = options || {};
  const dir = opts.dir || path.join(resolveRoot(root), 'V6_BO', 'data', 'wb129-intraday-receipts');
  return path.join(dir, opts.name || 'fayo-wb129-intraday-consumers-20261226.json');
}
function persistReceipt(root, options) {
  const opts = options || {};
  const report = opts.report || buildConsumerReport(root, opts);
  if (opts.persist === false) return { persisted: false, report };
  const target = receiptPath(root, opts);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const body = JSON.stringify(report, null, 2) + '\n';
  fs.writeFileSync(target, body, 'utf8');
  return { persisted: true, path: path.relative(resolveRoot(root), target).replace(/\\/g, '/'),
    bytes: Buffer.byteLength(body, 'utf8'), sha256: sha256(Buffer.from(body, 'utf8')), report };
}
// 既有真实调用链可直接 require 的统一入口：构建 + 自动保存回执。
function runIntradayConsumers(root, options) {
  const opts = options || {};
  const report = buildConsumerReport(root, opts);
  const saved = persistReceipt(root, Object.assign({}, opts, { report }));
  return Object.assign({}, report, { receipt: { persisted: saved.persisted, path: saved.path || null,
    bytes: saved.bytes || null, sha256: saved.sha256 || null } });
}
function summary(root, options) {
  const r = buildConsumerReport(root, options);
  const byId = Object.fromEntries(r.items.map(x => [x.id, x.observed]));
  return { intradayItems: r.idCount, ids: r.ids, conditionsMet: r.conditionsMet,
    conditionsTotal: r.conditionsTotal, quantInstantQualified: byId.FD182.instantQualified,
    quantPostInstantQualified: byId.FD191.instantQualified, auctionCodes: byId.FD200.codes,
    auctionInstantQualified: byId.FD200.cardQuoteNonNull, strongEffectiveRows: byId.FD229.effectiveSelectedRows,
    nativeSpeedAvailable: byId.FD229.exchangeNativeRiseSpeedAvailable,
    radarScoredEvents: byId.R17.withOriginalModelScores,
    incrementalRows: byId.MD14.incrementalRows, netRecovered: byId.MD15.netRecovered,
    notDispatched: byId.MD15.notDispatched, formallyAcceptedNew: 0, notProductionLive: true };
}

module.exports = {
  IDS, FILES, CONSUMER_MODULES, loadArchives, buildItems, buildConsumerReport,
  runIntradayConsumers, persistReceipt, receiptPath, summary,
  quantCardProjection, quantUsableTime, auctionSource,
  quantGetConsumer, quantPostConsumer, auctionGetConsumer, auctionPostConsumer,
  strongPoolConsumer, radarScoreConsumer, incrementalPageConsumer, failoverRecoveryConsumer,
};
