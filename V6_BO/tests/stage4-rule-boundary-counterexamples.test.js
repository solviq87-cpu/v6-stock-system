'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {priceCage}=require('../src/core/research-price-cage');
const {sessionPhase,orderActionBoundary}=require('../src/core/research-order-session-rules');
test('B03 SSE 6.1/6.8 and general 3.3.17 retain minimum tick displacement and absolute floor',()=>{
 const input={market:'star',asOf:'2026-12-03',phase:'continuous'};
 assert.equal(priceCage({...input,side:'buy',reference:{bestAsk:5}}).maxBidCents,6);
 assert.equal(priceCage({...input,side:'sell',reference:{bestBid:5}}).minAskCents,4);
 assert.equal(priceCage({...input,market:'sh-main',side:'sell',reference:{bestBid:5}}).minAskCents,1);
 assert.equal(priceCage({...input,side:'sell',reference:{bestBid:1}}).minAskCents,1);
});
test('B04 official exchange acceptance is distinct from a broker queuing an intent during 09:25–09:30',()=>{
 for(const hhmm of ['09:25','09:27','09:29'])assert.equal(orderActionBoundary({hhmm,action:'submit'}).allowed,false,hhmm);
});
test('B04 invalid or coerced civil clocks cannot become a continuous-session observation',()=>{
 for(const hhmm of ['09:60','24:00','25:00','99:99'])assert.equal(sessionPhase(hhmm).status,'unknown',hhmm);
 assert.equal(sessionPhase(['10:00']).status,'unknown','structured data cannot coerce itself to a clock');
});
