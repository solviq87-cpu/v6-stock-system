'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const S=require('../src/core/research-workspace-store'),D=require('../src/core/research-workspace-decision'),F=require('../src/core/model-forward-evaluation'),W=require('../src/core/research-workspace');
const {fixture,event,dates,at}=require('./helpers/research-workspace-fixtures');
const origin=()=>event(D.buildWorkspaceDecision(fixture()));
function prediction(e=origin(),patch={}){const input=F.prepareInput(e);return {schemaVersion:1,inputFingerprint:input.inputFingerprint,symbol:input.symbol,provider:input.provider,originDate:input.originDate,generatedAt:e.recordedAt+1000,
 model:{id:'M05',revision:'synthetic-only-v1',weightsHash:'a'.repeat(64),trainingCutoff:dates[69],seed:0,temperature:0,sampleCount:5,latencyMs:0},
 forecasts:[{horizon:1,targetDate:dates[71],point:11,quantiles:[{level:.1,value:10},{level:.5,value:11},{level:.9,value:12}]}],...patch};}
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-model-forward-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'workspace');}
// Synthetic receipt dates must also be the wall clock seen by the production
// publication guard. Restore the real clock synchronously even on rejection.
function withForecastClock(clock,fn){const realNow=Date.now;Date.now=clock;try{return fn();}finally{Date.now=realNow;}}
function save(root,e=origin(),p=prediction(e),id='forecast_test_001',now=e.recordedAt+2000){return withForecastClock(()=>now,()=>F.freezeForecast(root,[e],{action:'freeze-forecast',runId:e.hash,requestId:id,prediction:p},{now}));}
test('real publication clock crossing the deadline after staging rejects and leaves no event',t=>{
 const root=setup(t),e=origin(),p=prediction(e),now=e.recordedAt+2000,deadline=F.prepareInput(e).freezeDeadline;
 let clock=now,checks=0;const realNow=Date.now;
 assert.throws(()=>withForecastClock(()=>clock,()=>F.freezeForecast(root,[e],{action:'freeze-forecast',runId:e.hash,requestId:'clock_crossing_001',prediction:p},{now,beforeCommit:()=>{if(++checks===3)clock=deadline;return true;}})),{code:'FORECAST_LATE'});
 assert.equal(checks,3);assert.equal(Date.now,realNow);assert.equal(S.readEvents(F.rootFor(root)).length,0);
 assert.ok(!fs.readdirSync(F.rootFor(root)).some(name=>name.startsWith('.stage-')));
});
test('wall clock rollback refuses publication without changing the forecast archive',t=>{
 const root=setup(t),e=origin(),p=prediction(e),now=e.recordedAt+2000;let clock=now,checks=0;
 assert.throws(()=>withForecastClock(()=>clock,()=>F.freezeForecast(root,[e],{action:'freeze-forecast',runId:e.hash,requestId:'clock_rollback_001',prediction:p},{now,beforeCommit:()=>{if(++checks===2)clock=now-1;return true;}})),{code:'FORECAST_TIME'});
 assert.equal(S.readEvents(F.rootFor(root)).length,0);
});
test('forecast input binds exact frozen identity, calendar and closed prices, without copying holdings or factor defaults',()=>{
 const e=origin(),input=F.prepareInput(e);assert.equal(input.runId,e.hash);assert.equal(input.originDate,dates[70]);assert.equal(input.targets[0].targetDate,dates[71]);assert.equal(input.freezeDeadline,at(71,'09:30'));assert.match(input.inputFingerprint,/^[a-f0-9]{64}$/);
 assert.ok(!Object.hasOwn(input,'conditions'));assert.ok(!Object.hasOwn(input,'positions'));const changed=structuredClone(e);changed.data.bars.at(-1).close+=.01;assert.notEqual(F.prepareInput(changed).inputFingerprint,input.inputFingerprint);
});
test('GET with no forecasts creates no private directories',t=>{
 const root=setup(t),r=F.evaluationView(root,[origin()],{asOf:at(70)});assert.equal(r.status,'available');assert.equal(r.total,0);assert.equal(fs.existsSync(F.rootFor(root)),false);
});
test('explicit forecasts persist separately, preserve zero and replay only after actual receipt',t=>{
 const root=setup(t),e=origin(),p=prediction(e);p.forecasts[0].point=0;p.forecasts[0].quantiles=[];
 const saved=save(root,e,p);assert.equal(saved.ok,true);assert.equal(S.readEvents(F.rootFor(root))[0].data.model.seed,0);assert.equal(S.readEvents(F.rootFor(root))[0].data.forecasts[0].point,0);assert.equal(fs.existsSync(root),false);
 assert.equal(F.evaluationView(root,[e],{asOf:e.recordedAt+1999}).total,0);assert.equal(F.evaluationView(root,[e],{asOf:e.recordedAt+2000}).total,1);
 assert.equal(F.evaluationView(root,[e],{asOf:e.recordedAt+2000}).groups[0].pending,1);
});
test('idempotent retry after deadline returns original prediction; same-ID different payload cannot replace it',t=>{
 const root=setup(t),e=origin(),p=prediction(e),a=save(root,e,p);const reused=save(root,e,p,'forecast_test_001',at(72));assert.equal(a.forecastId,reused.forecastId);assert.equal(reused.reused,true);
 p.forecasts[0].point=12;assert.throws(()=>save(root,e,p),/请求ID/);assert.equal(S.readEvents(F.rootFor(root)).length,1);
});
for(const defect of ['foreign-symbol','foreign-provider','foreign-input','future-generation','before-input','late-receipt','training-future','negative-price','quantile-cross','quantile-duplicate','future-label','duplicate-horizon'])test('rejects '+defect+' without storing an experiment',t=>{
 const root=setup(t),e=origin(),p=prediction(e);let now=e.recordedAt+2000;
 if(defect==='foreign-symbol')p.symbol='600001';if(defect==='foreign-provider')p.provider='eastmoney';if(defect==='foreign-input')p.inputFingerprint='b'.repeat(64);
 if(defect==='future-generation')p.generatedAt=now+1;if(defect==='before-input')p.generatedAt=e.recordedAt-1;if(defect==='late-receipt')now=at(71,'09:30');if(defect==='training-future')p.model.trainingCutoff=dates[71];
 if(defect==='negative-price')p.forecasts[0].point=-1;if(defect==='quantile-cross')p.forecasts[0].quantiles[2].value=9;if(defect==='quantile-duplicate')p.forecasts[0].quantiles[1].level=.1;
 if(defect==='future-label')p.forecasts[0].targetDate=dates[72];if(defect==='duplicate-horizon')p.forecasts.push(p.forecasts[0]);
 assert.throws(()=>save(root,e,p,'forecast_test_001',now));assert.equal(S.readEvents(F.rootFor(root)).length,0);
});
test('point, naive/drift and pinball losses use real post-receipt close; interval coverage is not a win probability',t=>{
 const root=setup(t),e=origin(),p=prediction(e);save(root,e,p);
 const later=event(D.buildWorkspaceDecision(fixture({index:71})),2),r=F.evaluationView(root,[e,later],{asOf:at(71)}),row=r.rows[0],actual=later.data.bars.at(-1).close;
 assert.equal(row.actual,actual);assert.equal(row.absoluteError,Math.abs(actual-11));assert.ok(Math.abs(row.naiveError-.01)<1e-10);assert.equal(row.covered,true);assert.ok(Math.abs(row.nominalCoveragePct-80)<1e-9);
 const expected=(.1*(actual-10)+(.5-1)*(actual-11)+(.9-1)*(actual-12))/3;assert.ok(Math.abs(row.pinballLoss-expected)<1e-10);
 assert.equal(r.groups[0].status,'insufficient-independent-samples');assert.equal(r.groups[0].meanIntervalWidth,2);assert.equal(r.canTrade,false);assert.equal(r.groups[0].costReportsVerified,false);assert.equal(row.outcomeRunId,later.hash);
 assert.equal(F.evaluationView(root,[e,later],{asOf:at(71,'14:00')}).groups[0].pending,1);
});
test('mature missing prices and zero-volume observations remain in the denominator',t=>{
 const root=setup(t),e=origin();save(root,e);let r=F.evaluationView(root,[e],{asOf:at(71)});assert.equal(r.groups[0].missing,1);assert.equal(r.groups[0].mae,null);
 const later=event(D.buildWorkspaceDecision(fixture({index:71})),2);later.data.bars.at(-1).volume=0;r=F.evaluationView(root,[e,later],{asOf:at(71)});assert.equal(r.groups[0].invalid,1);assert.equal(r.groups[0].matured,0);
});
test('later price correction is visible but cannot rewrite the first observed evaluation',t=>{
 const root=setup(t),e=origin();save(root,e);const first=event(D.buildWorkspaceDecision(fixture({index:71})),2),revision=structuredClone(first);revision.hash='c'.repeat(64);revision.recordedAt++;revision.data.bars.at(-1).close+=.1;
 const before=F.evaluationView(root,[e,first],{asOf:at(71)}),after=F.evaluationView(root,[e,first,revision],{asOf:at(71)+1});assert.equal(after.rows[0].actual,before.rows[0].actual);assert.equal(after.rows[0].absoluteError,before.rows[0].absoluteError);assert.equal(after.rows[0].revisedOutcome,true);assert.equal(after.groups[0].revisedOutcomes,1);
});
test('same model/day repeats do not create independent samples, and filtering does not reclassify a repeat',t=>{
 const root=setup(t),e=origin();save(root,e);save(root,e,prediction(e),'forecast_test_002',e.recordedAt+3000);const later=event(D.buildWorkspaceDecision(fixture({index:71})),2);
 let r=F.evaluationView(root,[e,later],{asOf:at(71)});assert.equal(r.groups[0].total,2);assert.equal(r.groups[0].matured,1);assert.equal(r.groups[0].repeated,1);
 r=F.evaluationView(root,[e,later],{asOf:at(71),symbol:'600001'});assert.equal(r.groups.length,0);assert.equal(r.rows.length,0);
});
test('corrupt forecast archive fails closed while the original workspace remains untouched',t=>{
 const root=setup(t),e=origin();S.appendEvent(root,'analysis',e.data,{requestId:'original_run_001',now:e.recordedAt});save(root,e);const file=path.join(F.rootFor(root),'000001.json');fs.appendFileSync(file,'tamper');
 const r=F.evaluationView(root,[e],{asOf:at(71)});assert.equal(r.status,'unavailable');assert.equal(r.groups.length,0);assert.equal(S.readEvents(root).length,1);
});
test('model comparison uses the intersection of exact input/target/horizon, with no cross-universe ranking',t=>{
 const root=setup(t),e=origin(),a=prediction(e),b=prediction(e);b.model.id='M01';b.forecasts[0].point=11.5;
 save(root,e,a,'pair_forecast_001');save(root,e,b,'pair_forecast_002',e.recordedAt+3000);
 const later=event(D.buildWorkspaceDecision(fixture({index:71})),2),r=F.evaluationView(root,[e,later],{asOf:at(71)});assert.equal(r.pairs.rows.length,1);assert.equal(r.pairs.rows[0].samples,1);assert.equal(r.pairs.rows[0].profitComparison,null);assert.equal(r.pairs.rows[0].independenceCertified,false);
 const other=event(D.buildWorkspaceDecision(fixture({symbol:'600001'})),3),p=prediction(other);p.model.id='M02';save(root,other,p,'pair_forecast_003',e.recordedAt+4000);const different=F.evaluationView(root,[e,other,later,event(D.buildWorkspaceDecision(fixture({index:71,symbol:'600001'})),4)],{asOf:at(71)});assert.equal(different.pairs.rows.length,1);
});
test('paired errors disclose each side’s full frozen and observed denominators',t=>{
 const root=setup(t),e=origin(),a=prediction(e),b=prediction(e);
 b.model.id='challenger';
 save(root,e,a,'coverage_base_001');
 save(root,e,b,'coverage_pair_002',e.recordedAt+3000);
 const other=event(D.buildWorkspaceDecision(fixture({symbol:'600001'})),3);
 save(root,other,prediction(other),'coverage_base_003',e.recordedAt+4000);
 const later=event(D.buildWorkspaceDecision(fixture({index:71})),2);
 const report=F.evaluationView(root,[e,other,later],{asOf:at(71)});
 const [pair]=report.pairs.rows;
 assert.equal(pair.samples,1);
 const sides=new Map([[pair.modelA.id,pair.coverageA],[pair.modelB.id,pair.coverageB]]);
 assert.deepEqual(sides.get(a.model.id),{frozen:2,observed:1,pending:0,missing:1,invalid:0});
 assert.deepEqual(sides.get(b.model.id),{frozen:1,observed:1,pending:0,missing:0,invalid:0});
});
test('sampling parameters form distinct model configurations, while missing training metadata stays unknown',t=>{
 const root=setup(t),e=origin(),a=prediction(e),b=prediction(e);delete a.model.trainingCutoff;b.model.sampleCount=10;
 save(root,e,a,'config_forecast_001');save(root,e,b,'config_forecast_002',e.recordedAt+3000);
 const r=F.evaluationView(root,[e,event(D.buildWorkspaceDecision(fixture({index:71})),2)],{asOf:at(71)});assert.equal(r.groups.length,2);assert.ok(r.groups.some(g=>g.trainingCoverage==='unknown'));assert.ok(r.groups.every(g=>g.matured===1));
});
test('paired comparisons expose complete configuration identity even when model names and revisions match',t=>{
 const root=setup(t),e=origin(),a=prediction(e),b=prediction(e);a.model.tokenizerRevision='synthetic-tokenizer-v1';b.model.tokenizerRevision=a.model.tokenizerRevision;b.model.seed=1;b.model.temperature=.7;
 save(root,e,a,'same_name_config_001');save(root,e,b,'same_name_config_002',e.recordedAt+3000);
 const r=F.evaluationView(root,[e,event(D.buildWorkspaceDecision(fixture({index:71})),2)],{asOf:at(71)});assert.equal(r.pairs.rows.length,1);
 const pair=r.pairs.rows[0],sides=[pair.modelA,pair.modelB];assert.equal(pair.modelA.id,pair.modelB.id);assert.equal(pair.modelA.revision,pair.modelB.revision);assert.notEqual(pair.modelA.modelKey,pair.modelB.modelKey);
 for(const side of sides){assert.match(side.modelKey,/^[a-f0-9]{64}$/);assert.equal(side.modelKey,S.digest(Object.fromEntries(['id','revision','weightsHash','tokenizerRevision','trainingCutoff','seed','temperature','topP','sampleCount'].map(k=>[k,side[k]]))));assert.equal(side.weightsHash,a.model.weightsHash);assert.equal(side.tokenizerRevision,a.model.tokenizerRevision);assert.equal(side.pointKind,'point');assert.equal(Object.hasOwn(side,'latencyMs'),false);}
 assert.deepEqual(sides.map(s=>s.seed).sort(),[0,1]);assert.ok(sides.some(s=>s.seed===0&&s.temperature===0));assert.ok(sides.some(s=>s.seed===1&&s.temperature===.7));
 for(const row of r.rows)assert.equal(row.modelKey,S.digest(row.model));
});
test('paired statistics keep mean and median output combinations separate across signal dates',t=>{
 const root=setup(t),e=origin(),next=event(D.buildWorkspaceDecision(fixture({index:71})),2),later=event(D.buildWorkspaceDecision(fixture({index:72})),3);let n=0;
 for(const input of [e,next]){const a=prediction(input),b=prediction(input);a.model.id='alpha';b.model.id='beta';a.forecasts[0].pointKind=input===e?'mean':'median';b.forecasts[0].pointKind='mean';a.forecasts[0].targetDate=F.prepareInput(input).targets[0].targetDate;b.forecasts[0].targetDate=a.forecasts[0].targetDate;save(root,input,a,'output_kind_pair_'+(++n),input.recordedAt+2000);save(root,input,b,'output_kind_pair_'+(++n),input.recordedAt+3000);}
 const r=F.evaluationView(root,[e,next,later],{asOf:at(72)});assert.equal(r.pairs.rows.length,2);assert.ok(r.pairs.rows.every(p=>p.samples===1&&p.signalDays===1));
 const combinations=r.pairs.rows.map(p=>Object.fromEntries([p.modelA,p.modelB].map(m=>[m.id,m.pointKind])));assert.ok(combinations.some(p=>p.alpha==='mean'&&p.beta==='mean'));assert.ok(combinations.some(p=>p.alpha==='median'&&p.beta==='mean'));
});
test('changing output kind on the same model origin preserves the first forecast duplicate policy',t=>{
 const root=setup(t),e=origin(),a=prediction(e),b=prediction(e);a.forecasts[0].pointKind='mean';b.forecasts[0].pointKind='median';save(root,e,a,'output_kind_repeat_001');save(root,e,b,'output_kind_repeat_002',e.recordedAt+3000);
 const r=F.evaluationView(root,[e,event(D.buildWorkspaceDecision(fixture({index:71})),2)],{asOf:at(71)});assert.equal(r.groups.find(g=>g.pointKind==='mean').matured,1);assert.equal(r.groups.find(g=>g.pointKind==='median').matured,0);assert.equal(r.groups.find(g=>g.pointKind==='median').repeated,1);assert.equal(r.pairs.rows.length,0);
});
test('large model catalogs paginate complete totals and bound quadratic pair comparison',t=>{
 const root=setup(t),e=origin();for(let i=0;i<25;i++){const p=prediction(e);p.model.id='custom'+i;save(root,e,p,'many_forecasts_'+String(i).padStart(3,'0'),e.recordedAt+2000+i);}
 const later=event(D.buildWorkspaceDecision(fixture({index:71})),2),v=F.evaluationView(root,[e,later],{asOf:at(71),offset:20,limit:20});assert.equal(v.groupTotal,25);assert.equal(v.groups.length,5);assert.equal(v.total,25);assert.equal(v.rows.length,5);assert.equal(v.pairs.rows.length,0);assert.equal(v.pairs.limitedGroups,1);
});

test('F36.2 same frozen interval cohort reports conditional coverage, width and uncertainty due to missing outcomes',()=>{
 const g={quantileLevels:[.1,.9],dueUnique:4,values:[{covered:true,intervalWidthPctOfOrigin:10},{covered:false,intervalWidthPctOfOrigin:30}]};
 const x=F.summarizeIntervalEvidence(g);
 assert.equal(x.status,'partial-descriptive');assert.equal(x.unknownDueIntervals,2);assert.equal(x.outcomeCoveragePct,50);assert.equal(x.conditionalCoveragePct,50);
 assert.equal(x.meanWidthPctOfOrigin,20);assert.deepEqual(x.fullDueCoverageBoundsPct,[25,75]);assert.equal(x.independentlyCalibrated,false);
 assert.equal(F.summarizeIntervalEvidence({...g,values:[]}).conditionalCoveragePct,null);
 assert.equal(F.summarizeIntervalEvidence({quantileLevels:[],dueUnique:3,values:[]}).status,'not-provided');
});

test('F49.2 original frozen forecast view keeps independent target horizons and input fingerprint',t=>{
 const root=setup(t),e=origin(),input=F.prepareInput(e),close=input.bars.at(-1).close,p=prediction(e);
 const first=input.targets.find(x=>x.horizon===1),later=input.targets.find(x=>x.horizon===5);
 assert.ok(first&&later);
 p.forecasts=[{...first,point:close*.9},{...later,point:close*1.1}];
 const saved=save(root,e,p),v=F.evaluationView(root,[e],{asOf:e.recordedAt+2000,limit:1});
 assert.equal(v.rows.length,1);assert.equal(v.horizonContexts.total,1);const c=v.horizonContexts.rows[0];
 assert.equal(c.forecastId,saved.forecastId);assert.equal(c.mixedDirections,true);
 assert.deepEqual(c.horizons.map(h=>h.horizon),[1,5]);assert.ok(c.horizons.every(h=>h.inputFingerprint===input.inputFingerprint&&h.directionMatched===null));
});

test('fair model comparison preserves original revised outcomes but quarantines them from model competition',t=>{
 const root=setup(t),e=origin(),a=prediction(e),b=prediction(e);b.model.id='revision_challenger';
 save(root,e,a,'revision_pair_base_001');save(root,e,b,'revision_pair_challenger_001',e.recordedAt+3000);
 const first=event(D.buildWorkspaceDecision(fixture({index:71})),2),revision=structuredClone(first);
 revision.hash='c'.repeat(64);revision.recordedAt++;revision.data.bars.at(-1).close+=.1;
 const before=F.evaluationView(root,[e,first],{asOf:at(71)});assert.equal(before.pairs.rows.length,1);
 const after=F.evaluationView(root,[e,first,revision],{asOf:at(71)+1});
 assert.equal(after.rows.length,2);assert.ok(after.rows.every(r=>r.revisedOutcome&&r.actual===first.data.bars.at(-1).close));
 assert.equal(after.pairs.rows.length,0);assert.equal(after.pairs.excludedObserved,2);assert.equal(after.canTrade,false);
});

test('explicit source vetoes cannot become frozen forecast inputs at any original scope',()=>{
 for(const [scope,patch] of [['event',{retracted:true}],['data',{sourceConflict:'1'}],['bar',{synthetic:true}],['bar',{final:false}],['bar',{evidenceStatus:'conflicting'}]]){
  const e=origin(),target=scope==='event'?e:scope==='data'?e.data:e.data.bars.at(-1);
  Object.assign(target,patch);assert.throws(()=>F.prepareInput(e),{code:'FORECAST_INPUT'});
 }
});
test('first rejected forward observation cannot be replaced by a later apparently clean receipt',t=>{
 const root=setup(t),e=origin();save(root,e);
 const invalid=event(D.buildWorkspaceDecision(fixture({index:71})),2);
 invalid.data.bars.at(-1).sourceConflict=true;
 const repaired=event(D.buildWorkspaceDecision(fixture({index:71})),3,at(71)+1);
 const first=F.evaluationView(root,[e,invalid],{asOf:at(71)});
 assert.equal(first.rows[0].status,'unusable-outcome');assert.equal(first.rows[0].outcomeReason,'outcome-declared-invalid');
 const after=F.evaluationView(root,[e,invalid,repaired],{asOf:at(71)+1});
 assert.equal(after.rows[0].status,'unusable-outcome');assert.equal(after.rows[0].outcomeRunId,invalid.hash);
 assert.equal(after.rows[0].latestOutcomeStatus,'observed-unverified');assert.equal(after.groups[0].matured,0);
 assert.equal(after.groups[0].invalid,1);assert.equal(after.groups[0].mae,null);
});
test('later explicit withdrawal quarantines a previously observed shared label without rewriting first observation',t=>{
 const root=setup(t),e=origin(),a=prediction(e),b=prediction(e);b.model.id='withdrawal_challenger';
 save(root,e,a,'withdrawal_base_001');save(root,e,b,'withdrawal_pair_002',e.recordedAt+3000);
 const first=event(D.buildWorkspaceDecision(fixture({index:71})),2),withdrawn=structuredClone(first);
 withdrawn.hash='d'.repeat(64);withdrawn.recordedAt++;withdrawn.data.bars.at(-1).retracted=true;
 assert.equal(F.evaluationView(root,[e,first],{asOf:at(71)}).pairs.rows.length,1);
 const report=F.evaluationView(root,[e,first,withdrawn],{asOf:at(71)+1});
 assert.equal(report.pairs.rows.length,0);assert.equal(report.pairs.excludedObserved,2);
 assert.ok(report.rows.every(r=>r.outcomeConflictSeen&&r.revisedOutcome&&r.actual===first.data.bars.at(-1).close));
 assert.ok(report.groups.every(g=>g.feedbackReview.blockers.includes('revised-or-conflicting-outcomes')));
});

// Existing optional declarations, with explicit synthetic archival controls.
const invalidObservationControls=[
 ['parent-complete',d=>d.complete=false],['parent-quality-usable',d=>d.quality={usable:false}],
 ['parent-quality-clock',d=>d.quality={knownAt:d.asOf+1}],['parent-clock',d=>d.knownAt=d.asOf+1],
 ['parent-quality-conflict',d=>d.quality={sourceConflict:true}],['bar-complete',d=>d.bars.at(-1).complete=false],
 ['bar-quality-usable',d=>d.bars.at(-1).quality={usable:false}],['bar-quality-clock',d=>d.bars.at(-1).quality={knownAt:d.asOf+1}],
 ['parent-currency',d=>d.currency='USD'],['bar-currency',d=>d.bars.at(-1).currency='USD'],
 ['parent-quality-currency',d=>d.quality={currency:'USD'}],['bar-quality-currency',d=>d.bars.at(-1).quality={currency:'USD'}],
 ['parent-source',d=>d.source='eastmoney'],['bar-source',d=>d.bars.at(-1).source='eastmoney'],
 ['parent-quality-source',d=>d.quality={source:'eastmoney'}],['bar-quality-source',d=>d.bars.at(-1).quality={source:'eastmoney'}]
];
for(const [name,patch] of invalidObservationControls){
 test('original store and forecast writer reject explicit invalid input '+name,t=>{
  const root=setup(t),clean=D.buildWorkspaceDecision(fixture()),data=structuredClone(clean);patch(data);
  const e=S.appendEvent(root,'analysis',data,{requestId:'invalid_input_control',now:data.asOf});
  // The old template ignored these declarations. Retain its bound identity to
  // prove the writer rejects the actual stored input, not a foreign request.
  const p=prediction({...e,data:clean}),originalRecords=S.readEvents(root);
  assert.throws(()=>save(root,e,p),{code:'FORECAST_INPUT'});
  assert.equal(S.readEvents(F.rootFor(root)).length,0);assert.deepEqual(S.readEvents(root),originalRecords);
 });
 test('original workspace retains the first invalid outcome without scoring it '+name,t=>{
  const root=setup(t),data=D.buildWorkspaceDecision(fixture()),e=S.appendEvent(root,'analysis',data,{requestId:'valid_origin_control',now:data.asOf});
  save(root,e);const before=W.workspaceView(root,{asOf:at(70)+2000}).forecastEvaluation;
  const next=D.buildWorkspaceDecision(fixture({index:71}));patch(next);
  const bad=S.appendEvent(root,'analysis',next,{requestId:'invalid_outcome_control',now:next.asOf});
  const first=W.workspaceView(root,{asOf:at(71)}).forecastEvaluation;
  assert.equal(first.rows[0].status,'unusable-outcome');assert.equal(first.rows[0].outcomeReason,'outcome-declared-invalid');
  assert.equal(first.rows[0].outcomeRunId,bad.hash);assert.equal(first.groups[0].matured,0);assert.equal(first.groups[0].invalid,1);
  assert.equal(first.groups[0].mae,null);assert.equal(first.rows[0].actual,null);assert.equal(first.rows[0].absoluteError,null);
  assert.equal(first.horizonContexts.rows[0].horizons[0].directionMatched,null);
  const repaired=D.buildWorkspaceDecision(fixture({index:71}));S.appendEvent(root,'analysis',repaired,{requestId:'later_clean_control',now:at(71)+1});
  const after=W.workspaceView(root,{asOf:at(71)+1}).forecastEvaluation;
  assert.equal(after.rows[0].status,'unusable-outcome');assert.equal(after.rows[0].outcomeRunId,bad.hash);
  assert.equal(after.rows[0].latestOutcomeStatus,'observed-unverified');assert.equal(after.groups[0].mae,null);
  assert.deepEqual(W.workspaceView(root,{asOf:at(70)+2000}).forecastEvaluation,before);
  assert.equal(S.readEvents(root)[1].hash,bad.hash);assert.equal(S.readEvents(root).length,3);
 });
}
test('optional valid declarations retain delayed receipts, unverified observations and original finality reasons',t=>{
 for(const quality of [undefined,{}, {usable:true,fresh:true,sourceConflict:false,currency:'CNY',source:'tencent'}]){
  const root=setup(t),data=D.buildWorkspaceDecision(fixture());if(quality!==undefined)data.quality=quality;
  const e=S.appendEvent(root,'analysis',data,{requestId:'valid_optional_origin',now:data.asOf+1});save(root,e);
  const next=D.buildWorkspaceDecision(fixture({index:71}));if(quality!==undefined)next.bars.at(-1).quality=quality;
  S.appendEvent(root,'analysis',next,{requestId:'valid_optional_outcome',now:next.asOf+1});
  const report=W.workspaceView(root,{asOf:at(71)+1}).forecastEvaluation;
  assert.equal(report.rows[0].status,'observed-unverified');assert.equal(report.groups[0].matured,1);assert.ok(Number.isFinite(report.groups[0].mae));
  assert.equal(report.canTrade,false);assert.equal(report.canNotify,false);
 }
 const unchanged=origin(),originalInput=F.prepareInput(unchanged);
 unchanged.quality={};unchanged.data.quality={usable:true,currency:'CNY',source:'tencent'};unchanged.data.bars.at(-1).quality={fresh:true,currency:'CNY',source:'tencent'};
 unchanged.data.currency='CNY';unchanged.data.source='tencent';unchanged.data.bars.at(-1).currency='CNY';unchanged.data.bars.at(-1).source='tencent';
 assert.deepEqual(F.prepareInput(unchanged),originalInput,'legal optional declarations do not change the original numerical input or fingerprint');
 for(const final of [null,false,1,'true']){
  const e=origin();e.data.bars.at(-1).final=final;assert.throws(()=>F.prepareInput(e),{code:'FORECAST_INPUT'});
  const root=setup(t),normal=origin();save(root,normal);const later=event(D.buildWorkspaceDecision(fixture({index:71})),2);later.data.bars.at(-1).final=final;
  assert.equal(F.evaluationView(root,[normal,later],{asOf:at(71)}).rows[0].outcomeReason,'outcome-not-final');
 }
});
test('already frozen forecasts retain history but an unusable original input cannot be scored',t=>{
 const root=setup(t),e=origin();save(root,e);const archive=S.readEvents(F.rootFor(root));
 const unusable=structuredClone(e);unusable.data.quality={usable:false};
 const later=event(D.buildWorkspaceDecision(fixture({index:71})),2);
 const report=F.evaluationView(root,[unusable,later],{asOf:at(71)});
 assert.equal(report.rows[0].status,'input-unavailable');assert.equal(report.groups[0].matured,0);assert.equal(report.groups[0].mae,null);
 assert.equal(report.horizonContexts.rows[0].horizons[0].pointDirection,'unknown');
 assert.deepEqual(S.readEvents(F.rootFor(root)),archive);
});
test('later nested invalidity quarantines a first observation without rewriting its historical prefix',t=>{
 const root=setup(t),e=origin(),a=prediction(e),b=prediction(e);b.model.id='nested_challenger';
 save(root,e,a,'nested_base_001');save(root,e,b,'nested_challenger_001',e.recordedAt+3000);
 const first=event(D.buildWorkspaceDecision(fixture({index:71})),2),bad=structuredClone(first);
 bad.hash='e'.repeat(64);bad.recordedAt++;bad.data.quality={usable:false};
 const before=F.evaluationView(root,[e,first],{asOf:at(71)}),after=F.evaluationView(root,[e,first,bad],{asOf:at(71)+1});
 assert.equal(before.pairs.rows.length,1);assert.equal(after.pairs.rows.length,0);
 assert.ok(after.rows.every(r=>r.outcomeConflictSeen&&r.revisedOutcome&&r.actual===first.data.bars.at(-1).close));
 assert.ok(after.horizonContexts.rows.every(c=>c.horizons.every(h=>h.directionMatched===null)));
 assert.deepEqual(F.evaluationView(root,[e,first,bad],{asOf:at(71)}),before);
});
