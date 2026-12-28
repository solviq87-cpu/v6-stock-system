'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createRequire}=require('node:module');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const serverFile=require.resolve('../server.js'),source=fs.readFileSync(serverFile,'utf8');
const nativeRequire=createRequire(serverFile);
const day='2026-12-04',at=Date.parse(day+'T10:00:00+08:00');
const code=i=>String(600000+i);
// Deliberately synthetic supplier-shaped inputs, never a live market receipt.
// Native commit, publication callback, queue, evaluator, journal and projection
// run below; only outside inputs, news and clock are isolated from production.
const quote=(i,extra={})=>({code:code(i),name:'合成队列验证',price:10,pct:1,speed:2,
 amount:3e8,turnover:4,floatCap:1e10,volume:300000,quoteAt:at-100,receivedAt:at-20,
 quoteSource:'eastmoney',quoteMode:'live',priceBasis:'unadjusted',canNotify:true,canTrade:true,...extra});
const publicationStart=source.indexOf('function setAllStocks('),publicationEnd=source.indexOf('// 涨跌幅符号',publicationStart);
const queueStart=source.indexOf('let _radarEvaluatedQuotes=new Map()'),queueEnd=source.indexOf('\nfunction observeOpportunityRadar(',queueStart);
assert.ok(publicationStart>0&&publicationEnd>publicationStart&&queueStart>0&&queueEnd>queueStart,'original server entry points must exist');
const batchDeclarations=[...source.matchAll(/^const SCAN_YIELD_EVERY\s*=\s*(\d+);/gm)];
assert.equal(batchDeclarations.length,1,'use the single original server batch declaration');
const nativeBatchSize=Number(batchDeclarations[0][1]);
assert.equal(nativeBatchSize,10,'the original server yields after ten securities');
function fixture(t,size){
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'radar-publication-native-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const file=path.join(directory,'stocks_snapshot.json'),root=path.join(directory,'journal');
 let now=at,scheduled=0,ingested=0;const batches=[],events=[];
 const state={open:true,replica:false,fail:false};
 const radar=createOpportunityRadar({root,clock:()=>now,canWrite:()=>true});
 const originalRadar={...radar,observe(input){
  if(state.fail)throw Error('isolated journal failure');
  const changed=radar.observe(input);
  batches.push({codes:input.quotes.map(q=>q.code),receipt:structuredClone(input.ruleExecution)});
  return changed;
 }};
 const S={stocks:[],stocksAt:null,stocksVersion:null,lastPx:new Map(),klines:new Map(),fundDays:new Map(),candidatePool:[]};
 const roster={day,receivedAt:at-1000,sha256:'a'.repeat(64),codes:new Set(Array.from({length:size},(_,i)=>code(i)))};
 const names=['require','Date','setImmediate','isReplica','isContinuousTrading',
  'opportunityRadar','exchangeRoster','sseSend','S','console','reviewRecommendationNews','productionSignalVersion',
  'STOCKS_SNAP_FILE','_diskFail','ingestPx','em','supplementMarketListings'];
 // Execute the exact two original server sections in one native JS scope,
 // including their original batch constant and callback connection.
 // No second queue or replacement production batch size is defined.
 const make=new Function(...names,'let _stocksSnapshotRuntime=null;\n'+batchDeclarations[0][0]+'\n'+source.slice(publicationStart,publicationEnd)+
  source.slice(queueStart,queueEnd)+'\nreturn {setAllStocks,marketSnapshotRuntime,observePublicRadarQuotes,isIdle:()=>!_radarObserving&&!_radarPendingQuotes.size};');
 const api=make(nativeRequire,class extends Date{static now(){return now;}},fn=>{scheduled++;return setImmediate(fn);},
  ()=>state.replica,()=>state.open,()=>originalRadar,{forDay:requested=>requested===day?roster:null},
  (type,value)=>events.push({type,value}),S,{warn(){}},()=>({status:'clear'}),()=> 'isolated-original-r12',file,
  ()=>assert.fail('native snapshot must commit'),rows=>{
   assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')).rows,rows,'commit precedes native publication');ingested++;
  },{fetchAllStocks:()=>assert.fail('test must never fetch a supplier')},()=>assert.fail('no supplemental source call'));
 const view=()=>radar.view({day,now,quotes:S.stocks});
 async function finish(){
  let yields=0;
  while(!api.isIdle()&&yields++<1000)await new Promise(setImmediate);
  assert.ok(api.isIdle(),'native bounded consumer must finish without further input');
 }
 return {api,radar,S,state,batches,events,file,root,view,finish,advance:()=>now++,
  scheduled:()=>scheduled,ingested:()=>ingested};
}

test('original committed 5581-member publication runs every native queue member and binds complete coverage to its file version',async t=>{
 const f=fixture(t,5581),rows=Array.from({length:5581},(_,i)=>quote(i,i===0||i===5580?{pct:4}:{}));
 assert.equal(f.api.setAllStocks(rows),true);
 const disk=JSON.parse(fs.readFileSync(f.file,'utf8')),pending=f.view().scanProgress.publicationCoverage;
 assert.equal(f.ingested(),1);assert.equal(f.batches.length,0);assert.equal(f.scheduled(),1);
 assert.equal(pending.snapshotVersion,disk.snapshotVersion);assert.equal(pending.listed,5581);
 assert.equal(pending.counts.pending,5581);assert.equal(pending.evaluatedListed,0);
 await f.finish();
 const full=f.view(),receipt=full.scanProgress.publicationCoverage,fullBatchCount=Math.ceil(rows.length/nativeBatchSize);
 assert.equal(f.batches.length,fullBatchCount);assert.ok(f.batches.every(b=>b.codes.length<=nativeBatchSize));
 assert.equal(f.batches.at(-1).codes.length,rows.length%nativeBatchSize||nativeBatchSize);
 assert.deepEqual(f.batches.flatMap(b=>b.codes),rows.map(q=>q.code));
 assert.equal(new Set(f.batches.flatMap(b=>b.codes)).size,5581);
 assert.equal(f.batches.reduce((n,b)=>n+b.receipt.modes.evaluated,0),5581);
 assert.equal(f.batches.reduce((n,b)=>n+b.receipt.modes.reused,0),0);
 const ruleTotals=id=>f.batches.reduce((sum,b)=>{
  const rule=b.receipt.rules.find(r=>r.id===id);assert.ok(rule,'original rule identity retained');
  for(const key of ['matched','checkedNoHit','notChecked'])sum[key]+=rule[key];return sum;
 },{matched:0,checkedNoHit:0,notChecked:0});
 assert.deepEqual(ruleTotals('radar/market-discovery'),{matched:2,checkedNoHit:5579,notChecked:0});
 assert.deepEqual(ruleTotals('radar/limit-observation'),{matched:0,checkedNoHit:5581,notChecked:0});
 for(const id of ['radar/prior-high','radar/small-up','radar/flow-trend']){
  assert.deepEqual(ruleTotals(id),{matched:0,checkedNoHit:0,notChecked:5581},'missing historical input cannot become a checked rule');
 }
 assert.equal(receipt.snapshotVersion,disk.snapshotVersion);assert.equal(f.S.stocksVersion,disk.snapshotVersion);
 assert.equal(f.api.marketSnapshotRuntime().status().consumerVersion,disk.snapshotVersion);
 assert.equal(receipt.receivedListed,5581);assert.equal(receipt.missingListed,0);assert.equal(receipt.outsideRoster,0);
 assert.equal(receipt.counts.pending,0);assert.equal(receipt.evaluatedListed,5581);assert.equal(receipt.evaluatedPct,100);
 assert.equal(receipt.status,'settled-received-scope');assert.equal(full.system.publicWork.pending,0);
 assert.equal(receipt.fullMarketCertified,false);assert.equal(receipt.allRulesCertified,false);assert.equal(receipt.canTrade,false);
 assert.equal(full.items.length,2,'actual native matches must reach the original journal/readout');
 const restored=createOpportunityRadar({root:f.root,clock:()=>at,canWrite:()=>false}).view({day,now:at,quotes:rows});
 assert.deepEqual(restored.items.map(r=>r.code).sort(),[code(0),code(5580)]);
 assert.equal(JSON.parse(fs.readFileSync(f.file,'utf8')).rows[0].quoteAt,at-100,'queue never refreshes original quote time');
 const scheduled=f.scheduled();await new Promise(setImmediate);assert.equal(f.scheduled(),scheduled,'queue stops without a timer');
 // The same committed version cannot start a second scan. A genuinely new
 // publication with unchanged inputs must distinguish cache reuse from work.
 assert.equal(f.api.setAllStocks(rows),true);assert.equal(f.scheduled(),scheduled);assert.equal(f.batches.length,fullBatchCount);
 f.advance();assert.equal(f.api.setAllStocks(rows),true);
 const nextVersion=f.S.stocksVersion;assert.notEqual(nextVersion,disk.snapshotVersion);
 await f.finish();const next=f.view().scanProgress.publicationCoverage;
 assert.equal(next.snapshotVersion,nextVersion);assert.equal(next.counts.reused,5581);assert.equal(next.evaluatedListed,0);
 assert.equal(next.evaluatedPct,0);assert.equal(next.evaluationAccountedPct,100);
 assert.equal(f.batches.slice(fullBatchCount).reduce((n,b)=>n+b.receipt.modes.reused,0),5581);
});

test('native publication coverage keeps missing, outside, duplicate, stale and monitor-replaced members distinct',async t=>{
 const f=fixture(t,100),rows=Array.from({length:99},(_,i)=>quote(i,i===0?{quoteAt:at-600001}:{}));
 rows.push(quote(9999),quote(1));
 assert.equal(f.api.setAllStocks(rows),true);
 f.api.observePublicRadarQuotes([quote(98,{quoteAt:at-50})],'original-monitor');
 await f.finish();const receipt=f.view().scanProgress.publicationCoverage;
 assert.equal(receipt.listed,100);assert.equal(receipt.receivedListed,99);assert.equal(receipt.missingListed,1);assert.equal(receipt.outsideRoster,1);
 assert.equal(receipt.counts.duplicate,1);assert.equal(receipt.counts['quote-blocked'],1);assert.equal(receipt.counts.superseded,1);
 assert.equal(receipt.evaluatedListed,96);assert.equal(receipt.evaluatedPct,96);assert.equal(receipt.counts.pending,0);
 assert.equal(receipt.status,'settled-with-gaps');
 assert.equal(Object.values(receipt.counts).reduce((a,b)=>a+b,0),99);
 assert.equal(f.batches.reduce((n,b)=>n+b.receipt.modes.evaluated,0),98,'monitor replacement and outside member execute but cannot borrow original listing coverage');
});

test('native full publication interruption preserves original abandoned coverage and failure until an actual retry completes',async t=>{
 const f=fixture(t,5581),rows=Array.from({length:5581},(_,i)=>quote(i));
 assert.equal(f.api.setAllStocks(rows),true);
 await new Promise(setImmediate);assert.equal(f.batches.length,1,'the native consumer yields after its first batch');
 // Add unrelated members so the original pending groups are abandoned by
 // capacity, rather than correctly marked superseded by a replacement.
 const pendingOriginal=rows.length-nativeBatchSize;
 f.api.observePublicRadarQuotes(Array.from({length:6501-pendingOriginal},(_,i)=>quote(10000+i)),'original-monitor');
 await f.finish();let result=f.view(),receipt=result.scanProgress.publicationCoverage;
 assert.equal(receipt.evaluatedListed,nativeBatchSize);assert.equal(receipt.counts.abandoned,pendingOriginal);assert.equal(receipt.counts.pending,0);
 assert.equal(receipt.status,'settled-with-gaps');assert.equal(result.scanProgress.work.failure,'capacity-exceeded');
 assert.equal(f.batches.length,1);assert.equal(result.system.publicWork.dropped,6501);
 f.api.observePublicRadarQuotes([],'original-monitor');await f.finish();
 assert.equal(f.view().scanProgress.work.failure,'capacity-exceeded');
 f.advance();assert.equal(f.api.setAllStocks(rows),true);
 assert.equal(f.view().scanProgress.work.failure,'capacity-exceeded','enqueued retry has no successful observation yet');
 await f.finish();result=f.view();receipt=result.scanProgress.publicationCoverage;
 assert.equal(result.scanProgress.work.failure,null);assert.equal(receipt.counts.pending,0);assert.equal(receipt.counts.abandoned,0);
 assert.equal(receipt.counts.reused,nativeBatchSize);assert.equal(receipt.evaluatedListed,pendingOriginal);assert.equal(receipt.evaluationAccountedPct,100);
 assert.equal(result.system.publicWork.failed,undefined);assert.equal(result.system.publicWork.dropped,undefined);
});
