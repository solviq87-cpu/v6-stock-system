// P1-B research handler16 幂等/回读/隔离专项（合成数据，零真实 POST）
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RESEARCH16_IDS, research16Contract, createResearch16Isolated }
  from '../public/nova/muse-p1b-research16-idem-readback.mjs';
import { C329_BINDINGS } from '../public/nova/muse-wiring-runtime.mjs';

const CTX = { accountId: 'acct-a', permissions: ['E'] };
const PAYLOAD = {
  FN095: { datasetId: 'ds1', window: { from: '2026-01-01', to: '2026-06-30' } },
  FN096: { datasetId: 'ds1', window: { from: '2026-01-01', to: '2026-06-30' } },
  FN099: { datasetId: 'ds1', window: { from: '2026-01-01', to: '2026-06-30' } },
  FN103: { rows: [{ code: '600000', pct: 1.2 }] },
  FN104: { rows: [{ code: '600000', equity: 100 }] },
  FN106: { cash: 40, marketValue: 60, equity: 100 },
  FN109: { cash: 40, marketValue: 60, equity: 100 },
  FN111: { rows: [{ regime: 'range', from: '2026-01-01' }] },
  FN113: { marketCodes: ['600000', '000001'], candidateCodes: ['600000', '300750'] },
  FN116: { rows: [{ code: '600000', tradeDate: '2026-06-30' }] },
  FN117: { rows: [{ code: '600000', qty: 100 }] },
  FN090: { rows: [{ code: '600000', rule: 'r1' }] },
  FN115: { rows: [{ system: 'native', score: 1 },
    { system: 'reference', score: 2 }] },
  FN110: { from: '2026-01-01', to: '2026-06-30' },
  FN114: { stages: ['market', 'scan', 'judgement'] },
  FN107: { code: '600000',
    bars: [{ open: 10, high: 11, low: 9, close: 10.5 }] },
};
const post = (svc, id, key, payload = PAYLOAD[id], ctx = CTX, extra = {}) =>
  svc.post(id, { method: 'POST', route: research16Contract(id).route,
    payload, idempotencyKey: key, ...extra }, ctx);
const readback = (svc, r, ctx = CTX) => svc.readback(r.id, r.receiptId,
  { method: 'GET', route: r.route }, ctx);

test('注册表恰 16、唯一、逐条在 C329 且定性齐全、范围外不冒充', () => {
  assert.equal(RESEARCH16_IDS.length, 16);
  assert.equal(new Set(RESEARCH16_IDS).size, 16);
  const titles = new Set(C329_BINDINGS.map(b => b.id));
  const natures = {};
  for (const id of RESEARCH16_IDS) {
    assert.ok(titles.has(id), id);
    const c = research16Contract(id);
    assert.equal(c.method, 'POST');
    assert.equal(c.readback.method, 'GET');
    assert.equal(c.readback.route, c.route);
    assert.equal(c.idempotencyKeyRequired, true);
    assert.equal(c.countsAsReal, false);
    natures[c.nature] = (natures[c.nature] ?? 0) + 1;
  }
  assert.deepEqual(natures, { compute: 7, write: 3, import: 6 });
  for (const id of ['FN022', 'FN040', 'R01', 'FN112'])
    assert.equal(research16Contract(id), null, id);
});

test('16 条逐条隔离 POST→GET 回读核心全等、收据可复核', () => {
  const svc = createResearch16Isolated();
  RESEARCH16_IDS.forEach((id, i) => {
    const r = post(svc, id, `k-${id}`);
    assert.equal(r.state, 'executed-isolated', id);
    assert.equal(r.executed, true);
    assert.equal(r.seq, i + 1);
    assert.equal(r.countsAsReal, false);
    assert.equal(r.acceptance, 'not-formally-accepted');
    const back = readback(svc, r);
    assert.equal(back.state, 'readback-isolated', id);
    assert.equal(back.executed, false);
    assert.ok(svc.receiptsMatch(r, back), id);
    assert.equal(svc.verifyReceipt(back, CTX).state, 'receipt-verified');
  });
  const snap = svc.snapshot(CTX);
  assert.equal(snap.receiptCount, 16);
  assert.equal(Object.keys(snap.byHandler).length, 16);
});

test('同键同载荷重放不重执行：原收据、revision/seq 不增', () => {
  const svc = createResearch16Isolated();
  const r1 = post(svc, 'FN103', 'dup');
  const r2 = post(svc, 'FN103', 'dup');
  assert.equal(r2.replayed, true);
  assert.equal(r2.executed, false);
  assert.equal(r2.receiptId, r1.receiptId);
  assert.equal(r2.revision, r1.revision);
  assert.equal(svc.snapshot(CTX).receiptCount, 1);
});

test('同键异载荷冲突拒绝且不执行；同键跨 handler 互不冲突', () => {
  const svc = createResearch16Isolated();
  post(svc, 'FN103', 'shared');
  const conflict = post(svc, 'FN103', 'shared',
    { rows: [{ code: '000001' }] });
  assert.equal(conflict.state, 'rejected');
  assert.equal(conflict.error, 'idempotency-key-conflict');
  assert.equal(conflict.executed, false);
  const other = post(svc, 'FN104', 'shared'); // 同键不同 handler
  assert.equal(other.state, 'executed-isolated');
  assert.equal(svc.snapshot(CTX).receiptCount, 2);
});

test('错身份全拒：无账号/无 E/自报权限/跨账号回读与复核', () => {
  const svc = createResearch16Isolated();
  const r = post(svc, 'FN095', 'k1');
  assert.equal(post(svc, 'FN095', 'k2', PAYLOAD.FN095,
    { permissions: ['E'] }).error, 'account-context-missing');
  assert.equal(post(svc, 'FN095', 'k2', PAYLOAD.FN095,
    { accountId: 'acct-a', permissions: ['V'] }).error,
    'permission-denied');
  // 载荷自报 permissions/accountId 不得提权或串账号
  const forged = post(svc, 'FN095', 'k3',
    { ...PAYLOAD.FN095, permissions: ['E'], accountId: 'acct-b',
      actor: 'x', apiKey: 'should-strip' },
    { accountId: 'acct-a', permissions: [] });
  assert.equal(forged.error, 'permission-denied');
  const ok = post(svc, 'FN095', 'k3',
    { ...PAYLOAD.FN095, permissions: ['E'], accountId: 'acct-b',
      apiKey: 'should-strip' });
  assert.equal(ok.state, 'executed-isolated');
  assert.ok(ok.strippedSelfReported.includes('apiKey'));
  assert.ok(!JSON.stringify(ok).includes('should-strip'));
  // 跨账号回读/复核与不存在同报；缺本人权限不得回读
  const other = { accountId: 'acct-b', permissions: ['E'] };
  assert.equal(readback(svc, r, other).error, 'receipt-not-found');
  assert.equal(svc.verifyReceipt(r, other).error,
    'receipt-not-in-account-ledger');
  assert.equal(readback(svc, r,
    { accountId: 'acct-a', permissions: [] }).error, 'permission-denied');
  const former = { accountId: 'acct-a', permissions: ['V'] };
  assert.equal(readback(svc, r, former).error, 'permission-denied');
  assert.equal(svc.verifyReceipt(r, former).error, 'permission-denied');
  assert.equal(svc.snapshot(former).error, 'permission-denied');
  assert.equal(readback(svc, r, CTX).state, 'readback-isolated');
  // 同键同载荷在另一账号是独立账本、独立收据
  const rB = post(svc, 'FN095', 'k1', PAYLOAD.FN095, other);
  assert.equal(rB.state, 'executed-isolated');
  assert.notEqual(rB.receiptId, r.receiptId);
});

test('方法/路由/缺键/范围外拒绝；回读串 handler 不泄露', () => {
  const svc = createResearch16Isolated();
  const c = research16Contract('FN110');
  assert.equal(svc.post('FN110', { method: 'GET', route: c.route,
    payload: PAYLOAD.FN110, idempotencyKey: 'k' }, CTX).error,
    'method-not-allowed');
  assert.equal(svc.post('FN110', { method: 'POST', route: '/api/x',
    payload: PAYLOAD.FN110, idempotencyKey: 'k' }, CTX).error,
    'route-mismatch');
  assert.equal(svc.post('FN110', { method: 'POST', route: c.route,
    payload: PAYLOAD.FN110 }, CTX).error, 'idempotency-key-required');
  assert.equal(svc.post('FN022', { method: 'POST', route: '/api/holdings',
    payload: {}, idempotencyKey: 'k' }, CTX).state, 'out-of-scope');
  const r = post(svc, 'FN110', 'k');
  assert.equal(svc.readback('FN114', r.receiptId,
    { method: 'GET', route: research16Contract('FN114').route },
    CTX).error, 'receipt-not-found');
  assert.equal(svc.readback('FN110', r.receiptId,
    { method: 'POST', route: c.route }, CTX).error, 'method-not-allowed');
});

test('校验失败/版本冲突不占幂等键，修正后同键可重试', () => {
  const svc = createResearch16Isolated();
  const bad = post(svc, 'FN106', 'retry',
    { cash: 1, marketValue: 1, equity: 99 });
  assert.equal(bad.error, 'equity-mismatch');
  const fixed = post(svc, 'FN106', 'retry');
  assert.equal(fixed.state, 'executed-isolated');
  const stale = post(svc, 'FN109', 'ver', PAYLOAD.FN109, CTX,
    { expectedRevision: 999 });
  assert.equal(stale.error, 'revision-conflict');
  assert.equal(post(svc, 'FN109', 'ver').state, 'executed-isolated');
});

test('收据篡改可检：改结果哈希不符、伪造收据不在账本、链序可核', () => {
  const svc = createResearch16Isolated();
  const r1 = post(svc, 'FN113', 'a');
  const r2 = post(svc, 'FN114', 'b');
  assert.equal(r1.prevReceiptHash, null);
  assert.equal(r2.prevReceiptHash, r1.receiptHash);
  const tampered = { ...r1, result: { intersection: ['000001'] } };
  assert.equal(svc.verifyReceipt(tampered, CTX).error,
    'receipt-hash-mismatch');
  assert.equal(svc.receiptsMatch(r1, tampered), false);
  const forged = { ...r1, receiptId: 'f'.repeat(29) };
  assert.equal(svc.verifyReceipt(forged, CTX).state, 'rejected');
});

test('返回值/原载荷事后篡改不污染账本回读', () => {
  const svc = createResearch16Isolated();
  const payload = { datasetId: 'ds1',
    window: { from: '2026-01-01', to: '2026-06-30' } };
  const r = post(svc, 'FN095', 'mut', payload);
  payload.window.to = '2099-01-01';
  r.result.window.to = '2099-01-01';
  const back = readback(svc, r);
  assert.equal(back.result.window.to, '2026-06-30');
  // 重放判定按原始载荷指纹，不受事后篡改影响
  assert.equal(post(svc, 'FN095', 'mut',
    { datasetId: 'ds1', window: { from: '2026-01-01', to: '2026-06-30' } })
    .replayed, true);
});

test('非 JSON 载荷拒绝防指纹碰撞；__proto__ 不污染原型', () => {
  const svc = createResearch16Isolated();
  assert.equal(post(svc, 'FN106', 'nan',
    { cash: NaN, marketValue: 60, equity: 100 }).error, 'payload-not-json');
  assert.equal(post(svc, 'FN103', 'undef',
    { rows: [{ code: '600000', x: undefined }] }).error,
    'payload-not-json');
  const circular = { rows: [{ code: '600000' }] };
  circular.self = circular;
  assert.equal(post(svc, 'FN103', 'circ', circular).error,
    'payload-not-json');
  const polluted = JSON.parse(
    '{"rows":[{"code":"600000"}],"__proto__":{"polluted":true}}');
  assert.equal(post(svc, 'FN103', 'proto', polluted).state,
    'executed-isolated');
  assert.equal({}.polluted, undefined);
});

test('账本有界：满时新键拒绝不淘汰、旧键重放仍可用', () => {
  const svc = createResearch16Isolated({ maxReceiptsPerAccount: 2 });
  post(svc, 'FN110', 'k1');
  post(svc, 'FN110', 'k2', { from: '2026-02-01', to: '2026-06-30' });
  assert.equal(post(svc, 'FN110', 'k3',
    { from: '2026-03-01', to: '2026-06-30' }).error,
    'idempotency-ledger-full');
  assert.equal(post(svc, 'FN110', 'k1').replayed, true);
  assert.equal(svc.snapshot(CTX).receiptCount, 2);
});

test('零真实 POST：源码无网络调用面', () => {
  const src = readFileSync(new URL(
    '../public/nova/muse-p1b-research16-idem-readback.mjs',
    import.meta.url), 'utf8');
  assert.ok(!/fetch\s*\(|XMLHttpRequest|node:http|node:https|WebSocket/
    .test(src));
});
