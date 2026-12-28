'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fetchHithinkHistory,requestFor,parseHistory,SOURCE}=require('../src/core/hithink-history');
const {createMarketRequestGovernor}=require('../src/core/market-request-governor');
const {fetchCloseFlags}=require('../src/research/close-stock-details');
const NOW=Date.parse('2026-12-24T18:00:00+08:00'),DAY=86400000, FAKE='fixture-not-real-credential';
function packet(at=NOW,n=30){
 const last=Date.parse('2026-12-24T00:00:00+08:00'), rows=[];
 for(let dt=last;rows.length<n;dt-=DAY){const week=new Date(dt+28800000).getUTCDay();if(week===0||week===6)continue;
 rows.unshift({date_ms:dt,open_price:10,high_price:11,low_price:9,close_price:10.5,volume:12345,turnover:129622.5});}
 return {code:0,data:{interval:'1d',adjust:'none',item:[{thscode:'600519.SH',timestamp:last,item:rows}]}};
}
const raw=p=>Buffer.from(JSON.stringify(p));
const req=at=>requestFor('600519',30,at);
const valid=()=>parseHistory(raw(packet()),req(NOW),NOW);
function mockGovernor(){return {calls:[],run:async(url,cb)=>cb({fetchStart(){},fetchStatus(){}}),checkResponse(url,status,headers){this.calls.push({url,status,headers});}};}
test('original batch identity, share volume, amount, immutable receipt and no trading authority',()=>{
 const r=valid();assert.equal(r.stock.symbol,'600519');assert.equal(r.stock.provider,SOURCE);
 assert.equal(r.stock.bars.length,30);assert.equal(r.stock.bars.at(-1).volume,12345);
 assert.equal(r.stock.bars.at(-1).amount,129622.5);assert.equal(r.stock.bars.at(-1).knownAt,NOW);
 assert.equal(r.sourceTimestamp,null);assert.equal(r.provenance.supplierFinalityConfirmed,false);
 assert.equal(r.rawHash,r.rawEvidence.sha256);assert.equal(r.canTrade,false);assert.equal(r.verifiedLive,false);
 assert.equal(r.canNotify,false);assert.equal(r.researchOnly,true);
});
test('rejects wrong group, wrong adjustment, duplicate group, missing amount, future and adverse input',()=>{
 for(const change of [p=>p.data.item[0].thscode='000001.SZ',p=>p.data.adjust='forward',p=>p.data.item.push(p.data.item[0]),
  p=>p.data.item[0].item[0].turnover=null,p=>p.data.item[0].item[0].volume=2.5,p=>p.data.item[0].item[0].high_price=1,
  p=>p.data.item[0].item[0].withdrawn=true,p=>p.data.item[0].timestamp=NOW+1,p=>p.data.item[0].item.push(p.data.item[0].item.at(-1)),
  p=>p.data.item[0].item.at(-1).date_ms=NOW+DAY,p=>p.code=4001]){
  const p=packet();change(p);assert.throws(()=>parseHistory(raw(p),req(NOW),NOW));
 }
});
test('official current-day unclosed observation cannot become a close bar',()=>{
 const at=Date.parse('2026-12-24T13:00:00+08:00'),r=parseHistory(raw(packet(at)),req(at),at);
 assert.equal(r.stock.bars.at(-1).date,'2026-12-23');assert.equal(r.unclosedObservations[0].date,'2026-12-24');
});
test('valid empty response and malformed code fail closed',()=>{
 const p=packet();p.data.item[0].item=[];p.data.item[0].timestamp=null;
 assert.throws(()=>parseHistory(raw(p),req(NOW),NOW),/NO_BARS/);
 assert.throws(()=>requestFor('https://evil.test',30,NOW));
});
test('no key: no I/O',async()=>{
 let called=false;assert.equal(await fetchHithinkHistory({symbol:'600519'},{key:'',fetchImpl:async()=>{called=true;throw Error();}}),null);assert.equal(called,false);
});
test('calls fixed HTTPS endpoint, never puts key in URL or result; no redirects',async()=>{
 let target,opts;const g=mockGovernor(),r=await fetchHithinkHistory({symbol:'600519'},{key:FAKE,clock:()=>NOW,governor:g,fetchImpl:async(u,o)=>{target=u;opts=o;return new Response(raw(packet()),{status:200});}});
 assert.equal(new URL(target).hostname,'fuyao.aicubes.cn');assert.equal(opts.redirect,'manual');assert.equal(opts.headers['X-api-key'],FAKE);
 assert.equal(JSON.stringify(r).includes(FAKE),false);assert.equal(target.includes(FAKE),false);assert.equal(r.status,'observed-unverified');
 let second=0;const bad=await fetchHithinkHistory({symbol:'600519'},{key:FAKE,clock:()=>NOW,governor:g,fetchImpl:async()=>{second++;return new Response('',{status:302,headers:{Location:'https://evil.test'}});}});
 assert.equal(second,1);assert.equal(bad.status,'unknown');assert.equal(bad.stock,null);
});
test('503 and 200 business error fail closed; 429 daily limit reaches shared governor',async()=>{
 const g=mockGovernor();
 for(const response of [()=>new Response('',{status:503}),()=>new Response(JSON.stringify({code:2004}),{status:200})]){
  const r=await fetchHithinkHistory({symbol:'600519'},{key:FAKE,clock:()=>NOW,governor:g,fetchImpl:async()=>response()});assert.equal(r.status,'unknown');assert.equal(r.stock,null);
 }
 await fetchHithinkHistory({symbol:'600519'},{key:FAKE,clock:()=>NOW,governor:g,fetchImpl:async()=>new Response(JSON.stringify({code:4001,message:'daily_limited'}),{status:429})});
 assert.equal(g.calls.at(-1).status,429);assert.ok(Number(g.calls.at(-1).headers['retry-after'])>=86400);
});
test('HiThink and original THS endpoints share the existing supplier family and restrictions',()=>{
 const gov=createMarketRequestGovernor({now:()=>NOW,minIntervalMs:0});
 assert.equal(gov.state('https://fuyao.aicubes.cn/api/a-share/prices/historical-batch').provider,'ths');
 assert.throws(()=>gov.checkResponse('https://fuyao.aicubes.cn/api/a-share/prices/historical-batch',429,{'retry-after':'86400'}));
 assert.ok(gov.state('https://data.10jqka.com.cn/').cooldownLeftMs>=86400000);
});
test('original close-flags entry explicitly opts in, retains original priority, and refuses adverse originals',async()=>{
 const opts={clock:()=>NOW,hithinkEnabled:true,history:async()=>({status:'unavailable',stock:null}),hithinkHistory:async()=>valid()};
 const r=await fetchCloseFlags('600519','2026-12-24',opts);assert.equal(r.barSource,SOURCE);assert.equal(r.barKnownAt,NOW);
 assert.equal(typeof r.aboveMa5,'boolean');assert.equal(typeof r.breakHigh,'boolean');
 let calls=0;
 for(const history of [async()=>({...valid(),stock:{...valid().stock,provider:'eastmoney'}}),async()=>({status:'unavailable',stock:null,errors:[{code:'adverse-history'}]})]){
  await fetchCloseFlags('600519','2026-12-24',{...opts,history,hithinkHistory:async()=>{calls++;return valid();}});
 }
 assert.equal(calls,0);
 assert.equal(await fetchCloseFlags('600519','2026-12-24',{...opts,hithinkEnabled:false,hithinkHistory:async()=>{calls++;return valid();}}),null);
 assert.equal(calls,0);
});

test('wire ownership, units and knowledge time survive all four levels of the daily history reply',async()=>{
 const good=packet(),group=good.data.item[0],mid=group.item[14];
 Object.assign(mid,{ticker:'600519',symbol:'SH600519',exchange:'SSE',priceBasis:'unadjusted',knownAt:NOW,
  feed:{provider:SOURCE,volumeUnit:'shares',amountUnit:'CNY'},units:{volume:'shares',amount:'CNY'}});
 assert.equal(parseHistory(raw(good),req(NOW),NOW).stock.bars.length,30);
 const bad=[{symbol:'000001'},{exchange:'SZSE'},{priceBasis:'qfq'},{source:'sina'},{knownAt:NOW+1},
  {amountUnit:'thousands'},{volumeUnit:'lots'},{firstKnownAt:new Date(NOW+1).toISOString()},
  {adjustment:'qfq'},{feed:{provider:'other'}},{provenance:{withdrawn:true}},
  {units:{volumeMultiplier:100}},{quality:{amountUnit:'thousands'}},{currency:'USD'}];
 for(const patch of bad)for(const layer of ['envelope','data','group','row']){
  const p=packet(),g=p.data.item[0];
  Object.assign({envelope:p,data:p.data,group:g,row:g.item[14]}[layer],patch);
  assert.throws(()=>parseHistory(raw(p),req(NOW),NOW),e=>/^HITHINK_/.test(e.code),layer+' '+JSON.stringify(patch));
 }
 for(const patch of [{ticker:'000001'},{tradeDate:'2026-12-28'},{date:'2026-11-30'},{adjust:'forward'}]){
  const p=packet();Object.assign(p.data.item[0].item[14],patch);
  assert.throws(()=>parseHistory(raw(p),req(NOW),NOW),e=>/^HITHINK_/.test(e.code));
 }
 const read=receipt=>fetchCloseFlags('600519','2026-12-24',{clock:()=>NOW,hithinkEnabled:true,
  history:async()=>({status:'unavailable',stock:null}),hithinkHistory:async()=>receipt});
 assert.equal((await read(valid())).barSource,SOURCE);
 for(const patch of bad){
  const receipt=valid();Object.assign(receipt.stock.bars.at(-3),patch);
  assert.equal(await read(receipt),null,JSON.stringify(patch));
 }
});
