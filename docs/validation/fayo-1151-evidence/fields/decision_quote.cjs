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
const probes={};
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
const controls={clean:s=>{},known:s=>s.decisionQuotes[0].firstKnownAt=now,
 feed:s=>s.decisionQuotes[0].feed={symbol:original.code,quoteAt:original.quoteAt,quoteSource:original.quoteSource,tradeDate:day},
 retry:s=>s.decisionQuotes.push({...original,receivedAt:now}),
 superseded:s=>s.decisionQuotes.push({...original,quoteAt:original.quoteAt-1,withdrawn:true})};
const variants={
 single:(s,q)=>s.decisionQuotes[0]=q,
 sameLast:(s,q)=>s.decisionQuotes.push(q),
 sameFirst:(s,q)=>s.decisionQuotes.unshift(q),
 strategy:(s,q,patch)=>Object.assign(s.pool[0],patch)
};
async function run(s){
 const immutable=JSON.stringify(s),out=await buildDecisionCenter(s,{now});
 assert.equal(JSON.stringify(s),immutable);
 if(!out.cards.length)return false;
 assert.equal(out.cards.length,1);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-c37-')),root=path.join(dir,'picks');
 try{
  const cfg={root,workspaceRoot:path.join(dir,'research'),day,authorize:()=>true};
  const freeze=freezeBoard(root,out,{now,authorize:cfg.authorize});
  const q=dailyReview({...cfg,now:now+1});
  const row=q.rows.find(r=>r.role==='selected');
  assert.equal(q.status,'selected');
  assert.equal(row.code,original.code);assert.equal(row.price,original.price);
  assert.equal(row.freezeHash,freeze.hash);assert.equal(row.decisionId,out.cards[0].decisionId);
  assert.equal(row.quoteAt,original.quoteAt);assert.equal(q.counts.pending,1);
  assert.equal(q.counts.observed,0);
  return true;
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
(async()=>{
 for(const [label,edit] of Object.entries(controls)){
  const s=currentState();edit(s);assert.equal(await run(s),true,label);
 }
 let tested=0,admitted=0;
 const leaked={};
 for(const [mode,edit] of Object.entries(variants)){
  const missed=[];
  for(const [label,patch] of Object.entries(probes)){
   const q={...original,...patch};
   assert.equal(gate(q,now).canNotify,false,'expected source veto '+label);
   const s=currentState();edit(s,q,patch);
   if(await run(s))missed.push(label);
   tested++;
  }
  admitted+=missed.length;leaked[mode]=missed;
 }
 console.log(JSON.stringify({isolated:true,controls:Object.keys(controls).length,negative:tested,
   affected:admitted,leaked},null,2));
 if(admitted)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
