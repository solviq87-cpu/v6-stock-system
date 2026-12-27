'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fetchPublicContext}=require('../src/core/public-market-context');
const {publicContextView}=require('../src/core/linked-market-intelligence');
const {fetchCloseFlow}=require('../src/research/close-stock-details');
const day='2026-11-11',code='600000',now=Date.parse(day+'T16:20:00+08:00');
const row=day+',0,-20,-80,40,60,0,-.2,-.8,.4,.6,10,.5,0,0';
const raw=packet=>({raw:Buffer.from(JSON.stringify(packet))});
function replies(extra,level='data'){
 const body={rc:0,data:{code,market:1,klines:[row]}};
 Object.assign(level==='data'?body.data:body,extra);
 return async target=>{
  if(new URL(target).searchParams.get('secid')!=='1.'+code)throw Error('isolated input');
  return raw(body);
 };
}
async function read(requestJson){
 const ctx=await fetchPublicContext({symbol:code,date:day,historyDays:1},{now:()=>now,requestJson});
 return publicContextView(ctx,now).funds.stock;
}
const close=request=>fetchCloseFlow(code,day,{request,clock:()=>now,expectedClose:10});
const bad=[{symbol:'000001'},{exchange:'SZSE'},{currency:'USD'},{amountUnit:'CNY10000'},
 {fundsUnit:'thousand'},{tradeDate:'2026-11-10'},{fundsTradeDate:'2026-11-10'},
 {sourceTimestamp:now+1},{fundsConflict:true},{fundsSourceConflict:true},{fundsSource:'other-feed'},
 {fundsRetrievedAt:now+1},{sourceTimestamp:now-5,receivedAt:now-6},{fundsMethod:'unverified-foreign-method'}];
test('FN086 match provider, instrument, day, unit and receipt before turning amounts into CNY',async()=>{
 for(const layer of ['packet','data']){
  for(const patch of bad){
   const request=replies(patch,layer);
   assert.equal(await read(request),null,layer+JSON.stringify(patch));
   assert.equal(await close(request),null,layer+JSON.stringify(patch));
  }
  const ok=replies({unit:'CNY',currency:'CNY',exchange:'SH',sourceTimestamp:now-1,tradeDate:day},layer);
  const stock=await read(ok);
  assert.equal(stock.records[0].dailyResearchEligible,true);
  assert.equal(stock.records[0].mainNetInflow,0);
  assert.equal((await close(ok)).mainInflow,0);
 }
});
test('a partial or pre-close original cannot become closed-day evidence after projection',async()=>{
 for(const patch of [{partial:true},{dailyResearchEligible:false},{sourceTimestamp:Date.parse(day+'T14:59:59+08:00')}]){
  const request=replies(patch);
  assert.notEqual((await read(request))?.records[0]?.dailyResearchEligible,true);
  assert.equal(await close(request),null);
 }
 const inconsistent=async()=>raw({rc:0,sourceTimestamp:now-1000,data:{code,market:1,sourceTimestamp:now-1,klines:[row]}});
 assert.equal(await read(inconsistent),null);assert.equal(await close(inconsistent),null);
});
test('fallback retains its own vendor and scale, including negative observations',async()=>{
 function request(extra){return async target=>target.includes('eastmoney')?
  replies({fundsSource:'sina'})(target):raw([{opendate:day,daima:'sh600000',trade:10,r0_net:-14,...extra}]);}
 for(const patch of bad)assert.equal(await close(request(patch)),null,JSON.stringify(patch));
 const valid=await close(request({fundsSource:'sina',amountUnit:'CNY',tradeDate:day}));
 assert.match(valid.flowSource,/新浪/);
 assert.equal(valid.mainInflow,-14);
});
test('cash and clocks cannot contradict the same wire record across packet layers',async()=>{
 function request(envelope,data){return async()=>raw({rc:0,...envelope,data:{code,market:1,klines:[row],...data}});}
 for(const [top,inner] of [[{receivedAt:now-2000},{sourceTimestamp:now-1}],
   [{knownAt:now-300},{observedAt:now-20}],[{sourceTimestamp:now-9},{knownAt:now-800}],
   [{mainNetInflow:0},{mainInflow:10}],[{mainInflowYuan:-10},{}]]){
  assert.equal(await read(request(top,inner)),null);
  assert.equal(await close(request(top,inner)),null);
 }
 const early=request({firstObservedAt:Date.parse(day+'T13:50:00+08:00')},{});
 assert.equal((await read(early)).records[0].dailyResearchEligible,false);
 assert.equal(await close(early),null);
});
test('aggregate omissions remain valid without accepting a mismatched index or sector',async()=>{
 for(const conflict of [true,false]){
  const requestJson=async url=>{
   const secid=new URL(url).searchParams.get('secid');
   if(secid==='90.BK1034')return raw({rc:0,data:{code:'BK1034',market:90,sectorCode:conflict?'BK1234':'BK1034',klines:[row]}});
   if(secid==='1.000001')return raw({rc:0,...(conflict?{code:'399001'}:{}),data:{klines:[row]}});
   throw Error('offline');
  };
  const ctx=await fetchPublicContext({sectorCode:'BK1034',date:day,historyDays:1},{now:()=>now,requestJson});
  const view=publicContextView(ctx,now);
  assert.equal(!!view.funds.sector,!conflict);
  assert.equal(!!view.funds.market,!conflict);
 }
});
