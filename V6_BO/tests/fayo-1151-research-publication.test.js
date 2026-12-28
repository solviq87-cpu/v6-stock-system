'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {classifyObservedMarket}=require('../src/core/observed-market-regime');
const {buildDecisionResearch}=require('../src/core/decision-research-pipeline');
const {researchLiveMarket}=require('../src/core/live-market-research');
const {buildScanEvidence}=require('../src/core/candidate-scan-coverage');
const bridge=require('../src/core/live-candidate-bridge');
const day='2026-11-26',previous='2026-11-25',now=Date.parse(day+'T10:00:00+08:00');
const code='600001',version='a'.repeat(64);
function input(){
 const times={asOf:now-1000,observedAt:now-800,knownAt:now-500};
 const snapshot={...times,date:day,source:'eastmoney-clist-unverified-live',batchId:'A',
  universeSize:5,retrievedAt:new Date(now-600).toISOString(),
  stocks:Array.from({length:5},(_,i)=>({code:String(600001+i),batchId:'A',pctChange:i<2?2:-1,
   vendorQuoteAt:times.asOf,latestPrice:10+i}))};
 const scores={...times,indexTrendScore:65,marketVolumeScore:60,riskScore:20,volatilityScore:30,sentimentScore:70,batchId:'A'};
 const candidates=[{code,finalScore:80,tradeDate:day,knownAt:now-1000,batchId:'A'}];
 const request={now,scoreSource:'declared-index',scoreDate:day,scores,candidates,minCoverage:1,
   fetchSnapshot:async()=>structuredClone(snapshot)};
 return {snapshot,request};
}
test('FN111 explicit batch, source, day, time or withdrawal contradictions cannot qualify independent scores',async()=>{
 for(const patch of [{batchId:'B'},{source:'other-index'},{scoreSource:'wrong'},{day:previous},{scoreDate:previous},
    {retrievedAt:now+1},{retrievedAt:now-900},{availableAt:now+1},{withdrawnAt:now-1},{revoked:true},{retracted:true},
    {expired:true},{conflict:true},{sourceConflict:true},{delayed:true},{synthetic:true},{stale:true},{status:'withdrawn'},
    {expiresAt:now-1},{validUntil:'invalid'},{stockSnapshotVersion:'B',snapshotVersion:'A'}]){
  const {snapshot,request}=input();Object.assign(request.scores,patch);
  const r=classifyObservedMarket(snapshot,{...request,asOf:now});
  assert.equal(r.usable,false,JSON.stringify(patch));assert.equal(r.weights,null);
  const result=await researchLiveMarket(request);
  assert.equal(result.breadth.usable,true);assert.equal(result.riskEvidence.items[0].evidenceReady,false);
 }
});
test('FN111 mixed source batches and trade dates block the capture even when the wrapper lacks a batch ID',async()=>{
 for(const patch of [{tradeDate:previous},{batchId:'B'},{stockSnapshotVersion:'B',snapshotVersion:'A'}]){
  const {snapshot,request}=input();
  delete snapshot.batchId;delete request.scores.batchId;
  Object.assign(snapshot.stocks[2],patch);
  const result=await researchLiveMarket(request);
  assert.equal(result.snapshotTiming.status,'blocked');assert.equal(result.regime.usable,false);
  assert.equal(result.riskEvidence.items[0].evidenceReady,false);
 }
});
test('FN113/114 a candidate veto is isolated and is not erased by fresh same-code market data',async()=>{
 for(const patch of [{day:previous},{date:previous},{tradeDate:previous},{knownAt:now+1},{batchId:'B'},
    {quoteAt:now+1},{quoteAt:now-16000},{quoteAt:now-1001},{asOf:now-1200},{receivedAt:now,knownAt:now-1},{stale:true},{delayed:true},
    {availableAt:now+1},{quoteAt:now-1000,vendorQuoteAt:now-1001},{quoteAt:now-1000,price:11},
    {quoteAt:now-1000,pct:-3},{withdrawn:true},{status:'revoked'}]){
  const {request}=input();Object.assign(request.candidates[0],patch);
  request.candidates.push({code:'600002',finalScore:50});
  const r=await buildDecisionResearch(request);
  assert.equal(r.market.regime.usable,true);
  assert.deepEqual(r.ranked.map(x=>x.evidenceReady),[false,true],JSON.stringify(patch));
  assert.deepEqual(r.ranked.map(x=>x.originalScore),[80,50]);assert.equal(r.releaseGate.eligible,false);
  assert.equal(r.canTrade,false);assert.equal(r.productionRankingModified,false);
 }
});
test('FN114 freeze scores, original rank and candidate veto before the supplier promise',async()=>{
 const {request,snapshot}=input();request.candidates[0].withdrawn=true;
 request.fetchSnapshot=async()=>{
  request.candidates[0].withdrawn=false;request.candidates[0].finalScore=100;
  request.candidates.push({code:'600002',finalScore:90});request.scores.revoked=true;
  return snapshot;
 };
 const r=await buildDecisionResearch(request);
 assert.equal(r.ranked.length,1);assert.equal(r.ranked[0].originalScore,80);
 assert.equal(r.ranked[0].evidenceReady,false);assert.equal(r.market.regime.usable,true);
});
function publicationState(){
 const stocks=Array.from({length:5},(_,i)=>({code:String(600001+i),price:10+i,pct:i<2?2:-1,
   quoteSource:'eastmoney',quoteAt:now-2000,receivedAt:now-1900,tradeDate:day,batchId:'A'}));
 const coverage={uniqueReceived:5,positivePrices:5,funnel:{scored:1,stageTotal:5,exclusions:{
   'ambiguous-source-security':0,'price-unavailable':0,'not-prescreened':4,'not-scored':0,
   'outside-dated-listing':0,'listed-without-source-row':0}}};
 const scanEvidence=buildScanEvidence({coverage,prescreened:1,published:1,day});
 const candidateScanReceipt={day,receivedAt:now-1800,finishedAt:now-1500,observed:5,scored:1,
  published:1,prescreened:1,snapshotVersion:version,scanEvidence,batchId:'A',privateMarker:'private-scan-info'};
 return {stocks,stocksAt:candidateScanReceipt.receivedAt,stocksVersion:version,
  candidatePool:[{...stocks[0],score:74.6}],candidateScanReceipt};
}
// Execute the original two POST blocks, including input filtering and reply
// authorization. Replace remote I/O and both clocks with isolated fixtures.
const serverFile=require.resolve('../server.js'),realRequire=createRequire(serverFile);
const source=fs.readFileSync(serverFile,'utf8');
async function route(name,state,{during=()=>{},authorized=()=>true,after=()=>{},patch={}}={}){
 const path='/api/research/'+name,start=source.indexOf("  if (p === '"+path+"') {");
 assert.ok(start>0);
 const block=source.slice(start,source.indexOf('\n  }',start)+4);
 const {request:{scores,scoreDate,scoreSource},snapshot}=input();
 // The published candidate and supplier report the very same tick; the
 // market aggregate and the scan were received at distinct later times.
 snapshot.stocks[0].vendorQuoteAt=now-2000;
 const received={};let calls=0;
 const context={p:path,u:new URL('http://localhost'+path),req:{method:'POST',__tok:'test'},
  S:state,body:JSON.stringify({scores,scoreDate,scoreSource,...patch}),
  res:{writeHead(status,headers){Object.assign(received,{status,headers});},end(raw){received.body=JSON.parse(raw);}},
  isEditorReq:authorized,requireEditor:()=>true,
  breadthDailyOptions:()=>({now,fetchSnapshot:async()=>{calls++;await Promise.resolve();during(state);return snapshot;}}),
  require:id=>{
   if(id==='./src/core/live-candidate-bridge')return {...bridge,
     freezeCandidateInputScope:rows=>bridge.freezeCandidateInputScope(rows,{capturedAt:now})};
   if(id==='./src/core/live-market-research'||id==='./src/core/decision-research-pipeline'){
    const key=name==='live-market'?'researchLiveMarket':'buildDecisionResearch';
    return {[key]:async options=>{const reply=await realRequire(id)[key](options);after(state);return reply;}};
   }
   return realRequire(id);
  }};
 await vm.runInNewContext('(async()=>{'+block+'\n})()',context);
 return {...received,calls};
}
for(const name of ['live-market','decision-pipeline']){
 test('FN113/114 '+name+' binds original scan count, stock version, receipt and score with no raw disclosure',async()=>{
  const state=publicationState(),before=structuredClone(state);
  const {body,status,headers,calls}=await route(name,state);
  assert.equal(status,200);assert.equal(body.ok,true);assert.equal(calls,1);
  assert.equal(headers['Cache-Control'],'private, no-store');
  assert.equal(body.candidateInputScope.publication.status,'matched');
  assert.equal(JSON.stringify(body).includes('private-scan-info'),false);
  const market=body.market??body;
  assert.equal(market.riskEvidence.items[0].evidenceReady,true);
  assert.equal(market.candidateIntersection.items[0].candidateScore,74.6);
  if(body.ranked){assert.equal(body.ranked[0].originalScore,74.6);assert.equal(body.canTrade,false);}
  assert.deepEqual(state,before);
 });
 test('FN113/114 '+name+' invalid or absent scan context never becomes complete evidence',async()=>{
  for(const mutate of [
    s=>delete s.candidateScanReceipt,s=>s.candidateScanReceipt.day=previous,s=>s.candidateScanReceipt.published=2,
    s=>s.candidateScanReceipt.receivedAt--,s=>s.candidateScanReceipt.finishedAt=now+1,
    s=>s.candidateScanReceipt.finishedAt=s.stocksAt-1,s=>s.candidateScanReceipt.scanEvidence.published=0,
    s=>s.candidateScanReceipt.snapshotVersion='b'.repeat(64),s=>s.candidateScanReceipt.batchId='B',
    s=>s.candidateScanReceipt.revoked=true,s=>s.candidateScanReceipt.scanEvidence.withdrawn=true,
    s=>s.candidatePool[0].finalScore=null,s=>s.candidatePool[0].finalScore=90,
    s=>s.candidatePool[0].price=11,s=>s.stocks[0].withdrawn=true,s=>s.stocks[0].code='600009',
    s=>{delete s.candidatePool[0].quoteAt;s.stocks[0].quoteAt--;},
    s=>{delete s.candidatePool[0].quoteAt;delete s.stocks[0].quoteAt;}
  ]){
   const state=publicationState();mutate(state);
   const {body}=await route(name,state);assert.equal(body.ok,true);
   const market=body.market??body;
   assert.equal(market.regime.usable,true);
   assert.equal(market.riskEvidence.items[0].evidenceReady,false,mutate.toString());
   if(body.ranked)assert.equal(body.ranked[0].evidenceReady,false);
  }
 });
 test('FN113/114 '+name+' publication is rechecked after I/O, before reply and after role revocation',async()=>{
  for(const during of [s=>s.stocksVersion='c'.repeat(64),s=>s.stocksAt++,s=>s.stocks=[...s.stocks],
     s=>s.stocks[0].price++,s=>s.candidateScanReceipt.revoked=true,s=>s.candidatePool[0].score=98,
     s=>s.candidatePool=[...s.candidatePool],s=>s.candidateScanReceipt={...s.candidateScanReceipt}]){
   const {body}=await route(name,publicationState(),{during});
   assert.equal(body.candidateInputScope.publication.status,'changed',during.toString());
   assert.equal((body.market??body).riskEvidence.items[0].evidenceReady,false);
  }
  const blocked=publicationState();blocked.stocks[0].isST=true;
  const veto=(await route(name,blocked)).body;
  assert.equal((veto.market??veto).riskEvidence.items[0].riskStatus,'blocked');
  const late=await route(name,publicationState(),{after:s=>s.stocksAt++});
  assert.equal(late.body.ok,false);assert.equal(late.body.riskEvidence,undefined);assert.equal(late.body.ranked,undefined);
  const denied=await route(name,publicationState(),{authorized:()=>false});
  assert.equal(denied.status,403);assert.equal(denied.body.candidateInputScope,undefined);
  const forged=await route(name,publicationState(),{patch:{candidateScanReceipt:publicationState().candidateScanReceipt}});
  assert.equal(forged.status,400);assert.equal(forged.calls,0);
 });
}
test('FN113/114 nested vetoes, original identity and first-known times survive candidate projection',async()=>{
 const failures=[];
 for(const name of ['live-market','decision-pipeline'])for(const alter of [
  s=>s.stocks[0].symbol='600003',s=>s.candidateScanReceipt.knownAt=now+1,
  s=>s.candidateScanReceipt.scanEvidence.tradeDate=previous,s=>s.candidateScanReceipt.scanEvidence.knownAt=now+1,
  s=>s.stocks[0].firstKnownAt=now+1,s=>s.stocks[0].quality={withdrawn:true},
  s=>s.candidatePool[0].feed={sourceConflict:true},s=>s.candidatePool[0].quality={batchId:'B'},
  s=>s.stocks[0].feed={tradeDate:previous},s=>s.stocks[0].feed={knownAt:now+1},
  s=>s.candidateScanReceipt.firstKnownAt=now-100,s=>s.candidateScanReceipt.scanEvidence.recordedAt=now+1,
  s=>s.candidateScanReceipt.feed={supersededAt:now-2000},s=>s.candidateScanReceipt.scanEvidence.quality={delayed:true},
  ...['stocks','candidatePool'].flatMap(key=>[{partial:true},{status:'unavailable'},{capturedAt:now+1},
    {revisedAt:now+1},{feed:{partial:true}},{quality:{status:'partial'}}].map(patch=>s=>Object.assign(s[key][0],patch)))
 ]){
  const state=publicationState();alter(state);
  const {body}=await route(name,state);
  assert.equal(body.ok,true);assert.equal((body.market??body).regime.usable,true);
  if((body.market??body).riskEvidence.items[0].evidenceReady||body.ranked?.[0].evidenceReady)
   failures.push(name+' '+alter.toString());
 }
 assert.deepEqual(failures,[]);
});
test('FN111/113 original score and provider declarations cannot be overwritten by a fresh envelope',async()=>{
 for(const key of ['scores','stock','snapshot'])for(const patch of [{firstKnownAt:now+1},
   {feed:{withdrawn:true}},{quality:{conflict:true}},{feed:{knownAt:now+1}},{quality:{batchId:'B'}}]){
  const {snapshot,request}=input();
  Object.assign(key==='scores'?request.scores:key==='stock'?snapshot.stocks[0]:snapshot,patch);
  const r=await researchLiveMarket(request);
  assert.equal(r.regime.usable,false,key+JSON.stringify(patch));
  assert.equal(r.riskEvidence.items[0].evidenceReady,false,key+JSON.stringify(patch));
 }
});
