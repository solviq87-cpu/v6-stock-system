import test from 'node:test';
import assert from 'node:assert/strict';
import {projectReadinessDiagnostics as project,marketTransportMetrics} from '../public/nova/readiness-diagnostics.mjs';
const now=10000;
function fixture(){
 const components=[{id:'quotes',status:'missing-data',lastAttemptAt:100,lastSuccessAt:null}],dependencies=[{id:'external',ready:false}];
 const rows=[{scope:'component',componentId:'quotes',gapId:'component:quotes:DATA_GAP',kind:'evidence-needed',reasonCode:'DATA_GAP',nextActionCode:'MATCH_EXISTING_EVIDENCE',lastAttemptAt:100,lastSuccessAt:null,dispatchAllowed:false},{scope:'dependency',componentId:'external',gapId:'dependency:external:EXTERNAL_ACCEPTANCE_UNVERIFIED',kind:'external-acceptance',reasonCode:'EXTERNAL_ACCEPTANCE_UNVERIFIED',nextActionCode:'OBTAIN_EXTERNAL_ACCEPTANCE',lastAttemptAt:null,lastSuccessAt:null,dispatchAllowed:false}];
 return {protocol:'fayo-system-readiness-v1',schemaVersion:1,readOnly:true,canTrade:false,canNotify:false,writesAccount:false,version:'v1',instanceRole:'primary',asOf:9000,components,dependencies,evidenceGapLedger:{schemaVersion:1,scope:'existing-system-readiness-receipts',asOf:9000,instanceRole:'primary',actualDispatch:false,canTrade:false,canNotify:false,productionCertified:false,gapCount:2,componentCount:1,dependencyCount:1,observedNormal:0,externalReady:0,rows,counts:{'evidence-needed':1,'verification-needed':0,'recovery-needed':0,'configuration-required':0,'historical-only':0,conflict:0,'not-owner':0,'external-acceptance':1}}};
}
test('original readiness gap is bound to its components, external dependencies and time',()=>{const r=project(fixture(),{now,expectedVersion:'v1'});assert.equal(r.status,'observed');assert.equal(r.ageMs,1000);assert.equal(r.gaps.rows.length,2);assert.equal(r.components[0].lastSuccessAt,null);});
test('old schema, unauthorized capability, version or future clock cannot display normal',()=>{for(const [key,value,expected]of [['schemaVersion',2,'unsupported-contract'],['canTrade',true,'unsupported-contract'],['writesAccount',true,'unsupported-contract'],['version','v2','version-mismatch'],['asOf',10001,'clock-unverified']]){const f=fixture();f[key]=value;assert.equal(project(f,{now,expectedVersion:'v1'}).status,expected);}});
test('duplicates and malformed component status invalidate original receipt',()=>{const f=fixture();f.components.push(f.components[0]);assert.equal(project(f,{now}).status,'invalid-evidence');f.components.pop();f.components[0].status='healthy';assert.equal(project(f,{now}).status,'invalid-evidence');});
test('missing or mismatched ledger does not become a false zero',()=>{for(const mutate of [f=>delete f.evidenceGapLedger,f=>f.evidenceGapLedger.asOf--,f=>f.evidenceGapLedger.gapCount=0,f=>f.evidenceGapLedger.counts.conflict=1,f=>f.evidenceGapLedger.rows[0].dispatchAllowed=true,f=>f.evidenceGapLedger.rows[0].lastAttemptAt=99,f=>f.evidenceGapLedger.rows[0].componentId='other']){const f=fixture();mutate(f);const r=project(f,{now});assert.equal(r.status,'observed');assert.equal(r.gaps,null);}});
test('private raw values and unrecognized trace values are not projected',()=>{const f=fixture();f.secret='never-output';f.components[0].label='never-output';f.components[0].lastSuccessAt=10001;f.runtimeTrace={scope:'this-process-observed-stages',active:2,dropped:-1,evicted:0,diagnosticIssues:{status:'untrusted'},timingBreakdown:{status:'observed'},secret:'never-output'};const r=project(f,{now});assert.equal(r.components[0].lastSuccessAt,null);assert.equal(r.trace.dropped,null);assert.equal(r.trace.issueStatus,null);assert.doesNotMatch(JSON.stringify(r),/never-output/);});

test('V3 static requirements reuse the existing readiness response without becoming runtime acceptance',async()=>{
 const {createRequire}=await import('node:module'),require=createRequire(import.meta.url);
 const {buildSystemReadiness}=require('../src/core/system-readiness');
 const original=buildSystemReadiness({now:9000,version:'v1'}),copy=buildSystemReadiness({now:9000,version:'v1'});
 const f=fixture();f.requirementMapping=original.requirementMapping;
 const r=project(f,{now});assert.equal(r.requirementMapping.rows.length,32);
 assert.equal(r.requirementMapping.completionRate,null);assert.equal(r.requirementMapping.effectiveTaskDenominator,null);
 assert.ok(r.requirementMapping.rows.every(row=>row.status==='unverified'));
 original.requirementMapping.rows[0].title='changed-local-copy';
 assert.notEqual(copy.requirementMapping.rows[0].title,'changed-local-copy');
 assert.equal(original.canTrade,false);assert.equal(original.canNotify,false);assert.equal(original.writesAccount,false);
});
test('forged V3 completion and invalid cross-references never create green progress',async()=>{
 const {createRequire}=await import('node:module'),require=createRequire(import.meta.url);
 const mapping=require('../src/core/system-readiness').buildSystemReadiness({now:9000}).requirementMapping;
 for(const mutate of [m=>m.completionRate=100,m=>m.productionCertified=true,m=>m.rows[0].status='ACCEPTED',m=>m.rows[0].governanceIds=[51],m=>m.rows[1].id='V3-M01',m=>m.moduleCount=0]){
  const f=fixture();f.requirementMapping=structuredClone(mapping);mutate(f.requirementMapping);
  const r=project(f,{now});assert.equal(r.status,'observed');assert.equal(r.requirementMapping,null);assert.equal(r.gaps.rows.length,2);
 }
});
test('V3 mapping projection drops unrecognized private values',async()=>{
 const {createRequire}=await import('node:module'),require=createRequire(import.meta.url);
 const f=fixture();f.requirementMapping=require('../src/core/system-readiness').buildSystemReadiness({now:9000}).requirementMapping;
 f.requirementMapping.secret='private-value-never-copy';f.requirementMapping.rows[0].token='private-value-never-copy';
 assert.doesNotMatch(JSON.stringify(project(f,{now})),/private-value-never-copy/);
});

test('C12 keeps incomplete transport clocks and contradictory counts unknown',()=>{
 const m={provider:'tencent',scope:'this-governor-instance-since-start',
  starts:{complete:false,durationMs:50000,count:128},
  recent:{count:2,completed:1,completionPct:50,consecutiveFailures:1,queueP95Ms:73,
   transportP95Ms:210,transferP95Ms:187,transferSamples:1}};
 const row={provider:'tencent',measurement:m};
 const read=()=>Object.fromEntries(marketTransportMetrics(row));
 m.circuit={openings:0};m.historyCircuit={openings:2};
 assert.equal(read()['供应商整体熔断次数'],'0');
 const partial=read();
 assert.equal(partial['窗口内实际发起'],'未知');
 assert.equal(partial['发起至传输回调 P95'],'未知');
 assert.equal(partial['提交至发起 P95'],'73 毫秒');
 assert.equal(partial['发起至结束 P95'],'210 毫秒');
 m.recent.transferSamples=2;
 assert.equal(read()['发起至传输回调 P95'],'187 毫秒');
 assert.equal(marketTransportMetrics({...row,provider:'sina'}),null);
 m.recent.completed=3;
 assert.equal(marketTransportMetrics(row),null);
});
