import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateNoEvidenceCard, createCandidateChain,
  dualViewportSimulation } from '../public/nova/muse-closure-batch5.mjs';
import { validateBoundCard, parseSinaQuote }
  from '../public/nova/muse-closure-batch4.mjs';

// 第七批：红蓝第三轮（改动范围=batch4/5+候选页挂载）。
// 红方新发现：校验器 getter 抛错崩溃且错误含手机号原值、双端模拟可被
// script 字符串伪造、新浪高低价矛盾/负量报 ok、空市场回包走通整链、
// K线未来 bar 放行、ok:0 报 partial。全部修复后复攻变体。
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
const run = patch => createCandidateChain({ role: 'view',
  expectedDate: '2026-12-18', fetchers: { ...okFetchers(), ...patch } })
  .run({ poolId: 'p1', code: '600000' });

test('校验器 getter 抛错不崩、错误脱敏不泄手机号', () => {
  const evil = {};
  Object.defineProperty(evil, 'locked',
    { get() { throw new Error('boom 13800138000'); } });
  const a = validateNoEvidenceCard('C20', evil, { role: 'view' });
  assert.equal(a.status, 'error');
  assert.ok(!JSON.stringify(a).includes('13800138000'));
  const b = validateBoundCard('C04', evil);
  assert.equal(b.status, 'error');
  assert.ok(!JSON.stringify(b).includes('13800138000'));
});

test('ok:0/empty非布尔不报partial', () => {
  assert.equal(validateNoEvidenceCard('C20', { ok: 0, items: [1] },
    { role: 'view' }).status, 'rejected');
  assert.equal(validateNoEvidenceCard('C20', { empty: 'yes' },
    { role: 'view' }).status, 'invalid');
});

test('双端模拟 script 字符串不能伪造通过，候选页真样式仍通过', () => {
  const fake = '<meta name="viewport" content="width=device-width,' +
    'viewport-fit=cover"><script>const s="overflow-x:hidden ' +
    '@media(max-width:640px){} min-height:44px max-width:1120px ' +
    'overflow-x:auto"</' + 'script>';
  assert.equal(dualViewportSimulation(fake).pass, false);
  assert.equal(dualViewportSimulation(fake.replace(/<script>[^]*?<\/script>/,
    '<p>overflow-x:hidden @media(max-width:640px){} min-height:44px ' +
    'max-width:1120px overflow-x:auto</p>')).pass, false);
  const html = readFileSync(new URL(
    '../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  assert.equal(dualViewportSimulation(html).pass, true);
  assert.ok(html.includes('parseSinaQuote')); // partial 挂载：新浪校验进自检
});

test('新浪高低价矛盾/负量/价出区间不报ok', () => {
  const mk = (hi, lo, vol, price = '10') => {
    const p = Array(33).fill('0');
    p[1] = '10'; p[2] = '9'; p[3] = price; p[4] = hi; p[5] = lo;
    p[8] = vol; p[9] = '1000'; p[30] = '2026-12-18'; p[31] = '15:00:00';
    return parseSinaQuote(`hq_str_sh600000="${p.join(',')}"`,
      '2026-12-18').sh600000.status;
  };
  assert.equal(mk('8', '11', '100'), 'invalid');
  assert.equal(mk('11', '9', '-5'), 'invalid');
  assert.equal(mk('11', '9', '100', '12'), 'invalid');
  assert.equal(mk('11', '9', '100'), 'ok');
  const p = Array(33).fill('0');
  p[1] = '10'; p[2] = '9'; p[3] = '10'; p[4] = '11'; p[5] = '9';
  p[8] = '100'; p[9] = '1000'; p[30] = '2026-12-18'; p[31] = '99:99:99';
  assert.equal(parseSinaQuote(`hq_str_sh600000="${p.join(',')}"`,
    '2026-12-18').sh600000.status, 'invalid');
});

test('空市场/无日期池回包不走通整链', async () => {
  assert.equal((await run({ market: async () => ({}) })).status, 'missing');
  assert.equal((await run({ pool: async () => ({ poolId: 'p1',
    members: [{ code: '600000' }] }) })).status, 'missing');
  assert.equal((await run({})).status, 'partial-ok');
});

test('K线未来bar/倒序/无日期bar不放行', async () => {
  const bars = d => [{ date: d, open:10, high:11, low:9, close: 10, volume:100 }, { date: '2026-12-18', open: 10, high: 11.0, low: 9.0, close: 10, volume: 100 }];
  assert.equal((await run({ stock: async () => ({ code: '600000',
    bars: bars('2027-01-01') }) })).status, 'stale');
  assert.equal((await run({ stock: async () => ({ code: '600000',
    bars: [{ date: '2026-12-17', open: 10, high: 11.0, low: 9.0, close: 10, volume: 100 },
      { date: '2026-12-16', open: 10, high: 11.0, low: 9.0, close: 10, volume: 100 },
      { date: '2026-12-18', open: 10, high: 11.0, low: 9.0, close: 10, volume: 100 }] }) })).status, 'invalid');
  assert.equal((await run({ stock: async () => ({ code: '600000',
    bars: [{ open:10, high:11, low:9, close: 10, volume:100 }, { date: '2026-12-18', open: 10, high: 11.0, low: 9.0, close: 10, volume: 100 }] }) })).status,
    'missing');
});

test('fetcher错误含手机号时链路reason脱敏', async () => {
  const r = await run({ market: async () => {
    throw new Error('fail 13800138000'); } });
  assert.equal(r.status, 'error');
  assert.ok(!JSON.stringify(r).includes('13800138000'));
});
