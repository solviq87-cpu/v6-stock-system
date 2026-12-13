'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {assessDtlDataReceiptReadiness,executeDtlIncrementalRerun}
 =require('../src/core/dtl-data-receipt-readiness');
const {runAgent,readAgentStatus,validateConfig}
 =require('../src/core/factor-research-agent');
const asOf=Date.parse('2026-12-13T12:00:00+08:00');
const H=n=>String(n).padStart(64,'a').slice(0,64).replace(/a/g,()=>'abcdef0123'[n%10]);
const env=(n,extra={})=>({source:'dat-owner',datasetId:'ds-'+n,receiptHash:H(n),
 knownAt:asOf-2000,recordedAt:asOf-1000,coverageStart:'2026-12-01',
 coverageEnd:'2026-12-11',denominator:100,observedCount:95,...extra});
const admission={authorized:true,researchOnly:true,canTrade:false};
const readyEvidence=(detail='research-use')=>({
 'source-scope-receipt':env(1,{licenseScope:detail,priceBasis:'unadjusted'}),
 'fund-flow-receipt':env(2,{unit:'cny',scope:'all-a'})});
function tmp(t,prefix){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),prefix));
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 return dir;
}

test('executor retry re-dispatches only keys that never completed',async t=>{
 const dir=tmp(t,'dtl-retry-'),journalDir=path.join(dir,'journal');
 const current=assessDtlDataReceiptReadiness({asOf,evidence:readyEvidence()});
 let sourceCalls=0,fundCalls=0;
 const first=await executeDtlIncrementalRerun({previous:null,current,
  consumers:{'source-scope-receipt':()=>{sourceCalls++;return{status:'ok'};}},
  admission,journalDir,now:asOf});
 assert.equal(first.status,'completed-with-failures');
 assert.equal(first.actualDispatch,true);
 assert.deepEqual(first.results.map(r=>[r.key,r.status]),
  [['source-scope-receipt','completed'],['fund-flow-receipt','missing-consumer']]);
 // Consumer registers later: scheduled retry dispatches only the missing
 // key; the completed consumer is never dispatched twice for one plan.
 const second=await executeDtlIncrementalRerun({previous:null,current,
  consumers:{'source-scope-receipt':()=>{sourceCalls++;},
   'fund-flow-receipt':()=>{fundCalls++;return{status:'ok'};}},
  admission,journalDir,now:asOf+1000});
 assert.equal(second.status,'completed');
 assert.equal(second.attempt,2);
 assert.deepEqual(second.retriedKeys,['fund-flow-receipt']);
 assert.equal(sourceCalls,1);assert.equal(fundCalls,1);
 const names=fs.readdirSync(journalDir).sort();
 assert.ok(names.some(n=>n.includes('-attempt-2.json')),names.join(','));
 // Fully sealed now: replay dispatches nothing.
 const third=await executeDtlIncrementalRerun({previous:null,current,
  consumers:{'fund-flow-receipt':()=>{fundCalls++;}},
  admission,journalDir,now:asOf+2000});
 assert.equal(third.status,'already-executed');
 assert.equal(third.priorStatus,'completed');
 assert.equal(third.actualDispatch,false);
 assert.equal(fundCalls,1);
});

test('interrupted retry attempt fails closed without dispatch',async t=>{
 const dir=tmp(t,'dtl-retry-crash-'),journalDir=path.join(dir,'journal');
 const current=assessDtlDataReceiptReadiness({asOf,evidence:readyEvidence()});
 const first=await executeDtlIncrementalRerun({previous:null,current,
  consumers:{},admission,journalDir,now:asOf});
 assert.equal(first.status,'completed-with-failures');
 assert.equal(first.actualDispatch,false);
 // Simulate a crash after the attempt-2 intent was persisted.
 const {planDtlIncrementalRerun}=require('../src/core/dtl-data-receipt-readiness');
 const fp=planDtlIncrementalRerun(null,current).planFingerprint;
 const crypto=require('node:crypto');
 const body={schemaVersion:1,mode:'v6-dtl-rerun-attempt-plan',
  planFingerprint:fp,attempt:2,plannedAt:asOf+1,retrySubset:[],
  consumerMapping:[],acceptanceClaimed:false,canTrade:false,researchOnly:true};
 const sealedBody={...body,fingerprint:crypto.createHash('sha256')
  .update(JSON.stringify(body)).digest('hex')};
 fs.writeFileSync(path.join(journalDir,
  `dtl-rerun-plan-${fp}-attempt-2.json`),JSON.stringify(sealedBody),
  {mode:0o600});
 let calls=0;
 const blocked=await executeDtlIncrementalRerun({previous:null,current,
  consumers:{'source-scope-receipt':()=>{calls++;}},
  admission,journalDir,now:asOf+2000});
 assert.equal(blocked.status,'interrupted-plan-requires-audit');
 assert.equal(blocked.actualDispatch,false);
 assert.equal(calls,0);
});

function agentSetup(t,{withEvidence=true}={}){
 const dir=tmp(t,'dtl-agent-');
 const cycle={schemaVersion:1,mode:'v6-factor-daily-research-cycle',
  researchOnly:true,canTrade:false};
 for(const key of ['historyFile','picksFile','factorsFile','marketFile',
  'captureDir','trackingDir','manifestFile','neutralDir','modelDir'])
  cycle[key]=path.join(dir,key+(key.endsWith('File')?'.json':''));
 const evidenceFile=path.join(dir,'dtl-evidence.json');
 if(withEvidence)fs.writeFileSync(evidenceFile,JSON.stringify(
  {schemaVersion:1,mode:'v6-dtl-rerun-evidence',evidence:readyEvidence()}),
  {mode:0o600});
 const outputDir=path.join(dir,'agent');
 const config={schemaVersion:1,mode:'v6-factor-research-agent',
  researchOnly:true,canTrade:false,cycle,outputDir,
  dtlRerun:{schemaVersion:1,mode:'v6-dtl-rerun-schedule',evidenceFile,
   journalDir:path.join(outputDir,'dtl-rerun-journal'),admission}};
 return{dir,config,evidenceFile,outputDir};
}

test('scheduled agent entry plans, dispatches, journals, reverifies, advances state',async t=>{
 const{config,evidenceFile,outputDir}=agentSetup(t);
 assert.equal(validateConfig(config),config);
 let calls=0;
 const consumers={'source-scope-receipt':()=>{calls++;return{status:'ok'};},
  'fund-flow-receipt':()=>{calls++;return{status:'ok'};}};
 // Preview: plan only, zero writes anywhere.
 const preview=runAgent(config,{now:asOf,dtlConsumers:consumers});
 assert.equal(preview.dtlRerunStatus,'preview-plan-ready');
 assert.equal(preview.dtlActualDispatch,false);
 assert.equal(fs.existsSync(outputDir),false);
 assert.equal(calls,0);
 // Apply (research source needs-data, rerun still runs): real dispatch.
 const applied=await runAgent(config,{apply:true,now:asOf,
  dtlConsumers:consumers});
 assert.equal(applied.status,'needs-data');
 assert.equal(applied.dtlRerunStatus,'completed');
 assert.equal(applied.dtlActualDispatch,true);
 assert.equal(applied.dtlStateAdvanced,true);
 assert.equal(applied.dtlReverified,true);
 assert.equal(calls,2);
 const journal=fs.readdirSync(path.join(outputDir,'dtl-rerun-journal'));
 assert.ok(journal.some(n=>n.startsWith('dtl-rerun-plan-')),journal.join(','));
 assert.ok(journal.some(n=>n.startsWith('dtl-rerun-result-')));
 assert.ok(journal.includes('dtl-rerun-state.json'));
 // Status heartbeat surfaces the sealed dtl outcome.
 const status=readAgentStatus(outputDir);
 assert.equal(status.dtlRerunStatus,'completed');
 assert.equal(status.dtlActualDispatch,true);
 // Unchanged evidence: no re-dispatch.
 const again=await runAgent(config,{apply:true,now:asOf+60000,
  dtlConsumers:consumers});
 assert.equal(again.status,'unchanged');
 assert.equal(calls,2);
 // Corrected original (content change, same ready status) re-triggers.
 fs.writeFileSync(evidenceFile,JSON.stringify({schemaVersion:1,
  mode:'v6-dtl-rerun-evidence',evidence:readyEvidence('research-use-v2')}),
  {mode:0o600});
 const corrected=await runAgent(config,{apply:true,now:asOf+120000,
  dtlConsumers:consumers});
 assert.equal(corrected.dtlRerunStatus,'completed');
 assert.equal(corrected.dtlActualDispatch,true);
 assert.equal(calls,3); // only source-scope content changed
});

test('missing consumer stays truthful, state held, next schedule retries',async t=>{
 const{config,outputDir}=agentSetup(t);
 const first=await runAgent(config,{apply:true,now:asOf,dtlConsumers:{}});
 assert.equal(first.dtlRerunStatus,'completed-with-failures');
 assert.equal(first.dtlActualDispatch,false);
 assert.equal(first.dtlStateAdvanced,false);
 assert.equal(fs.existsSync(path.join(outputDir,'dtl-rerun-journal',
  'dtl-rerun-state.json')),false);
 // Same perception, consumers now registered: retry is not swallowed by
 // the unchanged-replay guard.
 let calls=0;
 const second=await runAgent(config,{apply:true,now:asOf+60000,
  dtlConsumers:{'source-scope-receipt':()=>{calls++;},
   'fund-flow-receipt':()=>{calls++;}}});
 assert.equal(second.dtlRerunStatus,'completed');
 assert.equal(second.dtlActualDispatch,true);
 assert.equal(second.dtlStateAdvanced,true);
 assert.equal(calls,2);
});

test('missing evidence blocks only the rerun and is surfaced, never dispatched',async t=>{
 const{config}=agentSetup(t,{withEvidence:false});
 const applied=await runAgent(config,{apply:true,now:asOf,dtlConsumers:{}});
 assert.equal(applied.status,'needs-data');
 assert.equal(applied.dtlRerunStatus,'evidence-missing');
 assert.equal(applied.dtlActualDispatch,false);
 assert.equal(applied.dtlStateAdvanced,false);
 const preview=runAgent(config,{now:asOf+60000,dtlConsumers:{}});
 assert.equal(preview.dtlRerunStatus,'evidence-missing');
});

test('dtlRerun config rejects code injection and path escapes',t=>{
 const{config,dir}=agentSetup(t);
 const bad=structuredClone(config);
 bad.dtlRerun.consumers={'source-scope-receipt':'evil'};
 assert.throws(()=>validateConfig(bad));
 const escape=structuredClone(config);
 escape.dtlRerun.journalDir=path.join(dir,'outside-journal');
 assert.throws(()=>validateConfig(escape));
 const noAdmission=structuredClone(config);
 noAdmission.dtlRerun.admission={authorized:false,researchOnly:true,
  canTrade:false};
 assert.throws(()=>validateConfig(noAdmission));
});
