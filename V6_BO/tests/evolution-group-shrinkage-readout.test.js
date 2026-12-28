'use strict';
// Isolated in-memory source-contract cohort fixtures. These are never appended
// to an archive and never used for a market-performance or authority claim.
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const V=require('../src/core/research-stage4-validation-review');
const G=require('../src/core/research-group-learning');
const S=require('../src/core/research-workspace-store');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const SYSTEMS=['fourteen','bazi','gpt','python'];
const LEGACY_IDS=['E04','E05','E06','E08','F01','F02','F04','F05','F08'];
// sha256 of JSON.stringify(all nine legacy items) produced by HEAD fcd69aa on
// the exact cohorts() fixture below. Comparing the complete serialization is a
// field-by-field equality check, not a spot check of a few statuses.
const LEGACY_FINGERPRINT='79f724cfdf5468de773a94b9fdcc09116367a4ef6ef6cb4080e5e8aa7bf5d449';
const dates=[];for(let i=0;dates.length<200;i++){const d=new Date(Date.UTC(2025,0,2+i));if(![0,6].includes(d.getUTCDay()))dates.push(d.toISOString().slice(0,10));}
const at=i=>Date.parse(dates[i]+'T16:30:00+08:00'),asOf=at(199);
function cohorts(){
 const costFingerprint=hash('same-cost'),scopeFingerprint=hash('same-universe'),groups=[];
 for(let k=0;k<3;k++){
  const provider=['tencent','eastmoney','native-replay'][k],regime='regime-'+k;
  const versions=Object.fromEntries(SYSTEMS.map((system,j)=>[system,'v'+k+'-'+j]));
  // Same identity rule as cohortInput(): sha256([provider,regime,5,cost,scope,versions]).
  const id=hash([provider,regime,5,costFingerprint,scopeFingerprint,versions]),rows=[];
  for(let j=0;j<30;j++){
   const i=k*40+j,verdicts=Object.fromEntries(SYSTEMS.map((system,x)=>[system,(i*3+x+k)%7<(k+2)?'pass':'fail']));
   rows.push({symbol:'600'+String(k).padStart(3,'0'),signalDate:dates[i],entryDate:dates[i+1],exitDate:dates[i+6],
    outcomeKnownAt:at(i+6),priceReturnPct:j%2?4:-2,netReturnPct:j%2?3.5:-2.5,sampleWeight:1+(j%3),
    verdicts,evidence:SYSTEMS.map((system,x)=>hash(['evidence',k,j,x]))});
  }
  groups.push({id,provider,regime,horizon:5,costFingerprint,scopeFingerprint,versions,rows});
 }
 return {asOf,horizon:5,groups,exclusions:null};
}
const review=c=>V.buildStage4ValidationReview(c===null?{asOf}:{cohorts:c,asOf});
const byId=(r,id)=>r.items.find(x=>x.taskId===id);
const legacy=r=>r.items.filter(x=>LEGACY_IDS.includes(x.taskId));
const FLAGS=['canTrain','canTrade','canNotify','productionWeightsChanged','autoPromotion','independentEffectVerified'];
function assertFlags(x){assert.equal(x.researchOnly,true);for(const f of FLAGS)assert.equal(x[f],false,f);}
const shrinkInput=c=>c.groups.map(g=>{
 let successes=0,trials=0;
 for(const row of g.rows)for(const system of SYSTEMS){trials++;if(row.verdicts[system]==='pass')successes++;}
 return {id:g.id,successes,trials};
});
const pointsOf=c=>c.groups.flatMap(g=>g.rows).map(row=>({day:row.signalDate,value:row.netReturnPct}));

test('E03/E07 join TASKS, every task gets a real item, and the nine original taskIds keep their order',async()=>{
 assert.deepEqual(V.TASKS,['E03','E04','E05','E06','E07','E08','F01','F02','F04','F05','F08']);
 assert.deepEqual(V.TASKS.filter(x=>LEGACY_IDS.includes(x)),LEGACY_IDS);
 const r=await review(cohorts());
 assert.equal(r.items.length,V.TASKS.length);assert.ok(r.items.every(Boolean),'no undefined item in items:TASKS.map(byId.get)');
 assert.deepEqual(r.items.map(x=>x.taskId),V.TASKS);
 assert.equal(byId(r,'E03').status,'descriptive-group-shrinkage');
 assert.equal(byId(r,'E07').status,'descriptive-weighted-estimate-comparison');
 for(const x of r.items)assertFlags(x);assertFlags(r);
});

test('E03 reads the original verdict counts and matches hierarchicalShrinkage field by field',async()=>{
 const c=cohorts(),before=JSON.stringify(c),r=await review(c),e=byId(r,'E03');
 const direct=G.hierarchicalShrinkage(shrinkInput(c));
 assert.equal(direct.status,'ok');assert.equal(e.metrics.grandRate,direct.grandRate);assert.equal(e.metrics.tau2,direct.tau2);
 assert.deepEqual(e.metrics.groups,direct.groups.map(g=>({id:g.id,trials:g.trials,successes:g.successes,rawRate:g.rawRate,lambda:g.lambda,shrunkRate:g.shrunkRate,note:g.note})));
 assert.deepEqual(e.metrics.systems,SYSTEMS);
 assert.equal(e.metrics.sourceFingerprint,S.digest(c.groups));
 assert.equal(e.metrics.shrinkageInputFingerprint,S.digest(shrinkInput(c)));
 assert.equal(e.inputKnownAt,Math.max(...c.groups.flatMap(g=>g.rows.map(row=>row.outcomeKnownAt))));
 assert.equal(e.evidenceIds.length,Math.min(200,new Set(c.groups.flatMap(g=>g.rows.flatMap(row=>row.evidence))).size));
 assert.ok(direct.tau2>0,'the fixture keeps distinct group rates, so shrinkage is not degenerate');
 assert.ok(e.metrics.groups.some(g=>g.lambda>0&&g.lambda<1));
 assert.ok(e.limits.join('').includes('不是成功率')&&e.limits.join('').includes('不补造'));
 assert.equal(e.metrics.scoreIsProbability,undefined);
 assert.equal(JSON.stringify(c),before,'the review never mutates the original cohorts');
});

test('E07 keeps equal/decay/explicit side by side and each ok mode matches weightedEstimate directly',async()=>{
 const c=cohorts(),r=await review(c),e=byId(r,'E07'),points=pointsOf(c);
 assert.equal(e.metrics.modes.length,3);
 assert.deepEqual(e.metrics.modes.map(x=>x.mode),['equal','decay','explicit']);
 assert.equal(e.metrics.halfLifeDays,20);assert.equal(e.metrics.halfLifeDaysMax,90);
 assert.ok(e.limits.join('').includes('时间衰减仅是训练假设，须固定参数后分时期评估'));
 const explicit=points.map((p,i)=>({...p,weight:c.groups.flatMap(g=>g.rows)[i].sampleWeight}));
 const expected=[G.weightedEstimate(points,{mode:'equal'}),G.weightedEstimate(points,{mode:'decay',halfLifeDays:20}),G.weightedEstimate(explicit,{mode:'explicit'})];
 for(const [i,mode] of e.metrics.modes.entries()){
  assert.equal(mode.status,'ok');assert.equal(mode.estimate,expected[i].estimate,mode.mode);
  assert.equal(mode.effectiveN,expected[i].effectiveN,mode.mode);assert.equal(mode.n,expected[i].n,mode.mode);
  assert.equal(mode.halfLifeDays,expected[i].halfLifeDays,mode.mode);assert.equal(mode.note,expected[i].note,mode.mode);
  assert.equal(mode.reason,null);
 }
 assert.equal(e.metrics.modes[1].note,'时间衰减仅是训练假设，须固定参数后分时期评估');
 assert.equal(e.metrics.pointsFingerprint,S.digest(points));
 assert.equal(e.metrics.originalExplicitWeightsSupplied,true);
 assert.equal(e.inputKnownAt,Math.max(...c.groups.flatMap(g=>g.rows.map(row=>row.outcomeKnownAt))));
 const capped=await V.buildStage4ValidationReview({cohorts:c,asOf,decayHalfLifeDays:100000});
 assert.equal(byId(capped,'E07').metrics.halfLifeDays,20,'an out-of-cap tunable value falls back to the fixed assumption');
 assert.equal(byId(capped,'E07').metrics.modes[1].estimate,e.metrics.modes[1].estimate);
 assert.equal(capped.inputFingerprint,r.inputFingerprint);
});

test('an absent original explicit weight stays unknown instead of manufacturing one',async()=>{
 const c=cohorts();for(const g of c.groups)for(const row of g.rows)delete row.sampleWeight;
 const r=await review(c),e=byId(r,'E07');
 assert.equal(e.status,'descriptive-weighted-estimate-comparison');
 assert.equal(e.metrics.modes.length,3);assert.equal(e.metrics.originalExplicitWeightsSupplied,false);
 assert.equal(e.metrics.modes[2].mode,'explicit');assert.equal(e.metrics.modes[2].status,'unknown');
 assert.equal(e.metrics.modes[2].reason,'no-original-explicit-sample-weight');
 for(const key of ['estimate','effectiveN','n','halfLifeDays','note'])assert.equal(e.metrics.modes[2][key],null);
 assert.equal(byId(r,'E03').status,'descriptive-group-shrinkage');
});

test('missing cohorts, tampered group identity, duplicate signalDate and future knownAt keep both items unknown',async()=>{
 const reasons=new Set(['original-common-cohorts-not-supplied','common-cohort-identity-unconfirmed','common-cohort-row-unconfirmed']);
 const cases=[
  ['missing-cohorts',null],
  ['tampered-group-identity',c=>{c.groups[0].versions.gpt='different';return c;}],
  ['duplicate-signalDate',c=>{c.groups[0].rows.push(structuredClone(c.groups[0].rows[0]));return c;}],
  ['future-outcomeKnownAt',c=>{c.groups[0].rows[0].outcomeKnownAt=asOf+1;return c;}],
  ['duplicate-group',c=>{c.groups.push(structuredClone(c.groups[0]));return c;}]
 ];
 for(const [name,mutate] of cases){
  const c=mutate===null?null:mutate(cohorts()),r=await review(c);
  for(const id of ['E03','E07']){
   const x=byId(r,id);assert.equal(x.status,'unknown',name+':'+id);
   assert.ok(reasons.has(x.reason),name+':'+id+' reason='+x.reason);
   assert.equal(x.metrics,null,name+':'+id+' must not fill unknown with zero metrics');
   assertFlags(x);
  }
  assert.equal(legacy(r).length,9,name);
 }
});

test('fewer than two source-checked groups, or an E07 duplicate day, is explicitly unknown',async()=>{
 const one=cohorts();one.groups=[one.groups[0]];
 const r=await review(one),e=byId(r,'E03');
 assert.equal(e.status,'unknown');assert.equal(e.reason,'insufficient-original-common-cohort-groups');assert.equal(e.metrics,null);
 assert.equal(byId(r,'E07').status,'descriptive-weighted-estimate-comparison','one cohort group can still supply a weighted daily series');
 const moved=cohorts();moved.groups[1].rows[0].signalDate=moved.groups[0].rows[0].signalDate;
 const q=await review(moved);
 assert.equal(byId(q,'E07').status,'unknown');assert.equal(byId(q,'E07').reason,'duplicate-signal-day');
 assert.equal(byId(q,'E07').metrics,null);
});

test('the nine original items are byte-for-byte identical to the HEAD baseline and all capability flags stay false',async()=>{
 const r=await review(cohorts()),nine=legacy(r);
 assert.equal(nine.length,9);
 assert.deepEqual(nine.map(x=>x.taskId),LEGACY_IDS);
 assert.equal(hash(JSON.parse(JSON.stringify(nine))),LEGACY_FINGERPRINT);
 assert.equal(byId(r,'F04').status,'descriptive-paired-review');
 assert.equal(byId(r,'E04').status,'unknown');
 for(const x of nine)assertFlags(x);
 assert.match(r.inputFingerprint,/^[a-f0-9]{64}$/);
 assert.equal((await review(cohorts())).inputFingerprint,r.inputFingerprint,'the original inputFingerprint computation is untouched');
});

test('an exhausted validation budget makes E03/E07 unknown without dropping any task',async()=>{
 const r=await V.buildStage4ValidationReview({cohorts:cohorts(),asOf,deadlineAt:Date.now()-1});
 assert.equal(r.items.length,V.TASKS.length);assert.deepEqual(r.items.map(x=>x.taskId),V.TASKS);
 assert.equal(byId(r,'E03').reason,'validation-budget-exhausted');assert.equal(byId(r,'E07').reason,'validation-budget-exhausted');
 assert.equal(byId(r,'F04').reason,'validation-budget-exhausted');
 for(const x of r.items)assertFlags(x);
});
