'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),P=require('../src/core/research-problem-intake');
const asOf=Date.parse('2026-11-20T15:30:00+08:00'),validUntil=asOf+86400000;
const refs=e=>e.map(({forecastId,horizon,outcomeRunId})=>({forecastId,horizon,outcomeRunId})).sort((a,b)=>a.forecastId.localeCompare(b.forecastId)||a.horizon-b.horizon);
const mk=(x,originDate,targetDate)=>({forecastId:x.repeat(64),horizon:1,outcomeRunId:(x==='a'?'c':'d').repeat(64),modelKey:'e'.repeat(64),provider:'eastmoney',pointKind:'point',symbol:'600001',originDate,targetDate,inputFingerprint:'f'.repeat(64),outcomeKnownAt:Date.parse(targetDate+'T15:30:00+08:00'),absoluteError:2,naiveError:1});
function fixture(){
 const sourceEvidence=[mk('a','2026-11-16','2026-11-17'),mk('b','2026-11-18','2026-11-19')],hypothesis='检验原预测误差';
 return {mode:'forecast-problem-intake-v1',schemaVersion:1,objective:'forecast-error-vs-naive-v1',asOf,validUntil,hypothesis,sourceEvidence,
  evidenceFingerprint:S.digest(sourceEvidence),problemKey:S.digest({mode:'forecast-problem-intake-v1',objective:'forecast-error-vs-naive-v1',modelKey:'e'.repeat(64),provider:'eastmoney',horizon:1,pointKind:'point'}),
  requestFingerprint:S.digest({evidence:refs(sourceEvidence),hypothesis,validUntil}),evidenceIndependentTargetDays:2,...S.FLAGS,statisticalAdvantageVerified:false,experimentBudget:20,baseline:'same-input-last-observed-close',costScope:'price-error-not-execution-return',canTrain:false,autoPromotion:false};
}
const reseal=x=>{x.evidenceFingerprint=S.digest(x.sourceEvidence);x.requestFingerprint=S.digest({evidence:refs(x.sourceEvidence),hypothesis:x.hypothesis,validUntil:x.validUntil});};
test('D08 archived research identity and authority are checked before readback, with original files unchanged',t=>{
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-d08-'));fs.chmodSync(parent,0o700);t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
 const cases=[
  ['valid',true,x=>{}],
  ['hypothesis',false,x=>x.hypothesis='different hypothesis'],
  ['fingerprint',false,x=>x.requestFingerprint='1'.repeat(64)],
  ['deadline',false,x=>x.validUntil+=1000],
  ['unsafe',false,x=>{x.hypothesis='token: synthetic-placeholder';reseal(x);}],
  ['untrimmed',false,x=>{x.hypothesis+=' ';reseal(x);}],
  ['evidence',false,x=>{x.sourceEvidence[0].outcomeRunId='2'.repeat(64);x.evidenceFingerprint=S.digest(x.sourceEvidence);}],
  ['overlap',false,x=>{x.sourceEvidence[1].originDate='2026-11-17';reseal(x);}],
  ['count',false,x=>x.evidenceIndependentTargetDays=10],
  ['training',false,x=>x.canTrain=true],
  ['promotion',false,x=>x.autoPromotion=true],
  ['independence',false,x=>x.statisticalIndependenceCertified=true]
 ];
 for(const [name,accepted,mutate] of cases){
  const root=path.join(parent,name),data=fixture();mutate(data);
  const e=S.appendEvent(root,'diagnostic',data,{requestId:'synthetic_'+name,now:asOf});
  const file=path.join(root,String(e.sequence).padStart(6,'0')+'.json'),before=fs.readFileSync(file);
  if(accepted){
   const v=P.readResearchProblems(root,{asOf:asOf+1000});
   assert.equal(v.rows.length,1);assert.equal(v.rows[0].problemId,e.hash);assert.equal(v.rows[0].hypothesis,data.hypothesis);assert.equal(v.rows[0].productionApproved,false);
  }else assert.throws(()=>P.readResearchProblems(root,{asOf:asOf+1000}),err=>err.code==='PROBLEM_ARCHIVE',name);
  assert.deepEqual(fs.readFileSync(file),before);
 }
});
