// P2-A 复杂52 深消费接卡片证据（离线合成回包，非真实回包验收）
import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeComplex52, summarizeComplex52, P2A_COMPLEX52_IDS,
  P2A7_INNERKEY_CONFLICTS } from '../public/nova/muse-p2a-complex52.mjs';
import { P2A7_IDS, P2A7_CONTRACTS }
  from '../public/nova/muse-backend-producers.mjs';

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
      mood: { upRatio: 55 }, rows: [{ code: '600000', name: '浦发银行', price: 10 }] },
    opportunityRadar: { items: [{ type: 'surge', at: NOW - 1000,
      severity: 2, code: '600000' }] },
    closeSession: { tradeDate: '2026-12-19', cards: { C01: {}, C03: {} } },
    configRevisionHint: 3 },
  '/api/fast-stock-moves/watch': { limit: 20, items: [
    { code: '600000', name: '浦发银行', condition: { price: 10.5 } },
    { code: '000001', name: '平安银行' }] },
  '/api/shortline': { candidates: [{ code: '600000', name: '浦发银行', score: 88 }], generatedAt: NOW,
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
  '/api/lock/status': { role: 'edit', hasPassword: true,
    hasViewPassword: false, hasBoundPhone: true,
    boundPhone: '138****0000', appVer: '1.2.3' },
  '/api/lock/phone': { bound: true, masked: '138****0000',
    ownershipVerified: false },
  '/api/lock/devices': { items: [{ id: 'd1', role: 'edit', ts: NOW,
    idleLeftHours: 1 }], viewIdleHours: 24 },
  '/api/config': { revision: 1, writable: true,
    investmentAssistant: { enabled: true },
    cfgSet: { maxPosPct: 80 }, cfgRange: { maxPosPct: { min: 0, max: 100 } } },
};
const byId = r => new Map(r.rows.map(x => [x.id, x]));

test('复杂52全覆盖：42 consumed/3 retired/1 ok-null/5 needs-backend/1 missing，接卡片', () => {
  assert.equal(P2A_COMPLEX52_IDS.length, 52);
  const r = consumeComplex52(PAYLOADS, CTX);
  assert.equal(r.total, 52);
  assert.deepEqual(r.byState, { consumed: 42, retired: 3, 'ok-null': 1,
    'needs-backend': 5, missing: 1 });
  assert.deepEqual(r.remainingIds.sort(),
    ['FD004', 'FD005', 'FD017', 'FD050', 'FD083', 'FD084', 'FD091', 'FD118', 'FD119', 'FD261']);
  const m = byId(r);
  assert.deepEqual(m.get('FD178').cards, ['C03']);
  assert.deepEqual(m.get('FD101').cards, ['C07', 'C08', 'C09']);
  assert.deepEqual(m.get('FD048').cards, ['C13', 'C33']);
  assert.ok(r.rows.every(x => x.cards.length > 0 && x.success === false
    && x.responseVerified === false));
  assert.equal(r.success, false);
  assert.equal(summarizeComplex52(r).consumed, 42);
  // 脱敏不回显
  assert.ok(!JSON.stringify(r).includes('138****0000'));
});

test('空回包全missing不填零；模拟包/部分数据包阻断不消费', () => {
  const empty = consumeComplex52({}, CTX);
  assert.deepEqual(empty.byState, { missing: 49, retired: 3 });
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
  const lock = consumeComplex52({ '/api/lock/status': { role: 'edit',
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

test('红队高1：零行 ok-empty 不 consumed，count 谎报大数 invalid（分页除外）', () => {
  const zero = {
    '/api/state': { dashboard: { rows: [] },
      opportunityRadar: { items: [] },
      closeSession: { tradeDate: '2026-12-19', cards: {} } },
    '/api/shortline': { candidates: [] },
    '/api/v6/matches': { items: [], totalSignals: 0 },
    '/api/quant-picks': { items: [], count: 0 },
    '/api/auction-resonance': { items: [], count: 0 },
    '/api/intraday-strong': { items: [], count: 0 },
    '/api/wash-trend': { items: [], count: 0 },
    '/api/fast-stock-moves/watch': { items: [] },
    '/api/holdings': { items: [] },
    '/api/push-log': { log: [], count: 0, shown: 0, sentToday: 0 },
    '/api/opportunity-radar/receiver': { result: { receiver: { focus: [] } } },
    '/api/decision-center/pick-review':
      { result: { day: '2026-12-19', rows: [] } },
    '/api/diag': { at: NOW, financial: {} },
    '/api/lock/devices': { items: [], viewIdleHours: 24 },
  };
  const m = byId(consumeComplex52(zero, CTX));
  for (const id of ['FD140', 'FD141', 'FD116', 'FD173', 'FD178', 'FD196',
    'FD225', 'FD243', 'FD161', 'FD101', 'FD013', 'FD126', 'FD158',
    'FD150', 'FD149', 'FD080', 'FD081', 'FD082', 'FD006'])
    assert.equal(m.get(id).state, 'ok-empty', id);
  assert.equal(byId(consumeComplex52(
    { '/api/quant-picks': { items: [], count: 5 } }, CTX))
    .get('FD178').state, 'invalid');
  assert.equal(byId(consumeComplex52(
    { '/api/v6/matches': { items: [], totalSignals: 5 } }, CTX))
    .get('FD173').state, 'invalid');
  assert.equal(byId(consumeComplex52({ '/api/quant-picks': {
    items: [{ code: '600000', name: '浦发银行', price: 10 }],
    count: 999 } }, CTX)).get('FD178').state, 'invalid');
  // 分页证据在场时 count>行数合法（coverage 齐备：P2-A45 起缺
  // coverage 记 undetermined，见 muse-p2a45-date-coverage.test）
  assert.equal(byId(consumeComplex52({ '/api/v6/matches': {
    items: [{ code: '600000', hit: [{ id: 'h', text: 'x' }] }],
    totalScanned: 5582, totalStocks: 5582, completeForScope: true,
    totalSignals: 5, hasMore: true, nextCursor: 'c' } }, CTX))
    .get('FD173').state, 'consumed');
});

test('红队高2：旧日期/snapshotRetained stale，未来日期 invalid', () => {
  const oldPool = { items: [{ code: '600000', name: '浦发银行',
      currentCardObservation: { quote: { code: '600000', price: 10,
        priceType: 'latest', at: NOW - 86400000, source: 't',
        tradeDay: '2026-12-18' } } }],
    count: 1, snapshotRetained: false, snapshotDay: null };
  const m1 = byId(consumeComplex52({ '/api/quant-picks': oldPool }, CTX));
  assert.equal(m1.get('FD178').state, 'stale'); // 候选行随旧池降级
  assert.equal(m1.get('FD182').state, 'stale');
  const snap = { ...pool(), snapshotRetained: true,
    snapshotDay: '20261218' };
  const m2 = byId(consumeComplex52({ '/api/quant-picks': snap }, CTX));
  assert.equal(m2.get('FD178').state, 'stale');
  assert.equal(m2.get('FD182').state, 'stale');
  assert.equal(byId(consumeComplex52({ '/api/state': {
    opportunityRadar: { items: [{ type: 'surge',
      at: Date.parse('2020-01-02'), code: '600000' }] } } }, CTX))
    .get('FD141').state, 'stale');
  assert.ok(['stale', 'invalid'].includes(byId(consumeComplex52({
    '/api/push-log': { log: [{ id: 'l', ts: Date.parse('2020-01-02'),
      channel: 'feishu', status: 'delivered', code: '600000' }],
      count: 1, shown: 1, sentToday: 99 } }, CTX)).get('FD013').state));
  assert.equal(byId(consumeComplex52({ '/api/state': {
    closeSession: { tradeDate: '2020-01-02', cards: { C01: {} } } } }, CTX))
    .get('FD149').state, 'stale');
  assert.equal(byId(consumeComplex52({ '/api/state': {
    closeSession: { tradeDate: '2099-01-01', cards: { C01: {} } } } }, CTX))
    .get('FD149').state, 'invalid');
  assert.equal(byId(consumeComplex52({ '/api/lock/devices': {
    items: [{ id: 'd', role: 'edit', ts: Date.parse('2020-01-02'),
      idleLeftHours: 1 }] } }, CTX)).get('FD082').state, 'stale');
  assert.equal(byId(consumeComplex52({ '/api/shortline': {
    candidates: [{ code: '600000', name: '浦发银行', score: 88 }],
    generatedAt: NOW - 86400000 } }, CTX)).get('FD116').state, 'stale');
});

test('红队高3：roster 核存在与名称，裸 code 行降级 undetermined', () => {
  const cases = [
    ['FD101', { '/api/holdings':
      { items: [{ code: '999999', qty: 100, price: 10 }] } }],
    ['FD126', { '/api/opportunity-radar/receiver':
      { result: { receiver: { focus: ['999999'] } } } }],
    ['FD141', { '/api/state': { opportunityRadar:
      { items: [{ type: 'surge', at: NOW - 1000, code: '999999' }] } } }],
    ['FD157', { '/api/decision-center/pick-review': { result:
      { day: '2026-12-19', rows: [{ code: '999999', price: 10,
        priceType: 'frozen-close' }] } } }],
    ['FD013', { '/api/push-log': { log: [{ id: 'l', ts: NOW,
      channel: 'feishu', status: 'accepted', code: '999999' }],
      count: 1, shown: 1, sentToday: 1 } }],
    ['FD160', { '/api/fast-stock-moves/watch':
      { items: [{ code: '999999', name: '不存在' }] } }],
  ];
  for (const [id, p] of cases)
    assert.notEqual(byId(consumeComplex52(p, CTX)).get(id).state,
      'consumed', id);
  // K 线混入两只股票 invalid
  const krow = (code) => ({ code, date: '2026-12-19', volume: 100,
    volumeUnit: 'hands', amount: 1000, amountUnit: 'CNY' });
  assert.equal(byId(consumeComplex52(
    { '/api/kline': { rows: [krow('600000'), krow('000001')] } }, CTX))
    .get('FD024').state, 'invalid');
  // 名称串股 invalid（候选行与 FD160 同口径）
  assert.equal(byId(consumeComplex52({ '/api/quant-picks': {
    items: [{ code: '600000', name: '平安银行', price: 10 }],
    count: 1 } }, CTX)).get('FD178').state, 'invalid');
  const bare = { code: '600000', state: 'consumed', success: true,
    responseVerified: true };
  const bareCases = [
    ['FD178', { '/api/quant-picks': { items: [bare], count: 1 } }],
    ['FD116', { '/api/shortline':
      { candidates: [bare], generatedAt: NOW } }],
    ['FD140', { '/api/state':
      { dashboard: { observedAt: NOW, rows: [bare] } } }],
    ['FD173', { '/api/v6/matches':
      { items: [bare], totalSignals: 1 } }],
    ['FD101', { '/api/holdings': { items: [bare] } }],
    ['FD161', { '/api/fast-stock-moves/watch': { items: [bare] } }],
    ['FD158', { '/api/decision-center/pick-review': { result:
      { day: '2026-12-19', rows: [{ code: '600000',
        windows: [{ days: 1, state: 'consumed' }] }] } } }],
  ];
  for (const [id, p] of bareCases) {
    const r = byId(consumeComplex52(p, CTX)).get(id);
    assert.notEqual(r.state, 'consumed', id);
    assert.equal(r.success, false, id);
  }
});

test('326-15 C3内键：冲突登记7条齐全且与隔离契约同源不漂移', () => {
  assert.deepEqual(P2A7_INNERKEY_CONFLICTS.map(r => r.id), [...P2A7_IDS]);
  for (const r of P2A7_INNERKEY_CONFLICTS) {
    assert.equal(r.route, P2A7_CONTRACTS[r.id].route, r.id);
    assert.equal(r.path, P2A7_CONTRACTS[r.id].path, r.id);
    assert.deepEqual(r.contractKeys,
      P2A7_CONTRACTS[r.id].fields.map(f => f.name), r.id);
    assert.equal(r.countsAsReal, false, r.id);
    assert.equal(r.truthStatus, 'isolated-contract-unconfirmed', r.id);
    assert.match(r.conflict, /needs-backend|unknownKeys|不冒充|不映射/);
    assert.match(r.disposition, /整组移 E3/);
    assert.ok(Object.isFrozen(r), r.id);
  }
});

test('326-15 C3内键：旧形状逐条needs-backend，issue不冒充合契约', () => {
  const m = byId(consumeComplex52({
    '/api/diag': { backoff: { reason: '限流', nextRetryAt: NOW + 1000 },
      dayGuard: { tradingDay: '2026-12-19' } },
    '/api/shortline': { timing: { generatedAt: NOW }, cycle: { round: 1 } },
    '/api/config': { investmentAssistant: { enabled: true } },
    '/api/research/evidence-workbench': { result: { mode: 'templates',
      templates: [{ id: 't1', name: '模板一' }] } },
    '/api/push-log': { result: { id: 'n1', status: 'accepted',
      channel: 'feishu' } },
  }, CTX));
  for (const id of P2A7_IDS) {
    const r = m.get(id);
    assert.equal(r.state, 'needs-backend', id);
    assert.equal(r.success, false, id);
    assert.equal(r.evidence.countsAsReal, false, id);
    assert.equal(r.evidence.truthStatus,
      'isolated-contract-unconfirmed', id);
    assert.equal(typeof r.evidence.dated, 'boolean', id);
    assert.ok('tradeDay' in r.evidence, id);
    assert.ok(Array.isArray(r.evidence.missingFields), id);
    assert.ok(!r.issues.join('').includes('内键合契约'), id);
    assert.match(r.issues.join(''), /待后端真回包样本/, id);
  }
  // 冲突键登记不别名映射：generatedAt/round/reason/id/status
  assert.deepEqual(m.get('FD118').evidence.unknownKeys, ['generatedAt']);
  assert.deepEqual(m.get('FD119').evidence.unknownKeys, ['round']);
  assert.deepEqual(m.get('FD004').evidence.unknownKeys, ['reason']);
  assert.deepEqual(m.get('FD017').evidence.unknownKeys, ['id', 'status']);
  // 缺键明示：单键形缺哪些契约内键可核对
  assert.ok(m.get('FD261').evidence.missingFields
    .some(x => x.startsWith('mode')));
  assert.ok(m.get('FD091').evidence.missingFields
    .some(x => x.startsWith('templateCount')));
  assert.ok(m.get('FD005').evidence.missingFields
    .some(x => x.startsWith('calendarDay')));
});

test('326-15 C3内键：null走契约面标注，旧快照null不报ok-null', () => {
  const m = byId(consumeComplex52({
    '/api/diag': { backoff: null, dayGuard: null },
    '/api/shortline': { timing: null, cycle: null },
    '/api/config': { investmentAssistant: null },
    '/api/push-log': { result: null },
    '/api/research/evidence-workbench': { result: null },
  }, CTX));
  for (const id of ['FD004', 'FD005']) {
    assert.equal(m.get(id).state, 'ok-null', id);
    assert.equal(m.get(id).evidence.contract, 'muse-isolated-v1', id);
    assert.equal(m.get(id).evidence.countsAsReal, false, id);
    assert.match(m.get(id).issues.join(''), /生产真值待确认/, id);
  }
  for (const id of ['FD118', 'FD119', 'FD261', 'FD017', 'FD091']) {
    assert.equal(m.get(id).state, 'invalid', id);
    assert.equal(m.get(id).evidence.countsAsReal, false, id);
  }
  const snap = byId(consumeComplex52({ '/api/diag': { backoff: null,
    dayGuard: null, snapshotRetained: true, snapshotDay: '20261218' } },
    CTX));
  assert.equal(snap.get('FD004').state, 'stale');
  assert.equal(snap.get('FD005').state, 'stale');
  // 非对象同样走契约面 invalid，不回显原值
  const bad = byId(consumeComplex52(
    { '/api/config': { investmentAssistant: 'secret-pref' } }, CTX));
  assert.equal(bad.get('FD261').state, 'invalid');
  assert.ok(!JSON.stringify(bad.get('FD261')).includes('secret-pref'));
});

test('326-15 C3内键：契约全形只记隔离consumed，敏感值不回显', () => {
  const m = byId(consumeComplex52({
    '/api/config': { investmentAssistant: { enabled: true, mode: 'assist',
      riskProfile: null, watchCodes: ['600000'], notify: true,
      apiToken: 'SECRET-VALUE-15' } },
  }, CTX));
  const r = m.get('FD261');
  assert.equal(r.state, 'invalid'); // 敏感键在场整条降级
  assert.ok(!JSON.stringify(r).includes('SECRET-VALUE-15'));
  const ok = byId(consumeComplex52({
    '/api/diag': { backoff: { failures: 2, delayMs: 2000, capMs: 60000,
        nextRetryAt: NOW + 1000, coolingDown: true },
      dayGuard: { tradingDay: '20261219', calendarDay: '20261219',
        isTradingDay: true, guardState: 'open', intercept: false,
        reason: null, checkedAt: NOW } },
  }, CTX));
  for (const id of ['FD004', 'FD005']) {
    assert.equal(ok.get(id).state, 'consumed', id);
    assert.equal(ok.get(id).evidence.truthStatus,
      'isolated-contract-unconfirmed', id);
    assert.deepEqual(ok.get(id).evidence.missingFields, [], id);
    assert.match(ok.get(id).issues.join(''), /不计真实\/签收/, id);
  }
});
