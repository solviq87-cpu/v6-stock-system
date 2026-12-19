import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyAllCards, classifyCard, nearCompleteCards, executeTieredCard }
  from '../public/nova/muse-card-wiring-tiers.mjs';

test('tiers: 40卡简单5/中等17/复杂17/本地1,105路由268字段', () => {
  const a = classifyAllCards();
  assert.equal(a.cards, 40);
  assert.equal(a.uniqueRoutes, 105);
  assert.equal(a.uniqueContractBindings, 268);
  assert.equal(a.perCardContractFieldSum, 297);
  assert.equal(a.routesWithContractFields, 32);
  assert.equal(a.routesWithoutContractFields, 73);
  assert.deepEqual(a.simple, ['C01', 'C03', 'C05', 'C12', 'C18']);
  assert.equal(a.medium.length, 17);
  assert.equal(a.complex.length, 17);
  assert.deepEqual(a.local, ['C36']);
  assert.equal(a.simple.length + a.medium.length
    + a.complex.length + a.local.length, 40);
  assert.equal(a.responseVerifiedCards, 0);
  // 复杂卡 = note12 + 无证据有路由5；C36 本地不算复杂
  assert.ok(a.complex.includes('C04') && a.complex.includes('C20'));
  assert.ok(!a.complex.includes('C36'));
});

test('tiers: 接近完成排序与阻断分组', () => {
  const near = nearCompleteCards();
  assert.equal(near.length, 22); // simple5+medium17
  assert.ok(near.slice(0, 5).every(c => c.tier === 'simple'
    && c.blockerCount === 0));
  const c18 = classifyCard('C18');
  assert.deepEqual(c18.editOnly, ['/api/research/deep/capital-policy']);
  const c13 = classifyCard('C13');
  assert.equal(c13.tier, 'medium');
  assert.deepEqual(c13.writeOrUnconfirmed.sort(),
    ['/api/lock/trust', '/api/lock/unlock']);
  assert.equal(classifyCard('C99').tier, 'unknown');
});

test('tiers: 执行汇总 skipped不计完成,note只记名', async () => {
  // C18 查看者零请求：不得报 wiring-complete
  let calls = 0;
  const client = { api: async () => { calls++; return { ok: true }; } };
  const c18 = await executeTieredCard(client, 'C18', { role: 'view' });
  assert.equal(calls, 0);
  assert.equal(c18.wiringState, 'partial-wiring');
  assert.equal(c18.routeOutcomes[0].outcome, 'skipped-role');
  assert.equal(c18.fieldPresent, 0);
  assert.equal(c18.responseVerified, false);
  // C04 note卡：字段存在性可见（原viewModel fields为空），复杂卡不冒充完成
  const c04 = await executeTieredCard(
    { api: async () => ({ ok: true, auctionDate: '2026-12-19', rows: [] }) },
    'C04', { role: 'view', code: '600000' });
  assert.equal(c04.tier, 'complex');
  assert.equal(c04.wiringState, 'blocked-no-contract');
  assert.equal(c04.fieldRatio, null); // 无契约字段不编造完成率
  assert.ok(c04.noteFieldsPresent.length + c04.noteFieldsAbsent.length > 0);
  // C36 本地：零请求
  const c36 = await executeTieredCard(client, 'C36', {});
  assert.equal(c36.wiringState, 'local-only');
  assert.equal(c36.requests, 0);
  await assert.rejects(() => executeTieredCard(client, 'C99', {}));
  // 简单卡字段全 present 才 wiring-complete-offline，仍非真实回包验收
  const c05 = await executeTieredCard(
    { api: async () => ({ ok: true,
      items: [{ code: '600000', name: 'x', price: 1, pct: 0 }] }) },
    'C05', { role: 'view', keyword: 'x' });
  assert.equal(c05.wiringState, 'wiring-complete-offline');
  assert.equal(c05.fieldPresent, 5);
  assert.equal(c05.responseVerified, false);
});
