// 12下一波：63缺提取器真实回包验证推进。extractorWired116
// 逐项审计 + 统一入口供数透传 + 专用53直供兜底。真实值取
// 2026-12-18收盘（指数新浪/腾讯双源、名册5582，见real-batch
// 凭据），只验提取/供数链，不冒充后端回包/签收/转完整。
import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchP1a, auditP1aRealPayloads,
  P1A_ALL_EXTRACTOR_IDS, P1A_EXTRACTOR_IDS,
  P1A_SPEC_EXTRACTOR_IDS }
  from '../public/nova/muse-p1a-closeout.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';

const D = { tradeDay: '2026-12-18', role: 'edit' };
const stateTable = { '/api/state': { snapshotDay: '2026-12-18',
  marketClock: { day: '2026-12-18' },
  closeSession: { tradeDate: '2026-12-18', cards: {
    ranked: { tradeDate: '2026-12-18',
      rows: [{ code: '600000', day: '2026-12-18' }] } } } } };
const indexTable = { '/api/reference-indexes': { day: '2026-12-18',
  indices: [
    { code: '000001', value: 3619.74, day: '2026-12-18' },
    { code: '399001', value: 10722.548, day: '2026-12-18' },
    { code: '399006', value: 2338.389, day: '2026-12-18' }] } };

test('A1 116逐项审计：缺提取器0，空供数全missing不假绿', () => {
  assert.equal(P1A_ALL_EXTRACTOR_IDS.length, 116);
  assert.equal(new Set(P1A_ALL_EXTRACTOR_IDS).size, 116);
  const a = auditP1aRealPayloads({ sourceKind: 'fetched' }, D);
  assert.equal(a.extractorWired, 115);
  assert.deepEqual(a.retired, ['FN072']);
  assert.deepEqual(a.extractorMissing, []);
  assert.equal(a.dedicated, 53);
  assert.equal(a.spec63, 63);
  assert.deepEqual(a.byState, { missing: 115, retired: 1 });
  assert.equal(a.realPayloadVerified, 0);
  assert.equal(a.realPayloadUnverified, 116);
  assert.equal(a.formallyAcceptedNew, 0);
  // 每条都有供数需求登记，宿主可按清单取数
  assert.equal(a.supplyNeeds.length, 115);
  assert.ok(a.items.every(i => i.supplyNeed && !i.ok
    && i.acceptance === 'not-formally-accepted'));
});

test('A2 真实历史回包逐项：fetched才计verified，manual恒0', () => {
  const input = { routeTable: { ...stateTable, ...indexTable },
    poolDenominators: { POOL01:
      { denominator: 5582, day: '2026-12-18', source: 'roster' } } };
  const fetched = auditP1aRealPayloads(
    { ...input, sourceKind: 'fetched' }, D);
  // FN010真实指数+POOL01名册分母两条partial且计verified
  assert.ok(fetched.verifiedIds.includes('FN010'));
  assert.ok(fetched.verifiedIds.includes('POOL01'));
  const pool01 = fetched.items.find(i => i.id === 'POOL01');
  assert.equal(pool01.state, 'partial');
  assert.equal(pool01.denominatorSupply.value, 5582);
  // 其余无真实供数如实missing，verified不虚报满116
  assert.ok(fetched.realPayloadVerified < 116);
  assert.equal(fetched.realPayloadVerified
    + fetched.realPayloadUnverified, 116);
  // 同载荷manual来源只验形状，verified恒0防自证
  const manual = auditP1aRealPayloads(
    { ...input, sourceKind: 'manual' }, D);
  assert.equal(manual.realPayloadVerified, 0);
  assert.deepEqual(manual.byState, fetched.byState);
});

test('A3 统一入口透传poolDenominators/supplyById，身份不认supply自报', () => {
  const mount = createLiveEntryMount({
    getSessionRole: () => 'edit',
    getCtx: () => ({ tradeDay: '2026-12-18' }),
    executionSupply: {
      poolDenominators: { POOL01:
        { denominator: 5582, day: '2026-12-18', source: 'roster' } },
      supplyById: { C01: { tradingDay: '2026-12-18' } },
      code: '000001', accountId: 'forged',
    } });
  mount.injectRealPayloads(stateTable, { tradeDay: '2026-12-18' });
  const pool01 = mount.dispatchLive('POOL01');
  assert.equal(pool01.ownerVerdict, 'partial');
  assert.deepEqual(pool01.ownerResult.missing, []);
  // supplyById到达提取器：缺真实字段如实missing，不再恒
  // sourceRoute无从解包
  const c01 = mount.dispatchLive('C01');
  assert.equal(c01.ownerResult.payloadSource, 'opts.supplyById');
  assert.ok(!c01.ownerResult.missing
    .some(m => m.startsWith('sourceRoute')));
});

test('A4 专用53直供兜底：无路由条目supplyById到达提取器，不覆盖真实回包', () => {
  // C33无声明路由：此前supplyById被丢弃
  const c33 = dispatchP1a('C33', {}, { ...D,
    supplyById: { C33: { pageVersion: 'v1' } } });
  assert.equal(c33.payloadSource, 'opts.supplyById');
  assert.ok(!c33.missing.includes('pageVersion'));
  // 已取路由回包不被supplyById覆盖
  const fn010 = dispatchP1a('FN010', indexTable, { ...D,
    supplyById: { FN010: { day: '2026-12-17', indices: [] } } });
  assert.equal(fn010.state, 'partial');
  assert.equal(fn010.payloadSource, 'route-table');
  // 路由表缺本条路由时supplyById兜底（FN072专用）
  const fn072 = dispatchP1a('FN072', { '/api/state': {} }, { ...D,
    supplyById: { FN072: { pendingCount: 0 } } });
  assert.equal(fn072.payloadSource, 'none');
  assert.equal(fn072.state, 'retired');
  assert.equal(fn072.ok, false);
  assert.ok(!fn072.missing
    .some(m => m.startsWith('route:')));
});
