// P2-A52 子集 quote 字段消费（离线合成回包，非真实回包验收）
import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeP2AQuote, consumeP2AQuoteField, summarizeP2AQuote,
  P2A_QUOTE_IDS } from '../public/nova/muse-p2a-quote.mjs';

const NOW = Date.UTC(2026, 11, 19, 10, 0, 0);
const CTX = { now: NOW, tradeDay: '2026-12-19' };
const quote = (code, over = {}) => ({ code, price: 10, priceType: 'latest',
  at: NOW - 5000, source: 'tencent', tradeDay: '2026-12-19', ...over });
const pool = (items) => ({ items, count: items.length, boardFallback: false,
  note: 'x', marketFrozen: false, freezeUnavailable: false,
  snapshotRetained: false, snapshotDay: null });
const item = (code, q) => ({ code, name: code,
  currentCardObservation: { quote: q } });
const ALL = () => ({
  '/api/quant-picks': pool([item('600000', quote('600000',
    { volume: 100, volumeUnit: 'hands', amount: 100, amountUnit: 'wanCNY' }))]),
  '/api/auction-resonance': pool([item('600000', quote('600000',
    { price: 10.004, at: NOW - 3000 })),
    item('000001', quote('000001', { price: 11 }))]),
  '/api/intraday-strong': pool([item('600000', quote('600000',
    { price: 10.002, source: 'sina' }))]),
});

test('三池 quote 逐代码消费：白名单证据、单位归一、跨池聚合与新鲜度', () => {
  const r = consumeP2AQuote(ALL(), CTX);
  assert.deepEqual(r.fieldIds, [...P2A_QUOTE_IDS]);
  assert.deepEqual(r.byState, { consumed: 3 });
  assert.deepEqual(r.consumedIds, ['FD182', 'FD200', 'FD229']);
  assert.equal(r.verdict, 'consumed-offline');
  assert.equal(r.gate.usable, true);
  assert.equal(r.usableQuoteCount, 4);
  assert.equal(r.maxAgeMs, 5000);
  const fd182 = r.rows.find(x => x.id === 'FD182');
  assert.equal(fd182.route, '/api/quant-picks');
  assert.ok(fd182.cards.length > 0); // 落卡证据
  const q = fd182.quotes[0];
  assert.deepEqual(
    { code: q.code, price: q.price, priceType: q.priceType, ageMs: q.ageMs,
      source: q.source, tradeDay: q.tradeDay, usable: q.usable,
      volumeShares: q.volumeShares, amountCny: q.amountCny },
    { code: '600000', price: 10, priceType: 'latest', ageMs: 5000,
      source: 'tencent', tradeDay: '2026-12-19', usable: true,
      volumeShares: 10000, amountCny: 1000000 });
  const c = r.byCode.find(x => x.code === '600000');
  assert.equal(c.sourceCount, 3);
  assert.ok(c.priceSpread <= 0.005 && !c.divergent && c.usable);
  assert.equal(c.maxAgeMs, 5000);
  assert.equal(r.codeCount, 2);
  assert.equal(r.success, false);
  assert.equal(r.responseVerified, false);
  assert.equal(consumeP2AQuoteField('FD200', ALL(), CTX).state, 'consumed');
  assert.equal(consumeP2AQuoteField('FD178', ALL(), CTX).state,
    'unknown-field'); // 候选整行不在 quote 子集
});

test('三池同代码价差超容忍：分歧登记、该代码不可用、不取平均', () => {
  const p = ALL();
  p['/api/intraday-strong'].items[0].currentCardObservation.quote.price = 10.5;
  const r = consumeP2AQuote(p, CTX);
  assert.equal(r.verdict, 'invalid');
  assert.equal(r.gate.usable, false);
  assert.deepEqual(r.divergentCodes, ['600000']);
  const c = r.byCode.find(x => x.code === '600000');
  assert.equal(c.usable, false);
  assert.equal(c.verdict, 'divergent');
  assert.ok(Math.abs(c.priceSpread - 0.5) < 1e-9);
  assert.ok(!('price' in c)); // 无聚合价冒充真值
  assert.ok(r.gate.reasons.some(x => x.includes('600000')));
});

test('null 合契约、缺失/串股/过期/同池重复分别如实判定且不可用', () => {
  const p = ALL();
  p['/api/quant-picks'] = pool([item('600000', null)]);
  p['/api/auction-resonance'] = pool([{ code: '600000',
    currentCardObservation: {} }]); // quote 缺失
  p['/api/intraday-strong'] = pool([item('600000', quote('000001'))]); // 串股
  const r = consumeP2AQuote(p, CTX);
  const byId = Object.fromEntries(r.rows.map(x => [x.id, x]));
  assert.equal(byId.FD182.state, 'ok-null');
  assert.equal(byId.FD182.quotes[0].usable, false);
  assert.equal(byId.FD182.quotes[0].price, null); // 缺价不填零
  assert.equal(byId.FD200.state, 'missing');
  assert.equal(byId.FD229.state, 'invalid');
  assert.equal(r.verdict, 'invalid');
  assert.equal(r.usableQuoteCount, 0);
  assert.equal(r.maxAgeMs, null); // 无可用 latest 不报 0 冒充新鲜
  assert.equal(r.codeCount, 0);
  // 过期 latest：stale 旧价留证据但不可用、不进 byCode
  const stale = ALL();
  stale['/api/quant-picks'].items[0].currentCardObservation.quote.at
    = NOW - 60000;
  const rs = consumeP2AQuote(stale, CTX);
  assert.equal(rs.rows.find(x => x.id === 'FD182').state, 'stale');
  assert.deepEqual(rs.invalidIds, ['FD182']);
  assert.ok(!rs.byCode.find(x => x.code === '600000')
    .sources.some(s => s.id === 'FD182'));
  // 同池重复 code：quote 层 invalid，双份均不可用
  const dup = ALL();
  dup['/api/quant-picks'] = pool([item('600000', quote('600000')),
    item('600000', quote('600000'))]);
  const rd = consumeP2AQuote(dup, CTX);
  const fd182 = rd.rows.find(x => x.id === 'FD182');
  assert.equal(fd182.state, 'invalid');
  assert.ok(fd182.quotes.every(q => !q.usable));
  assert.ok(fd182.issues.some(x => x.includes('重复')));
});

test('空回包全未判定；拒绝/模拟包 blocked；close 日级绑定不伪造 ageMs', () => {
  const empty = consumeP2AQuote({}, CTX);
  assert.deepEqual(empty.byState, { missing: 3 });
  assert.equal(empty.verdict, 'undetermined');
  assert.equal(empty.gate.usable, false);
  assert.deepEqual(empty.undeterminedIds, ['FD182', 'FD200', 'FD229']);
  const blocked = consumeP2AQuote({
    '/api/quant-picks': { ok: false, error: 'denied' },
    '/api/auction-resonance': { ...pool([item('600000', quote('600000'))]),
      simulated: true },
  }, CTX);
  const byId = Object.fromEntries(blocked.rows.map(x => [x.id, x]));
  assert.equal(byId.FD182.state, 'blocked');
  assert.equal(byId.FD200.state, 'blocked');
  assert.equal(byId.FD229.state, 'missing');
  assert.equal(blocked.usableQuoteCount, 0);
  const close = ALL();
  for (const route of Object.keys(close))
    for (const it of close[route].items)
      Object.assign(it.currentCardObservation.quote,
        { priceType: 'close', at: NOW - 86400000 });
  const rc = consumeP2AQuote(close, CTX);
  assert.equal(rc.verdict, 'consumed-offline');
  assert.ok(rc.rows.every(x => x.quotes.every(q => q.ageMs === null)));
  assert.equal(rc.maxAgeMs, null);
  const s = summarizeP2AQuote(ALL(), CTX);
  assert.deepEqual(s.consumed, ['FD182', 'FD200', 'FD229']);
  assert.equal(s.codeCount, 2);
  assert.equal(s.success, false);
  assert.equal(s.level, 'partial');
  // 异常入参不抛错、不冒充通过
  assert.equal(consumeP2AQuote(null, null).verdict, 'undetermined');
});

test('红队高1-3：零行/旧快照/roster/无 tradeDay/count 谎报均降级封 gate', () => {
  const rosterCtx = { ...CTX,
    roster: { '600000': '浦发银行', '000001': '平安银行' } };
  const zero = consumeP2AQuote({
    '/api/quant-picks': pool([]), '/api/auction-resonance': pool([]),
    '/api/intraday-strong': pool([]) }, CTX);
  assert.deepEqual(zero.byState, { 'ok-empty': 3 });
  assert.equal(zero.gate.usable, false);
  assert.notEqual(zero.verdict, 'consumed-offline');
  const snap = ALL();
  snap['/api/quant-picks'] = { ...snap['/api/quant-picks'],
    snapshotRetained: true, snapshotDay: '20261218' };
  const rs = consumeP2AQuote(snap, CTX);
  assert.equal(rs.rows.find(x => x.id === 'FD182').state, 'stale');
  assert.equal(rs.gate.usable, false);
  // roster 未覆盖/串名不进可用报价
  const unknown = ALL();
  unknown['/api/quant-picks'] = pool([item('999999', quote('999999'))]);
  const ru = consumeP2AQuote(unknown, rosterCtx);
  assert.notEqual(ru.rows.find(x => x.id === 'FD182').state, 'consumed');
  assert.ok(!ru.byCode.some(c => c.code === '999999'));
  const crossName = ALL();
  crossName['/api/quant-picks'].items[0].name = '平安银行';
  assert.equal(consumeP2AQuote(crossName, rosterCtx)
    .rows.find(x => x.id === 'FD182').state, 'invalid');
  // 无可信 tradeDay 新鲜度未判定
  const noDay = consumeP2AQuote(ALL(), { now: NOW });
  assert.ok(noDay.rows.every(x => x.state === 'undetermined'));
  assert.equal(noDay.gate.usable, false);
  assert.equal(noDay.usableQuoteCount, 0);
  // 旧价拨新 at + 旧 tradeDay 自洽伪造不 consumed
  const forged = ALL();
  for (const route of Object.keys(forged))
    for (const it of forged[route].items)
      it.currentCardObservation.quote.tradeDay = '2026-12-18';
  const rf = consumeP2AQuote(forged,
    { now: NOW, tradeDay: '2026-12-18' });
  assert.ok(rf.rows.every(x => x.state !== 'consumed'));
  assert.equal(rf.gate.usable, false);
  // count 谎报大数 invalid
  const lie = ALL();
  lie['/api/quant-picks'] = { ...lie['/api/quant-picks'], count: 999 };
  assert.equal(consumeP2AQuote(lie, CTX)
    .rows.find(x => x.id === 'FD182').state, 'invalid');
});
