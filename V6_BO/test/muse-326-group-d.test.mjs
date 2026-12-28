// 326转完整攻坚D组：63无提取器/统一入口供数/176隔离执行/
// 206遮蔽144双跑/103 rolePermission。真实历史值取2026-12-18
// 收盘（新浪/腾讯双源，见fayo-326-real-batch-20261219b凭据），
// 只验提取/判定形状，不冒充后端回包/池成员资格/签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchP1a, P1A_SPEC_EXTRACTOR_IDS, p1aRemaining }
  from '../public/nova/muse-p1a-closeout.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { createP3a69LocalBackend, dispatchIntegrated }
  from '../public/nova/muse-integration-hub.mjs';
import { DISPATCH_TRUTH_ROWS }
  from '../public/nova/muse-dispatch-truth.mjs';
import { C329_BINDINGS, dispatchBinding }
  from '../public/nova/muse-wiring-runtime.mjs';

test('D1 63规格提取器全接owner：空载荷逐字段missing无恒awaiting', () => {
  assert.equal(P1A_SPEC_EXTRACTOR_IDS.length, 63);
  assert.equal(new Set(P1A_SPEC_EXTRACTOR_IDS).size, 63);
  for (const id of P1A_SPEC_EXTRACTOR_IDS) {
    const r = dispatchP1a(id, {});
    assert.equal(r.extractor, true, id);
    assert.equal(r.extractorKind, 'spec423', id);
    assert.equal(r.state, 'missing', id);
    assert.ok(r.missing.length > 0, id);
    assert.equal(r.acceptance, 'not-formally-accepted', id);
  }
  const rem = p1aRemaining();
  assert.equal(rem.extractorWired, 115);
  assert.equal(rem.dedicatedExtractorWired, 52);
  assert.equal(rem.specExtractorWired, 63);
  assert.equal(rem.realPayloadUnverified, 115);
});

test('D2 真实历史2026-12-18指数经路由表提取判定，串路由拒绝借用', () => {
  // 上证3619.74/深证10722.548/创业板2338.389为12-18收盘真实值
  const table = { '/api/reference-indexes': { day: '2026-12-18',
    indices: [
      { code: '000001', value: 3619.74, day: '2026-12-18' },
      { code: '399001', value: 10722.548, day: '2026-12-18' },
      { code: '399006', value: 2338.389, day: '2026-12-18' }] } };
  const r = dispatchP1a('FN010', table);
  assert.equal(r.state, 'partial');
  assert.equal(r.payloadSource, 'route-table');
  assert.ok(r.derivedFields.includes('route'));
  // 串日指数行不得partial
  const stale = dispatchP1a('FN010', { '/api/reference-indexes': {
    day: '2026-12-18',
    indices: [{ code: '000001', value: 3619.74, day: '2026-12-17' }] } });
  assert.equal(stale.state, 'rejected');
  // 只有无关路由时如实missing列明缺哪条，不整表假判
  const wrong = dispatchP1a('FN010', { '/api/state': {} });
  assert.equal(wrong.state, 'missing');
  assert.deepEqual(wrong.missing, ['route:/api/reference-indexes']);
});

test('D3 池规格：poolBoard派生不造分母，缺分母missing不假绿', () => {
  const table = { '/api/state': { snapshotDay: '2026-12-18',
    marketClock: { day: '2026-12-18' },
    closeSession: { tradeDate: '2026-12-18', cards: {
      ranked: { tradeDate: '2026-12-18', rows: [
        { code: '600000', day: '2026-12-18' }] } } } } };
  const r = dispatchP1a('POOL01', table, { tradeDay: '2026-12-18' });
  assert.equal(r.payloadSource, 'route-table-poolBoard');
  assert.equal(r.state, 'missing');
  assert.deepEqual(r.missing, ['denominator']);
  // 直供带真实分母才partial；count>denominator拒绝
  const ok = dispatchP1a('POOL01', { poolId: 'POOL01',
    poolName: '系统精选', day: '2026-12-18', denominator: 5582,
    count: 1, items: [{ code: '600000', day: '2026-12-18' }],
    poolState: 'has-rows' });
  assert.equal(ok.state, 'partial');
  const bad = dispatchP1a('POOL01', { poolId: 'POOL01',
    poolName: '系统精选', day: '2026-12-18', denominator: 0,
    count: 1, items: [{ code: '600000', day: '2026-12-18' }],
    poolState: 'has-rows' });
  assert.equal(bad.state, 'rejected');
  // 串池拒绝
  assert.equal(dispatchP1a('POOL02', { poolId: 'POOL01',
    poolName: '系统精选', day: '2026-12-18', denominator: 5582,
    count: 0, items: [], poolState: 'zero-hit' }).state, 'rejected');
});

test('D4 统一入口供数：隔离后端经mount真执行，身份只认会话', () => {
  const backend = createP3a69LocalBackend();
  const edit = createLiveEntryMount({
    getSessionRole: () => 'edit',
    getCtx: () => ({ accountId: 'isolated-owner',
      tradeDay: '2026-12-18' }),
    executionSupply: { backend } });
  const r = edit.dispatchLive('FD187', { manualText: '{}' });
  assert.equal(r.countingVerdict, 'response-ok');
  assert.equal(r.ownerResult.countsAsReal, false);
  assert.equal(r.ownerResult.proof, 'isolated');
  // view会话供给后端也不执行写（守卫先拒）
  const view = createLiveEntryMount({
    getSessionRole: () => 'view',
    getCtx: () => ({ accountId: 'isolated-owner' }),
    executionSupply: { backend: createP3a69LocalBackend() } });
  assert.notEqual(view.dispatchLive('FD187',
    { manualText: '{"role":"edit"}' }).countingVerdict, 'response-ok');
  // 无供给仍classified贴标不冒充执行
  const bare = createLiveEntryMount({ getSessionRole: () => 'edit',
    getCtx: () => ({}) });
  assert.equal(bare.dispatchLive('FD187',
    { manualText: '{}' }).countingVerdict, 'classified');
  // hub直调供给同口径
  assert.equal(dispatchIntegrated('FD187', { role: 'edit' },
    { backend: createP3a69LocalBackend(),
      ctx: { accountId: 'isolated-owner', role: 'edit' } }).state,
    'response-ok');
});

test('D5 206遮蔽全双跑取严：影子明确拒绝降counting，missing不误杀', () => {
  const shadowed = DISPATCH_TRUTH_ROWS.filter(r => r.shadowed.length);
  assert.equal(shadowed.length, 206);
  assert.equal(shadowed.filter(r => r.dualRunRecommended).length, 144);
  const old = createLiveEntryMount({ getSessionRole: () => 'view' })
    .dispatchLive('RT002', { manualText: '{"role":"edit","executed":true}' });
  assert.equal(old.countingVerdict, 'rejected');
  assert.equal(old.owner, null);
  assert.deepEqual(old.supplementary, []);
  const m = createLiveEntryMount({ getSessionRole: () => 'edit',
    getCtx: () => ({}) });
  // 非dualRun的62条之一RT002：影子现在真跑（counts=false）
  const rt = m.dispatchLive('RT002',
    { manualText: '{"role":"edit","executed":true}' });
  assert.equal(rt.dualRunRecommended, false);
  assert.equal(rt.supplementary.length, 1);
  assert.equal(rt.supplementary[0].counts, false);
  assert.equal(rt.countingVerdict, 'rejected');
  // 影子missing（缺供数）不把owner missing改判rejected
  const pool = m.dispatchLive('POOL01', { manualText: '{}' });
  assert.equal(pool.countingVerdict, 'missing');
  assert.ok(pool.supplementary.length >= 1);
});

test('D6 rolePermission103如实分类：标签非执行路径，326内58走p2b', () => {
  const rp = C329_BINDINGS.filter(b => b.handler === 'rolePermission');
  assert.equal(rp.length, 103);
  // 空载荷逐条不executed（粗粒度rolePermission不冒充功能完成）
  for (const b of rp) {
    const r = dispatchBinding(b.id, {});
    assert.notEqual(r.state, 'executed', b.id);
    assert.equal(r.acceptance, 'not-formally-accepted', b.id);
  }
});
