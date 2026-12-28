// batch84:14组离线缺陷原反例回归(统一派发/提取严格化/空入参不抛错)。
// 全部离线判定,不计签收;真实回包/正式入口/真机/盘中/飞书仍未验。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchIntegrated } from '../public/nova/muse-integration-hub.mjs';
import { extractFN048, extractFN049, extractFN067,
  extractFN091, extractC36 } from '../public/nova/muse-p1a-closeout.mjs';
import { runMarketPoolStockFlow } from '../public/nova/muse-flow-market-pool-stock.mjs';
import { p3bcCheck } from '../public/nova/muse-p3bc-closeout.mjs';
import { extractField } from '../public/nova/muse-p2a-fdget158.mjs';
import { auditMarketTimeliness } from '../public/nova/muse-batch82-market-timeliness.mjs';
import { p2bGuard } from '../public/nova/muse-p2b-permission-guard.mjs';
import { classifyCard, executeTieredCard } from '../public/nova/muse-card-wiring-tiers.mjs';
import { verifyCardWithTier } from '../public/nova/muse-card-tier-verify.mjs';

test('1 hub编号归一:小写FD/P2B/batch82不再未接线', () => {
  assert.equal(dispatchIntegrated('fd003', { ts: new Date().toISOString() /* batch95: 写死日期跨日时炸,改相对时点 */ }).state, 'ok');
  assert.equal(dispatchIntegrated(' c13 ', { role: 'edit', action: 'logout',
    clearedProtectedState: true, staleResponseRestored: false }).route, 'p2b69-guard');
  assert.notEqual(dispatchIntegrated('md04', {}).state, 'undecided');
  // 大小写敏感编号仍归一回 canonical
  assert.equal(dispatchIntegrated('15.A', {}).id, '15.a');
});

test('2 hub原型链编号不误路由', () => {
  for (const id of ['__proto__', 'constructor', 'toString']) {
    const r = dispatchIntegrated(id, {});
    assert.equal(r.wired, false, id);
    assert.equal(r.state, 'undecided', id);
  }
});

test('3 hub opts透传P1A:串日/nowAt可判', () => {
  const wrong = dispatchIntegrated('REVIEW01',
    { day: '2026-12-18', upCount: 1, downCount: 1, sampleTotal: 2 },
    { day: '2026-12-19' });
  assert.equal(wrong.state, 'conflict');
  const ok = dispatchIntegrated('FN072',
    { pendingCount: 1, oldestPendingAt: '2026-12-19T09:00:00Z' },
    { nowAt: '2026-12-19T10:00:00Z' });
  assert.equal(ok.state, 'retired');
  assert.equal(ok.ok, false);
});

test('4 MD重叠编号双核取严', () => {
  const empty = dispatchIntegrated('MD01', {});
  assert.equal(empty.route, 'p1b-handler169');
  assert.ok(['unknown', 'rejected'].includes(empty.state));
  assert.deepEqual(empty.dualCheck, { p1bState: 'unknown', batch82State: 'missing' });
  const bad = dispatchIntegrated('MD01',
    { sources: [{ id: 'a', authorized: true, quotaUsed: 999, quotaLimit: 10 }] });
  assert.equal(bad.state, 'rejected');
  assert.equal(bad.codeComplete, false);
});

test('5 FN048显式离线形态不计在线', () => {
  for (const online of ['false', 0, 'offline', false]) {
    const r = extractFN048({ count: 1, devices: [{ id: 'a', online }] });
    assert.equal(r.devices.length, 0, String(online));
    assert.notEqual(r.state, 'ready', String(online));
  }
  assert.equal(extractFN048({ count: 1, devices: [{ id: 'a', role:'edit', online: true }] }).state, 'ready');
});

test('6 FN049有掩码但bound缺失不ready', () => {
  const r = extractFN049({ phoneMasked: '138****1234', findState: 'found' });
  assert.equal(r.state, 'missing');
  assert.ok(r.missing.includes('bound'));
});

test('7 FN067 authenticated不由role推导', () => {
  const r = extractFN067({ role: 'viewer', expiresAt: '2027-01-01T00:00:00Z',
    nowAt: '2026-12-19T10:00:00Z' });
  assert.equal(r.authenticated, null);
  assert.equal(r.state, 'conflict');
  assert.equal(extractFN067({role:'edit'}).state, 'missing');
});

test('8 FN091证据量缺失确定等级不外露', () => {
  const r = extractFN091({ day: '2026-12-19', riskLevel: 'high' });
  assert.equal(r.riskLevel, null);
  assert.notEqual(r.state, 'ready');
});

test('9 身份/绑定状态自相矛盾不ready', () => {
  assert.equal(extractFN067({ authenticated: true, role: 'none',
    expiresAt: '2027-01-01T00:00:00Z',
    nowAt: '2026-12-19T10:00:00Z' }).state, 'conflict');
  assert.equal(extractFN049({ bound: false, findState: 'bound' }).state, 'conflict');
});

test('10 C36非布尔真值声称同步冲突', () => {
  for (const v of ['true', 1, true])
    assert.equal(extractC36({ theme: 'dark', density: 'compact',
      cloudSyncClaimed: v }).state, 'conflict', String(v));
});

test('11 flow空入参不抛错全步未判定', () => {
  for (const input of [null, undefined, 'x', [], 42]) {
    const r = runMarketPoolStockFlow(input);
    assert.equal(r.state, 'undecided', String(input));
    assert.ok(r.steps.every(s => s.state === 'undecided'), String(input));
  }
});

test('12 p3bcCheck原型链/未知编号不抛错', () => {
  for (const id of ['__proto__', 'constructor', 'NOPE99']) {
    const r = p3bcCheck(id, {});
    assert.equal(r.state, 'rejected', id);
    assert.equal(r.closeoutReady, false, id);
  }
});

test('13 卡片小写编号归一', async () => {
  assert.equal(classifyCard(' c01 ').cardId, 'C01');
  assert.notEqual(classifyCard('c01').tier, 'unknown');
  assert.equal(verifyCardWithTier('c01', {}, { role: 'edit' }).cardId, 'C01');
  const r = await executeTieredCard({ api: async () => ({ ok: false }) },
    'c01', { code: '600000', role: 'edit' });
  assert.equal(r.responseVerified, false);
});

test('14 直调API小写归一与原型链防护', () => {
  assert.equal(extractField({ ts: new Date().toISOString() /* batch95: 写死日期跨日时炸,改相对时点 */ }, 'fd003').state, 'ok');
  assert.notEqual(auditMarketTimeliness('md04', {}).reasons?.[0],
    '本批未覆盖该编号，不冒充通过');
  assert.equal(auditMarketTimeliness('constructor', {}).state, 'missing');
  assert.equal(p2bGuard('c13', { role: 'edit', action: 'logout',
    clearedProtectedState: true, staleResponseRestored: false }).state, 'partial');
  assert.equal(p2bGuard('constructor', {}).state, 'rejected');
});
