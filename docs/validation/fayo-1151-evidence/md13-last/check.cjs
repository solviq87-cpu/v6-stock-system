'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createRequire}=require('node:module');
const root=process.cwd(), req=createRequire(path.join(root,'em.js'));
const em=fs.readFileSync('em.js','utf8'), server=fs.readFileSync('server.js','utf8');
const {createMarketBatchEvidence}=req('./src/core/market-batch-evidence');
const {baseQuoteEligibility,quoteUseEligibility}=req('./src/core/quote-observation-view');
const {parseCandidate,missingCodes}=req('./src/core/hithink-candidate');
const {createMarketDisplaySnapshot}=req('./src/core/market-display-snapshot');
const digest=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const section=(src,start,end)=>{const a=src.indexOf(start),b=src.indexOf(end,a);assert(a>=0&&b>a,start);return src.slice(a,b)};
const source=[
 section(em,'const FULL_MIN_OK =','function fetchAllStocks()'),
 section(em,'async function fetchAllStocksOnce()', 'function saveUniverse('),
 section(em,'async function fetchAllStocksTx(', '// Eastmoney encodes Shenzhen'),
 section(em,'function normalizeStock(', 'function observedFlowCount('),
 section(em,'function batchQuoteAtPublication(', '// Retain only aggregate history.'),
 'function revokeAfterQueue(result){',
 section(server,'const at=Date.now();\n      let ready=result;','pending.set(ready,{work,roster:current});'),
 'return ready;}',
 'return {fetchAllStocksOnce,normalizeStock,revokeAfterQueue};'
].join('\n');
const compile=new Function('require','Date','fetchAllStocksEM','fetchBatchSnapshotTx','marketFailureClass',source);
const day='2026-12-28',start=Date.parse(day+'T10:30:00+08:00');
const codes=Array.from({length:4000},(_,i)=>String(600000+i));
const roster={codes:new Set(codes),day,identity:{verifiedMembership:true},receivedAt:start-3600000,sha256:digest(codes.join(','))};
const result={fixture:'offline clock, identity, feed and history controls only; no live quotes or authority',node:process.version,emSha256:digest(em),serverSha256:digest(server),cases:[]};
async function run(ms,lag){
 let t=start+ms;
 const spare=[];
 const native=compile(req,class extends Date{static now(){return t}},async ({onBatch})=>{
   const rows=codes.map((code,i)=>native.normalizeStock({f12:code,f13:1,f14:'边界',f2:10,f3:0,f5:200000,f6:2e8,f8:3,f18:10,f21:9e9,f22:1,
    f124:(start-(i===0?15000:i===1?600000:300000))/1000},{receivedAt:t}));
   await onBatch(rows,{provider:'eastmoney',outcome:'returned'});
   return rows;
 },async missing=>{spare.push(...missing);return []},e=>{throw e});
 const work=createMarketBatchEvidence({clock:()=>t,active:()=>true,candidates:()=>[],prior:()=>null,
    readFunds:()=>null,readHistory:()=>new Map(),sessionAt:()=>({day:'20261228',openDay:true})});
 const rows=await native.fetchAllStocksOnce({incremental:true,roster,onPrimary:work.onPrimary,onBatch:work.onBatch});
 await work.finish();
 t+=lag;
 const output=native.revokeAfterQueue(rows);
 const {result:r}=work.commit(output,digest(JSON.stringify(output)),t,roster);
 const checks=output.slice(0,3).map(row=>{
  const base=baseQuoteEligibility(row,t), live=quoteUseEligibility(row,t);
  const display=createMarketDisplaySnapshot({clock:()=>t,isSessionDay:()=>true}).select({stocks:[row],stocksAt:t},{trading:true,openDay:true});
  return {code:row.code,age:t-row.quoteAt,fallback:spare.includes(row.code),base:base.eligible,instant:live.canTrade,notify:live.canNotify,
     observation:display.meta.baseStockObservation?.ageMs??null,candidateSelected:missingCodes([row.code],[row],t).length>0};
 });
 const receipt={elapsedMs:lag,offsetMs:ms,spare,checks,base10m:r.base10m,session:r.captureSession,quota:r.cadence,errors:r.errors};
 result.cases.push(receipt);
 const expected=ms+lag>0?3999:4000;
 assert.equal(output.length,4000);
 assert.deepEqual(spare,ms?[codes[1]]:[]);
 for(const item of checks){
  assert.equal(item.base,item.age<=600000);
  assert.equal(item.observation,item.base?item.age:null);
  assert.equal(item.instant,item.age<=15000);
  assert.equal(item.notify,item.instant);
  assert.equal(item.candidateSelected,!item.base);
 }
 assert.equal(r.base10m.eligible,expected);
 assert.equal(r.cadence.rosterComplete,expected===4000);
}
(async()=>{
 await run(0,0);
 await run(1,0);
 await run(0,1);
 for(const scope of ['snapshot','auction']){
  const receipt=parseCandidate({timestamp:start,item:[{ticker:'600000',thscode:'600000.SH',last_price:10,volume:100,auction_price:10,auction_volume:100}],data_status:'final',auction_phase:'closed'},{codes:['600000'],stage:'final',at:start+8,scope});
  result[scope]=receipt;
  assert.equal(receipt.status,'observation-only');
  assert.equal(receipt.batchAt,start);
  for(const item of [receipt,...receipt.rows]){
   assert.equal(item.eligible15s,false);
   assert.equal(item.sourceAt,null);
   assert.equal(baseQuoteEligibility(item,start+8).eligible,false);
   assert.equal(quoteUseEligibility(item,start+8).canTrade,false);
  }
 }
 result.ok=true;
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>console.log(JSON.stringify(result,null,2)));
