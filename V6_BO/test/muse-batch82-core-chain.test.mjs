// batch82 行情时效接核心链：MD07/SYS01/SYS02 核心链实值复核为硬门禁，
// 其余 13 编号须 marketEvidence 真实证据，缺失如实 missing 不造数。
// 夹具构造，不冒充真实回包/盘中验收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { runCoreChain, auditCoreMarketTimeliness }
  from '../public/nova/muse-core-chain.mjs';

const resp = text => { const b = new TextEncoder().encode(text);
  return { ok: true, status: 200,
    arrayBuffer: async () =>
      b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
const line = (date, time) =>
  `var hq_str_sh600000="PF,10.00,9.90,10.10,10.20,9.80,10.09,10.10,123456,1234567.89,${'0,'.repeat(20)}${date},${time},00";`;
const tencentLine = (price = '10.10', ts = '20261219095955') => {
  const p = Array(35).fill('0');
  p[0] = '1'; p[1] = 'PF'; p[2] = '600000'; p[3] = price;
  p[4] = '9.90'; p[5] = '10.00'; p[30] = ts; p[33] = '10.20'; p[34] = '9.80';
  return `v_sh600000="${p.join('~')}";`;
};
const base = { code: '600000', market: 'sh',
  now: Date.parse('2026-12-19T10:00:00+08:00'), role: 'view',
  targetDay: '2026-12-19', isTradingDay: true, minutes: 600 };
const byId = r => Object.fromEntries(
  r.marketTimeliness.results.map(x => [x.id, x]));

test('batch82核心链: 双源同时点一致 MD07/SYS01/SYS02 pass,其余13缺失如实', async () => {
  const r = await runCoreChain({ ...base,
    fetchImpl: async () => resp(line('2026-12-19', '09:59:55')),
    backupFetchImpl: async () => resp(tencentLine()) });
  const m = byId(r);
  assert.equal(m.MD07.state, 'pass');
  assert.equal(m.SYS01.state, 'pass');
  assert.equal(m.SYS01.computed.phase, 'morning');
  assert.equal(m.SYS02.state, 'pass');
  assert.equal(r.marketTimeliness.counts.pass, 3);
  assert.equal(r.marketTimeliness.counts.missing, 13);
  assert.equal(r.marketTimeliness.gate, 'not-blocked');
  assert.equal(r.marketTimeliness.acceptance, 'not-formally-accepted');
  assert.ok(r.missingInputs.some(x => x.startsWith('marketTimeliness:MD01')));
  assert.match(r.summary, /行情时效batch82:pass3\/拒0\/未全0\/缺13/);
  assert.notEqual(r.status, 'candidate');
});

test('batch82核心链: 主备同时点价差>0.5% MD07拒绝硬门禁blocked', async () => {
  const r = await runCoreChain({ ...base,
    fetchImpl: async () => resp(line('2026-12-19', '09:59:55')),
    backupFetchImpl: async () => resp(tencentLine('10.20')) });
  assert.equal(byId(r).MD07.state, 'rejected');
  assert.equal(r.marketTimeliness.gate, 'blocked');
  assert.equal(r.status, 'blocked');
  assert.match(r.verdict.explain, /MD07/);
  assert.ok(r.missingInputs.includes('marketTimeliness-rejected:MD07'));
});

test('batch82核心链: 单源 MD07 missing不冒充主备复核,minutes越界 SYS01拒绝blocked', async () => {
  const single = await runCoreChain({ ...base,
    fetchImpl: async () => resp(line('2026-12-19', '09:59:55')) });
  assert.equal(byId(single).MD07.state, 'missing');
  assert.equal(single.marketTimeliness.gate, 'not-blocked');
  const badMinutes = await runCoreChain({ ...base, minutes: 9999,
    fetchImpl: async () => resp(line('2026-12-19', '09:59:55')),
    backupFetchImpl: async () => resp(tencentLine()) });
  assert.equal(byId(badMinutes).SYS01.state, 'rejected');
  assert.equal(badMinutes.status, 'blocked');
});

test('batch82核心链: stale路径 SYS02跨日拒绝登记,裁决仍blocked不升级', async () => {
  const r = await runCoreChain({ ...base,
    fetchImpl: async () => resp(line('2026-12-18', '15:00:00')) });
  assert.equal(r.status, 'stale');
  assert.equal(r.candidate, false);
  assert.equal(byId(r).SYS02.state, 'rejected');
  assert.equal(r.marketTimeliness.gate, 'blocked');
  assert.match(r.summary, /行情时效batch82:/);
});

test('batch82核心链: marketEvidence真实证据复核,拒绝硬门禁,自报auto编号不覆盖', async () => {
  const good = await runCoreChain({ ...base,
    fetchImpl: async () => resp(line('2026-12-19', '09:59:55')),
    backupFetchImpl: async () => resp(tencentLine()),
    marketEvidence: {
      MD13: { lastAt: base.now - 60000, now: base.now,
        rosterCount: 5582, coveredCount: 5582 },
      // 自报 SYS01 合法值不得覆盖核心链实值（minutes 仍为 600）
      SYS01: { isTradingDay: true, minutes: 9999 } } });
  assert.equal(byId(good).MD13.state, 'pass');
  assert.equal(byId(good).SYS01.state, 'pass');
  assert.deepEqual(good.marketTimeliness.ignoredAutoIds, ['SYS01']);
  const bad = await runCoreChain({ ...base,
    fetchImpl: async () => resp(line('2026-12-19', '09:59:55')),
    backupFetchImpl: async () => resp(tencentLine()),
    marketEvidence: { MD13: { lastAt: base.now - 86400000, now: base.now,
      rosterCount: 5582, coveredCount: 5582 } } });
  assert.equal(byId(bad).MD13.state, 'rejected');
  assert.equal(bad.status, 'blocked');
  assert.match(bad.verdict.explain, /MD13/);
});

test('batch82核心链: 备份stale不作MD07证据,未知证据编号不冒充', () => {
  const mt = auditCoreMarketTimeliness({ code: '600000',
    raw: { date: '2026-12-19', time: '09:59:55', price: 10.1 },
    backup: { status: 'stale', code: '600000', price: 99,
      at: Date.parse('2026-12-19T09:59:55+08:00') },
    now: base.now, targetDay: '2026-12-19', isTradingDay: true,
    minutes: 600, marketEvidence: { MD99: {} } });
  const m = Object.fromEntries(mt.results.map(x => [x.id, x]));
  assert.equal(m.MD07.state, 'missing');
  assert.equal(mt.results.length, 16);
  assert.equal(mt.gate, 'not-blocked');
});
