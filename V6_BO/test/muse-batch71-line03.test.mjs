// batch71 线3：FN038/FN043/FN046/动作回读必填键/study extra 原反例复跑
import test from 'node:test';
import assert from 'node:assert/strict';
import { repairPositionsPlan, settleCheck, riskEvidenceStatus,
  actionReadbackCheck, validateStudyExtra, dispatchLine03 }
  from '../public/nova/muse-batch71-line03.mjs';

const H = 'a'.repeat(64), H2 = 'b'.repeat(64);

test('FN038 垃圾持仓/空ledger/无账户不再 partial', () => {
  assert.equal(repairPositionsPlan({ account: 'A',
    positions: [{ code: 'X', shares: -5, cost: -1 }, { code: '600000', shares: 100 }],
    ledger: {} }).state, 'missing'); // ledger.positions 真源缺失
  assert.equal(repairPositionsPlan({ positions: [], ledger: { positions: [] } }).state, 'missing');
  assert.equal(repairPositionsPlan({ account: 'A', positions: [{ code: 'X', shares: -5, cost: 1 }],
    ledger: { positions: [] } }).state, 'rejected');
  assert.equal(repairPositionsPlan({ account: 'A', positions: [{ code: '600000', shares: 100 }],
    ledger: { positions: [] } }).state, 'missing'); // cost 缺失不填零
});

test('FN038 差异计划:幻影/缺失/调整逐项,平衡为空计划', () => {
  const r = repairPositionsPlan({ account: 'A',
    positions: [{ code: '600000', shares: 100, cost: 9, available: 100 },
                { code: '000001', shares: 50, cost: 10, available: 50 }],
    ledger: { positions: [{ code: '600000', shares: 200, cost: 10, available: 200 },
                          { code: '300750', shares: 10, cost: 20, available: 10 }],
              cash: 100, marketValue: 2200, equity: 2300 } });
  assert.equal(r.state, 'partial'); assert.equal(r.diffCount, 3);
  const by = Object.fromEntries(r.plan.map(x => [x.code, x]));
  assert.equal(by['600000'].type, 'adjust'); assert.equal(by['600000'].deltaQty, 100);
  assert.equal(by['600000'].deltaCostAmount, 1100);
  assert.equal(by['000001'].type, 'remove-phantom');
  assert.equal(by['300750'].type, 'add-missing');
  const bal = repairPositionsPlan({ account: 'A',
    positions: [{ code: '600000', shares: 100, cost: 9, available: 60 },
                { code: '600000', shares: 100, cost: 11, available: 40 }],
    ledger: { positions: [{ code: '600000', shares: 200, cost: 10, available: 100 }] } });
  assert.equal(bal.balanced, true); assert.equal(bal.plan.length, 0);
});

test('FN038 ledger勾稽不平/空仓市值非零拒绝,回读全等才executed', () => {
  const bad = { account: 'A', positions: [],
    ledger: { positions: [], cash: 0, marketValue: 900, equity: 900 } };
  assert.equal(repairPositionsPlan(bad).state, 'rejected');
  const ok = { account: 'A', positions: [{ code: '600000', shares: 100, cost: 9 }],
    ledger: { positions: [{ code: '600000', shares: 200, cost: 10 }] } };
  assert.equal(repairPositionsPlan({ ...ok, readback: { account: 'A' } }).state, 'rejected');
  assert.equal(repairPositionsPlan({ ...ok, readback: { account: 'A',
    positions: [{ code: '600000', shares: 200, cost: 10 }] } }).state, 'executed');
  assert.equal(repairPositionsPlan({ ...ok, readback: { account: 'B',
    positions: [{ code: '600000', shares: 200, cost: 10 }] } }).state, 'rejected');
});

test('FN043 仅equity+date不构成勾稽,全矛盾拒绝', () => {
  assert.equal(settleCheck({ account: 'A', equity: 100, date: '2026-12-18' }).state, 'missing');
  assert.equal(settleCheck({ account: 'A', equity: 999999, date: '2026-12-18',
    cash: 0, marketValue: 0 }).state, 'rejected');
  assert.equal(settleCheck({ account: 'A', equity: 100.001, date: '2026-12-18',
    cash: 100.001, marketValue: 0 }).state, 'rejected'); // 亚分
  assert.equal(settleCheck({ account: 'A', equity: 100, date: '2099-01-01', today: '2026-12-19',
    cash: 100, marketValue: 0 }).state, 'rejected'); // 未来结算
});

test('FN043 现金+流量+持仓三重勾稽', () => {
  const good = { account: 'A', date: '2026-12-18', today: '2026-12-19',
    equity: 1000, cash: 100, marketValue: 900,
    prevEquity: 950, pnl: 60, fees: 10, netInflow: 0,
    positions: [{ code: '600000', shares: 100, cost: 9, price: 9 }] };
  assert.equal(settleCheck(good).state, 'partial');
  assert.equal(settleCheck({ ...good, pnl: -50 }).state, 'rejected');
  assert.equal(settleCheck({ ...good, fees: undefined }).state, 'missing'); // 流量项不齐
  assert.equal(settleCheck({ ...good,
    positions: [{ code: '600000', shares: 100, cost: 9, price: 8 }] }).state, 'rejected');
  assert.equal(settleCheck({ ...good, kind: 'foo' }).state, 'rejected');
});

test('FN043 回读仅account对、equity/date错不再executed', () => {
  const good = { account: 'A', date: '2026-12-18', today: '2026-12-19',
    equity: 100, cash: 100, marketValue: 0 };
  assert.equal(settleCheck({ ...good,
    readback: { account: 'A', equity: 1, date: '2020-01-01' } }).state, 'rejected');
  assert.equal(settleCheck({ ...good, readback: { account: 'A', date: '2026-12-18',
    equity: 100, cash: 100, marketValue: 0 } }).state, 'executed');
});

test('FN046 仅account不构成齐备,缺项逐项清单', () => {
  assert.equal(riskEvidenceStatus({ account: 'A' }).state, 'missing');
  const r = riskEvidenceStatus({ account: 'A', asOf: '2026-12-19',
    requiredEvidence: ['limits', 'positions', 'cash'],
    evidence: [{ id: 'e1', type: 'limits', status: 'verified', hash: H, date: '2026-12-18' },
               { id: 'e2', type: 'positions', status: 'present', date: '2026-12-18' }] });
  assert.equal(r.state, 'missing');
  assert.deepEqual(r.missingTypes, ['positions', 'cash']); // positions 无 hash 未绑定
  assert.equal(r.checklist[0].present, true);
});

test('FN046 齐备/过期/串账户/自报矛盾/重复', () => {
  const base = { account: 'A', asOf: '2026-12-19', requiredEvidence: ['limits', 'cash'],
    evidence: [{ id: 'e1', type: 'limits', status: 'verified', hash: H, date: '2026-12-18' },
               { id: 'e2', type: 'cash', status: 'ready', hash: H2, date: '2026-12-18', expiresAt: '2026-12-31' }] };
  const ok = riskEvidenceStatus(base);
  assert.equal(ok.state, 'partial'); assert.equal(ok.complete, true);
  assert.equal(riskEvidenceStatus({ ...base, complete: false }).state, 'rejected');
  assert.equal(riskEvidenceStatus({ ...base, evidence: [base.evidence[0],
    { ...base.evidence[1], expiresAt: '2026-12-01' }] }).state, 'missing');
  assert.equal(riskEvidenceStatus({ ...base, evidence: [base.evidence[0],
    { ...base.evidence[1], account: 'B' }] }).state, 'rejected');
  assert.equal(riskEvidenceStatus({ ...base, evidence: [...base.evidence,
    { id: 'e1', type: 'cash', status: 'ready', hash: H }] }).state, 'rejected');
});

test('动作回读:必填键全等,任一键相等不再verified', () => {
  const plan = { code: '600000', qty: 100, cost: 9 };
  assert.equal(actionReadbackCheck('add', plan, { code: '600000' }).verified, false);
  assert.deepEqual(actionReadbackCheck('add', plan, { code: '600000' }).missingKeys, ['qty', 'cost']);
  assert.equal(actionReadbackCheck('add', plan,
    { code: '600000', qty: 100, cost: 9 }).verified, true);
  assert.equal(actionReadbackCheck('add', plan,
    { code: '600000', qty: 100, cost: 9.01 }).verified, false);
  // update 动态键:计划带 qty 就须回读 qty
  assert.equal(actionReadbackCheck('update', { code: '600000', qty: 0 },
    { code: '600000' }).verified, false);
  assert.equal(actionReadbackCheck('update', { code: '600000', qty: 0 },
    { code: '600000', qty: 0 }).verified, true);
  // 对象深等:configure limits 一项错即拒
  assert.equal(actionReadbackCheck('configure', { limits: { a: 1, b: 2 } },
    { limits: { a: 1, b: 3 } }).verified, false);
  assert.equal(actionReadbackCheck('configure', { limits: { a: 1, b: 2 } },
    { limits: { a: 1, b: 2 } }).verified, true);
  // 未知动作 fail-closed;plan 缺键 missing
  assert.equal(actionReadbackCheck('whatever', {}, {}).verified, false);
  assert.equal(actionReadbackCheck('settle', { account: 'A' },
    { account: 'A' }).state, 'missing');
});

test('动作回读:移除须缺席证明,code仍在不算成功', () => {
  assert.equal(actionReadbackCheck('remove', { code: '600000' },
    { code: '600000' }).verified, false);
  assert.equal(actionReadbackCheck('remove', { code: '600000' },
    { absentCodes: ['600000'], positions: [] }).verified, true);
  assert.equal(actionReadbackCheck('remove', { code: '600000' },
    { absentCodes: ['600000'], positions: [{ code: '600000' }] }).verified, false);
  assert.equal(actionReadbackCheck('removeMany', { codes: ['600000', '000001'] },
    { positions: [], positionsCount: 0 }).verified, true);
});

test('study extra 垃圾类型/越域拒绝,合法通过', () => {
  const s = extra => ({ denominator: 100, numerator: 50, ...extra });
  assert.equal(validateStudyExtra('04.b', s({ categories: 'x' })).state, 'rejected');
  assert.equal(validateStudyExtra('04.b', s({ categories: [] })).state, 'rejected');
  assert.equal(validateStudyExtra('04.b', s({ categories: ['st', 'st'] })).state, 'rejected');
  assert.equal(validateStudyExtra('04.b', s({ categories: ['st', 'suspended'] })).state, 'partial');
  assert.equal(validateStudyExtra('27.a', s({ regimes: 123, strategies: {} })).state, 'rejected');
  assert.equal(validateStudyExtra('STR05', s({ singleRatePct: 9999, combinedRatePct: -999 })).state, 'rejected');
  assert.equal(validateStudyExtra('STR05', s({ singleRatePct: 40, combinedRatePct: 55, gainPct: 99 })).state, 'rejected');
  assert.equal(validateStudyExtra('STR05', s({ singleRatePct: 40, combinedRatePct: 55, gainPct: 15 })).state, 'partial');
  assert.equal(validateStudyExtra('11.a', s({ breadthPct: 9999 })).state, 'rejected');
  assert.equal(validateStudyExtra('11.b', s({ exposurePct: -1 })).state, 'rejected');
  assert.equal(validateStudyExtra('30.f', s({ codes: ['X', 'X', 123] })).state, 'rejected');
  assert.equal(validateStudyExtra('30.f', s({ codes: ['600000', '000001'] })).state, 'partial');
  assert.equal(validateStudyExtra('40.a', s({ liquidityTier: {} })).state, 'rejected');
  assert.equal(validateStudyExtra('40.a', s({ liquidityTier: 'high' })).state, 'partial');
  assert.equal(validateStudyExtra('17.a', s({ pattern: 12345 })).state, 'rejected');
  assert.equal(validateStudyExtra('17.a', s({ pattern: 'unknown' })).state, 'rejected');
  assert.equal(validateStudyExtra('32.j', s({ patterns: 'x', tradability: 999 })).state, 'rejected');
  assert.equal(validateStudyExtra('04.a', s({ tradeDay: '2026-02-30', rosterCount: 50 })).state, 'rejected');
  assert.equal(validateStudyExtra('04.a', s({ tradeDay: '2026-12-18', rosterCount: 5000 })).state, 'partial');
  assert.equal(validateStudyExtra('13.a', s({ limitUpCount: -1 })).state, 'rejected');
  assert.equal(validateStudyExtra('NOPE', s({})).state, 'rejected');
  assert.equal(validateStudyExtra('28.a', s({})).state, 'missing');
});

test('dispatchLine03 范围', () => {
  assert.equal(dispatchLine03('FN046', { account: 'A' }).state, 'missing');
  assert.equal(dispatchLine03('FN999', {}).state, 'rejected');
});
