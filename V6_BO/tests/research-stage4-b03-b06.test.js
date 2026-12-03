'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {priceCage,checkDeclaredPrice,listingStageStatus}=require('../src/core/research-price-cage');
const scope={market:'sh-main',asOf:'2026-12-03',phase:'continuous'};
test('B03 date-scoped main-board max/min and STAR percent-only boundaries match official clauses',()=>{
 const c=priceCage({...scope,side:'buy',reference:{bestAsk:1000,bestBid:999}});
 assert.equal(c.status,'ok');assert.equal(c.maxBidCents,1020);assert.equal(c.detail.pctBoundCents,1020);
 assert.equal(c.regime,'SSE-2026-3.3.14');assert.equal(c.canTrade,false);
 assert.equal(priceCage({...scope,side:'buy',reference:{bestAsk:5}}).maxBidCents,15);
 const star=priceCage({...scope,market:'star',side:'buy',reference:{bestAsk:5}});
 assert.equal(star.maxBidCents,6,'6.1仍适用3.3.17最小一tick位移');assert.equal(star.detail.tickBoundCents,null);
 const sell=priceCage({...scope,side:'sell',reference:{bestBid:1000}});assert.equal(sell.minAskCents,980);
 assert.equal(checkDeclaredPrice({side:'buy',priceCents:1020,cage:c}).withinCage,true);
 assert.equal(checkDeclaredPrice({side:'buy',priceCents:1021,cage:c}).withinCage,false);
 assert.equal(checkDeclaredPrice({side:'sell',priceCents:980,cage:sell}).withinCage,true);
 assert.equal(checkDeclaredPrice({side:'sell',priceCents:979,cage:sell}).withinCage,false);
});
test('B03 rejects missing rule identity, incompatible phase, arbitrary overrides and side mismatch; reference fallback is explicit',()=>{
 assert.equal(priceCage({side:'buy',reference:{bestAsk:1000}}).status,'unknown');
 for(const patch of [{market:'bse'},{asOf:'2026-07-03'},{phase:'halted'},{phase:'auction'},{securityType:'ETF'},{rule:{pct:.02}}])assert.equal(priceCage({...scope,...patch,side:'buy',reference:{bestAsk:1000}}).status,'unknown');
 for(const reference of [{},{bestAsk:-1},{bestAsk:1.5}])assert.equal(priceCage({...scope,side:'buy',reference}).status,'unknown');
 const c=priceCage({...scope,side:'buy',reference:{bestAsk:0,bestBid:null,lastTrade:999,previousClose:800}});
 assert.equal(c.status,'ok');assert.equal(c.referenceField,'lastTrade');assert.equal(c.referenceCents,999);
 for(const side of ['sell','x',null])assert.equal(checkDeclaredPrice({side,priceCents:1000,cage:c}).status,'unknown');
});
function calendar(){
 const from='2026-09-30',to='2026-10-20',open=new Set(['2026-09-30','2026-10-08','2026-10-09','2026-10-12','2026-10-13','2026-10-14','2026-10-15','2026-10-16','2026-10-19','2026-10-20']);
 return {schemaVersion:1,exchange:'SSE',source:'explicit-test-calendar-not-market-certification',firstObservedAt:'2026-01-01T00:00:00Z',from,to,
  sessions:Array.from({length:21},(_,i)=>{const date=new Date(Date.parse(from)+i*86400000).toISOString().slice(0,10);return {date,open:open.has(date)};})};
}
test('B06 needs a complete dated calendar; long holiday is not a natural-day approximation',()=>{
 const context={listDate:'2026-09-30',market:'sh-main',asOf:'2026-10-08',calendarData:calendar()};
 const r=listingStageStatus(context);assert.equal(r.status,'ok');assert.equal(r.tradingSessionsSinceListing,2);assert.equal(r.noPriceLimit,true);
 assert.equal(listingStageStatus({...context,asOf:'2026-10-13'}).tradingSessionsSinceListing,5);
 assert.equal(listingStageStatus({...context,asOf:'2026-10-14'}).noPriceLimit,false);
 assert.equal(listingStageStatus({listDate:'2025-01-02',asOf:'2026-12-03'}).status,'unknown');
 assert.equal(listingStageStatus({...context,calendarData:undefined}).reason,'trading-calendar-required');
 const missing=calendar();missing.sessions.splice(2,1);assert.equal(listingStageStatus({...context,calendarData:missing}).status,'unknown');
 assert.equal(listingStageStatus({...context,calendarData:{...calendar(),exchange:'SZSE'}}).status,'unknown');
 assert.equal(listingStageStatus({...context,riskWarning:true}).stage,'risk-warning');
 assert.equal(listingStageStatus({...context,delistingArrangement:true}).stage,'delisting-arrangement');
 assert.equal(listingStageStatus({...context,riskWarning:true}).noPriceLimit,null);
 assert.equal(listingStageStatus({...context,listingKind:'relisting'}).status,'unknown');
 assert.equal(listingStageStatus({...context,asOf:'2026-09-29'}).reason,'invalid-dates');
});
test('B06 calendar observation clock requires a real unambiguous source instant',()=>{
 const c=calendar(),context={listDate:'2026-09-30',market:'sh-main',asOf:'2026-10-08'};
 for(const firstObservedAt of ['2026-02-30T00:00:00Z',0,'01/02/2026','2026-01-01T24:00:00Z','2026-01-01T00:00:00']){
  assert.equal(listingStageStatus({...context,calendarData:{...c,firstObservedAt}}).status,'unknown',String(firstObservedAt));
 }
 assert.equal(listingStageStatus({...context,calendarData:{...c,firstObservedAt:Date.parse('2026-01-01T00:00:00Z')}}).status,'ok');
});
