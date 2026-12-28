'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { paperPositionPnl, projectPaperAccount } = require('../src/core/paper-unified-view');

test('浮盈金额与比例均用剩余账面成本，不能金额亏损却比例赚钱', () => {
  const position = Object.freeze({ code:'600000', shares:100, buyPrice:10, basis:1005 });
  for (const [price, pnl, pnlPct] of [[10.01,-4,-0.4], [10.05,0,0], [10.10,5,0.5]]) {
    assert.deepEqual(paperPositionPnl(position,price), { pnl, pnlPct });
  }
  assert.deepEqual(paperPositionPnl({ ...position, basis:0 },10.01), { pnl:1001, pnlPct:null });
  for (const basis of [null, undefined, -1, NaN, '1005']) {
    assert.deepEqual(paperPositionPnl({ ...position, basis },10.01), { pnl:null, pnlPct:null });
  }
  for (const price of [null, undefined, 0, -1, Infinity, Number.MAX_VALUE, '10']) {
    assert.deepEqual(paperPositionPnl(position,price), { pnl:null, pnlPct:null });
  }
});

test('迁入旧账的相同价量与费用在不同日期保留独立事件身份，不伪造时点', () => {
  const at = tradeDate => ({ tradeDate,t:null,timeQuality:'date-only',side:'买入',code:'600000',
    shares:100,price:10,amount:1000,fee:5,pnl:null });
  const trades = [at('2026-11-17'),at('2026-11-16')];
  const view = rows => projectPaperAccount({ trades:rows, positions:{}, cash:97990 },
    { accountId:'pool',initialCash:100000 }).events;
  const [a,b] = view(trades);
  assert.notEqual(a.eventId,b.eventId);
  assert.equal(a.t,null);
  assert.equal(b.t,null);
  assert.deepEqual(view(trades.slice().reverse()),[b,a]);
  assert.equal(view([{ ...trades[0], eventId:'receipt-1' }])[0].eventId,'receipt-1');
});
