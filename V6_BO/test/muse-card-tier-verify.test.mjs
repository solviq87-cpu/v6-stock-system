import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyCardWithTier, verifyAllCardsWithTier, summarizeTierVerify }
  from '../public/nova/muse-card-tier-verify.mjs';

test('tier-verify: 40卡空载荷逐卡核验,无一冒充完成', () => {
  const a = verifyAllCardsWithTier({}, { role: 'edit' });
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
    { role: 'edit' });
  assert.equal(c05.verdict, 'wiring-complete-offline');
  assert.equal(c05.fieldSummary.ok, 5);
  assert.equal(c05.responseVerified, false);
  // C18 仅编辑可读：查看者即使贴了全载荷也不计完成
  const payload = { '/api/research/deep/capital-policy':
    { result: { mode: 'm', researchOnly: true,
      canNotify: false, canTrade: false } } };
  const c18v = verifyCardWithTier('C18', payload, { role: 'view' });
  assert.equal(c18v.verdict, 'partial-wiring');
  assert.equal(c18v.routeOutcomes[0].outcome, 'skipped-write-or-unconfirmed');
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
      signal: 's', outcome: 'o' } }, { role: 'edit', code: '600000' });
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
    { '/api/lock/status': { role: 'edit', hasPassword: true,
        hasViewPassword: true, hasBoundPhone: false,
        boundPhone: null, appVer: '1' },
      '/api/lock/unlock': { ok: true }, '/api/lock/trust': { ok: true } },
    { role: 'edit' });
  assert.equal(c13.tier, 'medium');
  assert.equal(c13.verdict, 'partial-wiring');
  assert.deepEqual(c13.payloadNotCountedRoutes.sort(),
    ['/api/lock/trust', '/api/lock/unlock']);
  // C36 本地贴载荷不计；卡外路由列 extra 忽略；未知卡如实
  const c36 = verifyCardWithTier('C36', { '/api/state': { ok: true } });
  assert.equal(c36.verdict, 'local-only');
  assert.deepEqual(c36.payloadNotCountedRoutes, ['/api/state']);
  const c05x = verifyCardWithTier('C05',
    { '/api/diag': { ok: true } }, { role: 'edit' });
  assert.deepEqual(c05x.extraRoutes, ['/api/diag']);
  assert.equal(c05x.verdict, 'missing');
  assert.equal(verifyCardWithTier('C99', {}).verdict, 'unknown-card');
  // 拒绝载荷不显正常；摘要不含载荷值
  const rej = verifyCardWithTier('C05',
    { '/api/search': { ok: false, error: 'x' } }, { role: 'edit' });
  assert.equal(rej.verdict, 'rejected');
  assert.ok(summarizeTierVerify(c04).includes('responseVerified=false'));
});

test('只读跳过的路由不贡献契约字段或 note，编辑可读与写操作分开', () => {
  const ctx = { role: 'view' };
  const p = { '/api/research/deep/capital-policy': { result: {
    mode: 'm', researchOnly: true, canNotify: false, canTrade: false } } };
  const skipped = verifyCardWithTier('C18', p, ctx);
  assert.equal(skipped.fieldSummary.ok, 0);
  assert.equal(skipped.missingRoutes, 0);
  assert.ok(skipped.fieldStates.every(f => f.state !== 'ok'));
  assert.equal(verifyCardWithTier('C18', p, { role: 'edit' }).fieldSummary.ok, 5);
  const research = {
    '/api/research/strategy36': { catalog: ['x'] },
    '/api/research/strategy36/observe': { catalog: ['x'] },
  };
  assert.deepEqual(verifyCardWithTier('C29', research, ctx).noteFieldsPresent, []);
  assert.deepEqual(verifyCardWithTier('C29', research, { role: 'edit' })
    .noteFieldsPresent, ['catalog']);
  delete research['/api/research/strategy36'];
  assert.deepEqual(verifyCardWithTier('C29', research, { role: 'edit' })
    .noteFieldsPresent, []);
  const lock = verifyCardWithTier('C14', {
    '/api/lock/verify-code': { ticket: 'private', otpToken: 'private' } }, ctx);
  assert.deepEqual(lock.noteFieldsPresent, []);
  assert.ok(!JSON.stringify(lock).includes('private'));
});

test('C03 子项与 FD173 统一核分母、时间和身份，不把有行当作覆盖完整', () => {
  const route = '/api/v6/matches';
  const ctx = { role: 'edit', now: Date.parse('2026-12-18T12:00:00+08:00'),
    tradeDay: '2026-12-18' };
  const item = { code: '600000', name: '浦发银行', hit: [{ id: '1', text: 'x' }] };
  const valid = { items: [item], totalSignals: 1, totalStocks: 2,
    totalScanned: 2, completeForScope: true, tradeDate: ctx.tradeDay };
  for (const [change, expected] of [
    [{ totalScanned: undefined }, 'undetermined'],
    [{ completeForScope: false }, 'undetermined'],
    [{ totalScanned: 1 }, 'invalid'],
    [{ items: [item, item], totalSignals: 2 }, 'invalid'],
    [{ tradeDate: '2026-12-17' }, 'stale'],
    [{ ok: false }, 'rejected'], [{ simulated: true }, 'rejected'],
    [{}, 'ok'],
  ]) {
    const got = verifyCardWithTier('C03', { [route]: { ...valid, ...change } }, ctx);
    assert.equal(got.fieldStates.find(f => f.route === route &&
      f.field === 'items[]').state, expected, JSON.stringify(change));
    assert.equal(got.fieldSummary.ok, got.fieldStates.filter(f => f.state === 'ok').length);
    assert.equal(got.responseVerified, false);
  }
});

test('原六条件生产者的扫描数、命中股数与信号数可不同，首尾页共用快照', async () => {
  const { createV6MatchesSnapshotStore } = await import('../src/core/v6-matches-snapshot.js');
  const { quantUniverse } = await import('../src/core/candidate-scan-coverage.js');
  const { consumeComplex52 } = await import('../public/nova/muse-p2a-complex52.mjs');
  const { consumeRoute } = await import('../public/nova/muse-p2a-fdget158.mjs');
  const { validateFieldSet } = await import('../public/nova/muse-wiring-field-semantics.mjs');
  const now = Date.parse('2026-12-18T10:12:23+08:00');
  const ctx = { role: 'edit', now: now + 1500, tradeDay: '2026-12-18' };
  const route = '/api/v6/matches';
  const store = createV6MatchesSnapshotStore();
  const items = ['600000', '000001', '000002'].map(code => ({
    code, quoteSource: 'tencent', quoteAt: now - 2000, receivedAt: now - 1000,
    hit: [{ id: '1', text: '第一条' }, { id: '2', text: '第二条' }]
  }));
  const scanInput={ board: 'all', asOf: now + 100, totalScanned: 4,
    items, evidence: { hotSectorsReady: true, scanCoverage: {
      ...quantUniverse([], now).counts, receivedRows: 4, evaluated: 4, stockSnapshotAt: now, stockSnapshotVersion: 'e'.repeat(64) }
    } };
  assert.equal(store.publish({...scanInput,items:items.map(r=>({...r,hit:['说明',r.hit[1]]}))}).ok,false);
  assert.equal(store.publish(scanInput).ok,true);
  const first = store.page({ limit: 2 }), last = store.page({ limit: 2, cursor: first.nextCursor });
  const full = store.page();
  const deep = p => consumeComplex52({ [route]: p }, ctx).rows.find(r => r.id === 'FD173');
  for (const p of [first, last, full]) {
    assert.deepEqual([p.totalScanned, p.totalStocks, p.totalSignals], [4, 3, 6]);
    const check = deep(p);
    assert.equal(check.state, 'consumed', check.issues.join('/'));
    assert.equal(check.evidence.coverage.coveragePct, null);
    assert.equal(check.evidence.count, 3);
    assert.equal(check.evidence.coverage.totalSignals, 6);
    assert.equal(validateFieldSet(p, [], ctx).ok, true);
    const fields = consumeRoute(p, route, ctx);
    assert.ok(!fields.some(r => r.state === 'invalid'));
    assert.equal(fields.find(f => f.id === 'FD174').state, 'ok');
    const card = verifyCardWithTier('C03', { [route]: p }, ctx);
    assert.equal(card.fieldStates.find(f => f.field === 'items[]' && f.route === route).state, 'ok');
    assert.equal(card.responseVerified, false);
  }
  for (const change of [{ totalSignals: 5 }, { totalStocks: 5 }, { offset: 1 },
    { scope: '' }, { liveCertified: true }, { hasMore: true }])
    assert.equal(deep({ ...full, ...change }).state, 'invalid', JSON.stringify(change));
  assert.equal(deep({ ...full, snapshotDay: null }).state, 'invalid');
  assert.equal(deep({ ...first, totalSignals: 100000 }).state, 'invalid');
  assert.equal(deep({ ...first, nextCursor: 'stale' }).state, 'invalid');
  assert.notEqual(deep({ ...full, asOf: undefined }).state, 'consumed');
  for (const change of [{ quoteAt: now - 86400000 }, { quoteAt: now + 10 },
    { quoteSource: null }, { receivedAt: now + 5000 }])
    assert.equal(deep({ ...first, items: first.items.map(row => ({ ...row, ...change })) }).state,
      'invalid', JSON.stringify(change));
  assert.equal(deep({ ...full, snapshotId: ' ' }).state, 'invalid');
  assert.equal(deep({ ...full, completeForScope: false }).state, 'invalid');
  assert.equal(deep({ ...full, completeForScope: false,
    scanCoverage: { ...full.scanCoverage, completeForScope: false } }).state, 'undetermined');
});

test('FD173 缺命中依据、空行计数矛盾与模拟包不作正向证据', () => {
  const route = '/api/v6/matches';
  const ctx = { role: 'edit', now: Date.parse('2026-12-18T11:00:00+08:00'),
    tradeDay: '2026-12-18' };
  const item = { code: '600000', name: '浦发银行', hit: [{ id: '1', text: 'x' }] };
  const p = { items: [item], totalSignals: 1, totalStocks: 2,
    totalScanned: 2, completeForScope: true, tradeDate: ctx.tradeDay };
  for (const [change, expected] of [
    [{ items: [{ ...item, hit: [] }] }, 'undetermined'],
    [{ items: [{ ...item, hit: [{ id: '  ', text: '' }] }] }, 'invalid'],
    [{ items: [{ code: item.code, foo: 1 }] }, 'undetermined'],
    [{ items: [] }, 'invalid'],
    [{ items: [], totalSignals: 0, tradeDate: '2026-12-17' }, 'stale'],
    [{ items: [], totalSignals: 0 }, 'ok-empty'],
    [{ simulated: true }, 'rejected'],
    [{ items: [{ ...item, simulated: true }] }, 'rejected'],
  ]) {
    const r = verifyCardWithTier('C03', { [route]: { ...p, ...change } }, ctx);
    assert.equal(r.fieldStates.find(f => f.route === route && f.field === 'items[]').state, expected);
    if (expected === 'rejected') {
      assert.equal(r.routeOutcomes.find(o => o.path === route).payloadCounted, false);
      assert.equal(r.missingRoutes, 6);
      assert.ok(r.fieldStates.filter(f => f.route === route).every(f => f.state === 'rejected'));
    }
  }
});

test('同包公式冲突不计符合，修正后恢复，保留原值与不相关字段',()=>{
 for(const [cards,path,bad,good] of [
  [['C07','C08','C09'],'holdings',{summary:{capital:100,market:50,positionPct:10,profit:0}},{summary:{capital:100,market:50,positionPct:50,profit:0}}],
  [['C01','C02','C17','C38'],'state',{external:{items:{margin:{rzBalance:8,rqBalance:10,totalBalance:21}}}},{external:{items:{margin:{rzBalance:8,rqBalance:10,totalBalance:18}}}}],
  [['C03'],'preseal',{preN:1,sealedN:3,preRate:50},{preN:1,sealedN:3,preRate:33.3}]
 ])for(const id of cards){
  const check=r=>verifyCardWithTier(id,{['/api/'+path]:{ok:true,...r}},{role:'edit'});
  const original=structuredClone(bad),a=check(bad),b=check(good);
  assert.deepEqual(bad,original);
  assert.equal(a.fieldSummary.conflict,3,id);
  assert.equal(a.fieldStates.filter(f=>f.state==='conflict').length,3);
  assert.equal(a.fieldSummary.ok+3,b.fieldSummary.ok);
  if(path==='holdings')assert.equal(a.fieldStates.find(f=>f.field==='summary.profit').state,'ok');
 }
});
