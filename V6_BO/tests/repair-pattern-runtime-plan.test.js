'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const R = require('../src/strategy/repair-pattern-research');
const P = require('../src/strategy/repair-pattern-plan');
const Runtime = require('../src/server/repair-pattern-runtime');
const Producer = require('../src/server/assistant-repair-pattern-producer');
const NP = require('../nextplan');
const sessions = require('../config/research-calendar-2026.json').sessions.filter(s => s.open && s.date <= '2026-11-17').map(s => s.date).slice(-70);
const at = day => Date.parse(day + 'T15:20:00+08:00');
function bars(confirmed = true) {
  const tail = [13.6, 13.5, 13.4, 13.3, 13.2, 13.1, 13, 13, 13.02, 13.05, 13.08, 13.1, 13.15, 13.2, confirmed ? 13.7 : 13.22];
  return Array.from({length: 60}, (_, i) => {
    const close = i < 45 ? +(10 + i * .08).toFixed(4) : tail[i - 45];
    return {date: sessions[i], open: close - .06, close, high: close + .02, low: close - .12,
      volume: i === 59 && confirmed ? 1500000 : i >= 45 ? 500000 : 1000000,
      amount: 8e7, knownAt: at(sessions[i]), complete: true};
  });
}
function signal(rows = bars(), patch = {}) {
  return R.evaluateRepairPattern({code: '600000', name: '隔离研究', rows,
    source: 'em', priceBasis: 'unadjusted', amountUnit: 'CNY', asOf: at(rows.at(-1)?.date || sessions[59]), ...patch});
}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-repair-runtime-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  let now = at(sessions[59]), primary = true;
  const options = {root: path.join(root, 'research'), clock: () => now, isPrimary: () => primary};
  const runtime = Runtime.createRepairPatternRuntime(options);
  return {root, options, runtime, setNow: value => { now = value; }, setPrimary: value => { primary = value; }};
}
function originalInput(s = signal()) {
  const rows = bars();
  return {stock: {code: s.code, name: s.name, price: rows.at(-1).close, pct: 3.8,
    turnover: 6, mainInflow: 2e7, floatCap: 8e9, amount: 2e8,
    quoteAt: s.evaluatedAt - 1000, receivedAt: s.evaluatedAt - 500,
    quoteSource: 'tencent', quoteMode: 'public-live-unverified', canTrade: true}, rows,
  sector: {name: '隔离板块', ztCount: 4, pct: 2.8, mainInflow: 1e8},
  fundDays: rows.slice(-3).map(row => ({date: row.date, main: 2e7, super: 1e7, big: 1e7, mid: -1e7, small: -1e7})),
  elapsedMin: 240, priceBasis: 'unadjusted', rowsPriceBasis: 'unadjusted'};
}

test('separate unadjusted plan history must match the frozen signal and leaves legacy rows intact', () => {
  const good = signal(), input = originalInput(good), originalRows = input.rows.map(row => ({...row, close: row.close * .9}));
  const linked = {...input, rows: originalRows, rowsPriceBasis: 'qfq', repairRows: input.rows,
    repairRowsPriceBasis: 'unadjusted', repairRowsSource: good.source, repairRowsDataFingerprint: good.dataFingerprint};
  let reviewed;
  const result = P.buildRepairResearchPlans({universe: [linked], signals: [good], now: good.evaluatedAt,
    buildPlan(universe, options) { reviewed = universe; return NP.buildPlan(universe, options); }});
  assert.equal(result.drafts.length, 1);
  assert.equal(reviewed[0].rowsPriceBasis, 'unadjusted');
  assert.equal(reviewed[0].rows, input.rows);
  assert.equal(linked.rows, originalRows);
  assert.equal(linked.rowsPriceBasis, 'qfq');
  for (const patch of [{repairRowsSource: 'other'}, {repairRowsDataFingerprint: '0'.repeat(64)}]) {
    const rejected = P.buildRepairResearchPlans({universe: [{...linked, ...patch}], signals: [good],
      now: good.evaluatedAt, buildPlan: NP.buildPlan});
    assert.equal(rejected.drafts.length, 0);
    assert.equal(rejected.blocked[0].status, 'research-history-mismatch');
  }
});

test('the actual holding stop survives a confirmed repair thesis and its later withdrawal without account writes', () => {
  const good = signal(), input = originalInput(good);
  const data = {capital: 100000, items: [{code: good.code, name: good.name, cost: 16, shares: 1000}],
    stopPct: -8, reducePct: -4, takePct: 15, maxPosPct: 90};
  let writes = 0, sends = 0;
  const io = {readFileSync(file) { return String(file).endsWith('holdings.json') ? JSON.stringify(data) : '{}'; },
    writeFileSync() { writes++; }, renameSync() { writes++; }, existsSync: () => false};
  const api = require('../holdings')({fs: io, path, dir: '/synthetic-repair-risk-only',
    S: {stocks: [], klines: new Map()}, em: {}, sseSend() {}, sseSendEdit() {},
    pushAll() { sends++; }, newsContext: () => ({goodCodes: new Set(), badCodes: new Set()})});
  const before = api.verdict(good.code, {...input.stock, repairSignal: good}, input.rows, {positionPct: 10});
  assert.ok(before.acts.some(action => action.type === '止损'));
  const original = P.buildRepairResearchPlans({universe: [input], signals: [good], now: good.evaluatedAt, buildPlan: NP.buildPlan});
  const withdrawn = P.reconcileRepairPlans(original, [], {now: good.evaluatedAt});
  assert.equal(withdrawn.drafts[0].status, 'invalidated');
  const after = api.verdict(good.code, {...input.stock, repairSignal: null}, input.rows, {positionPct: 10});
  assert.deepEqual(after.acts.filter(action => action.type === '止损'), before.acts.filter(action => action.type === '止损'));
  assert.deepEqual({writes, sends}, {writes: 0, sends: 0});
  assert.equal(data.stopPct, -8);
});

test('original journal restores immutable signal transitions and all scanned negative samples', t => {
  const x = fixture(t), good = signal(), absent = signal([], {code: '600001', asOf: good.evaluatedAt});
  const first = x.runtime.capture({signals: [good, absent], scan: {codes: ['600000', '600001']}, asOf: good.evaluatedAt});
  assert.equal(first.persisted, true); assert.equal(first.sampleCount, 2); assert.equal(first.signals.length, 2);
  const restored = Runtime.createRepairPatternRuntime(x.options).read();
  assert.equal(restored.state.byCode['600000'].signalId, good.signalId);
  assert.equal(restored.state.byCode['600001'].state, 'insufficient_evidence');
  const file = path.join(x.options.root, sessions[59], '000001.json');
  const event = JSON.parse(fs.readFileSync(file));
  assert.equal(event.data.samples.length, 2); assert.equal(event.kind, 'candidate-lifecycle');
  assert.ok(event.data.samples.every(row => event.data.snapshots[row.snapshotHash]));
  assert.equal(event.canTrade, false);
});

test('exact replay is idempotent, rereceiving unchanged daily bars cannot renew a signal', t => {
  const x = fixture(t), original = signal(), scan = {codes: ['600000']};
  x.runtime.capture({signals: [original], scan, asOf: original.evaluatedAt});
  const retry = x.runtime.capture({signals: [original], scan, asOf: original.evaluatedAt});
  assert.equal(retry.reused, true); assert.equal(retry.recordCount, 1); assert.equal(retry.changes.length, 0);
  const later = original.evaluatedAt + 600000; x.setNow(later);
  const refreshed = signal(bars().map(row => ({...row, knownAt: later})), {asOf: later});
  assert.equal(refreshed.signalId, original.signalId);
  const result = x.runtime.capture({signals: [refreshed], scan, asOf: later});
  assert.equal(result.changes.length, 0); assert.equal(result.signals[0].validUntil, original.validUntil);
  assert.equal(result.signals[0].availableAt, original.availableAt);
});

test('capture failure, lost primary role and corrupt archives cannot publish a new accepted state', t => {
  const x = fixture(t), original = signal();
  x.setPrimary(false);
  assert.equal(x.runtime.capture({signals: [original], asOf: original.evaluatedAt}).persisted, false);
  assert.equal(fs.existsSync(x.options.root), false);
  x.setPrimary(true);
  const link = fs.linkSync;
  fs.linkSync = (from, to) => {
    if (to.startsWith(x.options.root)) throw Object.assign(Error('isolated full disk'), {code: 'ENOSPC'});
    return link(from, to);
  };
  try { assert.throws(() => x.runtime.capture({signals: [original], asOf: original.evaluatedAt}), /full disk/); }
  finally { fs.linkSync = link; }
  assert.equal(x.runtime.read().signals.length, 0);
  x.runtime.capture({signals: [original], asOf: original.evaluatedAt});
  const file = path.join(x.options.root, sessions[59], '000001.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('repair_confirmed', 'repair_candidate'));
  assert.throws(() => Runtime.createRepairPatternRuntime(x.options).read(), /完整性/);
});

test('source time and completed bars remain separate, and estimated turnover is never certified', () => {
  const rows = bars(), now = at(sessions[59]);
  const stock = {code: '600000', name: '隔离研究'};
  const valid = Runtime.repairInputFromCachedBars({stock, rows, now,
    readMeta: {snapshot: {source: 'em', adjust: 'qfq', receivedAt: now}}});
  assert.equal(valid.amountUnit, 'CNY'); assert.equal(valid.priceBasis, 'qfq');
  assert.equal(valid.rows.at(-1).knownAt, now); assert.equal(valid.rows.at(-1).complete, true);
  assert.equal(signal(valid.rows, valid).state, 'repair_confirmed');
  const approximate = Runtime.repairInputFromCachedBars({stock, rows, now,
    readMeta: {snapshot: {src: 'tx', adjust: 'qfq', receivedAt: now}}});
  assert.equal(approximate.amountUnit, null); assert.equal(approximate.rows.at(-1).amount, null);
  assert.equal(signal(approximate.rows, approximate).state, 'insufficient_evidence');
  const mid = Date.parse(sessions[59] + 'T10:00:00+08:00');
  const unfinished = Runtime.repairInputFromCachedBars({stock, rows, now: mid,
    readMeta: {snapshot: {src: 'em', adjust: 'qfq', receivedAt: mid}}});
  assert.equal(unfinished.rows.at(-1).complete, false);
  assert.notEqual(signal(unfinished.rows, {...unfinished, asOf: mid}).signalDate, sessions[59]);
});

test('real nextplan produces a research draft with original thresholds, never a released opportunity', () => {
  const current = signal(), input = originalInput(current);
  const plan = P.buildRepairResearchPlans({universe: [input], signals: [current], now: current.evaluatedAt, buildPlan: NP.buildPlan});
  assert.equal(plan.drafts.length, 1, JSON.stringify(plan.blocked));
  const draft = plan.drafts[0];
  const original = NP.buildPlan([input], {maxPicks: 6, minScore: 55}).picked[0];
  assert.deepEqual(draft.entry, original.entry); assert.equal(draft.stop, original.stop); assert.equal(draft.target, original.target);
  assert.equal(draft.repairSignalId, current.signalId); assert.equal(draft.canParticipate, false);
  assert.equal(draft.canTrade, false); assert.equal(plan.promotionStatus, 'awaiting-independent-and-forward-evidence');
});

test('repair candidate waits, adjusted levels and chasing prices fail closed without weakening stops', () => {
  const current = signal(), now = current.evaluatedAt;
  assert.equal(P.assessRepairPlan(signal(bars(false)), {now, price: 13.22}).canReview, false);
  assert.equal(P.assessRepairPlan(signal(bars(), {priceBasis: 'qfq'}), {now, price: 13.7}).status, 'price-basis-unverified');
  assert.equal(P.assessRepairPlan(current, {now, price: current.levels.confirmation * 1.06}).status, 'missed-zone');
  assert.equal(P.assessRepairPlan(current, {now, price: 13.7, riskTriggered: true}).status, 'independent-risk');
  assert.equal(P.assessRepairPlan(current, {now, price: current.levels.invalidation * .99}).status, 'structure-invalidated');
});

test('failure and expiry update the linked plan while preserving its original levels and thesis', t => {
  const x = fixture(t), current = signal();
  x.runtime.capture({signals: [current], asOf: current.evaluatedAt});
  const plan = P.buildRepairResearchPlans({universe: [originalInput()], signals: [current], now: current.evaluatedAt, buildPlan: NP.buildPlan});
  const laterRows = [...bars(), {...bars().at(-1), date: sessions[60], close: 12.7, open: 13.5, high: 13.6, low: 12.6,
    knownAt: at(sessions[60]), volume: 3e6}];
  const failed = signal(laterRows, {previousSignal: current}); x.setNow(failed.evaluatedAt);
  const saved = x.runtime.capture({signals: [failed], asOf: failed.evaluatedAt});
  const updated = P.reconcileRepairPlans(plan, saved.signals, {now: failed.evaluatedAt});
  assert.equal(updated.drafts[0].status, 'invalidated'); assert.equal(updated.drafts[0].stop, plan.drafts[0].stop);
  assert.deepEqual(updated.drafts[0].entry, plan.drafts[0].entry);
  assert.equal(updated.drafts[0].repairSignalId, current.signalId);
  assert.equal(updated.drafts[0].replacementSignalId, failed.signalId);
  assert.ok(saved.changes.some(e => e.previousSignalId === current.signalId));
  const expired = P.reconcileRepairPlans(plan, [current], {now: current.validUntil});
  assert.equal(expired.drafts[0].status, 'invalidated');
  assert.equal(P.reconcileRepairPlans(expired, [current], {now: current.validUntil + 1000}).updates.length, 1);
});

test('duplicate identities and conflicting same-stock opinions cannot silently pick the favourable version', () => {
  const current = signal(), different = signal(bars(false));
  const original = [{...originalInput().stock, from: '趋势'}];
  const joined = P.joinRepairCandidates(original, [current], {now: current.evaluatedAt, stocks: [original[0]]});
  assert.equal(joined.length, 1); assert.equal(joined[0].from, '趋势'); assert.equal(joined[0].repairSignal.signalId, current.signalId);
  const conflict = P.joinRepairCandidates(original, [current, different], {now: current.evaluatedAt, stocks: original});
  assert.equal(conflict.length, 1); assert.equal(conflict[0].repairSignalConflict, true);
  const allNew = P.joinRepairCandidates([], [current], {now: current.evaluatedAt, stocks: original});
  assert.equal(allNew[0].repairResearchOnly, true);
});

test('notification producer rechecks subscription, source replacement, expiry and original authority', () => {
  const current = signal(), event = R.reduceRepairSignal(R.emptyRepairState(), {signal: current, asOf: current.evaluatedAt}).events[0];
  let latest = current, selected = true, primary = true, now = current.evaluatedAt;
  const notice = Producer.createRepairPatternNotice({event, clock: () => now,
    readSignal: () => latest, readSubscription: () => ({ok: selected}), isAuthorized: () => primary});
  assert.ok(notice); assert.equal(notice.beforeReview().ok, true);
  assert.equal(notice.beforeSend().ok, false);
  assert.equal(notice.policyStatus, 'assistant-policy-integration-pending');
  assert.match(notice.text, /效果尚未验证/); assert.equal(notice.options.private, true);
  selected = false; assert.equal(notice.beforeReview().ok, false); selected = true;
  primary = false; assert.equal(notice.beforeReview().ok, false); primary = true;
  latest = signal(bars(false)); assert.equal(notice.beforeReview().ok, false); latest = current;
  now = current.validUntil; assert.equal(notice.beforeReview().ok, false);
  assert.equal(Producer.readRepairSubscription({configuration: {configured: false}, signal: current}).ok, false);
});

test('stored signal expiry creates one journal event and restart keeps the failure history', t => {
  const x = fixture(t), current = signal();
  x.runtime.capture({signals: [current], asOf: current.evaluatedAt});
  x.setNow(current.validUntil);
  assert.equal(x.runtime.read().pendingExpiry.length, 1);
  const saved = x.runtime.capture({signals: [], scan: {reason: 'scheduled-expiry'}, asOf: current.validUntil});
  assert.equal(saved.signals[0].lifecycle, 'expired'); assert.equal(saved.changes.filter(e => e.kind === 'expired').length, 1);
  const restored = Runtime.createRepairPatternRuntime(x.options).read();
  assert.equal(restored.pendingExpiry.length, 0); assert.equal(restored.changes[0].signal.state, 'repair_confirmed');
});

test('cross-workstream planner cannot reuse formal frozen plans or expose nested ready participation in research drafts', () => {
  const current = signal(), input = originalInput(current);
  const oldRows = input.rows.map(row => ({...row, close: row.close * .9}));
  const nested = {schema: 'fayo-participation-plan/v1', planId: 'existing-formal-plan',
    planVersion: 7, termsHash: 'a'.repeat(64), signalId: 'other-strategy',
    state: 'ready', canParticipate: true, canNotify: true, canTrade: false,
    signal: {stage: 'candidate'}};
  const linked = {...input, stock: {...input.stock, participationPlan: nested, candidateKey: 'formal-key'},
    rows: oldRows, rowsPriceBasis: 'qfq', repairRows: input.rows, repairRowsPriceBasis: 'unadjusted',
    repairRowsSource: current.source, repairRowsDataFingerprint: current.dataFingerprint,
    frozenParticipationPlan: nested, previousPlan: nested, revisionReason: 'old formal plan',
    confirmations: {values: {supportHeld: true, reboundConfirmed: true}},
    signal: nested.signal, researchContext: {stage: 'candidate'},
    quote: {...input.stock, code: '000001'},
    history: {rows: oldRows, priceBasis: 'qfq'}, klineMetadata: {priceBasis: 'qfq'}};
  const prior = JSON.stringify(linked);
  const result = P.buildRepairResearchPlans({universe: [linked], signals: [current], now: current.evaluatedAt,
    buildPlan(universe, options) {
      assert.equal(universe.length, 1);
      const u = universe[0];
      assert.equal(options.minScore, 55);
      assert.equal(u.signal.stage, 'repair-observation');
      assert.equal(u.signal.signalId, current.signalId);
      assert.equal(u.signal.dataAt, current.dataAt);
      assert.equal(u.signal.expiresAt, current.validUntil);
      for (const key of ['frozenParticipationPlan', 'previousPlan', 'confirmations', 'researchContext', 'revisionReason']) {
        assert.equal(Object.hasOwn(u, key), false, key);
      }
      assert.equal(Object.hasOwn(u.signal, 'signalVersion'), false);
      assert.equal(Object.hasOwn(u.signal, 'confirmation'), false);
      assert.equal(Object.hasOwn(u.stock, 'participationPlan'), false);
      assert.equal(u.quote.code, current.code);
      assert.equal(u.rows, input.rows);
      assert.equal(u.history.rows, input.rows);
      assert.equal(u.history.priceBasis, 'unadjusted');
      assert.equal(u.history.availableAt, current.availableAt);
      assert.equal(Object.hasOwn(u, 'klineMetadata'), false);
      return {picked: [{code: current.code, name: current.name, grade: '满足参与条件', score: 90,
        entry: [13.5, 13.8], stop: 12.8, target: 14.2, participationPlan: nested,
        candidateKey: 'formal-key', canParticipate: true, canNotify: true, canTrade: true}]};
    }});
  const draft = result.drafts[0];
  assert.equal(draft.grade, '修复研究 · 仅观察');
  assert.equal(draft.repairResearchOnly, true);
  assert.equal(draft.canParticipate, false);
  assert.equal(draft.canTrade, false);
  assert.equal(draft.canNotify, false);
  assert.equal(Object.hasOwn(draft, 'participationPlan'), false);
  assert.equal(Object.hasOwn(draft, 'candidateKey'), false);
  assert.deepEqual(draft.repairPlannerReference, {sourcePlanId: nested.planId,
    sourcePlanVersion: 7, sourceTermsHash: nested.termsHash, referenceOnly: true});
  assert.deepEqual(draft.entry, [13.5, 13.8]);
  assert.equal(draft.stop, 12.8);
  assert.equal(draft.target, 14.2);
  assert.equal(JSON.stringify(linked), prior, 'formal plan and original inputs remain untouched');
  const added = P.joinRepairCandidates([], [current], {now: current.evaluatedAt, stocks: [linked.stock]})[0];
  assert.equal(added.repairResearchOnly, true);
  assert.equal(Object.hasOwn(added, 'participationPlan'), false);
  assert.equal(Object.hasOwn(added.fourteenRaw, 'participationPlan'), false);
  const original = P.joinRepairCandidates([linked.stock], [current], {now: current.evaluatedAt, stocks: [linked.stock]})[0];
  assert.equal(original.participationPlan, nested, 'original candidate remains independent');
});

test('cached research draft with nested formal authority is projected on recheck, including an already invalid draft', () => {
  const current = signal();
  const cached = {code: current.code, status: 'research-draft', repairSignalId: current.signalId,
    validUntil: current.validUntil, entry: [13.5, 13.8], stop: 12.8, target: 14.2,
    participationPlan: {planId: 'cached-formal', planVersion: 2, termsHash: 'b'.repeat(64), canParticipate: true},
    candidateKey: 'cached-key', canParticipate: true, canNotify: true, canTrade: true};
  const snapshot = JSON.stringify(cached);
  const kept = P.reconcileRepairPlans({drafts: [cached]}, [current], {now: current.evaluatedAt});
  const projected = kept.drafts[0];
  assert.equal(projected.status, 'research-draft');
  assert.equal(kept.updates.length, 0);
  assert.equal(Object.hasOwn(projected, 'participationPlan'), false);
  assert.equal(Object.hasOwn(projected, 'candidateKey'), false);
  assert.equal(projected.canParticipate, false);
  assert.equal(projected.canNotify, false);
  assert.equal(projected.canTrade, false);
  const invalid = P.reconcileRepairPlans({drafts: [cached]}, [], {now: current.evaluatedAt});
  assert.equal(invalid.drafts[0].status, 'invalidated');
  assert.deepEqual(invalid.drafts[0].entry, cached.entry);
  assert.equal(invalid.drafts[0].stop, cached.stop);
  assert.equal(invalid.drafts[0].target, cached.target);
  assert.equal(invalid.drafts[0].repairPlannerReference.sourceTermsHash, cached.participationPlan.termsHash);
  assert.equal(Object.hasOwn(invalid.drafts[0], 'participationPlan'), false);
  const again = P.reconcileRepairPlans({drafts: [{...cached, status: 'invalidated'}]}, [], {now: current.evaluatedAt});
  assert.equal(again.drafts[0].status, 'invalidated');
  assert.equal(Object.hasOwn(again.drafts[0], 'participationPlan'), false);
  assert.equal(again.drafts[0].canParticipate, false);
  assert.equal(again.updates.length, 0);
  assert.equal(JSON.stringify(cached), snapshot);
});

test('durable same-day outage/recovery cycles preserve distinct transitions and reject delayed stale evaluations', t => {
  const x = fixture(t), first = signal(), scan = {codes: [first.code]};
  const t0 = first.evaluatedAt;
  const absenceAt = now => R.evaluateRepairPattern({code: first.code, rows: [], source: first.source,
    priceBasis: first.priceBasis, asOf: now, availabilityIssues: ['当前全A缓存缺少该证券原始报价']});
  const receive = (thesis, now) => {
    x.setNow(now);
    return x.runtime.capture({signals: [thesis], scan, asOf: now});
  };
  const a = receive(first, t0);
  assert.equal(a.changes[0].kind, 'confirmed');
  const absent1 = absenceAt(t0 + 1000);
  const b = receive(absent1, t0 + 1000);
  assert.equal(b.changes[0].kind, 'withdrawn');
  assert.equal(b.signals[0].state, 'insufficient_evidence');
  // A delayed response from before the withdrawal is not a fresh recovery.
  const stale = receive(first, t0 + 2000);
  assert.equal(stale.signals[0].state, 'insufficient_evidence');
  assert.equal(stale.changes.length, 0);
  const fresh1 = signal(bars(), {asOf: t0 + 3000});
  assert.equal(fresh1.signalId, first.signalId);
  const c = receive(fresh1, t0 + 3000);
  assert.equal(c.reused, false);
  assert.equal(c.changes[0].kind, 'confirmed');
  assert.equal(c.signals[0].validUntil, first.validUntil);
  assert.notEqual(c.archiveHash, a.archiveHash);
  const retry = receive(fresh1, t0 + 4000);
  assert.equal(retry.reused, true);
  assert.equal(retry.archiveHash, c.archiveHash);
  assert.equal(retry.changes.length, 0);
  const absent2 = absenceAt(t0 + 5000);
  assert.equal(absent2.signalId, absent1.signalId);
  const d = receive(absent2, t0 + 5000);
  assert.equal(d.changes[0].kind, 'withdrawn');
  assert.notEqual(d.changes[0].eventId, b.changes[0].eventId);
  const fresh2 = signal(bars(), {asOf: t0 + 6000});
  const e = receive(fresh2, t0 + 6000);
  assert.equal(e.changes[0].kind, 'confirmed');
  assert.notEqual(e.changes[0].eventId, c.changes[0].eventId);
  const latest = Runtime.createRepairPatternRuntime(x.options).read();
  assert.equal(latest.signals[0].signalId, first.signalId);
  assert.equal(latest.signals[0].validUntil, first.validUntil);
  assert.deepEqual(latest.changes.map(v => v.kind), ['confirmed','withdrawn','confirmed','withdrawn','confirmed']);
  assert.equal(new Set(latest.changes.map(v => v.eventId)).size, 5);
  assert.equal(latest.recordCount, 5);
  // A delayed failure from the first outage must not cancel the new state.
  const delayed = receive(absent1, t0 + 7000);
  assert.equal(delayed.signals[0].state, 'repair_confirmed');
  assert.equal(delayed.changes.length, 0);
  assert.equal(delayed.recordCount, 5);
});

test('a confirmed-to-candidate transition is a corrective observation and cannot imply a current participation plan', () => {
  const previous = signal(), candidate = signal(bars(false), {asOf: previous.evaluatedAt + 1000});
  assert.equal(candidate.state, 'repair_candidate');
  const state = R.reduceRepairSignal(R.emptyRepairState(), {signal: previous, asOf: previous.evaluatedAt}).state;
  const result = R.reduceRepairSignal(state, {signal: candidate, asOf: candidate.evaluatedAt});
  const event = result.events[0];
  assert.equal(event.kind, 'candidate');
  assert.equal(event.fromState, 'repair_confirmed');
  const message = P.repairChangeMessage(event);
  assert.equal(message.correction, true);
  assert.equal(message.planReviewEligible, false);
  assert.match(message.text, /原修复确认撤回/);
  assert.match(message.text, /参与草案需要重核/);
  const handoff = Producer.buildRepairAssistantHandoff(event);
  assert.equal(handoff.event.kind, 'correction');
  assert.equal(handoff.event.originalChangeKind, 'candidate');
  assert.equal(handoff.event.originalEventId, event.eventId);
  assert.equal(handoff.event.planReviewEligible, false);
  assert.equal(handoff.canNotify, false);
  const notice = Producer.createRepairPatternNotice({event, clock: () => candidate.evaluatedAt,
    readSignal: () => candidate, readSubscription: () => ({ok: true}), isAuthorized: () => true});
  assert.equal(notice.beforeSend().reason, 'assistant-policy-integration-pending');
  const initial = R.reduceRepairSignal(R.emptyRepairState(), {signal: candidate, asOf: candidate.evaluatedAt}).events[0];
  assert.equal(P.repairChangeMessage(initial).correction, false);
});

test('initial confirmed geometry with an independent risk never claims participation eligibility in the notice', () => {
  const current = signal(bars(), {riskFacts: [{id: 'original-stop', triggered: true,
    description: '原独立止损', knownAt: at(sessions[59])}]});
  assert.equal(current.state, 'repair_confirmed');
  assert.equal(current.eligibleForPlanReview, false);
  const event = R.reduceRepairSignal(R.emptyRepairState(), {signal: current, asOf: current.evaluatedAt}).events[0];
  const message = P.repairChangeMessage(event);
  assert.equal(message.planReviewEligible, false);
  assert.match(message.text, /计划审核条件未通过/);
  assert.doesNotMatch(message.text, /可交原参与计划检查/);
  assert.match(message.text, /风险处置优先/);
  assert.equal(Producer.buildRepairAssistantHandoff(event).event.planReviewEligible, false);
});

test('planning history rechecks real row content even when the supplied frozen fingerprint is unchanged', () => {
  const current = signal(), input = originalInput(current), now = current.evaluatedAt;
  const linked = {...input, repairRows: input.rows, repairRowsPriceBasis: 'unadjusted',
    repairRowsSource: current.source, repairRowsDataFingerprint: current.dataFingerprint};
  let calls = 0;
  const run = candidate => P.buildRepairResearchPlans({universe: [candidate], signals: [current], now,
    buildPlan(rows, options) { calls += rows.length; return NP.buildPlan(rows, options); }});
  assert.equal(run(linked).drafts.length, 1);
  const changed = input.rows.map((row, index) => index === 0 ? {...row, close: row.close + .01} : row);
  const future = [...input.rows, {...input.rows.at(-1), date: sessions[60], knownAt: at(sessions[60])}];
  const late = input.rows.map((row, index) => index === 0 ? {...row, knownAt: now + 1} : row);
  const incomplete = input.rows.map((row, index) => index === 59 ? {...row, complete: false} : row);
  for (const rows of [changed, future, late, incomplete]) {
    const rejected = run({...linked, repairRows: rows});
    assert.equal(rejected.drafts.length, 0);
    assert.equal(rejected.blocked[0].status, 'research-history-mismatch');
    assert.ok(rejected.blocked[0].historyVerificationReason);
  }
  assert.equal(run({...input, rows: changed}).drafts.length, 0, 'direct unadjusted input is checked too');
  assert.equal(calls, 1, 'unverified history never reaches the original planner');
});

test('identical history re-received later retains original signal expiry but uses its real planning receipt', () => {
  const current = signal(), input = originalInput(current), now = current.evaluatedAt + 60000;
  const rows = input.rows.map(row => ({...row, knownAt: now}));
  const linked = {...input, rows, history: {rows: input.rows, priceBasis: 'qfq', availableAt: current.availableAt},
    klineMetadata: {priceBasis: 'qfq'}};
  let received;
  const result = P.buildRepairResearchPlans({universe: [linked], signals: [current], now,
    buildPlan(universe, options) { received = universe[0]; return NP.buildPlan(universe, options); }});
  assert.equal(result.drafts.length, 1, JSON.stringify(result.blocked));
  assert.equal(received.history.rows, rows);
  assert.equal(received.history.availableAt, now);
  assert.equal(received.history.priceBasis, 'unadjusted');
  assert.equal(Object.hasOwn(received, 'klineMetadata'), false);
  assert.equal(result.drafts[0].repairSignal.availableAt, current.availableAt);
  assert.equal(result.drafts[0].validUntil, current.validUntil);
  assert.equal(linked.history.priceBasis, 'qfq');
});

test('an old notification cannot revive when identical research content recovers with a new occurrence', () => {
  const first = signal(), t0 = first.evaluatedAt;
  const firstResult = R.reduceRepairSignal(R.emptyRepairState(), {signal: first, asOf: t0});
  const absent = R.evaluateRepairPattern({code: first.code, rows: [], source: first.source,
    priceBasis: first.priceBasis, asOf: t0 + 1000, availabilityIssues: ['原行情不可得']});
  const second = R.reduceRepairSignal(firstResult.state, {signal: absent, asOf: t0 + 1000});
  const recovered = signal(bars(), {asOf: t0 + 2000});
  const third = R.reduceRepairSignal(second.state, {signal: recovered, asOf: t0 + 2000});
  assert.equal(recovered.signalId, first.signalId);
  assert.notEqual(third.events[0].eventId, firstResult.events[0].eventId);
  let latest = first, now = t0, scopes = [];
  const make = event => Producer.createRepairPatternNotice({event, clock: () => now,
    readSignal: () => latest, isAuthorized: () => true,
    readSubscription: (_signal, context) => {scopes.push(context.correction); return {ok: true};}});
  const old = make(firstResult.events[0]);
  assert.equal(old.beforeReview().ok, true);
  now = t0 + 1000; latest = second.state.byCode[first.code];
  assert.equal(old.beforeReview().ok, false);
  now = t0 + 2000; latest = third.state.byCode[first.code];
  assert.equal(old.beforeReview().ok, false);
  const newNotice = make(third.events[0]);
  assert.equal(newNotice.beforeReview().ok, true);
  assert.equal(newNotice.beforeSend().reason, 'assistant-policy-integration-pending');
  latest = {...latest, supports: [{id: 'forged', description: '篡改同ID证据'}]};
  assert.equal(newNotice.beforeReview().ok, false);
  assert.equal(scopes.every(flag => flag === false), true);
});

test('cached history adapter cannot silently replace an invalid explicit evidence clock with the batch receipt',()=>{
  const rows=bars(),now=at(sessions[59]),stock={code:'600000',name:'隔离研究'};
  rows[50].availableAt='invalid-clock';
  const input=Runtime.repairInputFromCachedBars({stock,rows,now,
    readMeta:{snapshot:{source:'em',adjust:'qfq',receivedAt:now}}});
  assert.equal(input.rows[50].knownAt,null);
  assert.equal(input.rows[50].complete,false);
  assert.ok(input.availabilityIssues.includes('历史K线显式可得时点无效'));
  assert.equal(signal(input.rows,input).eligibleForPlanReview,false);
});

test('actual planning history and original quote identity and basis cannot be masked by outer arguments',()=>{
  const current=signal(),input=originalInput(current),now=current.evaluatedAt;
  let reviewed=0;
  const run=candidate=>P.buildRepairResearchPlans({universe:[candidate],signals:[current],now,
    buildPlan(rows,options){reviewed+=rows.length;return NP.buildPlan(rows,options);}});
  const valid={...input,stock:{...input.stock,priceBasis:'unadjusted',symbol:current.code}};
  assert.equal(run(valid).drafts.length,1);
  for(const [patch,status] of [[{priceBasis:'qfq'},'price-basis-unverified'],[{symbol:'600001'},'reference-quote-unavailable']]){
    const rejected=run({...input,stock:{...input.stock,...patch}});
    assert.equal(rejected.drafts.length,0);
    assert.equal(rejected.blocked[0].status,status);
  }
  const rows=input.rows.map((row,i)=>i===20?{...row,code:'600001'}:row);
  const rejected=run({...input,rows});
  assert.equal(rejected.drafts.length,0);
  assert.equal(rejected.blocked[0].status,'research-history-mismatch');
  assert.equal(reviewed,1);
});
test('cached daily evidence with a conflicting explicit security identity cannot reach shape confirmation',()=>{
  const now=at(sessions[59]),stock={code:'600000',name:'隔离研究'},rows=bars();
  const metadata={source:'em',adjust:'unadjusted',receivedAt:now,amountUnit:'CNY'};
  for(const patch of [{code:'600001'},{symbol:'600001'},{code:'600000',symbol:'600001'}]){
    const input=Runtime.repairInputFromCachedBars({stock,rows,now,readMeta:{snapshot:{...metadata,...patch}}});
    assert.ok(input.availabilityIssues.includes('历史K线缓存证券身份冲突'));
    assert.ok(input.rows.every(row=>row.complete===false&&row.knownAt===null));
    assert.equal(signal(input.rows,input).eligibleForPlanReview,false);
  }
  const input=Runtime.repairInputFromCachedBars({stock,rows,now,readMeta:{snapshot:{...metadata,code:'600000'}}});
  assert.equal(signal(input.rows,input).state,'repair_confirmed');
});

test('cached daily amount defaults never hide explicit incompatible units or estimated amounts', () => {
  const now=at(sessions[59]),stock={code:'600000',name:'隔离研究'};
  const meta={snapshot:{source:'em',adjust:'unadjusted',receivedAt:now,amountUnit:'CNY',amountMethod:'reported'}};
  for(const unit of ['USD','CNY_THOUSANDS','万元']){
    const rows=bars(); rows[50].amountUnit=unit;
    const input=Runtime.repairInputFromCachedBars({stock,rows,now,readMeta:meta});
    assert.equal(input.rows[50].amountUnit,unit);
    assert.equal(input.rows[50].amount,null);
    assert.equal(rows[50].amount,8e7);
    const checked=signal(input.rows,input);
    assert.equal(checked.state,'insufficient_evidence');
    assert.equal(checked.eligibleForPlanReview,false);
    assert.ok(checked.missingEvidence.includes('K线成交量或成交额单位冲突'));
  }
  const estimated=bars(); estimated[50].amountMethod='estimated';
  const rejected=Runtime.repairInputFromCachedBars({stock,rows:estimated,now,readMeta:meta});
  assert.equal(rejected.rows[50].amountMethod,'estimated');
  assert.equal(rejected.rows[50].amount,null);
  assert.equal(signal(rejected.rows,rejected).eligibleForPlanReview,false);
  const clean=bars(); clean[50].amountUnit='CNY'; clean[50].amountMethod='reported';
  const accepted=Runtime.repairInputFromCachedBars({stock,rows:clean,now,readMeta:meta});
  assert.equal(accepted.rows[50].amount,8e7);
  assert.equal(accepted.rows[49].amountUnit,'CNY');
  assert.equal(signal(accepted.rows,accepted).state,'repair_confirmed');
});

test('duplicate original plan input cannot choose the favourable quote by input order', () => {
  const current=signal(),good=originalInput(current),now=current.evaluatedAt;
  const conflicting={...good,stock:{...good.stock,symbol:'600001'}};
  const incompatible={...good,rowsPriceBasis:'qfq'};
  for(const universe of [[good,conflicting],[conflicting,good],[good,incompatible],[incompatible,good],[good,good]]){
    const checked=P.buildRepairResearchPlans({universe,signals:[current],now,
      buildPlan(rows){assert.equal(rows.length,0);return {picked:[]};}});
    assert.equal(checked.drafts.length,0);
    assert.equal(checked.blocked.length,1);
    assert.equal(checked.blocked[0].status,'reference-quote-conflict');
    assert.equal(checked.blocked[0].canReview,false);
  }
  assert.equal(P.buildRepairResearchPlans({universe:[good],signals:[current],now,buildPlan:NP.buildPlan}).drafts.length,1);
});

test('cached repair drafts must retain the original evidence clock and exact validity', () => {
  const current = signal(), now = current.evaluatedAt;
  const research = P.buildRepairResearchPlans({universe: [originalInput(current)], signals: [current], now, buildPlan: NP.buildPlan});
  assert.equal(research.drafts.length, 1);
  const draft = research.drafts[0];
  const cases = [
    [draft, now - 1],
    [{...draft, validUntil: undefined}, now],
    [{...draft, validUntil: String(current.validUntil)}, now],
    [{...draft, validUntil: current.validUntil + 86400000}, now],
    [{...draft, validUntil: current.validUntil + 86400000}, current.validUntil],
    [draft, current.validUntil]
  ];
  for (const [cached, cutoff] of cases) {
    const original = {drafts: [cached]};
    const snapshot = JSON.stringify(original);
    const checked = P.reconcileRepairPlans(original, [current], {now: cutoff});
    assert.equal(checked.drafts[0].status, 'invalidated');
    assert.equal(checked.drafts[0].canParticipate, false);
    assert.equal(checked.drafts[0].canTrade, false);
    assert.equal(checked.drafts[0].canNotify, false);
    assert.deepEqual(checked.drafts[0].entry, draft.entry);
    assert.equal(checked.drafts[0].stop, draft.stop);
    assert.equal(checked.drafts[0].target, draft.target);
    assert.equal(checked.updates.length, 1);
    assert.equal(P.reconcileRepairPlans(checked, [current], {now: cutoff}).updates.length, 1);
    assert.equal(JSON.stringify(original), snapshot);
  }
  for (const cutoff of [now, current.validUntil - 1]) {
    const checked = P.reconcileRepairPlans(research, [current], {now: cutoff});
    assert.equal(checked.drafts[0].status, 'research-draft');
    assert.equal(checked.updates.length, 0);
    assert.equal(checked.drafts[0].canTrade, false);
  }
});
