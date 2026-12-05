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
