'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const load=import('../public/nova/native-experiment-summary.mjs');
const asOf=Date.parse('2026-12-04T16:00:00+08:00');
const flags={researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false};
const record={...flags,experimentId:'stored_case',recordedAt:asOf-1000,status:'archived-result-not-recomputed',reason:'原完整报告只读展示',initialCash:1000000,registrationId:'a'.repeat(64),resultId:'b'.repeat(64),programFingerprint:'c'.repeat(64),terminalCounts:{completed:1,failed:0}};
const fixture=()=>({...flags,schemaVersion:1,mode:'native-experiment-history-readonly',asOf,historicalOnly:true,rankingAuthorized:false,autoPromotion:false,verifiedLive:false,total:1,offset:0,limit:20,rows:[structuredClone(record)],orphanTerminalCount:0,unsupportedRecordCount:0,unresolvedScopeCount:0,requestedSymbol:null,storageAvailability:'verified'});
test('missing or contradictory archive authority produces an unknown summary rather than an empty success',async()=>{
 const {projectNativeExperimentSummary:p}=await load;
 for(const input of [null,{}, {...fixture(),canTrade:true},{...fixture(),canNotify:true},{...fixture(),accountMutated:true},{...fixture(),rankingAuthorized:true},{...fixture(),autoPromotion:true},{...fixture(),verifiedLive:true}]){
  const r=p(input,asOf);assert.equal(r.status,'unavailable');assert.equal(r.total,null);assert.deepEqual(r.rows,[]);
 }
});
test('a valid archived experiment remains unverified and renders only original bounded summary fields',async()=>{
 const {projectNativeExperimentSummary:p}=await load,input=fixture(),before=structuredClone(input),r=p(input,asOf);
 assert.equal(r.rows[0].label,'已归档，未认证');assert.equal(r.rows[0].initialCash,1000000);
 assert.equal(r.rows[0].failedCount,0);assert.equal(r.rows[0].registrationId,record.registrationId);
 assert.equal(r.rows[0].resultId,record.resultId);assert.deepEqual(input,before);
 assert.equal(Object.hasOwn(r.rows[0],'returnPct'),false);assert.equal(Object.hasOwn(r,'report'),false);
});
test('default UI never touches a supplied full report or account contents',async()=>{
 const {projectNativeExperimentSummary:p}=await load,input=fixture();
 Object.defineProperty(input,'report',{get(){throw Error('full report must not be read');}});
 Object.defineProperty(input.rows[0],'accounts',{get(){throw Error('accounts must not be read');}});
 assert.equal(p(input,asOf).rows[0].label,'已归档，未认证');
});
test('future or unsafe individual records stay visible as unknown and expose no capital or favorable result',async()=>{
 const {projectNativeExperimentSummary:p}=await load;
 for(const patch of [{recordedAt:asOf+1},{canTrade:true},{canNotify:true},{productionWeightsChanged:true},{rankingAuthorized:true},{accountMutated:true}]){
  const input=fixture();Object.assign(input.rows[0],patch);const row=p(input,asOf).rows[0];
  assert.equal(row.label,'原记录待核验');assert.equal(row.initialCash,null);assert.equal(row.resultId,null);assert.equal(row.experimentId,null);
 }
});
test('catalogue cutoff and explicit security scope cannot silently become latest or all securities',async()=>{
 const {projectNativeExperimentSummary:p}=await load;
 for(const patch of [{asOf:asOf+1},{requestedSymbol:'bad'},{requestedSymbol:600000},{requestedSymbol:undefined}])assert.equal(p({...fixture(),...patch},asOf).status,'unavailable');
 assert.equal(p({...fixture(),requestedSymbol:'600000'},asOf).requestedSymbol,'600000');
});
test('bad count and page shapes are rejected while genuine zero counts remain zero',async()=>{
 const {projectNativeExperimentSummary:p}=await load;
 for(const patch of [{total:0},{total:'1'},{limit:51},{offset:-1},{rows:new Array(21).fill(record)}])assert.equal(p({...fixture(),...patch},asOf).status,'unavailable');
 const input=fixture();input.orphanTerminalCount='0';const r=p(input,asOf);assert.equal(r.orphanTerminalCount,null);assert.equal(r.unsupportedRecordCount,0);
});
test('registration, failure and conflicting terminal states never receive an invented running or successful label',async()=>{
 const {projectNativeExperimentSummary:p}=await load;
 for(const [status,label] of [['registered-no-terminal-evidence','仅见登记'],['failed-stop-and-review','失败，待复核'],['conflicting-terminal-evidence','完成与失败记录冲突'],['ambiguous-experiment-identity','实验身份冲突']]){
  const input=fixture();input.rows[0].status=status;const r=p(input,asOf).rows[0];assert.equal(r.label,label);assert.equal(r.resultId,null);
 }
});
test('unlinked evidence is not described as an empty experiment history',async()=>{
 const {projectNativeExperimentSummary:p}=await load,input={...fixture(),total:0,rows:[]};
 assert.equal(p(input,asOf).status,'empty');input.orphanTerminalCount=1;assert.equal(p(input,asOf).status,'unresolved');
});
test('unknown row protocol and invalid values remain unknown rather than fallback performance',async()=>{
 const {projectNativeExperimentSummary:p}=await load,input=fixture();
 Object.assign(input.rows[0],{status:'future-success-protocol',initialCash:0,registrationId:'bad',reason:'x'.repeat(10000),terminalCounts:{completed:'1',failed:null}});
 const row=p(input,asOf).rows[0];assert.equal(row.label,'原记录待核验');assert.equal(row.initialCash,null);assert.equal(row.registrationId,null);assert.equal(row.completedCount,null);assert.equal(row.failedCount,null);assert.equal(row.reason.length,600);
});
test('page controls require an explicit supported workspace page contract; old summaries remain readable',async()=>{
 const {projectNativeExperimentSummary:p}=await load;
 assert.equal(p(fixture(),asOf).canPage,false);
 assert.equal(p({...fixture(),pagingSupported:true},asOf).canPage,true);
 for(const pagingSupported of ['true',1,{},false])assert.equal(p({...fixture(),pagingSupported},asOf).canPage,false);
 assert.equal(p({...fixture(),pagingSupported:true,limit:50},asOf).canPage,false);
});

test('missing storage is not verified zero; legacy records remain readable without claiming integrity',async()=>{
 const {projectNativeExperimentSummary:p}=await load,empty={...fixture(),total:0,rows:[],pagingSupported:true};
 const missing=p({...empty,storageAvailability:'not-present'},asOf);
 assert.equal(missing.status,'unavailable');assert.equal(missing.total,null);assert.equal(missing.storageAvailability,'not-present');assert.equal(missing.canPage,false);
 assert.equal(p(empty,asOf).status,'empty');
 assert.equal(p({...fixture(),storageAvailability:'not-present'},asOf).status,'unavailable');
 for(const storageAvailability of ['unknown',null,false,undefined])assert.equal(p({...fixture(),storageAvailability},asOf).status,'unavailable');
 const legacy={...fixture()};delete legacy.storageAvailability;
 assert.equal(p(legacy,asOf).status,'observed');assert.equal(p(legacy,asOf).storageAvailability,null);
 assert.equal(p({...legacy,total:0,rows:[]},asOf).status,'unavailable');
 assert.equal(p({...legacy,total:0,rows:[],orphanTerminalCount:1},asOf).status,'unresolved');
});
test('unknown issue counts never become an all-clear empty catalogue',async()=>{
 const {projectNativeExperimentSummary:p}=await load,input={...fixture(),total:0,rows:[]};
 for(const key of ['orphanTerminalCount','unsupportedRecordCount','unresolvedScopeCount']){
  for(const v of [null,undefined,'0',-1,2001]){const r=p({...input,[key]:v},asOf);assert.equal(r.status,'unresolved');assert.equal(r[key],null);}
 }
});
test('page cardinality and explicit hasMore must match original total and offset',async()=>{
 const {projectNativeExperimentSummary:p}=await load,input={...fixture(),pagingSupported:true};
 for(const patch of [{total:24,rows:[]},{total:24,rows:[record]},{hasMore:true},{hasMore:'false'},{offset:1,rows:[record]}]){
  const r=p({...input,...patch},asOf);assert.equal(r.status,'unavailable');assert.equal(r.canPage,false);
 }
 const final=p({...input,total:24,offset:20,rows:Array(4).fill(record),hasMore:false},asOf);
 assert.equal(final.rows.length,4);assert.equal(final.hasMore,false);assert.equal(final.canPage,true);
 const past=p({...input,total:13,offset:20,rows:[],hasMore:false},asOf);
 assert.equal(past.status,'observed');assert.equal(past.rows.length,0);assert.equal(past.canPage,true);
});

test('D06 paused, resumed and conflicting lifecycle states display their stored meaning without implying success',async()=>{
 const {projectNativeExperimentSummary:p}=await load;
 for(const [status,label] of [['paused-before-replay','已暂停，尚未回放'],['resumed-no-terminal-evidence','已恢复，结果待核验'],['conflicting-lifecycle-evidence','暂停与恢复记录冲突']]){
  const input=fixture();input.rows[0].status=status;input.orphanLifecycleCount=0;
  const result=p(input,asOf);assert.equal(result.rows[0].label,label);assert.equal(result.rows[0].resultId,null);assert.equal(result.orphanLifecycleCount,0);
 }
});
test('D06 orphan or invalid lifecycle counts cannot turn into an empty all-clear archive',async()=>{
 const {projectNativeExperimentSummary:p}=await load,input={...fixture(),total:0,rows:[]};
 assert.equal(p({...input,orphanLifecycleCount:1},asOf).status,'unresolved');
 for(const orphanLifecycleCount of [null,'0',-1,undefined]){
  const result=p({...input,orphanLifecycleCount},asOf);assert.equal(result.status,'unresolved');assert.equal(result.orphanLifecycleCount,null);
 }
 assert.equal(p(input,asOf).status,'empty');
});
