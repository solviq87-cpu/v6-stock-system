import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardConstituentSnapshot, calcIndexContribution,
  calcEtfPremium, calcPcfReferenceNav, calcEtfNetSubscription,
  guardFundEstimate } from '../public/nova/muse-source-etfindex.mjs';
const T = Date.parse('2026-12-19T10:00:00+08:00');
const snap = { provider: 'csindex', indexCode: '000300',
  asOfDate: '2026-11-30',
  constituents: Array.from({ length: 10 }, (_, i) => ({
    code: String(600000 + i), weightPct: 10 })) };
const quotes = Object.fromEntries(snap.constituents.map((c, i) =>
  [c.code, { changePct: i < 5 ? 2 : -1, price: 10, ts: T }]));
test('全量权重快照 ok 且标注非盘中权重', () => {
  const r = guardConstituentSnapshot(snap, { decisionDate: '2026-12-19' });
  assert.equal(r.status, 'ok'); assert.equal(r.weightSum, 100);
});
test('十大截断文件不当全量', () => {
  const r = guardConstituentSnapshot({ ...snap,
    constituents: snap.constituents.map(c => ({ ...c, weightPct: 2 })) });
  assert.equal(r.status, 'undetermined');
});
test('过期快照不判定当前结构', () => {
  assert.equal(guardConstituentSnapshot(snap,
    { decisionDate: '2027-03-01' }).status, 'undetermined');
});
test('贡献自算: 5只+2% 5只-1% 等权=0.5%', () => {
  const r = calcIndexContribution(snap, quotes,
    { decisionDate: '2026-12-19' });
  assert.equal(r.status, 'ok'); assert.equal(r.kind, 'calculated');
  assert.ok(Math.abs(r.estimatedChangePct - 0.5) < 1e-9);
  assert.equal(r.up, 5); assert.equal(r.down, 5);
});
test('覆盖权重不足80%不判定不填零', () => {
  const part = { ...quotes }; delete part['600000'];
  delete part['600001']; delete part['600002'];
  assert.equal(calcIndexContribution(snap, part,
    { decisionDate: '2026-12-19' }).status, 'undetermined');
});
test('行情时刻散布过大不判定', () => {
  const skewed = { ...quotes,
    '600000': { changePct: 2, price: 10, ts: T + 600000 } };
  assert.equal(calcIndexContribution(snap, skewed,
    { decisionDate: '2026-12-19' }).status, 'undetermined');
});
test('ETF折溢价自算与跨境标注', () => {
  const r = calcEtfPremium({ code: '513100', price: 1.1, iopv: 1.0,
    priceTs: T, iopvTs: T + 15000, crossBorder: true });
  assert.equal(r.status, 'ok');
  assert.ok(Math.abs(r.premiumPct - 10) < 1e-9);
  assert.match(r.note, /cross-border/);
});
test('IOPV缺失或时刻差过大不判定', () => {
  assert.equal(calcEtfPremium({ code: '510300', price: 4, iopv: null,
    priceTs: T, iopvTs: T }).status, 'undetermined');
  assert.equal(calcEtfPremium({ code: '510300', price: 4, iopv: 4,
    priceTs: T, iopvTs: T + 120000 }).status, 'undetermined');
});
test('PCF篮子复算参考净值', () => {
  const r = calcPcfReferenceNav({ code: '510300',
    tradeDate: '2026-12-19', creationUnitShares: 1000,
    estimatedCash: 500,
    constituents: [{ code: '600000', quantity: 100 },
      { code: '600001', quantity: 0, cashSubstitution: true,
        substitutionAmount: 500 }] }, quotes);
  assert.equal(r.status, 'ok');
  assert.ok(Math.abs(r.referenceNav - 2) < 1e-9);
});
test('PCF成分缺价不以昨收冒充', () => {
  const r = calcPcfReferenceNav({ code: '510300',
    tradeDate: '2026-12-19', creationUnitShares: 1000,
    estimatedCash: 0,
    constituents: [{ code: '600999', quantity: 100 }] }, quotes);
  assert.equal(r.status, 'undetermined');
});
test('份额净申购估算且拒绝持有人归因', () => {
  const base = { code: '510300', tradeDate: '2026-12-18',
    prevDate: '2026-12-17', shares: 110, prevShares: 100, nav: 4 };
  const r = calcEtfNetSubscription(base);
  assert.equal(r.kind, 'estimated');
  assert.equal(r.netSubscriptionAmount, 40);
  assert.equal(calcEtfNetSubscription(
    { ...base, holderAttribution: 'x' }).status, 'invalid');
});
test('基金估算冒充官方净值拒绝,合规估算标estimated', () => {
  const base = { code: '000001', estimatedNav: 1.2,
    holdingsAsOfDate: '2026-09-30', estimateTs: T };
  assert.equal(guardFundEstimate(
    { ...base, claimedOfficialNav: true }).status, 'invalid');
  assert.equal(guardFundEstimate(base).kind, 'estimated');
  assert.equal(guardFundEstimate(
    { ...base, holdingsAsOfDate: null }).status, 'undetermined');
});
