'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {projectAuctionIntradayWindows}=require('../src/core/market-mechanism-risk');
const {projectIntradayResponseChain}=require('../src/core/observed-market-timing');

const date='2026-12-07';
const start=Date.parse(date+'T00:00:00+08:00');
function row(minute,phase,price,delay=0){
  return {date,symbol:'600001',minute,phase,price,volume:10,prevClose:10,knownAt:start+minute*60000+delay};
}
test('16/17 preserve the original minute window, excluding later receipts',()=>{
  const rows=[row(565,'auction',11),row(570,'open',11)];
  for(const delay of [0,59999]){
    const result=projectAuctionIntradayWindows([...rows,row(571,'minute',10,delay)]);
    assert.equal(result.symbols[0].maxFadeFromOpenPct,-9.090909);
  }
  for(const delay of [60000,86400000]){
    const late=projectAuctionIntradayWindows([...rows,row(571,'minute',10,delay)]);
    assert.equal(late.status,'unknown');
    assert.deepEqual(late.symbols,[]);
  }
});
test('16/17 missing opening observation cannot be replaced by a later minute',()=>{
  const result=projectAuctionIntradayWindows([row(565,'auction',11),row(584,'minute',10),row(585,'minute',9)]);
  assert.equal(result.symbols[0].auctionGapPct,10);
  assert.equal(result.symbols[0].openPrice,null);
  assert.equal(result.symbols[0].maxFadeFromOpenPct,null);
});
test('15/18 invalid clocks do not contribute state changes or reversals',()=>{
  const stateSequence=['a','b','a'];
  const result=projectIntradayResponseChain([
    {eventId:'valid',eventAt:start,stateSequence},
    {eventId:'future',eventAt:start+10,stateSequence},
    {eventId:'reversed',eventAt:start+1,detectedAt:start,stateSequence}
  ],{asOf:start+5});
  assert.deepEqual(result.events.map(x=>x.stateReversals),[1,null,null]);
  assert.deepEqual(result.stateChanges,{eventsWithState:1,totalChanges:2,totalReversals:1});
});
