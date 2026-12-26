// 中央验收C2b：backend10十项纯开发接线复跑（正式入口mount→
// dispatchLive→hub完整供数层）。合成/历史形状输入只证接线执行，
// countsAsReal恒false，不签收；销账候选裁决见凭据。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { P1B_BACKEND10_IDS }
  from '../public/nova/muse-p1b-backend10-isolation.mjs';

test('C2b十项正式入口全供给复跑10/10 isolated-ok，空供数0假绿', () => {
  const now = Date.now();
  let runId = null;
  const supply = {
    request: { q: 1 }, claimedSampleId: 'orig-1',
    outcomeRows: [
      { code: '600001', day: '2026-12-17', hitCount: 1, outcomePct: 1 },
      { code: '600002', day: '2026-12-17', hitCount: 3, outcomePct: 4 }],
    modules: Array.from({ length: 12 }, (_, i) => ({
      module: String(i + 1).padStart(2, '0'), history: 'h',
      originImpl: 'o', callPath: 'c',
      tests: { total: 5, passed: 5, failed: 0 } })),
  };
  const m = createLiveEntryMount({
    getSessionRole: () => 'edit',
    getCtx: () => ({ now, tradeDay: '2026-12-18',
      roster: { '600000': 'a', '600001': 'b' },
      targetCode: '600000', targetDay: '2026-12-18',
      backend10Supply: { ...supply, runId } }),
    backend10Config: {
      tradingDays: ['2026-12-18', '2026-12-21'],
      strategies: [1, 1, 0, 0, 1, 0].map((h, i) => ({
        id: `s${i}`, evaluator: () => ({ hit: !!h, evidence: { i } }) })),
      radarBackend: { endpoint: '/api/opportunity-radar/receiver',
        handler: q => ({ sampleId: 'orig-1', echo: q }) },
      suites: { core: () => ({ total: 3, passed: 3, failed: 0 }) },
    },
    getBackend10Ctx: () => ({ accountId: 'acct-1', role: 'edit' }),
  });
  const fetched = {
    '/api/state': { marketClock: { day: '2026-12-18' },
      opportunityRadar: { items: [
        { id: 'ev1', code: '600000', type: 'breakout', at: now }] } },
    '/api/quant-picks': { items: [{ code: '600000',
      currentCardObservation: { quote: { price: 10.5, at: now,
        tradeDay: '2026-12-18' } } }] },
    '/api/v6/matches': { totalStocks: 2, totalScanned: 2,
      items: [{ code: '600000' }] },
    '/api/kline': { code: '600000',
      rows: [{ day: '2026-12-18', close: 10.5 }] },
  };
  // R10私密证据宿主写入（路由表不供私密）
  assert.equal(m.dispatchLive('R10', { manualText: JSON.stringify(
    { action: 'put', evidenceId: 'e1', visibility: 'private',
      data: { note: 'x' } }) }).countingVerdict, 'isolated-ok');
  const got = {};
  for (const id of P1B_BACKEND10_IDS) {
    if (id === 'R16') continue;
    got[id] = m.dispatchLive(id, { fetchedByRoute: fetched });
    if (id === 'R13') runId = got[id].ownerResult.computed.runId;
  }
  got.R16 = m.dispatchLive('R16', { fetchedByRoute: fetched });
  for (const id of P1B_BACKEND10_IDS) {
    assert.equal(got[id].countingVerdict, 'isolated-ok',
      `${id}: ${got[id].ownerResult?.reason ?? ''}`);
    assert.equal(got[id].ownerResult.executed, true, id);
    assert.equal(got[id].ownerResult.countsAsReal, false, id);
    assert.equal(got[id].ok, false, `${id}隔离不假绿`);
    assert.equal(got[id].signoffDelta, 0, id);
    assert.ok(got[id].ownerResult.supplyContract, id);
  }
  assert.equal(got.R16.ownerResult.computed.resonance, true);
  assert.equal(got.R11.ownerResult.computed.sampleId, 'orig-1');
  // 空供数正式入口：0假绿（新mount无config供数）
  const bare = createLiveEntryMount({
    getSessionRole: () => 'edit',
    getCtx: () => ({ now, tradeDay: '2026-12-18', roster: {} }),
    backend10Config: {},
    getBackend10Ctx: () => ({ accountId: 'acct-1', role: 'edit' }),
  });
  for (const id of P1B_BACKEND10_IDS) {
    const r = bare.dispatchLive(id, { fetchedByRoute: {} });
    assert.notEqual(r.countingVerdict, 'isolated-ok', `${id}空供数假绿`);
    assert.equal(r.ok, false, id);
  }
});
