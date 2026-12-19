// P2-A158 字段消费接卡片/候选逐卡核验（离线合成回包，非真实回包验收）
import test from 'node:test';
import assert from 'node:assert/strict';
import { P2A_CANDIDATE_ROUTES, p2aSpecsForCard, consumeCardP2A,
  executeCardWithP2A, consumeCandidateP2A, auditP2ACardCoverage,
  verifyAllCardsOffline } from '../public/nova/muse-p2a-card-candidate.mjs';

const NOW = Date.UTC(2026, 11, 19, 10, 0, 0);
const pool = () => ({ items: [{ code: '600000', name: '浦发银行',
    currentCardObservation: { quote: { code: '600000', price: 10,
      priceType: 'latest', at: NOW - 5000, source: 'tencent',
      tradeDay: '2026-12-19' } } }],
  count: 1, boardFallback: false, note: 'x', marketFrozen: false,
  freezeUnavailable: false, snapshotRetained: false, snapshotDay: null });
const PAYLOADS = {
  '/api/diag': { ok: true, at: NOW, ts: new Date(NOW).toISOString(),
    notificationArchive: { receiverDeliveryCertified: false },
    financial: null, backoff: null, dayGuard: null },
  '/api/state': { snapshotSchemaVersion: 1, sessionRole: 'view',
    marketClock: { day: '2026-12-19', trading: false },
    snapshotDay: '20261219',
    dashboard: { observedAt: NOW, indices: [{}], mood: { upRatio: 55 },
      rows: [{ code: '600000', name: '浦发银行', price: 10 }] },
    opportunityRadar: { items: [{}] },
    external: { items: { margin: { note: 'x', rzBalance: 100,
      rqBalance: 5, totalBalance: 105, date: '2026-12-18',
      partial: false, sourceQuoteAt: null } } },
    closeSession: { cards: {} }, configRevisionHint: 3 },
  '/api/fast-stock-moves/watch': { limit: 20,
    items: [{ code: '600000', name: '浦发银行', condition: { price: 10.5 } }] },
  '/api/shortline': { candidates: [{ code: '600000', name: '浦发银行', score: 88 }], generatedAt: NOW, timing: {},
    cycle: {}, marketFrozen: false, freezeUnavailable: false,
    snapshotRetained: false, snapshotDay: null },
  '/api/v6/matches': { snapshotId: 's1', totalScanned: 5582,
    totalStocks: 5582, totalSignals: 1, hasMore: false, nextCursor: null,
    items: [{ code: '600000', hit: [{ id: 'h1', text: 'x' }] }],
    completeForScope: true, liveCertified: false },
  '/api/quant-picks': pool(), '/api/auction-resonance': pool(),
  '/api/intraday-strong': pool(), '/api/wash-trend': pool(),
  '/api/preseal': { day: '20261219', sealedN: 30, preN: 40, preRate: 75,
    items: [{ code: '600000', via: 'x', result: 'y' }],
    marketFrozen: false, freezeUnavailable: false,
    snapshotRetained: false, snapshotDay: null },
  '/api/kline': { rows: [{ volume: 100, amount: 1000 }], hasMore: false,
    nextEnd: null, dataQuality: { learningEligible: true,
      amountMethod: 'reported' } },
  '/api/analyze': { flowWhy: '主力净流入' },
  '/api/research/evidence-workbench': { ok: true,
    result: { templates: [{}] } },
  '/api/research/deep/capital-policy': { result: { mode: 'x',
    researchOnly: true, canNotify: false, canTrade: false } },
  '/api/opportunity-radar/receiver': { result: { receiver: {
    status: 'available', revision: 1, focus: ['600000'],
    preferences: { minimumPriority: 2 } } } },
  '/api/holdings': { items: [{}], valuationStatus: 'pending',
    summary: { capital: 100000, positionPct: 50, market: 50000,
      profit: 1000 },
    cfg: { maxPosPct: 80, stopPct: 5, reducePct: 10, takePct: 20 },
    brokerVerified: false, canTrade: false },
  '/api/push-log': { log: [{}], count: 1, shown: 1, sentToday: 1,
    result: {} },
  '/api/decision-center/pick-review': { result: { day: '2026-12-19',
    status: 'done', asOf: NOW, rows: [{ code: '600000',
      freezeHash: 'abc', price: 10.41, windows: [{}] }] } },
  '/api/lock/status': { role: 'view', hasPassword: true,
    hasViewPassword: false, hasBoundPhone: true,
    boundPhone: '138****0000', appVer: '1' },
  '/api/lock/phone': { bound: true, masked: '138****0000',
    ownershipVerified: false },
  '/api/lock/devices': { items: [{ id: 'd1', role: 'view', ts: NOW,
    idleLeftHours: 1 }], viewIdleHours: 24 },
  '/api/config': { revision: 1, writable: true, investmentAssistant: {},
    cfgSet: {}, cfgRange: {} },
};

test('覆盖审计：40卡/21覆盖/19无字段，unique158与逐卡合计分开', () => {
  const a = auditP2ACardCoverage();
  assert.equal(a.cards, 40);
  assert.equal(a.coveredCards.length, 21);
  assert.equal(a.uncoveredCards.length, 19);
  assert.equal(a.uniqueFields, 158);
  assert.equal(a.perCardFieldSum, 274);
  assert.equal(a.sharedDuplicateCount, 116);
  assert.equal(a.responseVerifiedCards, 0);
  assert.equal(a.success, false);
  assert.equal(p2aSpecsForCard('C99'), null);
  assert.equal(p2aSpecsForCard('C04').length, 0);
  assert.equal(p2aSpecsForCard('C03').length, 65);
});

test('逐卡核验（合成全路由回包）：无invalid/missing，复杂只needs-backend', () => {
  const v = verifyAllCardsOffline(PAYLOADS, { now: NOW });
  assert.equal(v.summary.cards, 40);
  assert.equal(v.summary.covered, 21);
  assert.equal(v.summary.byState.invalid, 0, JSON.stringify(
    v.perCard.flatMap(c => c.rows.filter(r => r.state === 'invalid')
      .map(r => c.cardId + ':' + r.id + ':' + r.issues.join()))));
  assert.equal(v.summary.byState.missing, 0);
  // holdings valuationStatus=pending 与 push-log result={} 触发共享
  // 拒绝守卫(fail-closed):C07/C08/C09/C11 共41行blocked,如实登记不绕过
  assert.equal(v.summary.byState.blocked, 41);
  for (const id of ['C08', 'C09', 'C11']) {
    const c = v.perCard.find(x => x.cardId === id);
    assert.equal(c.summary.byState.blocked, c.summary.total, id);
  }
  assert.ok(v.summary.byState.ok > 0);
  assert.ok(v.summary.byState['needs-backend'] > 0);
  assert.equal(v.responseVerified, false);
  for (const c of v.perCard) assert.equal(c.success, false, c.cardId);
});

test('空回包逐卡：覆盖卡全missing不冒充ok，无字段卡明示', () => {
  const v = verifyAllCardsOffline({}, { now: NOW });
  assert.equal(v.summary.byState.ok, 0);
  assert.equal(v.summary.byState.missing, 274);
  const c04 = consumeCardP2A('C04', {});
  assert.equal(c04.summary.total, 0);
  assert.ok(c04.blockers.some(b => b.includes('无P2-A字段')));
  assert.equal(consumeCardP2A('C99', {}).state, 'unknown-card');
});

test('拒绝/模拟包阻断不消费；脱敏不回显', () => {
  const bad = consumeCardP2A('C03',
    { '/api/quant-picks': { simulated: true, count: 1 } }, { now: NOW });
  const qp = bad.routes.find(r => r.route === '/api/quant-picks');
  assert.equal(qp.payloadState, 'blocked');
  assert.ok(qp.rows.every(r => r.state === 'blocked' && r.value === null));
  const c13 = consumeCardP2A('C13', PAYLOADS, { now: NOW });
  const phone = c13.rows.find(r => r.id === 'FD052');
  assert.equal(phone.value, '***');
  assert.ok(!JSON.stringify(c13).includes('138****0000'));
});

test('候选门：全路由meta齐才metaUsable，部分缺失/invalid即不可用', () => {
  assert.equal(P2A_CANDIDATE_ROUTES.length, 8);
  const full = consumeCandidateP2A(PAYLOADS, { now: NOW });
  assert.equal(full.gate.metaUsable, true, full.gate.reasons.join(';'));
  assert.ok(full.gate.reasons.some(r => r.includes('子键未验')));
  assert.equal(full.responseVerified, false);
  // 回归：只给1/8路由此前假可用
  const partial = consumeCandidateP2A(
    { '/api/quant-picks': pool() }, { now: NOW });
  assert.equal(partial.gate.metaUsable, false);
  assert.ok(partial.gate.reasons.some(r => r.includes('无回包')));
  const invalid = consumeCandidateP2A({ ...PAYLOADS,
    '/api/preseal': { ...PAYLOADS['/api/preseal'], preRate: 10 } },
    { now: NOW });
  assert.equal(invalid.gate.metaUsable, false);
  assert.ok(invalid.gate.reasons.some(r => r.includes('FD217')));
});

test('executeCardWithP2A：经卡片执行器取数后消费，异常不吞', async () => {
  const client = { api: async (url) => {
    const path = url.split('?')[0];
    if (!PAYLOADS[path]) throw Object.assign(new Error('404'),
      { status: 404 });
    return PAYLOADS[path];
  } };
  const r = await executeCardWithP2A(client, 'C12',
    { role: 'view', now: NOW });
  assert.equal(r.p2a.cardId, 'C12');
  assert.ok(r.p2a.summary.total > 0);
  assert.equal(r.p2a.success, false);
  await assert.rejects(() => executeCardWithP2A(null, 'C12', {}));
});

test('红队高1-3：候选 gate 零行/count/旧快照/roster/裸行任一即不开', () => {
  const ctx = { now: NOW, tradeDay: '2026-12-19',
    roster: { '600000': '浦发银行', '000001': '平安银行' } };
  assert.equal(consumeCandidateP2A(PAYLOADS, ctx).gate.metaUsable, true);
  const zero = consumeCandidateP2A({ ...PAYLOADS,
    '/api/quant-picks': { ...pool(), items: [], count: 0 } }, ctx);
  assert.equal(zero.gate.metaUsable, false);
  assert.ok(zero.gate.reasons.some(r => r.includes('零行')));
  const lie = consumeCandidateP2A({ ...PAYLOADS,
    '/api/quant-picks': { ...pool(), count: 999 } }, ctx);
  assert.equal(lie.gate.metaUsable, false);
  const snap = consumeCandidateP2A({ ...PAYLOADS,
    '/api/quant-picks': { ...pool(), snapshotRetained: true,
      snapshotDay: '20261218' } }, ctx);
  assert.equal(snap.gate.metaUsable, false);
  const unknown = consumeCandidateP2A({ ...PAYLOADS,
    '/api/quant-picks': { ...pool(),
      items: [{ code: '999999', price: 10 }] } }, ctx);
  assert.equal(unknown.gate.metaUsable, false);
  const bare = consumeCandidateP2A({ ...PAYLOADS,
    '/api/quant-picks': { ...pool(), items: [{ code: '600000' }] } }, ctx);
  assert.equal(bare.gate.metaUsable, false);
  assert.ok(bare.gate.reasons.some(r => r.includes('裸 code')));
});
