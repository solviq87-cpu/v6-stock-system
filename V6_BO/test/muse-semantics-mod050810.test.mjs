import test from 'node:test';
import assert from 'node:assert/strict';
import { MOD050810_SPECS, MOD050810_IDS } from '../public/nova/muse-semantics-mod050810.mjs';

const NOW = 1797600000000;
const run = (id, p, helpers) => MOD050810_SPECS[id].check(MOD050810_SPECS[id], p, helpers);

// 每条合法载荷（full->executed，partial->partial）
const VALID = {
  RT072: { role: 'edit', method: 'GET' },
  RT077: { role: 'edit', method: 'POST', code: '600000', source: 'detail', observedAt: NOW - 1000, now: NOW },
  // 前收10，分红0.5，10送5(splitRatio .5)：(10-.5)/1.5=6.3333
  MD19: { code: '600000', day: '2026-12-18', prevClose: 10, cashDividendPerShare: 0.5,
    splitRatio: 0.5, rightsRatio: 0, claimedExRightsPrice: 6.33, basis: 'qfq' },
  MD20: { rows: [
    { source: 'cache', code: '600000', day: '2026-12-18', prevClose: 10, price: 10.5, high: 10.8, low: 9.9,
      claimedChange: 0.5, claimedChangePct: 5, claimedAmplitudePct: 9 },
    { source: 'tencent', code: '600000', day: '2026-12-18', prevClose: 10, price: 10.5, high: 10.8, low: 9.9,
      claimedChange: 0.5, claimedChangePct: 5, claimedAmplitudePct: 9 }] },
  MD21: { code: '688001', board: 'star', volumeShares: 12345, claimedVolumeLots: 123.45, claimedUnit: 'lots' },
  MD23: { code: '600000', day: '2026-12-18', volumeShares: 1000000, floatShares: 100000000,
    floatSharesDay: '2026-12-17', claimedTurnoverPct: 1 },
  // 60分钟量600万，现均量10万/分，基准5万/分 -> 量比2
  MD24: { code: '600000', elapsedMinutes: 60, volumeShares: 6000000, baselinePerMinute: 50000,
    claimedVolumeRatio: 2, ratioKind: 'volume-ratio', floatShares: 100000000 },
  MD33: { code: '600000', asOfDay: '2026-12-18', source: 'public-kline', unknowns: [],
    claimedLatestDay: '2026-12-17', claimedLatestClose: 10.2, freshness: 'recent-close',
    bars: [
      { code: '600000', date: '2026-12-16', open: 10, high: 10.3, low: 9.9, close: 10.1, volume: 1000 },
      { code: '600000', date: '2026-12-17', open: 10.1, high: 10.4, low: 10, close: 10.2, volume: 1200 }] },
  FLOW04: { sampleId: 'S1', code: '600000', chain: [
    { stage: 'pool', sampleId: 'S1', code: '600000', at: NOW, id: 'pool-1' },
    { stage: 'detail', sampleId: 'S1', code: '600000', at: NOW + 1000, poolId: 'pool-1' }] },
  FLOW05: { sampleId: 'S1', code: '600000', chain: [
    { stage: 'detail', sampleId: 'S1', code: '600000', at: NOW, id: 'detail-1' },
    { stage: 'evidence', sampleId: 'S1', code: '600000', at: NOW + 1000, detailId: 'detail-1' }] },
  C07: { channel: 'feishu-private', configVersion: 3, currentVersion: 3, confirmed: true,
    claimedEnabledRuleIds: ['r1'], rules: [
      { id: 'r1', enabled: true, visibility: 'private' },
      { id: 'r2', enabled: false, visibility: 'public' }] },
  C25: { onFailure: 'stop', onTimeout: 'stop',
    routes: [
      { channelId: 'ch-pub', kind: 'public', audience: 'all' },
      { channelId: 'ch-priv', kind: 'private', audience: 'owner' }],
    edit: { channelId: 'ch-priv', expectedVersion: 2, currentVersion: 2, verified: true } },
  RT094: { role: 'edit', method: 'GET' },
  RT103: { role: 'edit', method: 'POST', purpose: 'test-push', channelId: 'ch-priv',
    channelKind: 'private', confirm: true, idempotencyKey: 'tp-1' },
  SYS14: { queueDepth: 10, queueCapacity: 100, claimedHealth: 'healthy', events: [
    { kind: 'notify-failure', at: NOW, severity: 'warning', alarmRecorded: true,
      action: 'retry-queue', recoveredAt: NOW + 5000 }] },
  SYS23: { sentBeforeRestart: [{ idempotencyKey: 'k1', digest: 'd1', recipientId: 'owner' }],
    pendingAfterRestart: [
      { id: 'n1', idempotencyKey: 'k1', digest: 'd1', recipientId: 'owner' },
      { id: 'n2', idempotencyKey: 'k2', digest: 'd2', recipientId: 'owner' }],
    claimedResendIds: ['n2'] },
  SYS24: { status: 'delivered', claimedState: 'delivered', prevStatus: 'sent',
    gatewayAcceptedAt: NOW, deviceReceivedAt: NOW + 2000 },
  FLOW07: { sampleId: 'S1', code: '600000', chain: [
    { stage: 'risk', sampleId: 'S1', code: '600000', at: NOW, id: 'risk-1', severity: 'high', visibility: 'private' },
    { stage: 'notify', sampleId: 'S1', code: '600000', at: NOW + 1000, riskId: 'risk-1', severity: 'high', channelKind: 'private' }] },
  FLOW08: { sampleId: 'S1', code: '600000', chain: [
    { stage: 'notify', sampleId: 'S1', code: '600000', at: NOW, id: 'notify-1' },
    { stage: 'tracking', sampleId: 'S1', code: '600000', at: NOW + 1000, notifyId: 'notify-1',
      status: 'active', nextCheckAt: NOW + 60000 }] },
  UI06: { step: 'rebind', purpose: 'rebind-phone', masked: '138****0001', newMasked: '139****0002',
    ticket: 't-1', now: NOW, expiresAt: NOW + 300000, attempts: 1, verified: true,
    steps: ['issue', 'verify', 'rebind'] },
  UI12: { claimedMigratedCount: 7, items: ['C07', 'C08', 'C09', 'C10', 'C11', 'C25', 'risk-patrol']
    .map((id, i) => ({ id, method: 'POST', revision: i + 1, readbackRevision: i + 1,
      idempotencyKey: `k-${id}`, status: 'migrated' })) },
  UI13: { claimedMigratedCount: 2, chains: [
    { id: 'w1', route: '/api/settings/a', idempotencyKey: 'k1', digest: 'd1',
      firstResultId: 'r1', replayResultId: 'r1', writeCount: 1, readbackVerified: true },
    { id: 'w2', route: '/api/settings/b', idempotencyKey: 'k2', digest: 'd2',
      firstResultId: 'r2', replayResultId: 'r2', writeCount: 1, readbackVerified: true }] },
  // 2026-12-19 为周六
  ACT14: { date: '2026-12-19', isTradingDay: false,
    signals: [{ id: 's1', day: '2026-12-18', status: 'cleared' }],
    clients: { desktop: { activeSignalCount: 0, clearedAt: NOW },
      mobile: { activeSignalCount: 0, clearedAt: NOW + 1000 } } },
  ACT15: { orders: [
    { orderId: 'o1', side: 'buy', price: 11, limitUp: 11, limitDown: 9, volume: 0,
      client: 'desktop', ruleSet: 'A', claimedFillable: false },
    { orderId: 'o1', side: 'buy', price: 11, limitUp: 11, limitDown: 9, volume: 0,
      client: 'mobile', ruleSet: 'A', claimedFillable: false },
    { orderId: 'o2', side: 'sell', price: 10, limitUp: 11, limitDown: 9, volume: 1000,
      client: 'desktop', ruleSet: 'B', claimedFillable: true },
    { orderId: 'o2', side: 'sell', price: 10, limitUp: 11, limitDown: 9, volume: 1000,
      client: 'mobile', ruleSet: 'B', claimedFillable: true }] },
};

// 每条一个违反参数域/复核的载荷（基于 VALID 改一处）
const BAD = {
  RT072: p => ({ ...p, role: 'view' }),
  RT077: p => ({ ...p, role: 'view' }),
  MD19: p => ({ ...p, claimedExRightsPrice: 10 }),
  MD20: p => ({ rows: [p.rows[0], { ...p.rows[1], prevClose: 9.5 }] }),
  MD21: p => ({ ...p, claimedVolumeLots: 123 }),
  MD23: p => ({ ...p, claimedTurnoverPct: 2 }),
  MD24: p => ({ ...p, claimedVolumeRatio: 6 }), // 6=换手率%，量比混用
  MD33: p => ({ ...p, claimedLatestClose: 99 }),
  FLOW04: p => ({ ...p, chain: [p.chain[0], { ...p.chain[1], code: '000001' }] }),
  FLOW05: p => ({ ...p, chain: [p.chain[0], { ...p.chain[1], detailId: 'other' }] }),
  C07: p => ({ ...p, currentVersion: 4 }),
  C25: p => ({ ...p, onFailure: 'retry' }),
  RT094: p => ({ ...p, webhookUrl: 'https://example.invalid/hook' }),
  RT103: p => ({ ...p, confirm: false }),
  SYS14: p => ({ ...p, claimedHealth: 'down' }),
  SYS23: p => ({ ...p, claimedResendIds: ['n1', 'n2'] }),
  SYS24: p => ({ status: 'sent', claimedState: 'delivered', gatewayAcceptedAt: NOW }),
  FLOW07: p => ({ ...p, chain: [p.chain[0], { ...p.chain[1], channelKind: 'public' }] }),
  FLOW08: p => ({ ...p, claimedContinuous: true,
    chain: [p.chain[0], { ...p.chain[1], status: 'closed' }] }),
  UI06: p => ({ ...p, code: '123456' }),
  UI12: p => ({ ...p, items: p.items.slice(1) }),
  UI13: p => ({ ...p, chains: [{ ...p.chains[0], writeCount: 2 }, p.chains[1]] }),
  ACT14: p => ({ ...p, date: '2026-12-18' }), // 周五
  ACT15: p => ({ orders: p.orders.map((o, i) => i === 0 ? { ...o, claimedFillable: true } : o) }),
};

test('清单齐全:05共10/08共9/10共5,每条level与check', () => {
  assert.equal(MOD050810_IDS.length, 24);
  const byModule = {};
  for (const id of MOD050810_IDS) {
    const s = MOD050810_SPECS[id];
    byModule[s.module] = (byModule[s.module] || 0) + 1;
    assert.ok(['full', 'partial'].includes(s.level), id);
    assert.equal(typeof s.check, 'function', id);
    assert.ok(s.title, id);
  }
  assert.deepEqual(byModule, { '05': 10, '08': 9, '10': 5 });
  assert.deepEqual(Object.keys(VALID).sort(), [...MOD050810_IDS].sort());
  assert.deepEqual(Object.keys(BAD).sort(), [...MOD050810_IDS].sort());
});

test('每条合法载荷通过(full=executed,partial=partial),不冒充正式验收', () => {
  for (const id of MOD050810_IDS) {
    const r = run(id, structuredClone(VALID[id]));
    assert.equal(r.state, MOD050810_SPECS[id].level === 'full' ? 'executed' : 'partial',
      `${id}: ${r.reason}`);
    assert.equal(r.ok, r.state === 'executed', id);
    assert.equal(r.level, MOD050810_SPECS[id].level, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
  }
});

test('每条空载荷=missing不假成功', () => {
  for (const id of MOD050810_IDS) {
    const r = run(id, {});
    assert.equal(r.state, 'missing', `${id}: ${r.reason}`);
    assert.equal(r.ok, false, id);
  }
  assert.equal(run('MD19', null).state, 'missing');
});

test('每条违反参数域/复核=rejected', () => {
  for (const id of MOD050810_IDS) {
    const r = run(id, BAD[id](structuredClone(VALID[id])));
    assert.equal(r.state, 'rejected', `${id}: ${r.state} ${r.reason}`);
    assert.equal(r.ok, false, id);
  }
});

test('串项拒绝:itemId/spec.id/兄弟FLOW载荷互喂', () => {
  for (const id of MOD050810_IDS) {
    const other = MOD050810_IDS.find(x => x !== id);
    assert.equal(run(id, { ...structuredClone(VALID[id]), itemId: other }).state, 'rejected', id);
    assert.equal(MOD050810_SPECS[id].check({ id: other }, structuredClone(VALID[id])).state,
      'rejected', id);
  }
  // FLOW 兄弟载荷互喂（阶段集合不同）
  assert.equal(run('FLOW04', structuredClone(VALID.FLOW05)).state, 'rejected');
  assert.equal(run('FLOW05', structuredClone(VALID.FLOW04)).state, 'rejected');
  assert.equal(run('FLOW07', structuredClone(VALID.FLOW08)).state, 'rejected');
  assert.equal(run('FLOW08', structuredClone(VALID.FLOW07)).state, 'rejected');
  // 路由兄弟互喂
  assert.equal(run('RT072', { role: 'edit', method: 'GET', route: '/api/settings/feishu' }).state, 'rejected');
  assert.equal(run('RT103', { ...VALID.RT103, purpose: 'formal-push' }).state, 'rejected');
});

test('helpers注入(semantics签名)时状态口径不被带偏', () => {
  const helpers = {
    missing: (spec, fields) => ({ state: 'missing', reason: `miss ${fields}`, computed: { fields } }),
    rejected: (spec, reason, computed) => ({ state: 'rejected', reason, computed }),
    passed: (spec, computed) => ({ state: 'executed', reason: 'ok', computed }), // 默认executed
    result: (spec, state, reason, computed, checks) => ({ state, reason, computed, checks }),
  };
  assert.equal(run('MD19', structuredClone(VALID.MD19), helpers).state, 'executed');
  assert.equal(run('C07', structuredClone(VALID.C07), helpers).state, 'partial'); // partial不冒充executed
  assert.equal(run('MD19', {}, helpers).state, 'missing');
  assert.equal(run('MD19', BAD.MD19(structuredClone(VALID.MD19)), helpers).state, 'rejected');
  // 无 result 只有 passed 时 partial 仍归一化
  const { result, ...noResult } = helpers;
  assert.equal(run('C07', structuredClone(VALID.C07), noResult).state, 'partial');
});

test('关键复核值:MD19除权价/MD24量比混用/SYS24网关≠实收/ACT14周六', () => {
  const md19 = run('MD19', structuredClone(VALID.MD19));
  assert.ok(Math.abs(md19.computed.exRightsPrice - 9.5 / 1.5) < 1e-9);
  assert.match(run('MD24', BAD.MD24(structuredClone(VALID.MD24))).reason, /换手率/);
  assert.match(run('SYS24', BAD.SYS24()).reason, /网关受理|实收/);
  assert.equal(run('SYS24', { status: 'unknown', claimedState: 'failed' }).state, 'rejected');
  assert.equal(run('SYS24', { status: 'unknown', claimedState: 'unknown' }).state, 'executed');
  // 2026-12-19 周六校验（与 ACT14 合法载荷一致）
  assert.equal(new Date('2026-12-19T00:00:00Z').getUTCDay(), 6);
  // RT094 敏感值不回显
  const rt = run('RT094', BAD.RT094(structuredClone(VALID.RT094)));
  assert.ok(!JSON.stringify(rt).includes('example.invalid'));
  // UI06 原始验证码不回显
  const ui = run('UI06', BAD.UI06(structuredClone(VALID.UI06)));
  assert.ok(!JSON.stringify(ui).includes('123456'));
});
