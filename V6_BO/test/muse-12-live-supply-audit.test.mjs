// 12再下一波：muse-live mount 供给 executionSupply +
// auditP1aRealPayloads 登记进页面。真实公开值取 2026-12-18
// 收盘（名册/扫描全集 5582、指数三值，见 extractor116 凭据），
// 只验供数/审计接线，不冒充登录回包/转完整/签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveP1aLiveSupply }
  from '../public/nova/muse-p1a-live-supply.mjs';
import { auditP1aRealPayloads }
  from '../public/nova/muse-p1a-closeout.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';

const D = '2026-12-18';
const fetched = {
  '/api/state': { snapshotDay: D, marketClock: { day: D },
    dashboard: { totalStocks: 5582, rows: [
      { code: '600000', name: '浦发银行', day: D }] },
    closeSession: { tradeDate: D, cards: { ranked:
      { tradeDate: D, rows: [{ code: '600000', day: D }] } } } },
  '/api/v6/matches': { day: D, totalStocks: 5582,
    totalScanned: 5582, count: 1, page: 1, pageSize: 50,
    items: [{ code: '600000', day: D }] },
  '/api/quant-picks': { day: D, totalScanned: 5582, count: 1,
    items: [{ code: '600000', day: D }] },
  '/api/reference-indexes': { day: D, indices: [
    { code: '000001', value: 3619.74, day: D },
    { code: '399001', value: 10722.548, day: D },
    { code: '399006', value: 2338.389, day: D }] },
};

test('B1 分母只取各池自身来源：不扩散、不升格、冲突/串日/拒绝不供', () => {
  const s = deriveP1aLiveSupply(fetched, { tradeDay: D });
  // POOL01/10 dashboard、POOL02 自身路由、POOL11 matches
  assert.deepEqual(Object.keys(s.poolDenominators).sort(),
    ['POOL01', 'POOL02', 'POOL10', 'POOL11']);
  assert.equal(s.poolDenominators.POOL11.denominator, 5582);
  assert.equal(s.poolDenominators.POOL11.day, D);
  assert.match(s.poolDenominators.POOL11.source,
    /\/api\/v6\/matches\.totalStocks=5582/);
  // matches 全集不扩散其余池；01闭环 EV14/EV08 已有页面
  // 生产者直供，其余直供视图仍空供如实登记
  assert.equal(s.poolDenominators.POOL03, undefined);
  assert.deepEqual(Object.keys(s.supplyById).sort(),
    ['EV08', 'EV14']);
  assert.ok(s.directViewUnsupplied.length > 0);
  // total/count 不是分母；多字段不一致/串日/拒绝信封不供
  const bad = deriveP1aLiveSupply({
    '/api/v6/matches': { day: D, total: 5582, count: 3 },
    '/api/quant-picks': { day: D, totalStocks: 5582,
      totalScanned: 5000 },
    '/api/intraday-strong': { day: '2026-12-17',
      totalScanned: 5582 },
    '/api/auction-resonance': { ok: false, day: D,
      totalScanned: 5582 },
  }, { tradeDay: D });
  assert.deepEqual(bad.poolDenominators, {});
  assert.ok(bad.conflicts.some((c) => c.includes('POOL02')));
  assert.ok(bad.conflicts.some((c) => c.includes('POOL04')));
  // 无日期（回包无日+宿主无交易日）不供
  const nodate = deriveP1aLiveSupply(
    { '/api/v6/matches': { totalStocks: 5582 } }, {});
  assert.deepEqual(nodate.poolDenominators, {});
});

test('B2 真实公开值审计登记：fetched 计 verified，缺供如实 missing', () => {
  const supply = deriveP1aLiveSupply(fetched, { tradeDay: D });
  const a = auditP1aRealPayloads({ routeTable: fetched,
    poolDenominators: supply.poolDenominators,
    payloadById: supply.supplyById, sourceKind: 'fetched' },
    { tradeDay: D, role: 'edit' });
  assert.equal(a.total, 116);
  assert.equal(a.extractorWired, 115);
  assert.deepEqual(a.retired, ['FN072']);
  assert.ok(!a.verifiedIds.includes('FN072'));
  assert.deepEqual(a.extractorMissing, []);
  assert.ok(a.verifiedIds.includes('FN010'));
  assert.ok(a.verifiedIds.includes('POOL01'));
  assert.ok(a.realPayloadVerified < 116);
  assert.equal(a.realPayloadVerified
    + a.realPayloadUnverified, 116);
  assert.equal(a.formallyAcceptedNew, 0);
  assert.ok(a.supplyNeeds.length > 0);
  // 空审撤销项单列，其余 missing、verified 0
  const empty = auditP1aRealPayloads(
    { routeTable: {}, sourceKind: 'empty' }, { tradeDay: D });
  assert.deepEqual(empty.byState, { missing: 115, retired: 1 });
  assert.equal(empty.realPayloadVerified, 0);
});

test('B3 mount executionSupply 来源隔离：fetched 供、manual/injected 不混拼', () => {
  const seen = [];
  const mount = createLiveEntryMount({
    getSessionRole: () => 'edit',
    getCtx: () => ({ tradeDay: D }),
    executionSupply: (id, meta) => {
      seen.push([id, meta?.sourceKind]);
      return meta?.sourceKind === 'fetched' && !meta.stale
        ? deriveP1aLiveSupply(fetched, { tradeDay: D }) : {};
    } });
  const viaFetched = mount.dispatchLive('POOL01',
    { fetchedByRoute: fetched });
  assert.equal(viaFetched.ownerVerdict, 'partial');
  assert.equal(
    viaFetched.ownerResult.denominatorSupply.value, 5582);
  // 手动载荷不借 fetched 分母：手动 state 无分母字段时
  // 不得被页面已取回包的 5582 补齐（混源冒充）
  const manualState = structuredClone(fetched['/api/state']);
  delete manualState.dashboard.totalStocks;
  const manual = mount.dispatchLive('POOL01', {
    manualText: JSON.stringify({ '/api/state': manualState }) });
  assert.equal(manual.payloadSource.sourceKind, 'manual');
  assert.equal(manual.ownerResult.denominatorSupply, undefined);
  assert.ok(manual.ownerResult.missing.includes('denominator'));
  assert.deepEqual(seen.map(([, k]) => k),
    ['fetched', 'manual']);
});

test('B4 muse-live 页面接线：mount 供给+审计区+刷新自动登记+失效清旧', () => {
  const html = readFileSync(join(dirname(
    fileURLToPath(import.meta.url)),
    '../public/nova/muse-live.html'), 'utf8');
  assert.match(html, /executionSupply: \(id, meta\) =>/);
  assert.match(html, /meta\?\.sourceKind === 'fetched'/);
  assert.match(html, /auditP1aRealPayloads\(\{/);
  assert.match(html, /id="btnP1aAudit"/);
  assert.match(html, /id="outP1aAudit"/);
  assert.match(html, /runP1aAudit\(\); \/\/ 12再下一波/);
  assert.match(html, /window\.__FAYO_P1A_AUDIT__/);
  assert.match(html, /delete window\.__FAYO_P1A_AUDIT__/);
  assert.match(html, /116 逐项登记/);
});
