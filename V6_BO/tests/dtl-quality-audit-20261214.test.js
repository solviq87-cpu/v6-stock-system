'use strict';
// GPT depth-quality audit counter-examples (2026-12-14): returned-failure
// consumers, unsealed journal results, hung consumers, in-flight plans
// and future-dated evidence rows must never read as success.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {assessDtlDataReceiptReadiness,executeDtlIncrementalRerun}
 =require('../src/core/dtl-data-receipt-readiness');
const asOf=Date.parse('2026-12-13T12:00:00+08:00');
const H=n=>String(n).padStart(64,'a').slice(0,64).replace(/a/g,()=>'abcdef0123'[n%10]);
const env=(n,extra={})=>({source:'dat-owner',datasetId:'ds-'+n,receiptHash:H(n),
 knownAt:asOf-2000,recordedAt:asOf-1000,coverageStart:'2026-12-01',
 coverageEnd:'2026-12-11',denominator:100,observedCount:95,...extra});
const admission={authorized:true,researchOnly:true,canTrade:false};
const before=()=>assessDtlDataReceiptReadiness({asOf,evidence:{}});
const after=()=>assessDtlDataReceiptReadiness({asOf,evidence:{
 'fund-flow-receipt':env(2,{unit:'cny',scope:'all-a'}),
 'liquidity-original-receipt':env(9,{unit:'cny',scope:'all-a'})}});
const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'dtl-qa-'));

test('consumer returning failure is failed, never completed',async()=>{
 for(const ret of [{status:'failed',ok:false},{status:'error',success:false},
    {ok:false},false,{status:'blocked'}]){
  const out=await executeDtlIncrementalRerun({previous:before(),current:after(),
   admission,consumers:{'fund-flow-receipt':async()=>ret,
    'liquidity-original-receipt':async()=>({status:'consumed'})}});
  assert.equal(out.status,'completed-with-failures',JSON.stringify(ret));
  assert.equal(out.results.find(r=>r.key==='fund-flow-receipt').status,'failed');
  assert.equal(out.results.find(r=>r.key==='liquidity-original-receipt').status,
   'completed');}
});

test('journal result write failure downgrades completed to journal-blocked',async()=>{
 const dir=tmp();
 const out=await executeDtlIncrementalRerun({previous:before(),current:after(),
  admission,journalDir:dir,consumers:{
   'fund-flow-receipt':async()=>{
    // Sabotage the result path while dispatch is in flight: the plan
    // journal name carries the fingerprint the result file will use.
    const plan=fs.readdirSync(dir).find(f=>f.startsWith('dtl-rerun-plan-'));
    const fp=plan.slice('dtl-rerun-plan-'.length,-'.json'.length);
    fs.mkdirSync(path.join(dir,'dtl-rerun-result-'+fp+'.json'));
    return{status:'consumed'};},
   'liquidity-original-receipt':async()=>({status:'consumed'})}});
 assert.equal(out.journal.resultPersisted,false);
 assert.equal(out.status,'journal-blocked');
});

test('hung consumer requires an audit after timeout; concurrent plan reads in-flight',async()=>{
 let release;const gate=new Promise(r=>{release=r;});
 const run=executeDtlIncrementalRerun({previous:before(),current:after(),
  admission,consumerTimeoutMs:50,consumers:{
   'fund-flow-receipt':async()=>{await gate;return{status:'consumed'};},
   'liquidity-original-receipt':async()=>({status:'consumed'})}});
 const concurrent=await executeDtlIncrementalRerun({previous:before(),
  current:after(),admission,consumers:{}});
 assert.equal(concurrent.status,'in-flight');
 const out=await run;release();
 assert.equal(out.status,'interrupted-plan-requires-audit');
 assert.match(out.results.find(r=>r.key==='fund-flow-receipt').error,
  /consumer-timeout/);
});

test('future-dated series rows are not ready evidence',()=>{
 const r=assessDtlDataReceiptReadiness({asOf,evidence:{
  'index-breadth-same-window':env(4,{coverageStart:'2026-12-01',
   coverageEnd:'2027-01-15',rows:[
    {date:'2026-12-10',advancers:100,decliners:90,turnover:1},
    {date:'2027-01-15',advancers:200,decliners:10,turnover:2}]})}});
 const row=r.rows.find(x=>x.key==='index-breadth-same-window');
 assert.notEqual(row.status,'ready-to-consume');
 assert.ok(row.missing.includes('rows.future-date'),row.missing.join(','));
});

test('H20 label maturing in one day is unknown, never mature-known',()=>{
 const {matchSimilarEntityCandidates}=require('../src/core/similar-entity-query');
 const features=[{name:'trend5',knownAtRequired:true,scale:5}];
 const query={entityType:'market',entityId:'sh-sz-equal-index-context',
  asOf:'2026-11-23',features,labelHorizons:[20]};
 const cand={entityType:'market',entityId:'sh-sz-equal-index-context',
  asOf:'2026-11-10',features:{trend5:{value:-2,knownAt:'2026-11-10'}},
  labels:{20:{value:9,maturedAt:'2026-11-11',knownAt:'2026-11-11'}}};
 const r=matchSimilarEntityCandidates(query,
  {trend5:{value:-2,knownAt:'2026-11-23'}},[cand],{k:1,horizon:20});
 assert.equal(r.neighbours[0].outcome,null);
 assert.equal(r.neighbours[0].labelStatus,'unknown');
 assert.equal(r.prediction,null);
});
