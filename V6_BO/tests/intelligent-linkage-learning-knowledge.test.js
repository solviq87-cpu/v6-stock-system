'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {frozenHoldoutCoverage}=require('../src/core/probability-reliability');
const {createResearchGovernanceCache,strategyDecayFromProjection}=require('../src/core/research-governance-cache');
const {createAutomaticResearch}=require('../src/research/automatic-research');
const at=Date.parse('2026-11-25T16:00:00+08:00'),day='2026-11-25',code='600000',h='a'.repeat(64);
test('paired metric counts cannot disagree with the original holdout coverage',()=>{
 const report={validationWindowClosed:true,expectedValidation:5,validationRaw:{samples:3},validationCalibrated:{samples:2},
  pairedComparison:{expectedValidation:5,samples:2,raw:{samples:2},calibrated:{samples:2},baseline:{samples:2}}};
 assert.equal(frozenHoldoutCoverage(report).calibrated,2);
 for(const patch of [{samples:3},{raw:{samples:1}},{calibrated:{samples:0}},{baseline:{samples:3}}])
  assert.equal(frozenHoldoutCoverage({...report,pairedComparison:{...report.pairedComparison,...patch}}),null);
 assert.equal(frozenHoldoutCoverage({...report,pairedComparison:undefined}).eligible,3);
});
function report(date=day){return {authority:'fayo-intelligence-research',schemaVersion:1,fingerprint:h,canTrade:false,canNotify:false,productionWeightsChanged:false,day:date,generatedAt:new Date(at).toISOString(),
 governance:{mode:'fayo-research-governance-readonly',schemaVersion:1,asOf:at,canTrade:false,canNotify:false,canApprove:false,productionWeightsChanged:false,writesAccount:false,
 decay:{verifiedDecay:false,reasons:[{code:'COST_PRESSURE'}]}}};}
test('future research-day identity cannot be published or consumed by original risk projection',()=>{
 const cache=createResearchGovernanceCache();
 assert.equal(cache.remember(report('2026-11-26'),{now:at}),false);
 assert.equal(cache.remember(report(),{now:at}),true);
 const current=cache.read({now:at});
 assert.equal(strategyDecayFromProjection(current,{now:at}).sourceFingerprint,h);
 assert.equal(strategyDecayFromProjection({...current,day:'2026-11-26'},{now:at}).sourceFingerprint,null);
});
const bar={date:day,knownAt:at,open:10,high:11,low:9,close:10,volume:100};
const stock={symbol:code,name:'isolated fixture',provider:'eastmoney',source:'eastmoney',priceBasis:'unadjusted',observedAt:at,bars:[bar]};
function runner(extra={}){
 let now=at;
 const run=createAutomaticResearch({paths:()=>({}),getDay:()=>day,defaultSymbol:()=>code,clock:()=>now,
  readStored:(_r,_s,{provider})=>({stock:provider==='eastmoney'?structuredClone(stock):null,observationHash:h}),
  fetchHistory:async()=>null,calendar:()=>({tradeDates:[day]}),readBundle:()=>null,readWorkspace:()=>({selectedRun:null}),canPersist:()=>false,...extra});
 return {run,setNow:n=>now=n};
}
test('automatic research rejects wrong-security and unfinished saved archives',async()=>{
 for(const bad of [{...stock,symbol:'000001'},{...stock,bars:[{...bar,complete:false}]},{...stock,bars:[bar,{...bar}]}]){
  const {run}=runner({readStored:(_r,_s,{provider})=>({stock:provider==='eastmoney'?bad:null})});
  await assert.rejects(run(code),/收盘记录/);
 }
});
test('original automatic research cache is isolated against consumer mutation and clock rollback',async()=>{
 const {run,setNow}=runner();const [first,second]=await Promise.all([run(code),run(code)]);
 assert.equal(first,second);assert.equal(first.canTrade,false);
 assert.throws(()=>{first.stock.bars[0].close=999;},TypeError);
 assert.equal((await run(code)).stock.bars[0].close,10);
 setNow(at-1000);await assert.rejects(run(code),/收盘记录/);
});

test('invalid observed bar cannot be dropped to score a different historical window',async()=>{
 const previous={...bar,date:'2026-11-24',knownAt:Date.parse('2026-11-24T16:00:00+08:00')};
 const {run}=runner({readStored:(_r,_s,{provider})=>({stock:provider==='eastmoney'?{...stock,bars:[previous,{...bar,sourceConflict:true}]}:null})});
 await assert.rejects(run(code),/收盘记录.*冲突/);
});

test('B26 runtime reuse counts joined and cached requests, but isolates different evidence roots',async()=>{
 let root='evidence-a',reads=0;
 const {run}=runner({paths:()=>({observationRoot:root}),readStored:(_r,_s,{provider})=>{
  reads++;return provider==='eastmoney'?{stock:structuredClone(stock),observationHash:h}:null;
 }});
 const [first,joined]=await Promise.all([run(code),run(code)]);
 assert.equal(first,joined);assert.equal(await run(code),first);
 root='evidence-b';assert.notEqual(await run(code),first);
 assert.equal(reads,12); // Four input validations, three original observation readers each; only two computations.
 assert.deepEqual(run.reuseStats(),{requests:4,cacheHits:1,inFlightJoins:1,loads:2,historyAdapterCalls:0,loadFailures:0,evidenceRevisionChecks:4,evidenceRevisionFailures:0,evidenceReaderCalls:12,observationReaderCalls:12,calendarReaderCalls:4,workspaceReaderCalls:4,closeMemberReaderCalls:0,inputValidationFailures:0,decisionComputations:2,patternComputations:2,activeLoads:0,cachedResults:2,scope:'automatic-evidence-process-local'});
 assert.throws(()=>{run.reuseStats().loads=100;},TypeError);
});
test('B26 failed history adapter flight is counted once and never cached',async()=>{
 let calls=0;
 const {run}=runner({readStored:()=>null,fetchHistory:async()=>{calls++;return null;}});
 const results=await Promise.allSettled([run(code),run(code)]);
 assert.ok(results.every(result=>result.status==='rejected'));
 assert.equal(calls,1);assert.equal(run.reuseStats().historyAdapterCalls,1);
 assert.equal(run.reuseStats().loadFailures,1);assert.equal(run.reuseStats().activeLoads,0);
 assert.equal(run.reuseStats().cachedResults,0);
 await assert.rejects(run(code),/收盘记录/);
 assert.equal(calls,2);assert.equal(run.reuseStats().loadFailures,2);
});
test('B26 a backwards-clock request cannot join a later evidence flight',async()=>{
 let release;const gate=new Promise(resolve=>{release=resolve;});
 const {run,setNow}=runner({readStored:()=>null,fetchHistory:()=>gate});
 const original=run(code);
 setNow(at-1);
 await assert.rejects(run(code),/时钟发生倒退/);
 setNow(at);release(null);
 await assert.rejects(original,/收盘记录/);
 assert.equal(run.reuseStats().inFlightJoins,0);
 assert.equal(run.reuseStats().historyAdapterCalls,1);
 assert.equal(run.reuseStats().activeLoads,0);
});

test('B26 original evidence directory revisions invalidate cache and corrupt evidence never returns an old success',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const E=require('../src/core/research-evidence-bundle'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'b26-revision-'));fs.chmodSync(dir,0o700);t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 t.mock.method(Date,'now',()=>at);
 const root=path.join(dir,'evidence');
 const {run}=runner({paths:()=>({evidenceRoot:root}),readBundle:E.readResearchEvidenceBundle});
 const first=await run(code);assert.equal(await run(code),first);
 E.freezeResearchEvidenceBundle(root,{symbol:code,provider:'eastmoney',priceBasis:'unadjusted',decisionAt:at,observationHash:h,trigger:'fixed-cache-regression',sourceRefs:[]});
 const revised=await run(code);assert.notEqual(revised,first);assert.equal(await run(code),revised);
 const find=p=>fs.readdirSync(p,{withFileTypes:true}).flatMap(x=>x.isDirectory()?find(path.join(p,x.name)):[path.join(p,x.name)]);
 const objectFile=find(root).find(f=>f.includes(path.sep+'objects'+path.sep));assert.ok(objectFile);fs.writeFileSync(objectFile,'{}');
 await assert.rejects(run(code),/完整性/);
});
test('B26 different evidence revisions never join the same pending research computation',async()=>{
 let version=0;const {run}=runner({readBundle:()=>({revision:version})});
 const first=run(code);version++;const second=run(code);
 assert.notEqual(await first,await second);assert.equal(run.reuseStats().inFlightJoins,0);
});
test('B26 invalid evidence in an unused provider does not add a new risk gate',async()=>{
 const {run}=runner({readBundle:(_r,{provider})=>{if(provider==='tencent')throw Error('unused provider invalid');return null;}});
 const result=await run(code);assert.equal(await run(code),result);
 assert.equal(run.reuseStats().decisionComputations,1);assert.equal(run.reuseStats().patternComputations,1);
 assert.equal(run.reuseStats().historyAdapterCalls,0);assert.equal(run.reuseStats().evidenceRevisionFailures,2);
});

test('B26 changed observed prices cannot reuse a result under an unchanged directory or claimed hash',async()=>{
 let price=10;const {run}=runner({readStored:(_r,_s,{provider})=>({stock:provider==='eastmoney'?{...stock,bars:[{...bar,close:price}]}:null,observationHash:h})});
 const first=await run(code);price=10.5;const second=await run(code);
 assert.notEqual(second,first);assert.equal(second.stock.bars[0].close,10.5);assert.equal(run.reuseStats().decisionComputations,2);
});
test('B26 calendar, stored native inputs and close-member revisions each invalidate only the local result reuse',async()=>{
 for(const kind of ['calendar','workspace','member']){
  let revision=0;
  const {run}=runner({calendar:()=>({tradeDates:revision&&kind==='calendar'?[]:[day]}),
   readWorkspace:()=>({selectedRun:kind==='workspace'?{symbol:code,provider:'eastmoney',tradeDate:day,asOf:at,recordedAt:at,nativeInputs:{fourteen:{symbol:code,date:day,knownAt:at,source:'v6.close-watch',stock:{limitUpCount:revision+1}}}}:null}),
   closeMember:()=>kind==='member'?{knownAt:at,level:revision+1}:null});
  const first=await run(code);revision++;const second=await run(code);assert.notEqual(second,first,kind);
  assert.equal(run.reuseStats().decisionComputations,2,kind);assert.equal(run.reuseStats().historyAdapterCalls,0,kind);
  if(kind==='calendar')assert.deepEqual(second.tradeDates,[]);
 }
});
test('B26 a first history retention becoming visible after the fetch clock still reuses one computation',async()=>{
 let now=at,stored=null,writtenAt=0;
 const {run}=runner({clock:()=>now,canPersist:()=>true,
  readStored:(_r,_s,{provider,asOf})=>({stock:provider==='eastmoney'&&asOf>=writtenAt?stored:null,observationHash:stored?h:null}),
  fetchHistory:async()=>({status:'observed-unverified',stock:structuredClone(stock),priceBasis:'unadjusted',units:{volume:'shares'},retrievedAt:now}),
  retain:(_r,{stock:input})=>{writtenAt=now+=10;stored=structuredClone(input);return {stock:stored,observationHash:h};}});
 const first=await run(code);assert.equal(await run(code),first);
 assert.equal(run.reuseStats().historyAdapterCalls,1);assert.equal(run.reuseStats().decisionComputations,1);
 assert.equal(run.reuseStats().cacheHits,1);
});
test('B26 a newly unreadable observation is counted as input-validation failure, not a cache hit or extra computation',async()=>{
 let bad=false;const {run}=runner({readStored:(_r,_s,{provider})=>{if(bad)throw Error('original observation integrity rejected');return {stock:provider==='eastmoney'?stock:null};}});
 await run(code);bad=true;await assert.rejects(run(code),/integrity/);
 const stats=run.reuseStats();assert.equal(stats.inputValidationFailures,1);assert.equal(stats.decisionComputations,1);assert.equal(stats.cacheHits,0);
});
test('B26 advancing only the request clock keeps the same effective input reusable',async()=>{
 const {run,setNow}=runner();const first=await run(code);setNow(at+1000);
 assert.equal(await run(code),first);assert.equal(run.reuseStats().decisionComputations,1);
});
test('B26 detaches the input snapshot before asynchronous dispatch without mutating the source',async()=>{
 const shared=structuredClone(stock),{run}=runner({readStored:(_r,_s,{provider})=>({stock:provider==='eastmoney'?shared:null})});
 const pending=run(code);shared.bars[0].close=10.5;
 assert.equal((await pending).stock.bars[0].close,10);assert.equal((await run(code)).stock.bars[0].close,10.5);
 assert.equal(shared.bars[0].close,10.5);assert.equal(run.reuseStats().decisionComputations,2);
});

test('B26 fetched-name fallback consumes the same captured close member and counts every read',async()=>{
 let memberReads=0;const {run}=runner({readStored:()=>null,closeMember:()=>{memberReads++;return {name:'captured member',knownAt:at};},
  fetchHistory:async()=>({status:'observed-unverified',stock:{...structuredClone(stock),name:null},priceBasis:'unadjusted',units:{volume:'shares'},retrievedAt:at})});
 const result=await run(code);assert.equal(result.name,'captured member');
 assert.equal(memberReads,run.reuseStats().closeMemberReaderCalls);assert.equal(memberReads,2);
 assert.equal(run.reuseStats().historyAdapterCalls,1);assert.equal(run.reuseStats().decisionComputations,1);
});
