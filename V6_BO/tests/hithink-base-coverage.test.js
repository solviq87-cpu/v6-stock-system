'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHithinkCandidate,missingCodes}=require('../src/core/hithink-candidate');
const {createMarketSourceCadence}=require('../src/core/market-source-cadence');
const {baseQuoteEligibility}=require('../src/core/quote-observation-view');
const now=Date.parse('2026-12-28T13:30:00+08:00');
const codes=['600519','000001'];
function quote(code,age,extra={}){
 return {code,price:5,quoteSource:'tencent',quoteAt:now-age,receivedAt:now-age+40,...extra};
}
test('only missing base coverage can justify a separate observation request',()=>{
 const good=quote(codes[0],15001);
 const limit=quote(codes[1],600000);
 assert.ok(baseQuoteEligibility(good,now).eligible);
 assert.ok(baseQuoteEligibility(limit,now).eligible);
 assert.deepEqual(missingCodes(codes,[good,limit],now),[]);
 assert.deepEqual(missingCodes(codes,[good,quote(codes[1],600001)],now),[codes[1]]);
 const explicit=quote(codes[1],230000,{quoteFreshness:'stale',quoteMissingReason:'stale',baseAnalysisAllowed:true,canTrade:false,canNotify:false});
 assert.deepEqual(missingCodes(codes,[good,explicit],now),[]);
 for(const bad of [{withdrawnAt:now},{receivedAt:now+1},{tradeDate:'2026-12-25'},{stale:true},{delayed:true},{quoteSource:'simulation'}]){
  assert.deepEqual(missingCodes(codes,[good,{...limit,...bad}],now),[codes[1]],JSON.stringify(bad));
 }
});
function runtime(duringQueue){
 let rows=[],reserved=0,sent=0;
 const dispatch=[];
 const primary=()=>true;
 const clock=()=>now;
 const runtime=createHithinkCandidate({clock,primary,stocks:()=>rows,
  session:()=>({openDay:true,trading:true,day:'20261228',minute:810}),
  env:{FAYO_HITHINK_CODES:codes.join(','),FAYO_HITHINK_BUDGET_FILE:'/isolated/unused'},
  keyFor:()=> 'offline',stop:()=>true,reserve:(_file,_t,_scope,list)=>{reserved++;dispatch.push([...list]);return true;},
  governor:{run:(_url,work)=>{if(duringQueue)rows=duringQueue;return work();},checkResponse(){}},
  cadence:createMarketSourceCadence(clock),transport:async()=>{sent++;return Response.json({code:0,data:{timestamp:now,item:[
   {thscode:'000001.SZ',ticker:codes[1],last_price:10,volume:95}
  ]}});}
 });
 return {async read(initial){rows=initial;await runtime.tick();return {reserved,sent,dispatch,receipt:runtime.snapshot()};}};
}
test('a valid 10-minute market round never spends the observation allowance, including while queued',async()=>{
 const base=codes.map(code=>quote(code,205000));
 for(const [r,initial] of [[runtime(),base],[runtime(base),[]]]){
  const {sent,reserved}=await r.read(initial);
  assert.equal(sent,0);assert.equal(reserved,0);
 }
});
test('only an uncovered code goes to the observer and a batch timestamp cannot replace an item clock',async()=>{
 const result=await runtime().read([quote(codes[0],15001),quote(codes[1],600001)]);
 assert.deepEqual(result.dispatch,[[codes[1]]]);
 assert.equal(result.sent,1);
 const obs=result.receipt.observations.prices;
 assert.equal(obs.status,'observation-only');
 assert.equal(obs.rows[0].sourceAt,null);
 assert.equal(obs.rows[0].eligible15s,false);
 assert.equal(result.receipt.verifiedLive,false);
});
