// 08下一波：账本26 持久化实例正式入口挂载 + 重启重放验证。
// 经 muse-live-entry.createLiveEntryMount 真挂载（宿主注入
// storage），落账→新建 mount（模拟页面重启）→日志重放回读→
// dispatchLive 派发回读。隔离合成行，countsAsReal=false 不签收；
// 真实账本行集/登录回包/真机 localStorage 未验。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { createLedger26MemoryStorage }
  from '../public/nova/muse-p1a-p1b-ledger26-supply.mjs';

const AT = Date.parse('2026-12-19T10:00:00Z');
const DAY = '2026-12-19';
const ROUTES = ['/api/quant-picks', '/api/auction-resonance',
  '/api/intraday-strong', '/api/wash-trend', '/api/preseal',
  '/api/shortline', '/api/v6/matches'];
const mountWith = (storage, role) => createLiveEntryMount({
  getSessionRole: () => role,
  getCtx: () => ({ tradeDay: DAY, now: AT }),
  ledger26Storage: storage,
});

test('08:正式入口挂载落账→重启重放→派发回读produced', () => {
  const storage = createLedger26MemoryStorage();
  const m1 = mountWith(storage, 'edit');
  assert.equal(m1.ledger26Summary().supplied, true);
  assert.equal(m1.ledger26Summary().status.persistence,
    'injected-storage');
  const L = m1.ledger26Supply();
  assert.equal(L.c1.recordLedger7('C03', { day: DAY,
    pools: ROUTES.map((route, i) => ({ route,
      state: i ? 'empty' : 'ready', denominator: 100 + i,
      codes: i ? [] : ['600000', '000001'] })) }).persisted, true);
  assert.equal(L.c1.recordC37({ decisionId: 'd1', batchId: 'b1',
    version: 'v1', day: DAY, at: AT, rows: [
      { code: '600000', outcome: 'selected', arrived: true },
      { code: '000001', outcome: 'rejected', arrived: false }] })
    .persisted, true);
  assert.equal(L.recon.appendRows('11.a',
    [{ sampleId: 's1', code: '600000', returnPct: 1 }],
    { source: 'export-a', window: DAY, asOf: AT, ctx: {} })
    .persisted, true);
  assert.equal(m1.ledger26Summary().status.journalEntries, 3);
  // 同 mount 派发即供只读门面（不再 not-supplied）
  const r1 = m1.dispatchLive('C03', {});
  assert.equal(r1.ownerResult.ledger.state, 'produced');
  assert.equal(r1.ledger26.status.journalEntries, 3);
  assert.equal(r1.signoffDelta, 0);

  // 重启：新 mount 同 storage，日志验链重放恢复
  const m2 = mountWith(storage, 'view');
  assert.equal(m2.ledger26Summary().status.state, 'ready');
  assert.equal(m2.ledger26Summary().status.journalEntries, 3);
  assert.equal(m2.ledger26Supply().c1.readC37('b1').state,
    'produced');
  assert.equal(m2.ledger26Supply().recon.rows('11.a').length, 1);
  const r2 = m2.dispatchLive('C03', {});
  assert.equal(r2.ownerResult.ledger.state, 'produced');
  assert.equal(r2.ledger26.status.countsAsReal, false);
});

test('08:写面只认edit会话;view/未知拒绝不落盘', () => {
  const storage = createLedger26MemoryStorage();
  for (const role of ['view', 'unknown', null]) {
    const m = mountWith(storage, role);
    const w = m.ledger26Supply().c1.executeC31(
      { key: 'k', at: AT, content: { v: 1 }, confirmed: true });
    assert.equal(w.state, 'rejected');
    assert.equal(w.error, 'ledger26-write-requires-edit-session');
    assert.equal(w.persisted, false);
  }
  assert.equal(storage.getItem('fayo-ledger26-supply-v1'), null);
});

test('08:未供给/memory-only/坏适配器如实标注不冒充', () => {
  const none = createLiveEntryMount({});
  assert.equal(none.ledger26Summary().supplied, false);
  assert.equal(none.ledger26Supply(), null);
  const r = none.dispatchLive('C03', {});
  assert.equal(r.ownerResult.ledger.state, 'not-supplied');
  const mem = mountWith(null, 'edit');
  assert.equal(mem.ledger26Summary().status.persistence,
    'memory-only');
  const bad = createLiveEntryMount({ ledger26Storage: {} });
  assert.equal(bad.ledger26Summary().supplied, false);
  assert.match(bad.ledger26Summary().supplyMissing[0],
    /ledger26-storage-adapter-invalid/);
  const badHost = createLiveEntryMount({ ledger26: { c1: {} } });
  assert.equal(badHost.ledger26Summary().supplied, false);
});

test('08:日志篡改重启后入口fail-closed,派发不报produced', () => {
  const storage = createLedger26MemoryStorage();
  const m1 = mountWith(storage, 'edit');
  m1.ledger26Supply().c1.recordLedger7('C03', { day: DAY,
    pools: ROUTES.map((route, i) => ({ route,
      state: i ? 'empty' : 'ready', denominator: 100 + i,
      codes: i ? [] : ['600000'] })) });
  const key = 'fayo-ledger26-supply-v1';
  const doc = JSON.parse(storage.getItem(key));
  doc.entries[0].args[1].pools[0].codes = ['600519'];
  storage.setItem(key, JSON.stringify(doc));
  const m2 = mountWith(storage, 'edit');
  assert.equal(m2.ledger26Summary().status.state, 'corrupt');
  const r = m2.dispatchLive('C03', {});
  assert.notEqual(r.ownerResult.ledger.state, 'produced');
  assert.equal(m2.ledger26Supply().c1.readC37('b1').state,
    'rejected');
});

test('08:身份清除不清日志且如实标注retained', () => {
  const storage = createLedger26MemoryStorage();
  const m = mountWith(storage, 'edit');
  m.ledger26Supply().c1.executeC31(
    { key: 'k1', at: AT, content: { v: 1 }, confirmed: true });
  const cleared = m.clearRealPayloads('identity-clear:test');
  assert.equal(cleared.ledger26Retained, true);
  assert.equal(m.ledger26Summary().status.journalEntries, 1);
});

test('08:正式页注入localStorage挂载(静态守卫)', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-live.html', import.meta.url), 'utf8');
  assert.match(html, /ledger26Storage: \(\(\) => \{/);
  assert.match(html, /window\.localStorage/);
  assert.match(html, /__fayo_ledger26_probe__/);
});
