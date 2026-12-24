// P1-B 对账回读 recon2 专项：双账首读+回读闭环（合成账本，只验逻辑）
import test from 'node:test';
import assert from 'node:assert/strict';
import { ledgerCanonical, ledgerFingerprint, verifyLedgerReconReadback,
  createLedgerReconReadbackHandler } from '../public/nova/muse-p1b-recon2.mjs';

const fp = 'a'.repeat(64);
const L = (o = {}) => ({ account: 'PAPER-SECRET-1', date: '2026-12-18',
  revision: 3, fingerprint: fp, status: 'reconciled', kind: 'paper',
  currency: 'CNY', unit: 'yuan',
  cash: 123456.78, availableCash: 123436.78, reservedCash: 20,
  equity: 124356.78, marketValue: 900,
  positions: [{ code: '600000', shares: 100, cost: 9, available: 100 }],
  ...o });
const pair = (a = {}, b = {}) => ({ a: L(a), b: L(b) });
const both = (first, readback = first, extra = {}) =>
  verifyLedgerReconReadback({ first, readback, ...extra });
const noAmounts = r => {
  assert.equal(r.ok, false); assert.equal(r.amounts, null);
  assert.ok(!JSON.stringify(r).includes('123456'),
    '停显时不得泄漏金额: ' + JSON.stringify(r));
  assert.ok(!JSON.stringify(r).includes('PAPER-SECRET'),
    '不得回显账户原文'); };

test('稳定回读双账对平才呈现金额,行序/批次拆分/指纹大小写/别名等价不误报', () => {
  const first = pair({ positions: [
    { code: '600000', shares: 60, cost: 8, available: 60 },
    { code: '600000', shares: 40, cost: 10.5, available: 40 },
    { code: '000001', shares: 0, cost: 0, available: 0 }] });
  const readback = { a: L({ fingerprint: 'A'.repeat(64),
      accountId: undefined, positions: [
        { symbol: '600000', quantity: 100, cost: 9, availableQty: 100 }] }),
    b: L() };
  delete readback.a.account; readback.a.accountId = 'PAPER-SECRET-1';
  delete readback.a.date; readback.a.tradeDate = '2026-12-18';
  const r = both(first, readback);
  assert.equal(r.state, 'balanced-readback', JSON.stringify(r));
  assert.equal(r.amounts.cash, 123456.78);
  assert.equal(r.positionsCount, 1); assert.equal(r.revision, 3);
  assert.equal(r.freshness, 'unverified-no-threshold');
  assert.equal(r.acceptance, 'not-formally-accepted');
  assert.ok(!JSON.stringify(r).includes('PAPER-SECRET'));
});

test('回读一分钱/一股/成本一分漂移停显,分组件报面', () => {
  const money = both(pair(), pair({}, { cash: 123456.79,
    availableCash: 123436.79, equity: 124356.79 }));
  assert.equal(money.state, 'readback-drift'); noAmounts(money);
  assert.deepEqual(money.differences, [{ side: 'b', components: ['money'] }]);
  const qty = both(pair(), pair({ positions: [
    { code: '600000', shares: 101, cost: 9, available: 100 }] }));
  assert.equal(qty.state, 'readback-drift'); noAmounts(qty);
  assert.ok(qty.differences[0].components.includes('positions'));
  const cost = both(pair(), pair({}, { positions: [
    { code: '600000', shares: 100, cost: 9.0001, available: 100 }] }));
  assert.equal(cost.state, 'readback-drift'); noAmounts(cost);
});

test('版本前进=首读过期停显,倒退=拒绝', () => {
  const adv = both(pair(), pair({ revision: 4 }, { revision: 4 }));
  assert.equal(adv.state, 'revision-advanced'); noAmounts(adv);
  const reg = both(pair(), pair({ revision: 2 }));
  assert.equal(reg.state, 'rejected');
  assert.equal(reg.reason, 'revision-regressed'); noAmounts(reg);
});

test('四读身份钉住:回读整对串账户/串日停显,期望身份不符拒绝', () => {
  const swapped = both(pair(),
    pair({ account: 'OTHER' }, { account: 'OTHER' }));
  assert.equal(swapped.state, 'readback-drift');
  assert.deepEqual(swapped.differences, ['account']); noAmounts(swapped);
  const day = both(pair(), pair({ date: '2026-12-17' }, { date: '2026-12-17' }));
  assert.equal(day.state, 'readback-drift');
  assert.ok(day.differences.includes('date')); noAmounts(day);
  const exp = both(pair(), pair(), { expected: { account: 'OTHER' } });
  assert.equal(exp.state, 'rejected');
  assert.equal(exp.reason, 'expected-identity-mismatch'); noAmounts(exp);
  assert.equal(both(pair(), pair(),
    { expected: { account: 'PAPER-SECRET-1', date: '2026-12-18' } }).ok, true);
});

test('稳定但双账冲突/缺字段停显,只报键不报差额', () => {
  const conflict = pair({}, { cash: 123456.77, availableCash: 123436.77,
    equity: 124356.77 });
  const r = both(conflict);
  assert.equal(r.state, 'conflict'); noAmounts(r);
  assert.ok(r.conflicts.includes('cash'));
  const noStatus = L(); delete noStatus.status;
  const miss = both({ a: noStatus, b: L() });
  assert.equal(miss.ok, false); noAmounts(miss);
});

test('声称结果逐键复算:不符停显,未知键列明,冲突时声称对平也报', () => {
  const okClaim = both(pair(), pair(), { claimed: { ok: true,
    cash: 123456.78, equity: 124356.78, positionsCount: 1, revision: 3,
    date: '2026-12-18', mystery: 1 } });
  assert.equal(okClaim.ok, true);
  assert.deepEqual(okClaim.uncomparedClaimedKeys, ['mystery']);
  const bad = both(pair(), pair(), { claimed: { ok: true, cash: 123456.79 } });
  assert.equal(bad.state, 'mismatch');
  assert.deepEqual(bad.claimedMismatches, ['cash']); noAmounts(bad);
  const conflict = pair({}, { cash: 1, availableCash: 1, reservedCash: 0,
    equity: 901 });
  const lie = both(conflict, conflict, { claimed: { ok: true } });
  assert.equal(lie.state, 'conflict');
  assert.deepEqual(lie.claimedMismatches, ['ok']); noAmounts(lie);
});

test('模拟/拒绝信封拒绝,合法冻结量不误杀,亚分/别名冲突判无效', () => {
  assert.equal(both(pair({ simulated: true })).ok, false);
  assert.equal(both(pair({ ok: false })).ok, false);
  const frozen = () => L({ frozenCash: 20, positions: [
    { code: '600000', shares: 100, cost: 9, available: 0, frozen: 100 }] });
  assert.equal(both({ a: frozen(), b: frozen() }).ok, true);
  const subCent = both(pair({ cash: 123456.781 }));
  assert.equal(subCent.state, 'rejected'); noAmounts(subCent);
  const alias = both(pair({ accountId: 'OTHER' }));
  assert.equal(alias.state, 'rejected');
  assert.ok(JSON.stringify(alias.errors).includes('account-alias-conflict'));
});

test('新鲜度:阈值调用方给,过期停显/无时点未验/未来与倒退拒绝', () => {
  const now = Date.parse('2026-12-18T10:00:00Z');
  const fresh = pair({ asOf: now - 1000 }, { asOf: now - 1000 });
  assert.equal(both(fresh, fresh, { now, maxAgeMs: 60000 }).freshness,
    'within-threshold');
  const stale = both(fresh, fresh, { now, maxAgeMs: 500 });
  assert.equal(stale.state, 'stale'); noAmounts(stale);
  const noStamp = both(pair(), pair(), { now, maxAgeMs: 60000 });
  assert.equal(noStamp.state, 'unknown'); noAmounts(noStamp);
  const future = pair({ asOf: now + 1000 }, { asOf: now });
  assert.equal(both(future, future, { now, maxAgeMs: 60000 }).state,
    'rejected');
  const regress = both(pair({ asOf: now }, { asOf: now }),
    pair({ asOf: now - 1000 }, { asOf: now }));
  assert.equal(regress.reason, 'asOf-regressed'); noAmounts(regress);
  assert.equal(both(pair(), pair(), { maxAgeMs: 1000 }).state, 'rejected',
    '给阈值不给 now 拒绝,不自定');
});

test('缺回读导出 unknown 停显;指纹行序不敏感内容敏感', () => {
  const r = verifyLedgerReconReadback({ first: pair() });
  assert.equal(r.state, 'unknown'); noAmounts(r);
  const rows = [{ code: '000001', shares: 10, cost: 1, available: 10 },
    { code: '600000', shares: 100, cost: 9, available: 100 }];
  assert.equal(ledgerFingerprint(L({ positions: rows })),
    ledgerFingerprint(L({ positions: [...rows].reverse() })));
  assert.notEqual(ledgerFingerprint(L()), ledgerFingerprint(L({ cash: 1 })));
  assert.equal(ledgerFingerprint(null), null);
  assert.equal(ledgerCanonical(L({ cash: 0.001 })).ok, false);
  assert.ok(!JSON.stringify(ledgerCanonical(L())).includes('PAPER-SECRET'));
});

test('handler:注入导出四读顺序,缺失/异常 unknown 不回显原文', async () => {
  const calls = [];
  const handler = createLedgerReconReadbackHandler(async (side, phase) => {
    calls.push(phase + ':' + side); return L(); });
  const r = await handler({ query: { account: 'x' } });
  assert.equal(r.state, 'balanced-readback');
  assert.deepEqual(calls, ['read:a', 'read:b', 'readback:a', 'readback:b']);
  const missing = createLedgerReconReadbackHandler(async (side, phase) =>
    phase === 'readback' && side === 'b' ? null : L());
  const m = await missing();
  assert.equal(m.state, 'unknown'); assert.equal(m.phase, 'readback');
  noAmounts(m);
  const boom = createLedgerReconReadbackHandler(async () => {
    throw new Error('secret upstream detail'); });
  const e = await boom();
  assert.equal(e.state, 'unknown');
  assert.ok(!JSON.stringify(e).includes('secret upstream'));
  assert.throws(() => createLedgerReconReadbackHandler(null), /loadLedger/);
});
