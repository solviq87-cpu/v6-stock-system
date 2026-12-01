'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  latestIndexObservations, createClosingCardSnapshot, nextMarketOpenAt, closeDisplayDay,
} = require('../src/core/closing-card-snapshot');
const {createTradingCalendar} = require('../src/core/trading-calendar');
const calendar = createTradingCalendar(require('../config/research-calendar-2026.json'));

const at = (time, day='2026-11-30') => Date.parse(day+'T'+time+'+08:00');
const row = (price, time, extras={}) => ({
  code:'1.000001', price, pct:0, quoteSource:'tencent-index',
  quoteAt:at(time), receivedAt:at(time), ...extras,
});
const close = at('18:00:00');
const early = row(3000,'14:59:00');
const later = row(3001,'15:00:00');

test('a bad 15:00 index cannot replace the original pre-close print on either dashboard', () => {
  for (const invalid of [
    {sourceConflict:true}, {source:'sina-index'}, {quoteSource:'synthetic-index'},
    {simulated:true}, {mode:'fixture'}, {tradeDate:'2026-11-29'},
    {vendorQuoteAt:later.quoteAt+1000}, {receivedAt:later.quoteAt-1}, {quoteAt:close+1},
  ]) {
    const result = latestIndexObservations([early],[{...later,...invalid}],close);
    assert.equal(result.length,1,JSON.stringify(invalid));
    assert.equal(result[0].price,early.price,JSON.stringify(invalid));
    assert.equal(result[0].quoteStatus,'stale');
  }
});

test('one conflicting latest original tick cannot be resolved by array order or an older close', () => {
  for (const alt of [
    {...later,price:later.price+0.001}, {...later,pct:0.001},
    {...later,quoteSource:'sina-index',pct:0.02}, {...later,quoteSource:'sina-index',price:later.price+0.02},
  ]) {
    for (const [first,second] of [[later,alt],[alt,later]]) {
      assert.deepEqual(latestIndexObservations([early,first],[second],close),[]);
    }
  }
  const recovered = row(3002,'15:00:01');
  assert.equal(latestIndexObservations([later,{...later,pct:1}],[recovered],close)[0].price,3002);
});

test('consistent duplicate prints and distinct provider rounding retain a genuine zero', () => {
  const peer = {...later,quoteSource:'sina-index',price:later.price+0.01,pct:null};
  const many = Array(70).fill(later);
  for (const [first,second] of [[many,[peer]],[[peer],many]]) {
    const [best] = latestIndexObservations(first,second,close);
    assert.equal(best.price,later.price);
    assert.equal(best.pct,0);
    assert.equal(best.quoteSource,later.quoteSource);
    assert.equal(best.canNotify,false);
    assert.equal(best.canTrade,false);
  }
});

test('PC and mobile restore the same frozen observation and cannot promote a saved or refreshed card', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'session-quality-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file = path.join(dir,'close.json');
  let now = at('14:59:30');
  const open = () => createClosingCardSnapshot({file,clock:()=>now});
  const saved = open();
  const permissions = {canExecute:true,autoPromotion:true,canTrain:true,certifiedLive:true};
  const ctx = trading => ({session:{day:'20261130',trading},sourceDay:'20261130'});
  for (const client of ['state','mobile']) {
    saved.project(client,{pool:[permissions],dashboard:{indices:[early,later]}},ctx(true));
  }
  saved.flush(true);
  now = close;
  const restarted = open();
  for (const client of ['state','mobile']) {
    const restored = restarted.project(client,{dashboard:{indices:[]}},ctx(false));
    assert.equal(restored.dashboard.indices[0].price,early.price,'the capture could not know the 15:00 tick');
    assert.equal(restored.snapshotDay,'20261130');
    const refreshed = restarted.project(client,{dashboard:{indices:[{...later,...permissions}]}},ctx(false));
    for (const key of Object.keys(permissions)) {
      assert.equal(refreshed.pool[0][key],false,key);
      assert.equal(refreshed.dashboard.indices[0][key],false,key);
    }
    assert.equal(refreshed.dashboard.indices[0].price,later.price);
    assert.equal(refreshed.dashboard.indices[0].verifiedLive,false);
  }
});

test('calendar-backed preopen, lunch, regular close, weekend and exchange holidays preserve the session boundary', () => {
  const session = (day, minute, trading=false) => ({day:day.replaceAll('-',''),minute,trading,openDay:calendar.isOpen(day)});
  assert.equal(nextMarketOpenAt(session('2026-11-30',544),calendar.next),at('09:15:00'));
  assert.equal(closeDisplayDay(session('2026-11-30',720),calendar.next),null);
  assert.equal(nextMarketOpenAt(session('2026-11-30',720),calendar.next),at('13:00:00'));
  assert.equal(nextMarketOpenAt(session('2026-11-30',780,true),calendar.next),null);
  assert.equal(nextMarketOpenAt(session('2026-11-30',900),calendar.next),at('09:15:00','2026-12-01'));
  assert.equal(nextMarketOpenAt(session('2026-11-28',720),calendar.next),at('09:15:00','2026-11-30'));
  assert.equal(nextMarketOpenAt(session('2026-10-01',720),calendar.next),at('09:15:00','2026-10-08'));
  assert.equal(calendar.isOpen('2026-12-31'),true);
  assert.equal(nextMarketOpenAt(session('2026-12-31',900),calendar.next),null,'coverage ends at year boundary');
});

test('invalid, same-day and backward calendar results cannot announce a new opening time', () => {
  for (const next of ['2026-11-31','2026-11-30','2026-11-27',null,'']) {
    assert.equal(nextMarketOpenAt({day:'20261130',openDay:true,minute:900,trading:false},()=>next),null,String(next));
  }
  assert.equal(nextMarketOpenAt({day:'20261131',openDay:true,minute:720,trading:false},()=>null),null);
});
