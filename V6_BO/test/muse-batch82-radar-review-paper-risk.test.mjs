import test from 'node:test';
import assert from 'node:assert/strict';
import { radarView, receiverView, capitalPolicyView, reviewView, learningView } from '../public/nova/muse-wiring-batch14.mjs';
import { holdingsView, riskCenterView } from '../public/nova/muse-wiring-batch15.mjs';
import { paperView } from '../public/nova/muse-wiring-batch10.mjs';

const NOW = { now: '2026-12-19T10:00:00+08:00' };

test('batch82 雷达 C38/FD124-131: 坏代码/模拟行/未来生成时点不 ready，正常行不误杀', () => {
  assert.equal(radarView({ rows: [{ code: '600000', condition: 'speed', value: 2 }] }, NOW).state, 'ready');
  assert.equal(radarView({ rows: [{ code: 'ABC', condition: 'x', value: 999 }] }, NOW).state, 'error');
  assert.equal(radarView({ rows: [{ code: 600000, condition: 'x' }] }, NOW).count, 0);
  assert.equal(radarView({ rows: [{ code: '600000', condition: 'x', simulated: true }] }, NOW).state, 'error');
  assert.equal(radarView({ generatedAt: '2099-01-01', rows: [{ code: '600000', condition: 'x' }] }, NOW).state, 'error');
  const stale = radarView({ batches: [{ at: '2026-12-18T10:00:00+08:00', expiresAt: '2026-12-18T11:00:00+08:00' }], rows: [{ code: '600000', condition: 'x', value: 1 }] }, NOW);
  assert.equal(stale.state, 'partial'); assert.equal(stale.count, 1);
  assert.equal(radarView(null).state, 'error');
  const rc = receiverView({ result: { receiver: { status: 'on', revision: -1, preferences: { minimumPriority: 999 } } } });
  assert.equal(rc.state, 'partial'); assert.equal(rc.revision, '—'); assert.equal(rc.minimumPriority, '—');
  assert.equal(capitalPolicyView({ result: { mode: 'simulated', researchOnly: false, canTrade: true } }).canTrade, '否（模拟/演示）');
});

test('batch82 复盘 REVIEW/FD152-158: 未来日/坏代码/越域窗口不进 observed，正常不误杀', () => {
  const ok = reviewView({ result: { day: '2026-12-18', rows: [{ code: '600000', price: 10, windows: [{ change: 1.2 }, { change: 0 }] }] } }, NOW);
  assert.equal(ok.state, 'ready'); assert.equal(ok.rows[0].windows.observed.length, 1);
  assert.equal(reviewView({ result: { day: '2099-01-01', rows: [{ code: '600000' }] } }, NOW).state, 'error');
  assert.equal(reviewView({ result: { day: '2026-02-30', rows: [{ code: '600000' }] } }, NOW).state, 'error');
  const bad = reviewView({ result: { day: '2026-12-18', rows: [{ code: 'XX', price: -5, windows: [{ change: 999 }] }] } }, NOW);
  assert.equal(bad.state, 'error'); assert.equal(bad.count, 0);
  const win = reviewView({ result: { day: '2026-12-18', rows: [{ code: '600000', windows: [{ change: 99999 }, { change: 'abc' }, { change: -150 }] }] } }, NOW);
  assert.equal(win.rows[0].windows.observed.length, 0);
  assert.equal(win.rows[0].windows.unvaluable.length, 3);
  assert.equal(reviewView({ result: { day: '2026-12-18', asOf: '2099-01-01', rows: [{ code: '600000' }] } }, NOW).state, 'error');
  assert.equal(reviewView(null).state, 'error');
  assert.equal(learningView({ status: 'ok', success: true, source: 'mock', rows: [] }).success, false);
  assert.equal(learningView(null).state, 'error');
});

test('batch82 持仓风控 C08/FD101-115+FN091: 负持仓/越域阈值不显数，风险中心无证据不报等级', () => {
  const ok = holdingsView({ items: [{ code: '600000', qty: 100 }], summary: { capital: 0, positionPct: 10 }, cfg: { maxPosPct: 20, stopPct: 8 } });
  assert.equal(ok.state, 'ready'); assert.equal(ok.capital, '0'); assert.equal(ok.maxPosPct, '20');
  assert.equal(holdingsView({ items: [{ code: '600000', qty: -100 }], summary: { capital: 10000 } }).state, 'error');
  const cfg = holdingsView({ items: [], summary: { capital: 10000, positionPct: 999 }, cfg: { maxPosPct: 999, stopPct: -8 } });
  assert.equal(cfg.positionPct, '—'); assert.equal(cfg.maxPosPct, '—'); assert.equal(cfg.stopPct, '—');
  assert.ok(cfg.invalid.includes('maxPosPct'));
  assert.equal(holdingsView(null).state, 'error');
  assert.equal(riskCenterView({ route: '/api/research/risk-center', day: '2026-12-18', riskLevel: 'low', evidenceCount: 3 }, NOW).state, 'ready');
  assert.equal(riskCenterView({ day: '2099-01-01', riskLevel: 'low', evidenceCount: 3 }, NOW).riskLevel, 'unknown');
  assert.equal(riskCenterView({ day: '2026-12-18', riskLevel: 'high', evidenceCount: -5 }, NOW).state, 'error');
  assert.equal(riskCenterView({ day: '2026-12-18', riskLevel: 'low', evidenceCount: 0 }, NOW).state, 'error');
  assert.equal(riskCenterView({ day: '2026-12-18', riskLevel: 'unknown', evidenceCount: 0 }, NOW).state, 'ready');
});

test('batch82 模拟盘 C10: 两边一致也不能洗白未来日/负金额/坏持仓/重复成交', () => {
  const fp = 'a'.repeat(64);
  const mk = (over = {}, top = {}) => {
    const ce = { status: 'reconciled', accountId: 'pool', day: '2026-12-18', checkedAt: 1766000000000, revision: 3, fingerprint: fp, canTrade: false, ...(over.ce || {}) };
    return { name: 'A', accountId: 'pool', equity: 100, marketValue: 95, initial: 100, totalPnl: 0, totalPct: 0, ...top,
      accounting: { status: 'reconciled', availableCash: 5, reservedCash: 0, cash: 5, positions: [{ code: '600000', shares: 100 }], cashEvidence: ce, ...over.acc } };
  };
  const run = (a, b = a) => paperView({ paper: { pool: a } }, { paper: { pool: b } })[0];
  assert.equal(run(mk()).state, 'ready');
  assert.equal(run(mk()).initial, 100);
  assert.equal(run(mk({ ce: { day: '2099-01-01' } })).state, 'conflict');
  assert.equal(run(mk({ acc: { availableCash: -5, cash: -5 } }, { equity: 90 })).state, 'conflict');
  assert.equal(run(mk({}, { equity: -100, marketValue: -105 })).state, 'conflict');
  assert.equal(run(mk({ acc: { positions: [{ code: 'XX', shares: 100 }] } })).state, 'conflict');
  assert.equal(run(mk({ acc: { positions: [{ code: '600000', shares: 100 }, { code: '600000', shares: 100 }] } })).state, 'conflict');
  assert.equal(run(mk({}, { trades: [{ id: 't1', code: '600000' }, { id: 't1', code: '600000' }] })).state, 'conflict');
  assert.equal(run(mk({ ce: { checkedAt: 1 } })).state, 'conflict');
  assert.equal(run(mk({}, { totalPct: 99999 })).state, 'conflict');
  assert.equal(run(mk({}, { trades: [{ id: 't1', code: '600000' }] }), mk()).state, 'partial');
});
