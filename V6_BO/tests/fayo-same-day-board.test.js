'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildMarketSectorStockLinkage}=require('../src/core/market-sector-stock-linkage');
const {dailySeries}=require('../src/core/research-interaction-workbench');
const {buildObservationResearch}=require('../src/core/stock-observation-research');
test('current membership cannot backfill yesterday’s sector return and flow',()=>{
 const date='2026-12-25',quoteAt=Date.parse(date+'T15:00:00+08:00'),symbol='600001';
 for(const mode of ['same','later','earlier','rejected','future','otherDay']){
  const eligible=mode==='same',known=quoteAt+60000+(mode==='later'?86400000:0);
  const membersObservedAt=known+(mode==='earlier'?-86400000:mode==='future'?1:0);
  const b={code:'BK1034',category:'industry',name:'测试行业',members:[symbol],membershipComplete:true,membersObservedAt,quoteAt,quoteDate:date,changePct:2,mainNetInflow:1};
  const current={source:'test',boards:[b],tradeDate:mode==='otherDay'?'2026-12-24':date,dailyHistoryAdmission:{eligible:mode!=='rejected'}};
  const sectorContext={current};
  const data={symbol,asOf:known,provider:'tencent',priceBasis:'unadjusted',tradeDate:date,tradeDates:[date],bars:[{date,knownAt:quoteAt,close:10}],context:{sectorContext}};
  const event={kind:'analysis',recordedAt:known,hash:'1'.repeat(64),sequence:1,data};
  const link=buildMarketSectorStockLinkage([event],{selectedEvent:event,asOf:known});
  assert.equal(link.boards.length,eligible?1:0,mode);
  const series=dailySeries([event],event,[date],known,b.code);
  assert.equal(series.rows[0].sector?.value??null,eligible?2:null,mode);
  const r=buildObservationResearch({stock:{symbol,provider:data.provider,priceBasis:data.priceBasis,bars:data.bars},
   asOf:known,evidenceBundle:{sectorContext},marketContext:{tradeDate:date}},{readCalendar:()=>({status:'unavailable'})});
  assert.equal(r.linkage.memberBoards[0].membershipScope,'current-observation-only');
  assert.equal(r.linkage.memberBoards[0].changePct,eligible?2:null,mode);
  assert.equal(r.linkage.memberBoards[0].mainNetInflow,eligible?1:null,mode);
  assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
 }
});
