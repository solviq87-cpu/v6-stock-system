#!/usr/bin/env node
'use strict';
// #168 C37 / FD155-157 / SYS06. Use the repository's accepted isolated
// current-quote example. Preserve day, code, score, plan and scan settings.
// No interface, supplier, notification or account is contacted.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict'),os=require('node:os');
const load=require('node:module').createRequire(path.resolve('server.js'));
const {buildDecisionCenter}=load('./src/core/decision-center');
const {dailyReview,freezeBoard}=load('./src/core/daily-pick-review');
const gate=load('./src/core/quote-observation-view').quoteUseEligibility;
const fixture=fs.readFileSync(path.resolve('tests/phase4-decision-current-quote-lineage.test.js'),'utf8');
const start=fixture.indexOf('const day='),end=fixture.indexOf('function latest(',start);
assert.ok(start>0&&end>start);
const {currentState,day,now}=Function(fixture.slice(start,end)+'\nreturn {currentState,day,now}')();
const original=currentState().decisionQuotes[0];

const probes={canTrade:{canTrade:false},canNotify:{canNotify:false}};
for(const k of ['firstKnownAt','availableAt','capturedAt','knownAt','recordedAt','revisedAt','retrievedAt','quoteAvailableAt'])probes[k]={[k]:now+1};
for(const k of ['validUntil','expiresAt','withdrawnAt','revokedAt','quoteWithdrawnAt','quoteRevokedAt'])probes[k]={[k]:now-1};
for(const k of ['revoked','withdrawn','partial','delayed','isStale','suspended','sourceConflict'])probes[k]={[k]:true};
for(const k of ['status','state','feedStatus','quoteMissingReason'])probes[k]={[k]:'withdrawn'};
for(const k of ['quality','feed']){
 for(const [field,value] of Object.entries({canNotify:false,canTrade:false,revoked:true,status:'withdrawn',
    receivedAt:now+1,firstKnownAt:now+1,revisedAt:now+1,validUntil:now-1,quoteAt:now-1,
    code:'600002',symbol:'600002',quoteSource:'eastmoney',tradeDate:'2026-11-24'}))
    probes[k+'.'+field]={[k]:{[field]:value}};
}

const browse=()=>import(require('node:url').pathToFileURL(path.resolve('public/nova/decision-model.mjs')).href);
(async()=>{
 const s=currentState(),out=await buildDecisionCenter(s,{now});
 const {readDecisionBoard}=await browse();

 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-c37-'));
 let id=0;
 function probe(b) {
  const root=path.join(dir,'picks'+id++);
  const cfg={root,workspaceRoot:path.join(dir,'research'),day,authorize:()=>true,now};
  let frozen;
  try{frozen=freezeBoard(root,b,cfg);}catch{}
  if(frozen){
   const r=dailyReview({...cfg,now:now+1});
   const pick=r.rows.find(x=>x.role==='selected');
   assert.equal(pick.freezeHash,frozen.hash);assert.equal(pick.decisionId,out.cards[0].decisionId);
  }
  const client=readDecisionBoard(b,{now:now+1});
  return {frozen:!!frozen,displayed:client.cards.length>0};
 }
 try {
  const legacy=structuredClone(out);delete legacy.decisionEntries;delete legacy.decisionLedger;
  const redacted=structuredClone(out);delete redacted.reviewControls;delete redacted.reviewStudy;
  for(const good of [out,legacy])assert.deepEqual(probe(good),{displayed:true,frozen:true});
  assert.equal(readDecisionBoard(redacted,{now}).cards.length,1);
  const edits={};
  for(const [label,patch] of Object.entries(probes))for(const slot of ['ledgerBasis','entry']){
   edits[slot+'.'+label]=b=>{
    const e=b.decisionEntries[0];
    Object.assign(slot==='entry'?e:e.quoteBasis,patch);
   };
  }
  for(const [key,value] of Object.entries({code:'600002',price:10.1,quoteAt:original.quoteAt-1,receivedAt:now,source:'sina',mode:'replay'})){
   edits['ledgerBasis.'+key]=b=>b.decisionEntries[0].quoteBasis[key]=value;
  }
  Object.assign(edits,{
   missing:b=>b.decisionEntries=[],
   extra:b=>b.decisionEntries.push(structuredClone(b.decisionEntries[0])),
   other:b=>b.decisionEntries[0].code='600002',
   otherId:b=>b.decisionEntries[0].decisionId='f'.repeat(64),
   unqualified:b=>b.decisionEntries[0].qualified=false,
   otherDay:b=>b.decisionEntries[0].day='2026-11-24',
   rejected:b=>b.decisionEntries[0].status='rejected'
  });
  const hits={frozen:[],displayed:[]};
  for(const [key,edit] of Object.entries(edits)){
   const broken=structuredClone(out);edit(broken);
   const r=probe(broken);
   for(const k of Object.keys(hits))if(r[k])hits[k].push(key);
  }
  const counts=Object.fromEntries(Object.entries(hits).map(([k,v])=>[k,v.length]));
  console.log(JSON.stringify({isolated:true,controls:3,negative:Object.keys(edits).length,counts,hits}));
  if(counts.frozen||counts.displayed)process.exitCode=1;
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
