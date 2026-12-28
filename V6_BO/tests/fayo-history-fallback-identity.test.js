'use strict';
// Controlled responses only. Exercise the original research, close and archive paths.
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {fetchPublicStockHistory}=require('../src/core/public-stock-history');
const {fetchResearchHistory,fetchSinaHistory,archivedSinaRows}=require('../src/research/public-history-fallback');
const {fetchCloseFlags}=require('../src/research/close-stock-details');
const day='2026-12-25',at=Date.parse(day+'T18:00:00+08:00'),clock=()=>at;
const rows=[];
for(let t=at;rows.length<30;t-=86400000){
 const d=new Date(t);
 if(![0,6].includes(d.getUTCDay()))rows.unshift({day:d.toISOString().slice(0,10),open:10,high:12,low:9,close:11,volume:32100});
}
const raw=Buffer.from(JSON.stringify({result:{status:{code:0},data:rows}}));
const request=async()=>({raw,status:200});
const reference=symbol=>({requestUrl:'https://quotes.sina.cn/cn/api/openapi.php/CN_MarketDataService.getKLineData?symbol='+
 (symbol.startsWith('6')?'sh':'sz')+symbol+'&scale=240&ma=no&datalen=30',retrievedAt:at,rawHash:createHash('sha256').update(raw).digest('hex')});
const failed=async()=>{throw Error('offline');};
test('MD02: the Sina intake cannot read or store symbols rejected by the primary research identity',async()=>{
 for(const symbol of ['302131','302133','689009','680000','6050010','399106','000001 ','920001']){
  const calls=[];
  const deps={clock,primary:input=>fetchPublicStockHistory(input,{now:clock,requestJson:failed}),
   request:async url=>{calls.push(url);return request();}};
  const input={symbol,historyDays:30};
  const result=await fetchResearchHistory(input,deps);
  const direct=await fetchSinaHistory(input,deps);
  assert.deepEqual(calls,[],symbol);
  assert.equal(direct.stock,null);
  assert.equal(await fetchCloseFlags(symbol,day,{clock,history:async()=>result,hithinkEnabled:false}),null);
  assert.throws(()=>archivedSinaRows(symbol,reference(symbol),raw),/与证券不符/);
 }
});
test('MD02: 302132 stays a Shenzhen observation with no trading or notification authority; ordinary outages can recover',async()=>{
 for(const symbol of ['302132','000001','600001','688049']){
  const calls=[];
  const h=await fetchResearchHistory({symbol,historyDays:30,provider:'auto'},{clock,primary:failed,request:async url=>{calls.push(url);return request();}});
  assert.deepEqual(calls,[reference(symbol).requestUrl]);
  assert.equal(h.stock.symbol,symbol);
  assert.equal(h.stock.bars.length,30);
  assert.equal(archivedSinaRows(symbol,h.provenance,raw).size,30);
  assert.notEqual(h.canTrade,true);assert.notEqual(h.canNotify,true);
  const flags=await fetchCloseFlags(symbol,day,{clock,history:async()=>h,hithinkEnabled:false});
  assert.equal(flags.barSource,'sina');assert.equal(flags.day,day);
 }
});
test('a conflict, withdrawn receipt or invalid clock cannot be replaced by another daily feed',async()=>{
 const symbol='302132';
 for(const refusal of [{clockInvalid:true},{sourceConflict:true},{provenance:{revoked:true}},{stock:{symbol:'600001',bars:[]}},
  {errors:[{code:'source-identity'}]},{errors:[{code:'adverse-history'}]},{errors:[{code:'invalid-clock'}]},{errors:[{code:'conflicting-duplicate'}]}]){
  let calls=0;
  const h=await fetchResearchHistory({symbol,historyDays:30},{clock,primary:async()=>({status:'unknown',stock:null,...refusal}),
   request:async()=>{calls++;return request();}});
  const flags=await fetchCloseFlags(symbol,day,{clock,history:async()=>h,hithinkEnabled:true,hithinkHistory:async()=>{calls++;return null;}});
  assert.equal(calls,0,JSON.stringify(refusal));assert.equal(flags,null);
  assert.notEqual(h.status,'observed-unverified');
 }
});
test('Sina rejects regressing receipt clocks and invalid observation instants on archive reads',async()=>{
 const symbol='302132',input={symbol,historyDays:30};
 for(const t of [null,undefined,NaN,Infinity,at+0.5]){
  const h=await fetchSinaHistory(input,{request,clock:()=>t});
  assert.equal(h.stock,null);assert.throws(()=>archivedSinaRows(symbol,{...reference(symbol),retrievedAt:t},raw));
 }
 const ticks=[at,at-1];
 const regressed=await fetchSinaHistory(input,{request,clock:()=>ticks.shift()});
 assert.equal(regressed.stock,null);assert.equal(regressed.clockInvalid,true);
 const h=await fetchResearchHistory(input,{request,clock,primary:async()=>({status:'unknown',stock:null,retrievedAt:at+1})});
 assert.equal(h.stock,null);assert.equal(h.clockInvalid,true);
});
test('an available but contradictory daily receipt cannot populate the close flags or start a third source',async()=>{
 const symbol='302132';
 const accepted=await fetchSinaHistory({symbol,historyDays:30},{request,clock});
 const observe=async (data,readClock=clock)=>{
  let attempts=0;
  const flags=await fetchCloseFlags(symbol,day,{clock:readClock,history:async()=>data,hithinkEnabled:true,
   hithinkHistory:async()=>{attempts++;return null;}});
  assert.equal(attempts,0);return flags;
 };
 for(const patch of [{clockInvalid:true},{complete:false},{sourceConflict:true},{source:'eastmoney'},
   {stock:{...accepted.stock,provider:'tencent'}},{provenance:{...accepted.provenance,revoked:true}}]){
  assert.equal(await observe({...accepted,...patch}),null);
 }
 for(const patch of [{symbol:'600000'},{withdrawn:true},{knownAt:at+1},{exchange:'SSE'}]){
  const damaged=structuredClone(accepted);
  Object.assign(damaged.stock.bars[15],patch);
  assert.equal(await observe(damaged),null);
 }
 assert.equal(await observe(accepted,()=>NaN),null);
 assert.equal(await observe({status:'unknown',clockInvalid:true,stock:null}),null);
});
test('daily funding never inherits another stock, a withdrawn row or a regressing receipt clock',async()=>{
 const {fetchCloseFlow}=require('../src/research/close-stock-details');
 const code='302132';
 const flow=async (changes,readClock=clock)=>fetchCloseFlow(code,day,{clock:readClock,expectedClose:11,
  request:async url=>({status:200,raw:Buffer.from(JSON.stringify(url.includes('eastmoney')?{rc:1}:
    [{opendate:day,trade:11,r0_net:0,daima:'sz'+code,...changes}]))})});
 assert.equal((await flow({})).mainInflow,0);
 for(const change of [{symbol:'sh600000'},{code:'302133'},{revoked:true},{complete:false},{exchange:'SSE'}])
  assert.equal(await flow(change),null);
 let tick=at;
 assert.equal(await flow({},()=>tick--),null);
 let calls=0;
 for(const [code,date] of [['302133',day],['302132','2026-02-30']]){
  assert.equal(await fetchCloseFlow(code,date,{request:async()=>{calls++;throw Error('no upstream call expected');},clock}),null);
 }
 assert.equal(calls,0);
});
test('a Sina observation is research-only even without a primary receipt or with stale permissions',async()=>{
 for(const original of [undefined,{status:'unknown',researchOnly:false,verifiedLive:true,canTrade:true,canNotify:true}]){
  const h=await fetchSinaHistory({symbol:'302132',historyDays:30},{request,clock,original});
  assert.equal(h.status,'observed-unverified');
  assert.equal(h.researchOnly,true);assert.equal(h.verifiedLive,false);
  assert.equal(h.canTrade,false);assert.equal(h.canNotify,false);
 }
});
test('a conflicting Sina declaration cannot be stripped by normalization, archive replay or a credentialed fallback',async()=>{
 const symbol='302132';
 for(const level of ['packet','result','row'])for(const patch of [{exchange:'SSE'},{market:1},{symbol:'600000'},
  {provider:'tencent'},{source:'eastmoney'},{priceBasis:'qfq'},{adjust:'hfq'},{adjustment:'forward'},
  {priceAdjustment:'backward'},{complete:false},{closed:false},{readOnlyBackup:true}]){
  const packet=JSON.parse(raw);
  Object.assign(({packet,result:packet.result,row:packet.result.data[12]})[level],patch);
  const bytes=Buffer.from(JSON.stringify(packet)),label=JSON.stringify({level,patch});
  const data=await fetchSinaHistory({symbol,historyDays:30},{clock,request:async()=>({raw:bytes,status:200})});
  assert.equal(data.stock,null,label);
  const proof={...reference(symbol),rawHash:createHash('sha256').update(bytes).digest('hex')};
  assert.throws(()=>archivedSinaRows(symbol,proof,bytes),/原始日线不一致/,label);
  let calls=0;
  assert.equal(await fetchCloseFlags(symbol,day,{clock,history:async()=>data,hithinkEnabled:true,
   hithinkHistory:async()=>{calls++;return null;}}),null,label);
  assert.equal(calls,0,label);
 }
});
test('normalized close bars and metadata must agree on owner, provider and adjustment',async()=>{
 const symbol='302132',good=await fetchSinaHistory({symbol,historyDays:30},{request,clock});
 for(const level of ['envelope','stock','provenance','bar'])for(const patch of [
  {exchange:'SSE'},{provider:'tencent'},{priceBasis:'hfq'},{adjustment:'qfq'}]){
  const envelope=structuredClone(good),{stock,provenance}=envelope;
  Object.assign(({envelope,stock,provenance,bar:stock.bars[15]})[level],patch);
  assert.equal(await fetchCloseFlags(symbol,day,{clock,history:async()=>envelope,hithinkEnabled:false}),null,JSON.stringify({level,patch}));
 }
});
test('a daily flow must retain its original identity, price basis and historical status before joining',async()=>{
 const {fetchCloseFlow}=require('../src/research/close-stock-details');
 const code='302132',fields=Array(15).fill('0');fields[0]=day;fields[1]='77';fields[11]='11';
 const flow=(level,patch)=>fetchCloseFlow(code,day,{clock,expectedClose:11,request:async url=>{
  const data={code,market:0,klines:[fields.join(',')]},packet={rc:0,data};
  const row={daima:'sz'+code,opendate:day,r0_net:73,trade:11};
  Object.assign(({packet,data,row})[level],patch);
  const value=url.includes('eastmoney')?(level==='row'?{rc:1}:packet):(level==='row'?[row]:[]);
  return {status:200,raw:Buffer.from(JSON.stringify(value))};
 }});
 for(const level of ['packet','data','row']){
  const source=level==='row'?'sina':'eastmoney';
  assert.equal((await flow(level,{source,exchange:'SZSE',priceBasis:'unadjusted'})).mainInflow,level==='row'?73:77);
  for(const patch of [{complete:false},{readOnlyBackup:true},{closed:false},{exchange:'SSE'},
   {source:'tencent'},{provider:'tencent'},{priceBasis:'qfq'},{adjust:'forward'}])
   assert.equal(await flow(level,patch),null,JSON.stringify({level,patch}));
 }
});
test('Sina status.code is not a ticker and an absent result keeps ordinary recovery available',async()=>{
 const symbol='302132';
 for(const [packet,attempts] of [[{},1],[{result:null},1],[{result:{status:{code:1}}},1],
  [{result:{status:{code:0,provider:'eastmoney'},data:rows}},0],
  [{result:{status:{code:0,priceBasis:'hfq'},data:rows}},0]]){
  const data=await fetchSinaHistory({symbol,historyDays:30},{clock,request:async()=>({raw:Buffer.from(JSON.stringify(packet)),status:200})});
  assert.equal(data.stock,null);
  let calls=0;
  assert.equal(await fetchCloseFlags(symbol,day,{clock,history:async()=>data,hithinkEnabled:true,
   hithinkHistory:async()=>{calls++;return null;}}),null);
  assert.equal(calls,attempts);
 }
});
