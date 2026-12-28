import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARD18_IDS, CARD18_CONTRACTS, validateCard18,
  validateAllCard18, supplyCard18Public, formatCard18Evidence,
  closeC06Gaps } from '../public/nova/muse-card-contract18.mjs';

test('18卡契约齐全且路由与注册表一致', async () => {
  const { CARD_REGISTRY } = await import(
    '../public/nova/muse-wiring-registry.mjs');
  assert.equal(CARD18_IDS.length, 18);
  for (const id of CARD18_IDS) {
    const card = CARD_REGISTRY.find((c) => c.id === id);
    const routes = [...new Set(CARD18_CONTRACTS[id]
      .map((f) => f.route))];
    for (const r of routes)
      if (r !== 'local') assert.ok(card.routes.includes(r),
        `${id} ${r} 不在注册表路由`);
    assert.ok(CARD18_CONTRACTS[id].length >= 2, id);
  }
});

test('空载荷全 missing 不假绿，敏感字段只记名', () => {
  const all = validateAllCard18({});
  assert.equal(all.valued, 0);
  assert.ok(all.total >= 90);
  assert.equal(all.responseVerified, false);
  const c14 = validateCard18('C14',
    { '/api/lock/forgot': { ticket: 'SECRET-VALUE' } });
  assert.equal(c14.valued, 1);
  assert.ok(!JSON.stringify(c14).includes('SECRET-VALUE'));
  assert.ok(!formatCard18Evidence(c14).includes('SECRET-VALUE'));
});

test('拒绝信封整路由不计，类型错 invalid，null 未判定', () => {
  const v = validateCard18('C10', {
    '/api/paper': { sim: null, paper: { pool: {}, pre: {} } },
    '/api/paper/ledger': { locked: true, items: [] },
    '/api/paper/execution-score': { score: 'high' } });
  const by = Object.fromEntries(v.fields.map((f) =>
    [`${f.route} ${f.field}`, f.state]));
  assert.equal(by['/api/paper sim'], 'undecided');
  assert.equal(by['/api/paper paper.pool'], 'valued');
  assert.equal(by['/api/paper/ledger items'], 'rejected');
  assert.equal(by['/api/paper/execution-score score'], 'invalid');
});

test('公开供数：C36本机/C19公告/C26广度，其余不伪造', () => {
  const supply = supplyCard18Public({
    storage: { getItem: () => 'light' },
    announcement: { publishedAt: 1000, knownAt: 2000 },
    breadth: { upCount: 1477, downCount: 2919 } });
  assert.equal(validateCard18('C36', supply).valued, 2);
  const c19 = validateCard18('C19', supply);
  assert.equal(c19.valued, 2); // riskLevel null 未判定不自产
  assert.equal(validateCard18('C26', supply).valued, 2);
  assert.equal(validateCard18('C35', supply).valued, 0);
  // 未来公告（published>known）不供
  assert.equal(supplyCard18Public({ announcement:
    { publishedAt: 3000, knownAt: 2000 } })['/api/stock-news-risk'],
    undefined);
});

test('C06差3项裁决：quoteAt契约null闭合/amount部分/paperHidden后端', () => {
  const r = closeC06Gaps({
    kline: { rows: [{ amount: null }, { amount: 123 }] },
    analyze: {}, sourceQuoteAt: 1766000000000 });
  assert.equal(r.quoteAt.state, 'contract-null-satisfied');
  assert.equal(r.amount.valuedRows, 1);
  assert.equal(r.paperHidden.state, 'missing-backend');
  assert.equal(r.trulyComplete, false);
  const done = closeC06Gaps({ kline: { rows: [] },
    analyze: { paperHidden: 'hidden-by-config' } });
  assert.equal(done.paperHidden.state, 'valued');
});
