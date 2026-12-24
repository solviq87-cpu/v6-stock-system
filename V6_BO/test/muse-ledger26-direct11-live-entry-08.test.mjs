// 08闭环机制：direct11 宿主侧正式入口接线专项。
// 合成宿主直供只证明供给→落账→派发回读闭环自洽；
// C26 公开样本为真实新浪日K归档行，授权/中央裁决仍外部。
// countsAsReal=false、转完整 0，不签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { DIRECT11_IDS }
  from '../public/nova/muse-ledger26-direct11-08.mjs';

const AT = Date.parse('2026-12-19T10:00:00Z');
const DAY = '2026-12-19';
const hostAll = () => ({
  EV09: { poolId: '13', day: DAY, modelVersion: 'v1',
    learningProfileDay: '2026-12-18' },
  EV10: { day: DAY, inputCodes: ['600000', '000001'],
    keptCodes: ['600000'], invalidatedCodes: ['000001'] },
  R14: { runId: 'r1', startedAt: AT,
    lines: [{ at: AT, level: 'info', text: 'start' }] },
  R15: { strategyId: 's1', params: { threshold: 0.5 },
    scanning: false, lastScanAt: AT, scannedCount: 8,
    denominator: 10 },
  R18: { day: DAY, signals: [{ id: 'a', code: '600000', hit: true }] },
  REVIEW09: { day: DAY, batchId: 'b1',
    rows: [{ code: '600000', selected: true, hit: true }] },
  REVIEW11: { day: DAY, strategyId: 's1',
    rows: [{ id: 'w1', returnPct: 2 }] },
  REVIEW13: { day: DAY, archiveDay: '2026-12-18', source: 'x',
    archiveId: 'a1', rows: [{ id: 'r1', code: '600000' }] },
  R20: { rows: [{ id: 'a1', strategyId: 'alpha', returnPct: 4,
    day: '2026-12-18' }] },
  REVIEW12: { day: DAY, planDay: '2026-12-22', planSource: 'p',
    rows: [{ code: '600000', watch: true, score: 9 }] },
  C26: { code: '600000', provider: 'x',
    rows: [{ id: 'r1', day: '2026-12-18', close: 10 }] },
});
const mount = (role, extra = {}) => createLiveEntryMount({
  getSessionRole: () => role,
  getCtx: () => ({ now: AT, tradeDay: DAY }),
  ledger26Storage: null, ...extra });

test('宿主未供：11条全missing逐项列字段，供给零落账', () => {
  const m = mount('edit');
  const s = m.ledger26Direct11Summary();
  assert.deepEqual([...s.missingIds], [...DIRECT11_IDS]);
  assert.equal(s.hostSource, 'none');
  for (const i of s.items) assert.ok(i.missing.length >= 3, i.id);
  const r = m.supplyLedger26Direct11();
  assert.deepEqual(r.recordedIds, []);
  assert.equal(r.countsAsReal, false);
  assert.equal(r.signoffDelta, 0);
});

test('edit宿主直供11条：落账recorded且dispatchLive回读ready', () => {
  const m = mount('edit', { getLedger26Direct11: hostAll });
  const s = m.ledger26Direct11Summary();
  assert.deepEqual([...s.readyIds], [...DIRECT11_IDS]);
  assert.equal(s.hostSource, 'host-provider');
  // 汇总不回显直供值
  assert.ok(!JSON.stringify(s.items).includes('modelVersion":"v1'));
  const r = m.supplyLedger26Direct11();
  assert.deepEqual(r.recordedIds, [...DIRECT11_IDS],
    JSON.stringify(r.results.filter(x => !x.recorded)));
  for (const id of DIRECT11_IDS) {
    const d = m.dispatchLive(id);
    assert.equal(d.countingVerdict, 'ready', id);
    assert.equal(d.ok, false, `${id} 外部剩余未消除不得绿`);
    assert.deepEqual(d.ownerResult.missing, [], id);
  }
});

test('view会话供给零落账；mount初始直供身份清除后不串', () => {
  const v = mount('view', { ledger26Direct11: hostAll() });
  const r = v.supplyLedger26Direct11();
  assert.deepEqual(r.recordedIds, []);
  assert.ok(r.results.every(x => x.state === 'rejected'));
  const cleared = v.clearRealPayloads('identity');
  assert.equal(cleared.ledger26Direct11InitialCleared, true);
  assert.equal(v.ledger26Direct11Summary().hostSource, 'none');
  assert.deepEqual([...v.ledger26Direct11Summary().missingIds],
    [...DIRECT11_IDS]);
});

test('C26已有公开值闭环：真实新浪日K60根落账回读ready', () => {
  const sample = JSON.parse(fs.readFileSync(new URL(
    '../../docs/validation/fayo-distill15-sina-daily60-sample-20261219.json',
    import.meta.url), 'utf8'));
  assert.equal(sample.bars.length, 60);
  const host = { C26: { code: sample.code,
    provider: 'sina-kline',
    rows: sample.bars.map(b => ({ id: b.day, day: b.day,
      close: b.close })) } };
  const m = mount('edit');
  const r = m.supplyLedger26Direct11(host);
  assert.deepEqual(r.recordedIds, ['C26']);
  assert.equal(r.missingIds.length, 10);
  const d = m.dispatchLive('C26');
  assert.equal(d.countingVerdict, 'ready');
  assert.equal(d.ok, false, '采集/导入授权仍外部');
  assert.match(String(d.ownerResult.externalRemaining), /授权/);
});

test('账本未供给：ready条目如实missing入口不自建', () => {
  const m = createLiveEntryMount({
    getSessionRole: () => 'edit',
    getCtx: () => ({ now: AT, tradeDay: DAY }) });
  const r = m.supplyLedger26Direct11(
    { EV09: hostAll().EV09 });
  assert.deepEqual(r.recordedIds, []);
  assert.equal(r.ledgerSupplied, false);
  assert.match(r.results[0].missing[0], /入口未供给/);
});
