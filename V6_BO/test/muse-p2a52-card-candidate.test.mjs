// P2-A52 复杂字段卡片/候选消费接线（离线合成回包，非真实回包验收）
import test from 'node:test';
import assert from 'node:assert/strict';
import { consumeP2A52Cards, consumeP2A52Card, consumeP2A52Candidates,
  summarizeP2A52, P2A52_CANDIDATE_IDS }
  from '../public/nova/muse-p2a52-card-candidate.mjs';

const NOW = Date.UTC(2026, 11, 19, 10, 0, 0);
const CTX = { now: NOW, tradeDay: '2026-12-19',
  roster: { '600000': '浦发银行', '000001': '平安银行' } };
const pool = () => ({ items: [{ code: '600000', name: '浦发银行',
    currentCardObservation: { quote: { code: '600000', price: 10,
      priceType: 'latest', at: NOW - 5000, source: 'tencent',
      tradeDay: '2026-12-19' } } }],
  count: 1, boardFallback: false, note: 'x', marketFrozen: false,
  freezeUnavailable: false, snapshotRetained: false, snapshotDay: null });
// 与 muse-p2a-complex52.test 同口径合成全路由回包：45 consumed/7 剩余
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

test('40卡接线：复杂字段落卡聚合，缺样本卡未判定不冒充通过', () => {
  const r = consumeP2A52Cards(PAYLOADS, CTX);
  assert.equal(r.total, 52);
  assert.equal(r.cards, 40);
  assert.deepEqual(r.byState, { consumed: 42, retired: 3, 'ok-null': 1,
    'needs-backend': 5, missing: 1 });
  assert.deepEqual([...r.remainingIds].sort(),
    ['FD004', 'FD005', 'FD017', 'FD050', 'FD083', 'FD084', 'FD091', 'FD118', 'FD119', 'FD261']);
  // 每条复杂字段至少落一张卡；无复杂字段的卡如实标注而非通过
  const covered = new Set(r.perCard.flatMap(c =>
    [...c.consumedIds, ...c.undeterminedIds, ...c.invalidIds]));
  assert.equal(covered.size, 52);
  assert.ok(r.perCard.every(c => c.success === false
    && c.responseVerified === false));
  assert.equal(r.verdicts['no-complex-fields'], 19);
  assert.ok((r.verdicts.undetermined || 0) > 0);
  assert.ok(!JSON.stringify(r).includes('138****0000')); // 脱敏不回显
  // 单卡：C03 含 FD178 已消费；含未判定字段的卡 verdict=undetermined
  const c03 = consumeP2A52Card('C03', PAYLOADS, CTX);
  assert.ok(c03.consumedIds.includes('FD178'));
  const und = r.perCard.find(c => c.verdict === 'undetermined');
  assert.ok(und.undeterminedIds.length > 0 && und.invalidIds.length === 0);
  assert.equal(consumeP2A52Card('C99', PAYLOADS, CTX).verdict, 'unknown-card');
});

test('候选接线：逐代码多源证据、无分数排名、持仓不冒充候选', () => {
  const r = consumeP2A52Candidates(PAYLOADS, CTX);
  assert.deepEqual(r.fieldIds, [...P2A52_CANDIDATE_IDS]);
  assert.equal(r.verdict, 'consumed-offline');
  assert.equal(r.gate.usable, true);
  const c = r.candidates.find(x => x.code === '600000');
  assert.ok(c.sourceCount >= 5); // 候选整行多源 + focus
  assert.ok(c.sources.some(s => s.id === 'FD178')
    && c.sources.some(s => s.id === 'FD126'));
  assert.ok(!c.sources.some(s => s.id === 'FD101')); // 持仓不进候选
  assert.equal(c.score, null);
  assert.equal(c.verdict, 'evidence-complete-offline');
  assert.equal(r.success, false);
  assert.equal(r.responseVerified, false);
});

test('空回包全未判定；invalid行codes不进候选证据', () => {
  const emptyCards = consumeP2A52Cards({}, CTX);
  assert.deepEqual(emptyCards.byState, { missing: 49, retired: 3 });
  assert.deepEqual(emptyCards.verdicts,
    { undetermined: 21, 'no-complex-fields': 19 });
  const emptyCand = consumeP2A52Candidates({}, CTX);
  assert.equal(emptyCand.verdict, 'undetermined');
  assert.equal(emptyCand.gate.usable, false);
  assert.equal(emptyCand.candidateCount, 0);
  assert.equal(emptyCand.undeterminedIds.length, P2A52_CANDIDATE_IDS.length);
  // 重复 code 候选行 invalid：其 codes 不得进入证据表
  const dup = consumeP2A52Candidates({ '/api/wash-trend': { count: 2,
    items: [{ code: '600000' }, { code: '600000' }] } }, CTX);
  assert.equal(dup.verdict, 'invalid');
  assert.deepEqual(dup.invalidIds, ['FD243']);
  assert.equal(dup.candidateCount, 0);
  assert.equal(dup.gate.usable, false);
  const s = summarizeP2A52(PAYLOADS, CTX);
  assert.equal(s.consumed, 42);
  assert.equal(s.remaining.length, 10);
  assert.equal(s.candidateVerdict, 'consumed-offline');
  assert.equal(s.success, false);
});

test('红队高1/3：空表与 999999 裸行候选 gate 不开、verdict 不升级', () => {
  const zero = {
    '/api/state': { dashboard: { observedAt: NOW, rows: [] },
      opportunityRadar: { items: [] } },
    '/api/shortline': { candidates: [], generatedAt: NOW },
    '/api/v6/matches': { items: [], totalSignals: 0 },
    '/api/quant-picks': { items: [], count: 0 },
    '/api/auction-resonance': { items: [], count: 0 },
    '/api/intraday-strong': { items: [], count: 0 },
    '/api/wash-trend': { items: [], count: 0 },
    '/api/fast-stock-moves/watch': { items: [] },
    '/api/opportunity-radar/receiver':
      { result: { receiver: { focus: [] } } },
  };
  const empty = consumeP2A52Candidates(zero, CTX);
  assert.equal(empty.candidateCount, 0);
  assert.equal(empty.gate.usable, false);
  assert.notEqual(empty.verdict, 'consumed-offline');
  const bare999 = {
    '/api/state': { dashboard: { observedAt: NOW,
        rows: [{ code: '999999' }] },
      opportunityRadar: { items: [{ type: 'surge', at: 1000,
        code: '999999' }] } },
    '/api/shortline': { candidates: [{ code: '999999' }],
      generatedAt: NOW },
    '/api/v6/matches': { items: [{ code: '999999' }], totalSignals: 1 },
    '/api/quant-picks': { items: [{ code: '999999' }], count: 1 },
    '/api/auction-resonance': { items: [{ code: '999999' }], count: 1 },
    '/api/intraday-strong': { items: [{ code: '999999' }], count: 1 },
    '/api/wash-trend': { items: [{ code: '999999' }], count: 1 },
    '/api/fast-stock-moves/watch': { items: [{ code: '999999' }] },
    '/api/opportunity-radar/receiver':
      { result: { receiver: { focus: ['999999'] } } },
  };
  const c = consumeP2A52Candidates(bare999, CTX);
  assert.equal(c.candidateCount, 0);
  assert.equal(c.gate.usable, false);
  assert.notEqual(c.verdict, 'consumed-offline');
  // count 谎报同样封 gate
  const lie = consumeP2A52Candidates({ ...PAYLOADS,
    '/api/quant-picks': { ...pool(), count: 999 } }, CTX);
  assert.equal(lie.gate.usable, false);
  assert.ok(lie.invalidIds.includes('FD178'));
});
