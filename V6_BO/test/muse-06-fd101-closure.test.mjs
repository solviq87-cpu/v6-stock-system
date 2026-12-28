// 06闭环机制:FD101/FD105 持仓组装闭环(供数->入口派发->视图
// ->重点名单->重点扫描)。价格为公开真实值 600000 2026-12-18
// 收 10.41(腾讯/新浪双源归档凭据);持仓 qty 为隔离夹具,
// 只验链路组装,不冒充真实持仓/真实回包,不计转完整。
import test from 'node:test';
import assert from 'node:assert/strict';
import { feedP2A52FromProducers }
  from '../public/nova/muse-p2a-producer-feed.mjs';
import { holdingsView }
  from '../public/nova/muse-wiring-batch15.mjs';
import { deriveFocusRoster }
  from '../public/nova/muse-focus-roster.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';
import { createScanCoreBridge }
  from '../public/nova/muse-scan-core-bridge.mjs';

const DAY = '2026-12-18';
const AT = Date.parse(`${DAY}T16:14:49+08:00`);

function assembled() {
  return feedP2A52FromProducers({
    archive: { holdings: { items: [{ code: '600000', quantity: 1000 }] } },
    quote: { observations: [{ code: '600000', price: 10.41,
      quoteAt: AT, source: 'tencent' }] },
  }, { now: AT + 11000, tradeDay: DAY });
}

test('FD101/FD105 组装:归档行+公开真实价供数 consumed,市值派生', () => {
  const fed = assembled();
  for (const id of ['FD101', 'FD105']) {
    const r = fed.rows.find(x => x.id === id);
    assert.equal(r.supplied, true, id);
    assert.equal(r.deepState, 'consumed', id);
    assert.equal(r.success, false, id); // consumed≠转完整
  }
  const p = fed.payloadByRoute['/api/holdings'];
  assert.equal(p.items[0].qty, 1000);
  assert.equal(p.items[0].price, 10.41);
  assert.equal(p.summary.market, 10410);
  assert.equal(p.brokerVerified, false);
  assert.equal(p.canTrade, false);
});

test('入口派发+视图:valuationStatus 省略(FD102规格)市值不隐藏', () => {
  const fed = assembled();
  const p = fed.payloadByRoute['/api/holdings'];
  assert.equal(p.valuationStatus ?? null, null); // 供数层省略该字段
  const v = holdingsView(p);
  assert.equal(v.state, 'ready');
  assert.equal(v.market, '10410'); // 修复前恒 '—',FD105 入口不可见
  assert.equal(v.rows[0].priceText, '10.41');
  // 显式未完成仍隐藏,不冒充已估值;但 FD102 合法值 pending/
  // incomplete 不得被判定真源整包拒绝(修复前真实回包全丢)
  for (const st of ['pending', 'incomplete', 'missing']) {
    const v2 = holdingsView({ ...p, valuationStatus: st });
    assert.equal(v2.state, 'ready', st);
    assert.equal(v2.market, '—', st);
    assert.equal(v2.rows[0].priceText, '—', st);
    const roster = deriveFocusRoster({
      holdingsPayload: { ...p, valuationStatus: st }, role: 'edit' });
    assert.deepEqual(roster.codes, ['600000'], st);
  }
  const mount = createLiveEntryMount({
    getSessionRole: () => 'edit',
    getCtx: () => ({ tradeDay: DAY, now: AT + 11000 }) });
  for (const id of ['FD101', 'FD105']) {
    const r = mount.dispatchLive(id,
      { fetchedByRoute: fed.payloadByRoute });
    assert.equal(r.signoffDelta, 0, id);
    assert.notEqual(r.state, 'undecided', `${id}:${r.state}`);
  }
});

test('重点名单闭环:组装持仓进名单真扫,自选外部无真源', async () => {
  const fed = assembled();
  const roster = deriveFocusRoster({
    holdingsPayload: fed.payloadByRoute['/api/holdings'],
    role: 'edit' });
  assert.deepEqual(roster.codes, ['600000']);
  assert.equal(roster.sources.holdings.state, 'ready');
  assert.equal(roster.sources.holdings.brokerVerified, false);
  assert.equal(roster.sources.watchlist.state, 'no-route');
  assert.equal(roster.complete, false);
  const tRef = { t: AT };
  const bridge = createScanCoreBridge({
    supply: { quoteBatch: async codes => ({ status: 'ok',
      rows: codes.map(code => ({ code, price: 10.41, date: DAY,
        time: '16:14:49', at: AT, source: 'tencent' })) }) },
    fetchImpl: async () => { throw new Error('sina-not-expected'); },
    targetDayFn: () => DAY, nowFn: () => tRef.t,
    sleepFn: async ms => { tRef.t += ms; } });
  const r = bridge.startFocusRound(roster.codes,
    { rosterLabel: roster.label });
  assert.equal(r.started, true);
  const round = await bridge.focusInFlight;
  assert.equal(round.rows.length, 1);
  assert.match(bridge.wiredLine({ code: '600000', now: AT }),
    /自选无真源未判定/);
});

test('同股 qty/price 冲突整码隔离,不入重点名单', () => {
  const conflict = { valuationStatus: 'ok', items: [
    { code: '600000', qty: 100, price: 10.41 },
    { code: '600000', qty: 200, price: 10.41 },
    { code: '000001', qty: 100, price: 11.70 }] };
  const v = holdingsView(conflict);
  assert.deepEqual(v.conflictCodes, ['600000']);
  assert.deepEqual(v.rows.map(r => r.code), ['000001']);
  const roster = deriveFocusRoster({
    holdingsPayload: conflict, role: 'edit' });
  assert.deepEqual(roster.codes, ['000001']);
  assert.deepEqual(roster.sources.holdings.conflictCodes, ['600000']);
  // 同值重复只去重不隔离
  const dup = holdingsView({ valuationStatus: 'ok', items: [
    { code: '600000', qty: 100, price: 10.41 },
    { code: '600000', qty: 100, price: 10.41 }] });
  assert.equal(dup.count, 1);
  assert.deepEqual(dup.conflictCodes, []);
});
