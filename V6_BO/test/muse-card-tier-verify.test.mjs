import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyCardWithTier, verifyAllCardsWithTier, summarizeTierVerify }
  from '../public/nova/muse-card-tier-verify.mjs';

test('tier-verify: 40卡空载荷逐卡核验,无一冒充完成', () => {
  const a = verifyAllCardsWithTier({}, { role: 'view' });
  assert.equal(a.cards, 40);
  assert.equal(a.tiers.simple.length, 5);
  assert.equal(a.tiers.medium.length, 17);
  assert.equal(a.tiers.complex.length, 17);
  assert.deepEqual(a.tiers.local, ['C36']);
  assert.equal(a.byVerdict['blocked-no-contract'], 17);
  assert.equal(a.byVerdict['local-only'], 1);
  assert.deepEqual(a.wiringCompleteOffline, []);
  assert.equal(a.responseVerifiedCards, 0);
  assert.ok(a.perCard.every(c => c.responseVerified === false
    && c.level === 'partial'));
  // 简单/中等空载荷如实 missing/partial，不显正常
  assert.ok(a.perCard.filter(c => c.tier === 'simple'
    || c.tier === 'medium')
    .every(c => ['missing', 'partial-wiring'].includes(c.verdict)));
});

test('tier-verify: 简单卡全字段ok才离线齐全,C18查看者skipped不计', () => {
  const c05 = verifyCardWithTier('C05',
    { '/api/search': { ok: true,
      items: [{ code: '600000', name: 'x', price: 1, pct: 0 }] } },
    { role: 'view' });
  assert.equal(c05.verdict, 'wiring-complete-offline');
  assert.equal(c05.fieldSummary.ok, 5);
  assert.equal(c05.responseVerified, false);
  // C18 仅编辑可读：查看者即使贴了全载荷也不计完成
  const payload = { '/api/research/deep/capital-policy':
    { result: { mode: 'm', researchOnly: true,
      canNotify: false, canTrade: false } } };
  const c18v = verifyCardWithTier('C18', payload, { role: 'view' });
  assert.equal(c18v.verdict, 'partial-wiring');
  assert.equal(c18v.routeOutcomes[0].outcome, 'skipped-role');
  assert.deepEqual(c18v.payloadNotCountedRoutes,
    ['/api/research/deep/capital-policy']);
  const c18e = verifyCardWithTier('C18', payload, { role: 'edit' });
  assert.equal(c18e.verdict, 'wiring-complete-offline');
  assert.equal(c18e.responseVerified, false);
});

test('tier-verify: 复杂/本地/写路由/串卡/敏感值口径', () => {
  // C04 note 卡载荷再全也 blocked，note 只记名
  const c04 = verifyCardWithTier('C04',
    { '/api/auction-review': { code: '600000', date: '2026-12-19',
      signal: 's', outcome: 'o' } }, { role: 'view', code: '600000' });
  assert.equal(c04.tier, 'complex');
  assert.equal(c04.verdict, 'blocked-no-contract');
  assert.deepEqual(c04.noteFieldsPresent.sort(),
    ['code', 'date', 'outcome', 'signal']);
  // C14 敏感 note 字段值不得出现在结果里
  const c14 = verifyCardWithTier('C14',
    { '/api/lock/verify-code': { ticket: 'SECRET-TICKET-VALUE',
      otpToken: 'SECRET-OTP-VALUE' } }, { role: 'edit' });
  assert.equal(c14.verdict, 'blocked-no-contract');
  assert.ok(!JSON.stringify(c14).includes('SECRET'));
  // C13 写路由贴载荷不计，中等卡封顶 partial-wiring
  const c13 = verifyCardWithTier('C13',
    { '/api/lock/status': { role: 'view', hasPassword: true,
        hasViewPassword: true, hasBoundPhone: false,
        boundPhone: null, appVer: '1' },
      '/api/lock/unlock': { ok: true }, '/api/lock/trust': { ok: true } },
    { role: 'view' });
  assert.equal(c13.tier, 'medium');
  assert.equal(c13.verdict, 'partial-wiring');
  assert.deepEqual(c13.payloadNotCountedRoutes.sort(),
    ['/api/lock/trust', '/api/lock/unlock']);
  // C36 本地贴载荷不计；卡外路由列 extra 忽略；未知卡如实
  const c36 = verifyCardWithTier('C36', { '/api/state': { ok: true } });
  assert.equal(c36.verdict, 'local-only');
  assert.deepEqual(c36.payloadNotCountedRoutes, ['/api/state']);
  const c05x = verifyCardWithTier('C05',
    { '/api/diag': { ok: true } }, { role: 'view' });
  assert.deepEqual(c05x.extraRoutes, ['/api/diag']);
  assert.equal(c05x.verdict, 'missing');
  assert.equal(verifyCardWithTier('C99', {}).verdict, 'unknown-card');
  // 拒绝载荷不显正常；摘要不含载荷值
  const rej = verifyCardWithTier('C05',
    { '/api/search': { ok: false, error: 'x' } }, { role: 'view' });
  assert.equal(rej.verdict, 'rejected');
  assert.ok(summarizeTierVerify(c04).includes('responseVerified=false'));
});
