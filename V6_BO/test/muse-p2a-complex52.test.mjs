// P2-A 复杂52 深消费接卡片证据（离线合成回包，非真实回包验收）
import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeComplex52, summarizeComplex52, P2A_COMPLEX52_IDS }
  from '../public/nova/muse-p2a-complex52.mjs';

const NOW = Date.UTC(2026, 11, 19, 10, 0, 0);
const CTX = { now: NOW, tradeDay: '2026-12-19',
  roster: { '600000': '浦发银行', '000001': '平安银行' } };
const pool = () => ({ items: [{ code: '600000', name: '浦发银行',
    currentCardObservation: { quote: { code: '600000', price: 10,
      priceType: 'latest', at: NOW - 5000, source: 'tencent',
      tradeDay: '2026-12-19' } } }],
  count: 1, boardFallback: false, note: 'x', marketFrozen: false,
  freezeUnavailable: false, snapshotRetained: false, snapshotDay: null });
const PAYLOADS = {
  '/api/diag': { ok: true, at: NOW, financial: { error: null },
    backoff: null, dayGuard: { tradingDay: '2026-12-19' } },
  '/api/state': { snapshotSchemaVersion: 1, sessionRole: 'view',
    marketClock: { day: '2026-12-19', trading: true }, snapshotDay: '20261219',
    dashboard: { observedAt: NOW,
      indices: [{ key: 'sh000001', name: '上证指数', price: 3400,
        prevClose: 3380, date: '2026-12-19' }],
      mood: { upRatio: 55 }, rows: [{ code: '600000' }] },
    opportunityRadar: { items: [{ type: 'surge', at: NOW - 1000,
      severity: 2, code: '600000' }] },
    closeSession: { tradeDate: '2026-12-19', cards: { C01: {}, C03: {} } },
    configRevisionHint: 3 },
  '/api/fast-stock-moves/watch': { limit: 20, items: [
    { code: '600000', name: '浦发银行', condition: { price: 10.5 } },
    { code: '000001', name: '平安银行' }] },
  '/api/shortline': { candidates: [{ code: '600000' }], generatedAt: NOW,
    timing: { generatedAt: NOW }, cycle: { round: 1 },
    marketFrozen: false, snapshotRetained: false, snapshotDay: null },
  '/api/v6/matches': { snapshotId: 's1', totalScanned: 5582,
    totalStocks: 5582, totalSignals: 1, hasMore: false, nextCursor: null,
    items: [{ code: '600000', hit: [{ id: 'h1', text: 'x' }] }],
    completeForScope: true, liveCertified: false },
  '/api/quant-picks': pool(), '/api/auction-resonance': pool(),
  '/api/intraday-strong': pool(), '/api/wash-trend': pool(),
  '/api/kline': { rows: [{ code: '600000', date: '2026-12-19', volume: 10000,
      volumeUnit: 'hands', amount: 10000000, amountUnit: 'CNY' }],
    hasMore: false, nextEnd: null,
    dataQuality: { learningEligible: true, amountMethod: 'reported' } },
  '/api/research/evidence-workbench': { ok: true,
    result: { mode: 'templates', templates: [{ id: 't1', name: '模板一' }] } },
  '/api/research/deep/capital-policy': { result: { mode: 'x',
    researchOnly: true, canNotify: false, canTrade: false } },
  '/api/opportunity-radar/receiver': { result: { receiver: {
    status: 'available', revision: 1, focus: ['600000'],
    preferences: { minimumPriority: 2 } } } },
  '/api/holdings': { items: [{ code: '600000', qty: 1000, price: 10 }],
    summary: { capital: 100000, positionPct: 10, market: 10000, profit: 100 },
    cfg: { maxPosPct: 80, stopPct: 5, reducePct: 10, takePct: 20 },
    brokerVerified: false, canTrade: false },
  '/api/push-log': { log: [{ id: 'l1', ts: NOW, channel: 'feishu',
      status: 'accepted', code: '600000' }],
    count: 1, shown: 1, sentToday: 1 },
  '/api/decision-center/pick-review': { result: { day: '2026-12-19',
    status: 'done', asOf: NOW, rows: [{ code: '600000', freezeHash: 'abc',
      price: 10.41, priceType: 'frozen-close',
      windows: [{ days: 1, change: 1.2, state: 'observed' },
        { days: 5, change: null, state: 'pending' }] }] } },
  '/api/lock/status': { role: 'view', hasPassword: true,
    hasViewPassword: false, hasBoundPhone: true,
    boundPhone: '138****0000', appVer: '1.2.3' },
  '/api/lock/phone': { bound: true, masked: '138****0000',
    ownershipVerified: false },
  '/api/lock/devices': { items: [{ id: 'd1', role: 'view', ts: NOW,
    idleLeftHours: 1 }], viewIdleHours: 24 },
  '/api/config': { revision: 1, writable: true,
    investmentAssistant: { enabled: true },
    cfgSet: { maxPosPct: 80 }, cfgRange: { maxPosPct: { min: 0, max: 100 } } },
};
const byId = r => new Map(r.rows.map(x => [x.id, x]));

test('复杂52全覆盖：45 consumed/1 ok-null/5 needs-backend/1 missing，接卡片', () => {
  assert.equal(P2A_COMPLEX52_IDS.length, 52);
  const r = consumeComplex52(PAYLOADS, CTX);
  assert.equal(r.total, 52);
  assert.deepEqual(r.byState, { consumed: 45, 'ok-null': 1,
    'needs-backend': 5, missing: 1 });
  assert.deepEqual(r.remainingIds.sort(),
    ['FD004', 'FD005', 'FD017', 'FD091', 'FD118', 'FD119', 'FD261']);
  const m = byId(r);
  assert.deepEqual(m.get('FD178').cards, ['C03']);
  assert.deepEqual(m.get('FD101').cards, ['C07', 'C08', 'C09']);
  assert.deepEqual(m.get('FD048').cards, ['C13', 'C33']);
  assert.ok(r.rows.every(x => x.cards.length > 0 && x.success === false
    && x.responseVerified === false));
  assert.equal(r.success, false);
  assert.equal(summarizeComplex52(r).consumed, 45);
  // 脱敏不回显
  assert.ok(!JSON.stringify(r).includes('138****0000'));
});

test('空回包全missing不填零；模拟包/部分数据包阻断不消费', () => {
  const empty = consumeComplex52({}, CTX);
  assert.deepEqual(empty.byState, { missing: 52 });
  const sim = consumeComplex52({ '/api/quant-picks': { simulated: true } }, CTX);
  assert.equal(byId(sim).get('FD178').state, 'blocked');
  // financial coverage<1 触发共享拒绝守卫（部分数据 fail-closed，如实登记）
  const partial = consumeComplex52({ '/api/diag': { ok: true, at: NOW,
    financial: { coverage: 0.9 }, backoff: null, dayGuard: null } }, CTX);
  assert.equal(byId(partial).get('FD006').state, 'blocked');
});

test('反例：候选重复/count不符、信号未来、串股报价判invalid', () => {
  const dup = consumeComplex52({ '/api/wash-trend': { count: 2, items: [
    { code: '600000' }, { code: '600000' }] } }, CTX);
  assert.equal(byId(dup).get('FD243').state, 'invalid');
  // count<行数先被共享拒绝守卫阻断（如实锁定，不绕过）
  const countBad = consumeComplex52({ '/api/wash-trend': { count: 1,
    items: [{ code: '600000' }, { code: '000001' }] } }, CTX);
  assert.equal(byId(countBad).get('FD243').state, 'blocked');
  const future = consumeComplex52({ '/api/state': { opportunityRadar: {
    items: [{ type: 'surge', at: Date.now() + 3600000 }] } } },
    { ...CTX, now: Date.now() });
  assert.equal(byId(future).get('FD141').state, 'invalid');
  const noType = consumeComplex52({ '/api/state': { opportunityRadar: {
    items: [{ at: Date.now() - 1000 }] } } }, { ...CTX, now: Date.now() });
  assert.equal(byId(noType).get('FD141').state, 'invalid');
  const cross = pool();
  cross.items[0].currentCardObservation.quote.code = '000001';
  const r = consumeComplex52({ '/api/quant-picks': cross }, CTX);
  assert.equal(byId(r).get('FD182').state, 'invalid');
  const noCode = consumeComplex52({ '/api/shortline':
    { candidates: [{}] } }, CTX);
  assert.equal(byId(noCode).get('FD116').state, 'invalid');
});

test('反例：权限不一致/未脱敏、配置超范围、windows/focus重复、缺价市值非空', () => {
  const lock = consumeComplex52({ '/api/lock/status': { role: 'view',
    hasPassword: true, hasViewPassword: false, hasBoundPhone: true,
    boundPhone: null, appVer: '1' },
    '/api/lock/phone': { bound: true, masked: '13800000000',
      ownershipVerified: true } }, CTX);
  const lm = byId(lock);
  assert.equal(lm.get('FD051').state, 'invalid');
  assert.equal(lm.get('FD078').state, 'invalid');
  assert.equal(lm.get('FD079').state, 'invalid');
  assert.ok(!JSON.stringify(lock).includes('13800000000'));
  const cfg = consumeComplex52({ '/api/config': { revision: 1,
    writable: true, investmentAssistant: {},
    cfgSet: { maxPosPct: 120 }, cfgRange: { maxPosPct: { min: 0, max: 100 } } } }, CTX);
  assert.equal(byId(cfg).get('FD262').state, 'invalid');
  assert.equal(byId(cfg).get('FD263').state, 'invalid');
  const win = consumeComplex52({ '/api/decision-center/pick-review':
    { result: { day: '2026-12-19', rows: [{ code: '600000', price: 10,
      priceType: 'close', windows: [{ days: 5 }, { days: 5 }] }] } },
    '/api/opportunity-radar/receiver': { result: { receiver:
      { focus: ['600000', '600000'] } } } }, CTX);
  assert.equal(byId(win).get('FD158').state, 'invalid');
  assert.equal(byId(win).get('FD126').state, 'invalid');
  const hold = consumeComplex52({ '/api/holdings': {
    items: [{ code: '600000', qty: 1000, price: null }],
    summary: { market: 10000 } } }, CTX);
  assert.equal(byId(hold).get('FD105').state, 'invalid');
});
