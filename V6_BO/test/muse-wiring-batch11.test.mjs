import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnoverEvidenceView, strategy36Url } from '../public/nova/muse-wiring-batch11.mjs';

const payload = { ok: true, result: { code: '300470', tradeDate: '2026-12-18', scope: 'szse-turnover',
  researchOnly: true, canTrade: false, canTrain: false, canNotify: false,
  evidence: { code: '300470', source: 'tencent', turnoverPct: 10, turnoverStatus: 'consistent',
    volumeShares: 999999, floatShares: 1,
    capital: { code: '300470', tradeDate: '2026-12-18', source: 'szse', scope: 'szse-a-share-list',
      comparison: 'consistent', canTrade: false, canNotify: false, canTrain: false,
      sourceHash: 'a'.repeat(64), volumeShares: 1000, floatShares: 10000,
      recomputedTurnover: 10, receivedAt: 1766000000000 } },
  evaluations: [{ id: 'R1', checks: [
    { field: 'turnoverPct', value: 10, threshold: 5, unit: 'percent', pass: true, evidenceDate: '2026-12-18' },
    { field: 'floatTurnover', value: 1, pass: true, revoked: true },
    { field: '换手承接', value: null, pass: null, evidenceDate: '2026-12-19' },
    { field: 'volumeRatio', value: 2, pass: true },
  ] }] } };

test('普通与深市分查 URL：换手带 basis=szse-turnover', () => {
  assert.equal(strategy36Url('300470', '2026-12-18').url,
    '/api/research/strategy36?symbol=300470&date=2026-12-18');
  assert.equal(strategy36Url('300470', '2026-12-18', 'szse-turnover').url,
    '/api/research/strategy36?symbol=300470&date=2026-12-18&basis=szse-turnover');
  assert.equal(strategy36Url('600000', '2026-12-18', 'szse-turnover').ok, false);
});

test('ready: 只按 evidence.capital 复算，不猜根部股数；排除撤回/未来证据', () => {
  const v = turnoverEvidenceView(payload, { code: '300470', date: '2026-12-18', role: 'editor' });
  assert.equal(v.state, 'ready');
  assert.equal(v.turnoverCalc, 10);
  assert.equal(v.volumeShares, 1000);
  assert.equal(v.satisfiedCount, 1);
  assert.equal(v.canEdit, false);
  assert.equal(v.importAction.explicit, true);
  assert.equal(v.importAction.auto, false);
});
test('身份歧义与日期不一致不展示', () => {
  assert.equal(turnoverEvidenceView(payload, { code: '600000', date: '2026-12-18' }).state, 'identity_mismatch');
  assert.equal(turnoverEvidenceView(payload, { code: '300470', date: '2026-12-17' }).state, 'date_mismatch');
  assert.equal(turnoverEvidenceView({ ok: false, error: 'source unavailable' }, { code: '300470' }).state, 'not_run');
});
test('缺 capital 不复算不填零（根部股数不猜）；查看者无导入入口', () => {
  const p2 = structuredClone(payload); delete p2.result.evidence.capital;
  const v = turnoverEvidenceView(p2, { code: '300470', date: '2026-12-18', role: 'viewer' });
  assert.equal(v.state, 'missing_evidence');
  assert.equal(v.turnoverCalc, null);
  assert.equal(v.volumeShares, null);
  assert.equal(v.importAction, null);
});
test('capital 冲突/权限标志异常停展示', () => {
  const p3 = structuredClone(payload); p3.result.evidence.capital.source = 'other';
  assert.equal(turnoverEvidenceView(p3, { code: '300470', date: '2026-12-18' }).state, 'conflict');
  const p4 = structuredClone(payload); p4.result.evidence.capital.canTrade = true;
  const v4 = turnoverEvidenceView(p4, { code: '300470', date: '2026-12-18' });
  assert.equal(v4.state, 'conflict');
  assert.ok(v4.conflicts.includes('capital.canTrade'));
  const p5 = structuredClone(payload); p5.result.scope = 'market-close';
  assert.equal(turnoverEvidenceView(p5, { code: '300470', date: '2026-12-18' }).state, 'conflict');
});
