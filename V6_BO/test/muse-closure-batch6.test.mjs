import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateNoEvidenceCard, createCandidateChain,
  dualViewportSimulation } from '../public/nova/muse-closure-batch5.mjs';
import { validateBoundCard, parseSinaQuote,
  fetchSinaQuotes } from '../public/nova/muse-closure-batch4.mjs';

// 第六批：红蓝第二轮（改动范围=batch4/5+候选页）新发现高风险永久回归。
// 第一轮已覆盖串股/不在池/旧行情/空K线/并发/敏感摘要；本轮专攻
// 锁定/过期被忽略、串池、无日期、负价、无判断依据、敏感原值、null 冒充。

const okFetchers = () => ({
  market: async () => ({ ok: true, date: '2026-12-18', summary: 'm' }),
  pool: async () => ({ ok: true, poolId: 'p1', date: '2026-12-18',
    members: [{ code: '600000' }] }),
  stock: async () => ({ ok: true, code: '600000',
    bars: [{ date: '2026-12-18', open: 10.41, high: 11.41, low: 9.41, close: 10.41, volume: 100 }] }),
  evidence: async () => ({ ok: true, code: '600000',
    basis: [{ rule: '十四条件', verdict: '模拟通过' }],
    bars: [{ date: '2026-12-18', open: 10.41, high: 11.41, low: 9.41, close: 10.41, volume: 100 }] }),
});
const mk = patch => createCandidateChain({ role: 'view',
  expectedDate: '2026-12-18', fetchers: { ...okFetchers(), ...patch } });
const run = patch => mk(patch).run({ poolId: 'p1', code: '600000' });

test('无证据卡：锁定/过期真值/数组/items非数组不显partial', () => {
  assert.equal(validateNoEvidenceCard('C20',
    { locked: true, items: [1] }, { role: 'view' }).status, 'locked');
  assert.equal(validateNoEvidenceCard('C20',
    { stale: 'yes', items: [1] }, { role: 'view' }).status, 'stale');
  assert.equal(validateNoEvidenceCard('C20', [], { role: 'view' }).status, 'invalid');
  assert.equal(validateNoEvidenceCard('C20',
    { items: 'x' }, { role: 'view' }).status, 'invalid');
});

test('绑定卡：null/空串/NaN算missing，敏感值与错误文本不泄原值', () => {
  assert.equal(validateBoundCard('C27', { action: null }).present, 0);
  assert.equal(validateBoundCard('C27', { action: '' }).status, 'missing');
  assert.equal(validateBoundCard('C27', { action: NaN }).present, 0);
  assert.equal(validateBoundCard('C30', { stale: false }).present, 1);
  assert.equal(validateBoundCard('C30', { stale: true }).status, 'stale');
  const r = validateBoundCard('C39', { preferences:
    { phone: '13800001111', token: 'sekret' },
    deliveryReadiness: 1, runtime: 1, historyCoverage: 1 });
  assert.ok(!JSON.stringify(r).includes('13800001111'));
  assert.ok(!JSON.stringify(r).includes('sekret'));
  const e = validateBoundCard('C27',
    { ok: false, error: 'phone=13800001111 token=sekret' });
  assert.ok(!JSON.stringify(e).includes('13800001111'));
  assert.equal(validateBoundCard('C27', { locked: true }).status, 'locked');
  assert.equal(validateBoundCard('C27', []).status, 'missing');
});

test('候选链：锁定/过期/串池/旧日期市场池全拦', async () => {
  assert.equal((await run({ market: async () =>
    ({ ok: true, locked: true }) })).status, 'locked');
  assert.equal((await run({ market: async () =>
    ({ ok: true, stale: true }) })).status, 'stale');
  assert.equal((await run({ pool: async () => ({ poolId: 'OTHER',
    members: [{ code: '600000' }] }) })).status, 'cross-pool');
  assert.equal((await run({ pool: async () => ({ poolId: 'p1',
    date: '2026-12-17', members: [{ code: '600000' }] }) })).status, 'stale');
  assert.equal((await run({ evidence: async () => ({ code: '600000',
    locked: true, basis: [1],
    bars: [{ date: '2026-12-18', open: 10, high: 11.0, low: 9.0, close: 10, volume: 100 }] }) })).status, 'locked');
});

test('候选链：无日期/负价/无判断依据不走通，完整链仍partial-ok', async () => {
  assert.equal((await run({ stock: async () => ({ code: '600000',
    bars: [{ open:10, high:11, low:9, close: 10, volume:100 }] }) })).status, 'missing');
  assert.equal((await run({ stock: async () => ({ code: '600000',
    bars: [{ date: '2026-12-18', close: -5 }] }) })).status, 'invalid');
  assert.equal((await run({ stock: async () => ({ code: '600000',
    bars: [{ date: '2026-12-18', open: 0, high: 1.0, low: -1.0, close: 0, volume: 100 }] }) })).status, 'invalid');
  assert.equal((await run({ evidence: async () => ({ code: '600000',
    bars: [{ date: '2026-12-18', open: 10, high: 11.0, low: 9.0, close: 10, volume: 100 }] }) })).status, 'missing');
  assert.equal((await run({ evidence: async () => ({ code: '600000',
    basis: [], bars: [{ date: '2026-12-18', open: 10, high: 11.0, low: 9.0, close: 10, volume: 100 }] }) })).status, 'missing');
  const ok = await run({});
  assert.equal(ok.status, 'partial-ok');
  assert.equal(ok.countsAsReal, false);
});

test('新浪：零价停牌不标ok，代码注入拒绝且不发请求', async () => {
  const s = 'var hq_str_sh600000="x,10,10,0,10,10,0,0,0,0' +
    ',0'.repeat(20) + ',2026-12-18,15:00:00,00";';
  assert.equal(parseSinaQuote(s, '2026-12-18').sh600000.status,
    'halted-or-missing');
  let called = false;
  const r = await fetchSinaQuotes(['sh600000,sz000001'],
    { fetchImpl: async () => { called = true; } });
  assert.equal(r.status, 'rejected');
  assert.equal(called, false);
});

test('双端模拟：注释里的样式不能伪造通过；候选页挂载绑定卡校验', () => {
  const fake = '<!-- <meta name="viewport" content="width=device-width,' +
    ' viewport-fit=cover"> --><style>/* overflow-x:hidden ' +
    '@media(max-width:640px){} min-height:44px max-width:1120px ' +
    'overflow-x:auto */</style>';
  assert.equal(dualViewportSimulation(fake).pass, false);
  const html = readFileSync(new URL('../public/nova/muse-candidate.html',
    import.meta.url), 'utf8');
  assert.ok(html.includes("from './muse-closure-batch4.mjs'"));
  assert.ok(html.includes('validateBoundCard(id, payload)'));
  assert.equal(dualViewportSimulation(html).pass, true);
});

test('复攻变体：locked/ok字符串、basis空项、getter抛错不放行不崩', async () => {
  assert.equal((await run({ market: async () =>
    ({ locked: 'true' }) })).status, 'locked');
  assert.equal((await run({ market: async () =>
    ({ ok: 'false' }) })).status, 'rejected');
  assert.equal((await run({ evidence: async () => ({ code: '600000',
    basis: [null], bars: [{ date: '2026-12-18', open: 10, high: 11.0, low: 9.0, close: 10, volume: 100 }] }) })).status,
    'missing');
  assert.equal((await run({ market: async () =>
    ({ get locked() { throw new Error('boom'); } }) })).status, 'error');
  assert.equal(validateNoEvidenceCard('C20',
    { locked: 'true', items: [1] }, { role: 'view' }).status, 'locked');
});
