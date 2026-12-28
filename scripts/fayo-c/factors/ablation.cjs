'use strict';
// 48.c/e · Offline sensitivity of WB129 factor removal to executable-date,
// round-lot and two-leg cost assumptions. Never changes a strategy or a trial.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {gzipSync} = require('node:zlib');
const E = require('../../../V6_BO/src/core/wb129-research-evidence.cjs');
const {businessLoop} = require('../../../V6_BO/src/core/total-taskbook-closure-runtime.cjs');
const {frozenTopKSelection} = require('../../../V6_BO/src/core/factor-redundancy');
const {createPaperOrderLedger} = require('../../../V6_BO/src/core/paper-order-lifecycle');
const {exactLimitPrices, priceToTickCents} = require('../../../V6_BO/src/core/a-share-price-limit');
const {pairedClusterInterval, assessAblationEvidence} = require('../../../V6_BO/src/core/research-stats-validity');
const root = path.resolve(__dirname, '../../..');
const output = path.join(root, 'docs/validation/fayo-c/factors');
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const mean = xs => xs.length ? xs.reduce((a,b) => a+b, 0) / xs.length : null;
const stress = [1, 2, 4];
const slotCny = 100000; // WB122 per-symbol budget in businessLoop.
const topK = 3;
const cents = x => Math.round(100 * x);
const netBp = c => c / (slotCny * topK * 100) * 10000;

function load() {
  const a = E.loadEvidenceArchives(root);
  assert.equal(a.files.wb122.sha256, '0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6');
  const meta = E.factorFormulaRegistry(a);
  const frame = E.buildFrozenPanels(a, meta);
  const ids = meta.definitions.map(d => d.id);
  const daily = E.dailyCrossSectionRankIC(frame, ids);
  const {initialCash, feeBps, sellTaxBps, lotSize} = businessLoop(root).fixedHorizon.candidate;
  const events = fs.readFileSync(path.join(output, 'action-days.json'));
  assert.equal(sha(events), '6f4442b58ead64fcef61e6a8fe7c85010dfd6982e91692808c4a58c006ee3df4');
  const actions = new Set(JSON.parse(events).days.map(([symbol, day]) => symbol + '/' + day));
  return {frame, ids, daily, actions, file:a.files.wb122, costs:{initialCash, feeBps, sellTaxBps, lotSize}};
}

// Freeze all arms on the identical feature cohort. Nothing here reads
// labels, action flags, target bars or the availability of a future fill.
function freeze(rows, fit, symbols) {
  const ids = fit.retainedFactorIds;
  assert.deepEqual(rows.map(r => r.symbol), symbols);
  assert.equal(new Set(symbols).size, symbols.length);
  if (!rows.every(r => ids.every(id => Number.isFinite(r.values?.[id])))) return null;
  return Object.fromEntries(['full', ...ids].map(skip => {
    const s = E.syntheticScores(rows, ids.filter(id => id !== skip), fit.orientation, fit.weights);
    const {weights} = frozenTopKSelection(s.scores, topK);
    return [skip, s.rows.flatMap((r, i) => weights[i] > 0 ? [{symbol:r.symbol, w:weights[i]}] : [])];
  }));
}

function checkOpen(frame, symbol, index, buy) {
  const series = frame.bySym.get(symbol);
  const day = frame.dates[index];
  const bar = series.get(day);
  const p = priceToTickCents(bar?.open);
  const limit = exactLimitPrices({code:symbol, preClose:series.get(frame.dates[index-1])?.close, asOf:day, st:false});
  if (!p || limit.status !== 'ok' || p < limit.limitDownCents || p > limit.limitUpCents) return 'invalid-open';
  if (p === limit.limitDownCents || (buy && p === limit.limitUpCents)) return buy ? 'entry-limit' : 'exit-limit';
  return null;
}

function simulate(frame, i, h, members, costs) {
  const {dates,bySym} = frame;
  const entry = i + 1, exit = entry + h;
  const legs = [];
  for (const {symbol, w} of members) {
    const series = bySym.get(symbol);
    if (dates.slice(i, exit + 1).some(d => !series.get(d))) return {blocked:'missing-bar'};
    const blocked = checkOpen(frame, symbol, entry, true) || checkOpen(frame, symbol, exit, false);
    if (blocked) return {blocked};
    const buy = series.get(dates[entry]), sell = series.get(dates[exit]);
    const shares = Math.floor(slotCny * w * 100 / (priceToTickCents(buy.open) * costs.lotSize)) * costs.lotSize;
    if (!shares) return {blocked:'below-lot'};
    if (![buy, sell].every(b => Number.isSafeInteger(b.volume) && b.volume >= shares)) return {blocked:'insufficient-volume'};
    legs.push({symbol, shares, buy:buy.open, sell:sell.open});
  }
  const netCents = {};
  for (const multiple of stress) {
    const ledger = createPaperOrderLedger({...costs, feeBps:costs.feeBps*multiple, sellTaxBps:costs.sellTaxBps*multiple});
    const fill = (side, day, leg, price) => {
      const id = side + leg.symbol;
      ledger.submit({id, side, code:leg.symbol, quantity:leg.shares, limitPrice:price, tradingDay:day});
      ledger.fill(id, {quantity:leg.shares, price, tradingDay:day});
    };
    for (const leg of legs) fill('BUY', dates[entry], leg, leg.buy);
    ledger.advanceTradingDay(dates[exit]);
    for (const leg of legs) fill('SELL', dates[exit], leg, leg.sell);
    const {ok, snapshot} = ledger.audit();
    assert.ok(ok && snapshot.fills.length === 2 * legs.length);
    assert.equal(cents(snapshot.cash) - cents(costs.initialCash), cents(snapshot.realizedPnl));
    netCents[multiple] = cents(snapshot.realizedPnl);
  }
  return {legs, netCents};
}

// A flagged ex-date may contaminate a feature even when the affected name
// was not selected. Mark this sensitivity after freezing every rank.
function review(ctx, fit) {
  const {frame, actions, costs} = ctx, {dates, split, panels, minBars} = frame;
  const h = fit.horizonSessions;
  const midpoint = split + Math.floor((dates.length - split) / 2);
  const rankings = panels.slice(split).map(p => freeze(p.rows, fit, frame.syms));
  return rankings.map((arms, j) => {
    const i = j + split, end = i + 1 + h;
    const first = i < midpoint, start = first ? split : midpoint;
    const row = {day:dates[i], phase:first ? 'validation' : 'holdout', end:dates[end] ?? null,
      disjoint:(i - start) % (h + 2) === 0, arms};
    if (!arms) return {...row, blocked:'incomplete-features'};
    if (!row.end) return {...row, blocked:'immature'};
    if (first && end >= midpoint) return {...row, blocked:'cross-phase'};
    const flagged = (symbol, from, to) => dates.slice(from, to + 1).some(d => actions.has(symbol + '/' + d));
    row.featureWarning = frame.syms.some(s => flagged(s, i - minBars + 1, i));
    row.results = Object.fromEntries(Object.entries(arms).map(([key, members]) => {
      const action = members.some(m => flagged(m.symbol, i + 1, end));
      return [key, {action, ...simulate(frame, i, h, members, costs)}];
    }));
    return row;
  });
}

function paired(rows, id) {
  const usable = [], blocked = {};
  for (const r of rows) {
    const full = r.results?.full, without = r.results?.[id];
    const reason = r.blocked || full?.blocked || without?.blocked;
    if (reason) { blocked[reason] = (blocked[reason] || 0) + 1; continue; }
    usable.push({day:r.day, disjoint:r.disjoint, featureFlag:r.featureWarning,
      pathFlag:full.action || without.action, full:full.netCents, without:without.netCents});
  }
  const summary = pairs => {
    const delta = (p, m) => netBp(p.full[m] - p.without[m]);
    const disjoint = pairs.filter(p => p.disjoint);
    const interval = pairedClusterInterval(disjoint.map(p => ({day:p.day, delta:delta(p, 1)})));
    return {n:pairs.length, fullBp:mean(pairs.map(p => netBp(p.full[1]))),
      withoutBp:mean(pairs.map(p => netBp(p.without[1]))),
      deltaBp:stress.map(m => mean(pairs.map(p => delta(p, m)))),
      disjoint:{n:disjoint.length, deltaBp:mean(disjoint.map(p => delta(p, 1))),
        ci95:interval.status === 'ok' ? interval.ci : null, reason:interval.reason ?? null}};
  };
  return {n:rows.length, blocked, raw:summary(usable),
    pathScreen:summary(usable.filter(p => !p.pathFlag)),
    featureAndPathScreen:summary(usable.filter(p => !p.pathFlag && !p.featureFlag))};
}

function study(ctx) {
  const {frame, daily, file, ids, costs} = ctx;
  const report = {scope:'48.c/e historical, post-hoc, conditional paper scenarios only',
    archive:file, terms:{...costs, slotCny, topK, costMultiples:stress},
    canTrade:false, productionWeightsChanged:false, autoPromotion:false, horizons:{}};
  const detail = {};
  for (const h of frame.horizons) {
    const fit = E.fitTrainingOnly(daily, ids, h, frame.split, file.sha256);
    const retained = fit.retainedFactorIds;
    assert.equal(retained.length, 4);
    for (const id of retained) assert.ok(fit.fitDays[id].every(day =>
      frame.dates[frame.dates.indexOf(day) + h] < frame.dates[frame.split]));
    const rows = detail[h] = review(ctx, fit);
    const removal = {};
    for (const id of retained) {
      const validation = paired(rows.filter(r => r.phase === 'validation'), id);
      const holdout = paired(rows.filter(r => r.phase === 'holdout'), id);
      const sample = holdout.featureAndPathScreen;
      const side = {cohortHash:sha(JSON.stringify([file.sha256, frame.syms, h, id, rows])),
        windowStart:rows.find(r => r.phase === 'holdout').day, windowEnd:rows.at(-1).day,
        benchmarkId:'WB122-common-24', executionBasis:'next-open fixed horizon',
        costBasis:JSON.stringify(costs), sampleCount:sample.n};
      const gate = assessAblationEvidence({kind:'factor', subjectId:id, baseline:{...side, metric:sample.fullBp},
        ablated:{...side, metric:sample.withoutBp}});
      removal[id] = {validation, holdout, verdict:gate.verdict, reasons:gate.reasons};
    }
    report.horizons[h] = {fitDays:fit.fitDayCounts, orientation:fit.orientation, weights:fit.weights,
      excluded:ids.filter(id => !retained.includes(id)), removal};
  }
  return {report, detail};
}

if (require.main === module) {
  const {report, detail} = study(load());
  const bytes = JSON.stringify(detail);
  report.detailSha256 = sha(bytes);
  fs.writeFileSync(path.join(output, 'paired.json.gz'), gzipSync(bytes, {level:9}));
  fs.writeFileSync(path.join(output, 'ablation.json'), JSON.stringify(report, null, 2) + '\n');
}

module.exports = {load, freeze, simulate, study, review, paired};
