import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateScreenProfile, runScreeningFunnel, runProviderChain,
  consensusByFamily, createRunLedgerEntry, evaluateRunLedger,
  applyRedFlagCap,
} from '../public/nova/muse-distill13-screening.mjs';

const profile = {
  id: 'demo', family: 'value',
  hardFilters: [{ field: 'pe', op: '<=', value: 20 }],
  factors: [
    { field: 'roe', weight: 2, curve: [[0, 0], [10, 50], [20, 100]] },
    { field: 'volRatio', weight: 1, required: false,
      curve: [[0, 0], [1, 50], [2, 100]] },
  ],
  sectorBucket: { field: 'sector', maxPerBucket: 1 },
  redFlagCap: { cap: 35, severities: ['major'] },
  topN: 10,
};
const snapshot = {
  snapshotId: 's1', sourceId: 'tencent', asOf: '2026-12-18T15:00:00+08:00',
  fetchedAt: '2026-12-18T15:00:05+08:00', expectedCount: 5,
  independence: 'independent',
  rows: [
    { code: '600000', pe: 10, roe: 20, volRatio: 2, sector: 'bank' },
    { code: '600001', pe: 10, roe: 18, volRatio: 2, sector: 'bank' },
    { code: '600002', pe: 30, roe: 20, volRatio: 2, sector: 'tech' },
    { code: '600003', roe: 20, volRatio: 2, sector: 'tech' },
    { code: '600004', pe: 10, sector: 'tech' },
  ],
};

test('profile validation rejects bad curve/weights', () => {
  assert.equal(validateScreenProfile(profile).ok, true);
  assert.equal(validateScreenProfile({ id: 'x' }).ok, false);
});

test('funnel: missing hard-filter field is undecided, not fail', () => {
  const r = runScreeningFunnel({ snapshot, profile });
  assert.equal(r.ok, true);
  assert.equal(r.signal, false);
  assert.equal(r.funnel.universe, 5);
  assert.equal(r.funnel.hardFailed, 1);        // 600002 pe 超限
  assert.equal(r.funnel.hardUndecided, 1);     // 600003 缺 pe
  assert.equal(r.funnel.scoreUndecided, 1);    // 600004 缺必填 roe
  assert.equal(r.selected.length, 1);          // 行业桶上限 1
  assert.equal(r.selected[0].code, '600000');
  assert.equal(r.overflow[0].overflowReason, 'sector-cap:bank');
  assert.equal(r.snapshot.coverage, 1);
});

test('red flag hard cap enforced in code, unevidenced flag disclosed', () => {
  const r = runScreeningFunnel({
    snapshot, profile,
    redFlagsByCode: {
      '600000': [{ severity: 'major', source: 'cninfo',
                   asOf: '2026-12-18' }],
      '600001': [{ severity: 'major' }],
    },
  });
  const capped = [...r.selected, ...r.overflow]
    .find((x) => x.code === '600000');
  assert.equal(capped.score, 35);
  assert.equal(capped.capped, true);
});

test('red flag cap malformed config: undecided, no throw, no pass-through (red17 N5)', () => {
  const flags = [{ severity: 'major', source: 'cninfo',
                   asOf: '2026-12-18' }];
  const badConfigs = [
    35, '35', true, false, 0, '', [], {},
    { cap: '35', severities: ['major'] },
    { cap: NaN, severities: ['major'] },
    { cap: Infinity, severities: ['major'] },
    { cap: 35 }, { cap: 35, severities: 'major' },
    { cap: 35, severities: [] }, { cap: 35, severities: [123] },
    { cap: 35, severities: [''] }, { cap: 35, severities: [null] },
    { get cap() { throw new Error('boom'); }, severities: ['major'] },
    { cap: 35, get severities() { throw new Error('boom'); } },
  ];
  for (const cfg of badConfigs) {
    const r = applyRedFlagCap(90, flags, cfg);   // 不得抛错
    assert.equal(r.score, null, `cfg=${String(cfg)} 不得原样放行分数`);
    assert.equal(r.undecided, true);
    assert.equal(r.verdict, '未判定');
    assert.equal(r.capped, false);
    assert.equal(r.note, 'red-flag-cap-config-invalid-undecided');
  }
  // 畸形红旗入参 / 非法分数同样未判定不抛错
  for (const badFlags of ['major', {}, 42, true]) {
    const r = applyRedFlagCap(90, badFlags, profile.redFlagCap);
    assert.equal(r.score, null);
    assert.equal(r.undecided, true);
  }
  assert.equal(applyRedFlagCap(NaN, flags, profile.redFlagCap).score, null);
  assert.equal(applyRedFlagCap('90', flags, profile.redFlagCap).undecided, true);
  // 未配置（null/undefined）是合法可选，分数照常通过
  assert.equal(applyRedFlagCap(90, flags, null).score, 90);
  assert.equal(applyRedFlagCap(90, flags, undefined).score, 90);
  // 合法配置行为不变：有证据封顶、无红旗通过
  assert.equal(applyRedFlagCap(90, flags, profile.redFlagCap).score, 35);
  assert.equal(applyRedFlagCap(90, [], profile.redFlagCap).score, 90);
  assert.equal(applyRedFlagCap(90, null, profile.redFlagCap).score, 90);
  // profile 校验与 applyRedFlagCap 同一口径
  for (const cfg of [35, false, { cap: 35, severities: [123] },
                     { cap: 35, severities: 'major' }]) {
    const v = validateScreenProfile({ ...profile, redFlagCap: cfg });
    assert.equal(v.ok, false);
    assert.ok(v.errors.includes('redFlagCap-bad'));
  }
  // 漏斗：畸形配置整批拒绝；单股畸形红旗降未判定、不入选不排名
  const badProfile = runScreeningFunnel({
    snapshot, profile: { ...profile, redFlagCap: 35 } });
  assert.equal(badProfile.ok, false);
  assert.equal(badProfile.signal, false);
  const r = runScreeningFunnel({
    snapshot, profile, redFlagsByCode: { '600000': 'major' } });
  assert.equal(r.ok, true);
  assert.ok(![...r.selected, ...r.overflow]
    .some((x) => x.code === '600000'));
  const und = r.undecided.find((x) => x.code === '600000');
  assert.ok(und);
  assert.equal(und.score, null);
  assert.equal(und.capNote, 'red-flags-invalid-undecided');
});

test('optional factor missing renormalizes with disclosure', () => {
  const snap = { ...snapshot, rows: [
    { code: '600010', pe: 5, roe: 10, sector: 'x' }] };
  const r = runScreeningFunnel({ snapshot: snap, profile });
  assert.equal(r.selected[0].score, 50);
  assert.equal(r.selected[0].scoring.renormalized, true);
  assert.ok(r.selected[0].scoring.weightCoverage < 1);
});

test('provider chain: capability skip, empty/timeout/failure distinct', async () => {
  const r = await runProviderChain([
    { id: 'a', fields: ['other'], fetch: async () => [{ code: '1' }] },
    { id: 'b', fields: ['quote'], fetch: async () => [] },
    { id: 'c', fields: ['quote'],
      fetch: () => new Promise((res) => setTimeout(() => res([1]), 50)) },
    { id: 'd', fields: ['quote'], independence: 'independent',
      fetch: async () => [{ code: '600000' }] },
  ], { field: 'quote', timeoutMs: 10 });
  assert.equal(r.ok, true);
  assert.equal(r.providerId, 'd');
  assert.deepEqual(r.attempts.map((a) => a.status), [
    'skipped-capability-undeclared', 'empty-not-success',
    'timeout', 'success']);
});

test('provider chain: compliance block does not fallback, all-down no fake empty', async () => {
  const blocked = await runProviderChain([
    { id: 'a', fields: ['quote'], fetch: async () => {
        const e = new Error('tier-not-allowed'); e.compliance = true; throw e;
      } },
    { id: 'b', fields: ['quote'], fetch: async () => [{ code: '1' }] },
  ], { field: 'quote' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'compliance-blocked-no-fallback');
  const down = await runProviderChain([
    { id: 'a', fields: ['quote'], fetch: async () => { throw new Error('x'); } },
  ], { field: 'quote' });
  assert.equal(down.ok, false);
  assert.equal(down.rows, null);
});

test('consensus: same family counts one vote', () => {
  const mk = (family, id) => ({ ok: true, family, profileId: id,
    selected: [{ code: '600000' }] });
  const c = consensusByFamily([mk('value', 'a'), mk('value', 'b'),
                               mk('trend', 'c')]);
  assert.equal(c[0].familyVotes, 2);
  assert.equal(c[0].signal, false);
});

test('ledger: next_open entry, limit-up disclosed, missing pending', () => {
  const funnel = runScreeningFunnel({ snapshot, profile });
  const entry = createRunLedgerEntry(funnel,
    { runId: 'r1', confirmedAt: '2026-12-18T15:01:00+08:00' });
  assert.equal(entry.ok, true);
  assert.throws(() => { entry.picks.push({}); });
  const ev = evaluateRunLedger(entry, {
    '600000': { nextOpen: 10, closes: { 5: 11 } },
  }, { horizons: [5, 10], costRate: 0.001, benchmark: { 5: 0.02 } });
  assert.equal(ev.picks[0].horizons[5].status, 'evaluated');
  assert.ok(Math.abs(ev.picks[0].horizons[5].excessReturn - 0.079) < 1e-9);
  assert.equal(ev.picks[0].horizons[10].status, 'pending');
  const lu = evaluateRunLedger(entry, {
    '600000': { nextOpen: 11, nextOpenLimitUp: true, closes: { 5: 12 } },
  }, { horizons: [5] });
  assert.equal(lu.picks[0].status, 'untradable-limit-up-disclosed');
});
