// batch68 P1-B 对账35/策略健康39 + EV14/FN047 修复回归（原反例复跑）
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatch423 } from '../public/nova/muse-semantics-423.mjs';
import { reconcileLedgers } from '../public/nova/takeover-04.mjs';
import { strategyHealth, updateWeight, reviewEvidence, normalizeWeights, reviewWindows } from '../public/nova/takeover-05.mjs';
import { deriveCoreInputs } from '../public/nova/muse-core-chain.mjs';
import { dispatchBinding } from '../public/nova/muse-wiring-runtime.mjs';

const fp = 'a'.repeat(64);
const L = (o = {}) => ({ account: 'A', date: '2026-12-18', revision: 1, fingerprint: fp,
  status: 'reconciled', cash: 100, availableCash: 80, reservedCash: 20, equity: 1000,
  marketValue: 900, positions: [{ code: '600000', shares: 100, cost: 9, available: 100 }], ...o });

test('EV14 errorText 真实错误文本 partial,哨兵/空缺项拒绝', () => {
  assert.equal(dispatch423('EV14', { missingItems: ['x'], errorText: 'upstream timeout', cause: 'c', impact: 'i', recheckCondition: 'r' }).state, 'partial');
  assert.equal(dispatch423('EV14', { missingItems: [], errorText: 'none', cause: 'c', impact: 'i', recheckCondition: 'r' }).state, 'rejected');
  assert.equal(dispatch423('EV14', { missingItems: ['x'], error: 'upstream timeout', cause: 'c', impact: 'i', recheckCondition: 'r' }).state, 'rejected');
});
test('FN047 精简设备行 partial,强拒绝/强身份仍拒', () => {
  assert.equal(dispatch423('FN047', { route: '/api/lock/devices', count: 1, devices: [{ id: 'd1' }] }).state, 'partial');
  assert.equal(dispatch423('FN047', { route: '/api/lock/devices', count: 1, devices: [{ id: 'd1', status: 'error' }] }).state, 'rejected');
  assert.equal(dispatch423('FN047', { route: '/api/lock/devices', count: 1, devices: [{ bindingId: 'OTHER', role: 'edit' }] }).state, 'rejected');
});
test('对账:同股多批次成本/可卖不再吞', () => {
  const a = L({ positions: [{ code: '600000', shares: 100, cost: 9, available: 100 }, { code: '600000', shares: 100, cost: 99, available: 0 }] });
  const b = L({ positions: [{ code: '600000', shares: 200, cost: 9, available: 100 }] });
  assert.equal(reconcileLedgers(a, b).ok, false);
  const c = L({ positions: [{ code: '600000', shares: 100, cost: 9, available: 60 }, { code: '600000', shares: 100, cost: 11, available: 40 }] });
  const d = L({ positions: [{ code: '600000', shares: 200, cost: 10, available: 100 }] });
  assert.equal(reconcileLedgers(c, d).ok, true, '加权成本等价应平');
});
test('对账:一分差必冲突,负数/空仓市值/别名影子/对象账户拒绝', () => {
  assert.equal(reconcileLedgers(L({ cash: 0.03, availableCash: 0.03, reservedCash: 0, equity: 900.03 }),
    L({ cash: 0.02, availableCash: 0.02, reservedCash: 0, equity: 900.02 })).ok, false);
  assert.equal(reconcileLedgers(L({ reservedCash: -50, availableCash: 150 }), L({ reservedCash: -50, availableCash: 150 })).ok, false);
  assert.equal(reconcileLedgers(L({ positions: [] }), L({ positions: [] })).ok, false, '空仓但市值900');
  assert.equal(reconcileLedgers(L({ accountId: 'B' }), L({ accountId: 'C' })).ok, false);
  assert.equal(reconcileLedgers(L({ account: { id: 1 } }), L({ account: { id: 2 } })).ok, false);
  assert.equal(reconcileLedgers(L({ positions: [{ shares: 100, cost: 9 }] }), L({ positions: [{ shares: 100, cost: 9 }] })).ok, false, '无code');
});
test('对账:合法冻结可对,指纹大小写等价,status缺失不平', () => {
  const f = () => L({ frozenCash: 20, positions: [{ code: '600000', shares: 100, cost: 9, available: 0, frozen: 100 }] });
  assert.equal(reconcileLedgers(f(), f()).ok, true);
  assert.equal(reconcileLedgers(L(), L({ fingerprint: 'A'.repeat(64) })).ok, true);
  const noStatus = L(); delete noStatus.status;
  assert.equal(reconcileLedgers(noStatus, L()).ok, false);
  assert.equal(reconcileLedgers(L(), L()).ok, true);
});
test('C27/SYS29 自报不再过', () => {
  assert.equal(dispatchBinding('C27', { ledgers: [{ kind: 'foo' }, { kind: 'bar' }] }).state, 'rejected');
  assert.equal(dispatchBinding('SYS29', { cash: 900, marketValue: 100, equity: 1000, positionPct: 1, maxPositionPct: 50 }).state, 'rejected');
  assert.equal(dispatchBinding('SYS29', { cash: 900, marketValue: 100, equity: 1000, positionPct: 10, maxPositionPct: 50 }).state, 'executed');
});
test('策略健康:中位数偶数/无效占比/域外/溢出', () => {
  const h = strategyHealth([...Array(15).fill(0), ...Array(15).fill(10), null, NaN]);
  assert.equal(h.median, 5); assert.equal(h.invalid, 2); assert.ok(h.invalidRatio > 0);
  assert.equal(strategyHealth(Array(30).fill(1e308)).health, 'unknown');
  assert.equal(strategyHealth(Array(30).fill(-150)).health, 'unknown');
  assert.equal(normalizeWeights({ a: 1e308, b: 1e308 }).value.a, 0.5);
  assert.equal(reviewWindows([10, 11], 0, [1, 1]).kind, 'missing');
});
test('updateWeight/reviewEvidence 垃圾入参拒绝', () => {
  assert.equal(updateWeight(0.5, 10, { samples: 0, minSamples: NaN }).kind, 'missing');
  assert.equal(updateWeight(0.5, 10, { samples: 0, minSamples: -1 }).kind, 'missing');
  const ev = reviewEvidence({ code: '600000', signalDate: '2026-01-02GARBAGE', window: 'T+0', returnPct: -150, source: 'x' });
  assert.equal(ev.complete, false);
});
test('reviewReturns 固定期限组装去重', () => {
  const rows = Array.from({ length: 35 }, (_, i) => ({ code: String(600000 + i), freezeHash: 'h' + i,
    windows: [{ days: 5, change: i % 2 ? 2 : -1 }, { days: 1, change: 9 }] }));
  const d = deriveCoreInputs({ code: '600000', role: 'edit', today: '2026-12-19',
    pickReviewPayload: { result: { day: '2026-12-12', rows } } });
  assert.equal(d.reviewReturns.length, 35);
  assert.equal(d.reviewReturnsMeta.horizonDays, 5);
  assert.equal(strategyHealth(d.reviewReturns).total, 35);
});
