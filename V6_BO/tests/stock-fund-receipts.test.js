'use strict';
// #168 EV15 and C29, with original three- and five-session rules. No prices,
// feeds or claims of supplier certification beyond deterministic local input.
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/core/research-workspace-decision');
const {compileObservation}=require('../src/strategy/research36-observation');
const {buildObservationResearch}=require('../src/core/stock-observation-research');
const {publicContextView}=require('../src/core/linked-market-intelligence');
const {fixture,at,dates}=require('./helpers/research-workspace-fixtures');
const cutoff=at(70),day=dates[70],symbol='600000';
function input(){
 const f=fixture();
 const stock={source:'eastmoney',symbol,unit:'CNY',fundsMethod:'vendor-order-size-estimate',rawHash:'b'.repeat(64),
  retrievedAt:cutoff,records:dates.slice(66,71).map(tradeDate=>({tradeDate,mainNetInflow:100,dailyResearchEligible:true}))};
 f.marketContext={source:'eastmoney',tradeDate:day,retrievedAt:cutoff,funds:{stock}};
 return f;
}
const fund=f=>D.buildWorkspaceDecision(f).conditions.find(c=>c.id==='bazi:fund');
const features=f=>compileObservation(f,{tradingDates:dates}).input.stock.features;
const linkage=f=>buildObservationResearch(f,{readCalendar:()=>({status:'unavailable'})}).linkage.stockMainNetInflow;
function snapshot(f){return [fund(f).status,features(f).netFlow5?.value??null,linkage(f)];}
const unavailable=['unknown',null,null],valid=['pass',500,100];
const patches=[{firstKnownAt:cutoff+1},{capturedAt:cutoff+1},{revisedAt:cutoff+1},{sourceConflict:true},
 {feed:{quality:{status:'invalid'}}},{sourceReceipt:{withdrawn:true}},{quality:{fundsRevoked:true}},
 {quality:{symbol:'000001'}},{feed:{source:'other'}},{feed:{knownAt:cutoff+1}},{fundsSource:'sina'},
 {fundsUnit:'shares'},{complete:false},{status:'partial'},{final:false},{closed:false},
 {firstKnownAt:cutoff,knownAt:cutoff-1},{firstKnownAt:day+'T16:30:00'},
 {firstKnownAt:cutoff,sourceReceipt:{firstKnownAt:cutoff-1}},{feed:{quality:{receivedAt:cutoff+1}}}];
test('each declared layer bounds the issuer estimate before the rule, five-session metric and same-day explanation',()=>{
 const f=input(),unchanged=structuredClone(f);
 assert.deepEqual(snapshot(f),valid);assert.deepEqual(f,unchanged);
 // A broad-market fund series is a sibling of the individual stock.
 f.marketContext.funds.market={source:'eastmoney',withdrawn:true,records:[]};
 assert.deepEqual(snapshot(f),valid);
 f.marketContext.funds.market='CHINEXT';assert.deepEqual(snapshot(f),unavailable);
 for(const place of ['market','funds','batch','day']){
  for(const patch of patches){
   const f=input(),market=f.marketContext,funds=market.funds,batch=funds.stock;
   Object.assign({market,funds,batch,day:batch.records.at(-1)}[place],patch);
   assert.deepEqual(snapshot(f),unavailable,JSON.stringify({place,patch}));
  }
 }
});
test('the most recent three and five sessions are not silently replaced, while independent dates and prices remain usable',()=>{
 for(let i=0;i<5;i++){
  const f=input(),records=f.marketContext.funds.stock.records;
  records[i].firstKnownAt=at(66+i,'14:59');
  assert.deepEqual(snapshot(f),[i<2?'pass':'unknown',null,i===4?null:100]);
  assert.ok(features(f).bandWidthRatio);
 }
 for(const patch of [{sourceReceipt:{mainInflow:1}},{code:'000001'},{fundsTradeDate:dates[69]},{mainNetInflow:NaN}]){
  const f=input();Object.assign(f.marketContext.funds.stock.records.at(-1),patch);assert.deepEqual(snapshot(f),unavailable);
 }
 for(const rows of [null,{},[null],[],[...input().marketContext.funds.stock.records,input().marketContext.funds.stock.records.at(-1)]]){
  const f=input();f.marketContext.funds.stock.records=rows;assert.deepEqual(snapshot(f),unavailable);
 }
});
test('matching zoned declarations, the exact close boundary, actual zero and negative corrections retain their meaning',()=>{
 const f=input(),flow=f.marketContext.funds.stock;
 Object.assign(flow.records.at(-1),{firstKnownAt:at(70,'15:10'),sourceReceipt:{firstKnownAt:day+'T07:10:00Z'}});
 assert.deepEqual(snapshot(f),valid);
 flow.records.at(-1).mainNetInflow=0;
 assert.deepEqual(snapshot(f),['pass',400,0]);assert.equal(features(f).positiveFlowDays.value,0);
 flow.records.at(-1).mainNetInflow=-250;
 assert.equal(features(f).netFlow5.value,150);assert.equal(linkage(f),-250);
 f.marketContext.retrievedAt=cutoff-1;assert.deepEqual(snapshot(f),unavailable);
});
test('unprojected raw receipts cannot lose the original adverse declaration before a later archived read',()=>{
 for(const patch of [{sourceReceipt:{withdrawn:true}},{sourceReceipt:{firstKnownAt:cutoff+1}},
  {quality:{revisedAt:cutoff+1}},{feed:{capturedAt:cutoff+1}},{sourceReceipt:{symbol:'000001'}},
  {feed:{quality:{final:false}}},{status:'partial'}]){
  const f=input(),{funds,...context}=f.marketContext;
  Object.assign(funds.stock.records.at(-1),patch);
  f.marketContext=publicContextView({...context,stockFlow:funds.stock},cutoff);
  assert.deepEqual(snapshot(f),unavailable,JSON.stringify(patch));
 }
});
test('the original public and closing adapters keep nested source identity and partial status through normalization',async()=>{
 const {fetchPublicContext}=require('../src/core/public-market-context');
 const {fetchCloseFlow}=require('../src/research/close-stock-details');
 for(const [receipt,good] of [[{symbol,mainInflow:0,firstKnownAt:new Date(cutoff).toISOString()},true],
  [{symbol:'000001'},false],[{mainInflow:1},false],[{status:'partial'},false],[{dailyResearchEligible:false},false],
  [{fundsTradeDate:dates[69]},false],[{quality:{market:'CHINEXT'}},false],[{quality:{capturedAt:cutoff+1}},false]]){
  const raw=Buffer.from(JSON.stringify({rc:0,data:{market:1,code:symbol,sourceReceipt:receipt,
   klines:[day+',0,-20,-80,40,60,0,-.2,-.8,.4,.6,10,.5,0,0']}}));
  const request=async target=>{
   if(new URL(target).searchParams.get('secid')!=='1.'+symbol)throw Error('local sample has only a stock estimate');
   return {raw};
  };
  const ctx=await fetchPublicContext({symbol,date:day,historyDays:1},{now:()=>cutoff,requestJson:request});
  const flow=publicContextView(ctx,cutoff).funds.stock;
  assert.equal(flow?.records[0].dailyResearchEligible??false,good,JSON.stringify(receipt));
  const close=await fetchCloseFlow(symbol,day,{request,clock:()=>cutoff,expectedClose:10});
  assert.equal(close?.mainInflow??null,good?0:null,JSON.stringify(receipt));
 }
});
test('a pre-close market receipt may show an estimate but may not prove a completed day',()=>{
 const f=input(),{funds,...context}=f.marketContext;
 context.firstKnownAt=at(70,'15:09');
 const view=publicContextView({...context,stockFlow:funds.stock},cutoff);
 assert.equal(view.funds.stock.records.at(-1).mainNetInflow,100);
 assert.equal(view.funds.stock.records.at(-1).dailyResearchEligible,false);
 assert.deepEqual(snapshot({...f,marketContext:view}),unavailable);
});
