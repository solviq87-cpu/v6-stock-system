import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';
import {parseMinuteFundFlow} from '../public/nova/muse-minute-fund-flow.mjs';

const now = Date.parse('2026-12-21T10:00:00+08:00');
test('tiers: 日级/无时点/分钟自报实时不能升级盘中信号', () => {
  const r = classifyDataTiers([
    {id:'quote',granularity:'realtime',at:now-1000},
    {id:'fundFlow',granularity:'realtime',date:'2026-12-21',at:now},
    {id:'sector',granularity:'realtime',at:now},
    {id:'series',granularity:'realtime',date:'2026-12-21',at:now},
    {id:'book',granularity:'realtime',at:now-16000},
    {id:'future',granularity:'realtime',at:now+1000}
  ], now, '2026-12-21');
  assert.deepEqual(r.intradayReady, ['quote']);
  assert.equal(r.items[1].tier, 'daily');
  assert.equal(r.items[2].canUseForResearch, false);
  assert.equal(r.items[3].tier, 'minute');
  assert.equal(r.items[5].canUseForIntradaySignal, false);
});
test('minute fund candidate: 解析分钟主力但未授权不进信号', () => {
  const p = {data:{code:'600000',klines:[
    '2026-12-21 09:31,100,-60,-40,30,70',
    '2026-12-21 09:32,200,-120,-80,50,150']}};
  const r = parseMinuteFundFlow(p, '600000', '2026-12-21');
  assert.equal(r.status, 'ok'); assert.equal(r.granularity, 'minute');
  assert.equal(r.authorized, false); assert.equal(r.latest.mainNetYuan, 200);
  assert.equal(parseMinuteFundFlow(p, '000001', '2026-12-21').status, 'invalid');
});
