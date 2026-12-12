'use strict';
// Explicit isolated source-contract fixtures, never market-performance claims.
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const V=require('../src/core/research-stage4-validation-review'),Original=require('../src/core/evolution-research-statistics');
const {feedbackFixture}=require('./helpers/intelligence-feedback-fixture');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const SYSTEMS=['fourteen','bazi','gpt','python'];
function cohorts(){
 const dates=[];for(let i=0;dates.length<50;i++){const d=new Date(Date.UTC(2025,0,2+i));if(![0,6].includes(d.getUTCDay()))dates.push(d.toISOString().slice(0,10));}
 const at=i=>Date.parse(dates[i]+'T16:30:00+08:00'),rows=[];
 for(let i=0;i<30;i++)for(let symbol of ['600000','600001'])for(let j=0;j<4;j++)rows.push({system:SYSTEMS[j],symbol,signalDate:dates[i],entryDate:dates[i+1],exitDate:dates[i+6],signalAt:at(i),recordedAt:at(i)+1,outcomeKnownAt:at(i+6),
  provider:'tencent',priceBasis:'unadjusted',version:'original-contract-v1',regime:'repair',horizon:5,costFingerprint:hash('same-cost'),scopeFingerprint:hash('same-universe'),
  verdict:j===0||i%3===j?'pass':'fail',status:'paper-estimate',priceReturnPct:i%2?4:-2,netReturnPct:i%2?3.5:-2.5,runId:hash([symbol,i])});
 const asOf=at(45),result=Original.commonCohorts(rows,{asOf,horizon:5});assert.equal(result.groups.length,1);return {result,asOf};
}
test('F04/F05/F08 reuse original source-checked same-candidate cohort with real zero exposure differences',async()=>{
 const {result,asOf}=cohorts(),before=JSON.stringify(result);const r=await V.buildStage4ValidationReview({cohorts:result,asOf,code:'600000'});
 assert.deepEqual(r.items.map(x=>x.taskId),V.TASKS);for(const id of ['F04','F05','F08']){const t=r.items.find(x=>x.taskId===id);assert.equal(t.status,'descriptive-paired-review');assert.equal(t.metrics.groups.length,3);assert.equal(t.metrics.groups[0].candidates,60);assert.equal(t.metrics.groups[0].signalDays,30);assert.equal(t.metrics.groups[0].result.status,'ok');assert.equal(t.independentEffectVerified,false);}
 const cluster=r.items.find(x=>x.taskId==='F05').metrics.groups[0].result;assert.equal(cluster.rows,60);assert.equal(cluster.clusters,30);assert.equal(cluster.crossDayIndependenceVerified,false);
 assert.equal(JSON.stringify(result),before);assert.equal(r.canTrade,false);assert.equal(r.productionWeightsChanged,false);
 for(const id of ['E06','F01','F02']){const t=r.items.find(x=>x.taskId===id);assert.equal(t.status,'unknown');assert.equal(t.metrics.adopted,false);}
});
test('mismatched cost/version/source or duplicated candidate invalidates the complete paired study rather than cherry picking',async()=>{
 for(const kind of ['duplicate','future','verdict','version','evidence']){
  const {result,asOf}=cohorts();if(kind==='duplicate')result.groups[0].rows.push(structuredClone(result.groups[0].rows[0]));if(kind==='future')result.groups[0].rows[0].outcomeKnownAt=asOf+1;
  if(kind==='verdict')result.groups[0].rows[0].verdicts.bazi='unknown';if(kind==='version')result.groups[0].versions.gpt='different';if(kind==='evidence')result.groups[0].rows[0].evidence[0]=null;
  const r=await V.buildStage4ValidationReview({cohorts:result,asOf});for(const id of ['F04','F05','F08'])assert.equal(r.items.find(x=>x.taskId===id).status,'unknown',kind);
 }
});
test('E04/E08 actually execute original numeric settlement fit and scorer without mutating the archive',async()=>{
 const {state,now}=await feedbackFixture(),before=JSON.stringify(state);const r=await V.buildStage4ValidationReview({archive:state,asOf:now,code:'600000'});
 const m=r.items.find(x=>x.taskId==='E04'),d=r.items.find(x=>x.taskId==='E08');assert.equal(m.status,'original-numeric-missingness-reviewed');assert.ok(m.metrics.trainingRows>=30);assert.equal(m.metrics.scoreIsProbability,false);
 assert.ok(m.metrics.probes.length);assert.ok(m.metrics.probes.every(x=>x.missingScore===null&&x.missing.includes(x.factorId)));assert.equal(d.status,'original-numeric-fence-reviewed');assert.equal(d.metrics.checks[0].inDistribution,true);
 assert.equal(JSON.stringify(state),before);assert.equal(r.items.find(x=>x.taskId==='E05').reason,'no-visible-original-frozen-learning-candidate');
 const changed=structuredClone(state),current=changed.checks.filter(x=>x.code==='600000').at(-1);current.factorObservations['TL-01'].value=1000;
 const q=await V.buildStage4ValidationReview({archive:changed,asOf:now,code:'600000'}),ood=q.items.find(x=>x.taskId==='E08');assert.equal(ood.metrics.checks[0].inDistribution,false);assert.equal(ood.metrics.checks[0].fallback,'original-rules');
 assert.deepEqual(ood.metrics.fences,d.metrics.fences,'a current unlabelled extreme cannot refit the training fence');assert.notEqual(q.inputFingerprint,r.inputFingerprint);
});
test('later unobserved checks cannot alter historical effective input or source-model result',async()=>{
 const {state,now}=await feedbackFixture(),r=await V.buildStage4ValidationReview({archive:state,asOf:now,code:'600000'}),changed=structuredClone(state);
 const c=structuredClone(changed.checks.at(-1));c.id='later-check';c.createdAt=new Date(now+86400000).toISOString();c.asOf=c.createdAt;c.factorObservations['TL-01'].value=1000;changed.checks.push(c);
 const q=await V.buildStage4ValidationReview({archive:changed,asOf:now,code:'600000'});assert.equal(q.inputFingerprint,r.inputFingerprint);assert.deepEqual(q.items.find(x=>x.taskId==='E08'),r.items.find(x=>x.taskId==='E08'));
});
test('definition drift is unknown, teaching archives are not a training sample, and explicit resource limits remain visible',async()=>{
 const {state,now}=await feedbackFixture(),changed=structuredClone(state),c=changed.checks.filter(x=>x.code==='600000').at(-1);c.factorObservations['TL-01'].unit='CNY';
 const r=await V.buildStage4ValidationReview({archive:changed,asOf:now,code:'600000'});const check=r.items.find(x=>x.taskId==='E08').metrics.checks[0];assert.equal(check.status,'unknown-definition-drift');assert.equal(check.inDistribution,null);
 const demo=await V.buildStage4ValidationReview({archive:{...state,scope:'demo'},asOf:now,code:'600000'});assert.equal(demo.items.find(x=>x.taskId==='E04').status,'unknown');
 await assert.rejects(()=>V.buildStage4ValidationReview({events:Array(2001).fill({}),asOf:now}),/范围/);assert.equal(r.limits.numericRows,2000);
 const expired=await V.buildStage4ValidationReview({archive:state,asOf:now,code:'600000',deadlineAt:Date.now()-1});assert.equal(expired.items.find(x=>x.taskId==='E04').reason,'validation-budget-exhausted');
});
test('E05 reuses an actual original frozen candidate and never chooses an interaction by final-test outcomes',async()=>{
 const {state}=await feedbackFixture();for(const [i,c] of state.checks.entries())c.factorObservations['ZJ-01'].value=(i%7)*4+Number(c.code.at(-1))**2;
 const {learningAction}=await import('../public/nova/shortline/learning.mjs');
 const c=learningAction(state,'learn:candidate'),asOf=Date.now(),r=await V.buildStage4ValidationReview({archive:state,validationArchive:{candidates:state.candidates,versions:state.versions},asOf,code:'600000'});
 const e=r.items.find(x=>x.taskId==='E05');assert.equal(e.status,'descriptive-frozen-candidate-comparison',JSON.stringify(e));assert.equal(e.metrics.candidates[0].result.status,'ok');assert.equal(e.metrics.candidates[0].result.selected,false,'an evaluated train-rejected interaction remains a descriptive comparison');assert.equal(e.metrics.candidates[0].originalValidationFingerprint,c.validationFingerprint);assert.equal(e.metrics.candidates[0].independentTestVerified,false);assert.equal(e.metrics.candidates[0].registeredBeforeTest,false);assert.equal(e.metrics.candidates[0].result.split.test,c.counts[2],'all original first-test-entry-day candidates must remain in the frozen test');
 const changed=structuredClone(state);for(const t of changed.trades)if(t.date>=c.validationEnd){t.exitPrice=t.entryPrice*1.1;t.pnl=10;}
 const q=await V.buildStage4ValidationReview({archive:changed,validationArchive:{candidates:changed.candidates,versions:changed.versions},asOf,code:'600000'}),a=e.metrics.candidates[0].result,b=q.items.find(x=>x.taskId==='E05').metrics.candidates[0].result;
 assert.ok(b,JSON.stringify(q.items.find(x=>x.taskId==='E05')));assert.deepEqual(b.train,a.train);assert.equal(b.selected,a.selected);assert.notDeepEqual(b.test,a.test);
 const withdrawn=structuredClone(state),frozen=Date.parse(c.createdAt),sourceId=c.sourceIds[0],source=withdrawn.trades.find(x=>x.id===sourceId);
 source.planEvidenceReview={status:'revalidated',firstQuarantinedAt:new Date(frozen+1).toISOString(),lastQuarantinedAt:new Date(frozen+2).toISOString(),revalidatedAt:new Date(frozen+3).toISOString()};
 const w=await V.buildStage4ValidationReview({archive:withdrawn,validationArchive:{candidates:withdrawn.candidates,versions:withdrawn.versions},asOf:Date.now(),code:'600000'});
 assert.equal(w.items.find(x=>x.taskId==='E05').status,'unknown');assert.equal(w.items.find(x=>x.taskId==='E05').metrics.candidates[0].reason,'original-candidate-sources-require-revalidation');
});

test('E05 preserves an actual frozen candidate whose original interaction calculation remains unknown',async()=>{
 const {state}=await feedbackFixture();
 for(const c of state.checks){const value=Number(c.code.at(-1))+1;c.factorObservations['TL-01'].value=value;c.factorObservations['ZJ-01'].value=1/value;}
 const {learningAction}=await import('../src/core/shortline/learning.mjs');
 const candidate=learningAction(state,'learn:candidate'),before=JSON.stringify(state);
 assert.deepEqual(candidate.numericModel.parameters.map(p=>p.factorId),['TL-01','ZJ-01']);
 const result=await V.buildStage4ValidationReview({archive:state,validationArchive:{candidates:state.candidates,versions:state.versions},asOf:Date.now(),code:'600000'});
 const e=result.items.find(x=>x.taskId==='E05'),row=e.metrics.candidates[0];
 assert.equal(row.result.status,'unknown');assert.equal(row.result.reason,'constant-interaction-in-train');
 assert.equal(row.status,'unknown');assert.equal(row.reason,row.result.reason);assert.equal(e.status,'unknown');assert.equal(e.reason,row.result.reason);
 assert.equal(row.originalValidationFingerprint,candidate.validationFingerprint);assert.equal(row.sourceRows>60,true);
 assert.equal(row.originalCombination,undefined);assert.equal(row.heldoutAbsICDifference,undefined);
 assert.equal(result.canTrade,false);assert.equal(result.productionWeightsChanged,false);assert.equal(JSON.stringify(state),before);
});
