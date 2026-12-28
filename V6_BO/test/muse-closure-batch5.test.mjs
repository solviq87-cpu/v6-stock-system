import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateNoEvidenceCard, createCandidateChain,
  dualViewportSimulation } from '../public/nova/muse-closure-batch5.mjs';

const okFetchers = () => ({
  market: async () => ({ ok: true, date: '2026-12-18', summary: 'm' }),
  pool: async ({ poolId }) => ({ ok: true, date: '2026-12-18', poolId, members: [{ code: '600000' }] }),
  stock: async () => ({ ok: true, code: '600000',
    bars: [{ date: '2026-12-18', open: 10.41, high: 11.41, low: 9.41, close: 10.41, volume: 100 }] }),
  evidence: async () => ({ ok: true, code: '600000',
    basis: [{ rule: '十四条件', verdict: '模拟通过' }],
    bars: [{ date: '2026-12-18', open: 10.41, high: 11.41, low: 9.41, close: 10.41, volume: 100 }] }),
});

test('无证据卡状态机：缺失/拒绝/锁定/过期不显正常，未知角色拒绝', () => {
  assert.equal(validateNoEvidenceCard('C20', null, { role: 'edit' }).status, 'missing');
  assert.equal(validateNoEvidenceCard('C21', { ok: false }, { role: 'edit' }).status, 'rejected');
  assert.equal(validateNoEvidenceCard('C26', { ok: false, locked: true }, { role: 'edit' }).status, 'locked');
  assert.equal(validateNoEvidenceCard('C34', { stale: true }, { role: 'edit' }).status, 'stale');
  assert.equal(validateNoEvidenceCard('C35', { items: [] }, { role: 'edit' }).status, 'empty');
  assert.equal(validateNoEvidenceCard('C36', { items: [1] }, { role: 'edit' }).status, 'partial');
  assert.equal(validateNoEvidenceCard('C20', { items: [1] }, { role: 'view' }).status, 'permission-denied');
  assert.equal(validateNoEvidenceCard('C20', {}, { role: 'boss' }).status, 'permission-denied');
  assert.equal(validateNoEvidenceCard('C01', {}, { role: 'edit' }).status, 'not-in-scope');
});

test('候选链四步走通只到 partial，不切生产不计真实', async () => {
  const chain = createCandidateChain({ fetchers: okFetchers(), role: 'edit',
    expectedDate: '2026-12-18' });
  const r = await chain.run({ poolId: 'p1', code: '600000' });
  assert.equal(r.status, 'partial-ok');
  assert.equal(r.steps.length, 4);
  assert.equal(r.productionSwitch, false);
  assert.equal(r.countsAsReal, false);
});

test('红方反例：串股/不在池/旧行情/空K线/失败/未注入全拦', async () => {
  const mk = patch => createCandidateChain({ role: 'edit',
    expectedDate: '2026-12-18', fetchers: { ...okFetchers(), ...patch } });
  let r = await mk({ stock: async () => ({ code: '300470',
    bars: [{ date: '2026-12-18', open: 29, high: 30.0, low: 28.0, close: 29, volume: 100 }] }) }).run({ poolId: 'p', code: '600000' });
  assert.equal(r.status, 'cross-stock');
  r = await mk({ pool: async ({ poolId }) => ({ poolId, members: [{ code: '000001' }] }) })
    .run({ poolId: 'p', code: '600000' });
  assert.equal(r.status, 'not-in-pool');
  r = await mk({ stock: async () => ({ code: '600000',
    bars: [{ date: '2026-12-17', open: 10, high: 11.0, low: 9.0, close: 10, volume: 100 }] }) }).run({ poolId: 'p', code: '600000' });
  assert.equal(r.status, 'stale');
  r = await mk({ stock: async () => ({ code: '600000', bars: [] }) })
    .run({ poolId: 'p', code: '600000' });
  assert.equal(r.status, 'missing');
  r = await mk({ market: async () => ({ ok: false, locked: true }) })
    .run({ poolId: 'p', code: '600000' });
  assert.equal(r.status, 'locked');
  r = await createCandidateChain({ fetchers: {}, role: 'edit' })
    .run({ poolId: 'p', code: '600000' });
  assert.equal(r.status, 'missing');
  r = await mk({ stock: async () => ({ code: '600000',
    bars: [{ code: '300470', date: '2026-12-18', close: 29 }] }) })
    .run({ poolId: 'p', code: '600000' });
  assert.equal(r.status, 'cross-stock'); // 红方新发现：K线内异股 bar
  r = await mk({}).run({ poolId: 'p', code: '60000' });
  assert.equal(r.status, 'rejected');
});

test('红方反例：并发旧轮次不覆盖新轮次；敏感摘要脱敏', async () => {
  let release;
  const slow = { ...okFetchers(),
    market: () => new Promise(res => { release = () =>
      res({ ok: true, summary: { phone: '13800001111' } }); }) };
  const chain = createCandidateChain({ fetchers: slow, role: 'edit',
    expectedDate: '2026-12-18' });
  const first = chain.run({ poolId: 'p', code: '600000' });
  const secondFetchersRelease = release;
  const second = chain.run({ poolId: 'p', code: '600000' });
  secondFetchersRelease(); release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a.status, 'superseded');
  assert.ok(!JSON.stringify(b).includes('13800001111'));
});

test('双端模拟：候选页静态断言通过且明示非真机；残缺页失败', () => {
  const html = readFileSync(new URL('../public/nova/muse-candidate.html',
    import.meta.url), 'utf8');
  const r = dualViewportSimulation(html);
  assert.equal(r.pass, true, JSON.stringify(r));
  assert.equal(r.realDeviceVerified, false);
  assert.equal(dualViewportSimulation('<html><body>x</body></html>').pass, false);
  assert.equal(dualViewportSimulation(html + '<style>.a{width:2000px}</style>').pass, false);
});
