// 13再下一波:漏斗入选正式入口消费(观察池 signal:false+行业核对)
import test from 'node:test';
import assert from 'node:assert/strict';
import { runSupplyScan, watchPoolView, industryFieldAudit }
  from '../public/nova/muse-distill13-supply-scan.mjs';
import { createScanCoreBridge, createScanFetchBatch }
  from '../public/nova/muse-scan-core-bridge.mjs';
import { readFileSync } from 'node:fs';

const NOW = Date.parse('2026-12-18T15:05:00+08:00');
const row = (code, extra = {}) => ({ code, name: '股' + code, price: 10,
  changePct: 2, volumeRatio: 2, amountWan: 50000, pe: 10,
  date: '2026-12-18', at: NOW - 60000, source: 'tencent', ...extra });
const profile = { id: 'verify-only', family: 'verify',
  hardFilters: [{ field: 'amountWan', op: '>=', value: 1000 }],
  factors: [{ field: 'volumeRatio', weight: 1, curve: [[0, 0], [3, 100]] }],
  sectorBucket: { field: 'industry', maxPerBucket: 1 }, topN: 10 };

test('行业字段审计:真实批量行无行业如实missing,有才present', () => {
  const a = industryFieldAudit([row('600000'), row('000001')], 'industry');
  assert.equal(a.state, 'absent');
  assert.equal(a.sectorBucketUsable, false);
  assert.equal(a.present.industry, 0);
  const b = industryFieldAudit(
    [row('600000', { industry: '银行' })], 'industry');
  assert.equal(b.state, 'present');
  assert.equal(b.sectorBucketUsable, true);
});

test('无行业字段时行业桶不猜:入选进overflow未判定,观察池signal恒false', () => {
  const scan = runSupplyScan({ batch: { rows: [row('600000'), row('000001')],
    requested: 2 }, profile, nowMs: NOW });
  assert.equal(scan.watchPool.state, 'candidates');
  assert.equal(scan.watchPool.signal, false);
  assert.equal(scan.watchPool.candidates.length, 0);
  assert.equal(scan.watchPool.overflow.length, 2);
  assert.ok(scan.watchPool.overflow.every(c =>
    c.overflowReason === 'sector-missing-undecided' &&
    c.sector === null && c.signal === false));
  assert.equal(scan.industryAudit.state, 'absent');
});

test('真实行业字段在行时行业桶生效:同行业只留1,候选带行业名', () => {
  const scan = runSupplyScan({ batch: { rows: [
    row('600000', { industry: '银行', volumeRatio: 3 }),
    row('000001', { industry: '银行', volumeRatio: 2 }),
    row('300750', { industry: '电池', volumeRatio: 1 })],
    requested: 3 }, profile, nowMs: NOW });
  const wp = scan.watchPool;
  assert.equal(wp.candidates.length, 2);
  assert.deepEqual(wp.candidates.map(c => c.sector), ['银行', '电池']);
  assert.ok(wp.candidates.every(c => c.signal === false && c.name));
  assert.equal(wp.overflow.length, 1);
  assert.match(wp.overflow[0].overflowReason, /sector-cap:银行/);
});

test('profile未注入/伪造signal:观察池未判定且signal强制false', () => {
  const scan = runSupplyScan({ batch: { rows: [row('600000')],
    requested: 1 }, nowMs: NOW });
  assert.equal(scan.watchPool.state, 'profile-not-injected');
  assert.equal(scan.watchPool.candidates.length, 0);
  const forged = watchPoolView({ ok: true, signal: true,
    funnel: { ok: true, signal: true, selected: [] } });
  assert.equal(forged.signal, false);
  assert.equal(forged.forgedSignalIgnored, true);
});

test('扫描桥保留筛选字段+profile注入校验+snapshot观察池', async () => {
  const supply = { quoteBatch: async () => ({ ok: true, rows: [
    { ...row('600000', { industry: '银行' }), time: '15:04:00' }] }) };
  const fetchBatch = createScanFetchBatch({ supply,
    fetchImpl: async () => { throw new Error('no'); },
    targetDayFn: () => '2026-12-18' });
  const rows = await fetchBatch({ source: 'tencent', codes: ['600000'] });
  assert.equal(rows[0].name, '股600000');
  assert.equal(rows[0].volumeRatio, 2);
  assert.equal(rows[0].industry, '银行');

  const bridge = createScanCoreBridge({ supply,
    fetchImpl: async () => { throw new Error('no'); },
    targetDayFn: () => '2026-12-18', nowFn: () => NOW,
    sleepFn: async () => {} });
  assert.equal(bridge.snapshot({ now: NOW }).watchPool.state,
    'undetermined');
  assert.equal(bridge.setScreenProfile({ id: 'x' }).ok, false);
  assert.equal(bridge.snapshot({ now: NOW }).screenProfileInjected, false);
  assert.equal(bridge.setScreenProfile(profile).ok, true);
  const r = bridge.startFullRound(['600000']);
  assert.equal(r.started, true);
  await bridge.inFlight;
  const snap = bridge.snapshot({ now: NOW });
  assert.equal(snap.watchPool.state, 'candidates');
  assert.equal(snap.watchPool.candidates.length, 1);
  assert.equal(snap.watchPool.candidates[0].sector, '银行');
  assert.equal(snap.watchPool.candidates[0].signal, false);
  assert.match(bridge.wiredLine({ now: NOW }),
    /观察池=candidates 候选1只 signal=false/);
});

test('正式入口消费观察池:live页渲染signal=false与行业未判定', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-live.html', import.meta.url), 'utf8');
  assert.match(html, /观察池候选（非买入信号，signal=false）/);
  assert.match(html, /__FAYO_SCREEN_PROFILE__/);
  assert.match(html, /未判定\(行业字段缺失\)/);
  assert.match(html, /snap\.watchPool/);
});
