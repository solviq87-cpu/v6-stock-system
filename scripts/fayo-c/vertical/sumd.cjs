'use strict';
// One disclosed H1 series. No writes, trial registration, optimization or promotion.
const assert=require('node:assert/strict');
const fs=require('node:fs'), {gunzipSync}=require('node:zlib');
const load=require('node:module').createRequire(process.cwd()+'/index.cjs');
const core=name=>load('./V6_BO/src/core/'+name);
const A=load('./scripts/fayo-c/factors/ablation.cjs');
const {compare}=load('./scripts/fayo-c/shadow/monitor.cjs');
const E=core('wb129-research-evidence.cjs'), W=core('wb129-learning-ledger.cjs');
const V=core('taskbook-real-verification-runtime.cjs');
const {publicFeaturesAt,selectPublicFeatures}=load('./V6_BO/src/strategy/model-public-features');
const {featureObservation}=load('./V6_BO/src/strategy/public-factor-features');
const {evaluateForward}=core('forward-signal-observer');
const {spearman}=core('factor-redundancy');
const {assessAblationEvidence}=core('research-stats-validity');
const {proposeFromSealedResearch}=core('factor-shadow-candidate-proposer');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const read=f=>fs.readFileSync('docs/validation/fayo-c/'+f);
const id='qlib_sumd20',set='public-trend-path-v1';
// cooldown/holdout.patch changes the original policy identity. Rebuild
// BOTH digests using the exact same observations, including every fit day.
// A historical result can be checked, never resealed under today's policy.
const archivedPolicy='17378eb8fc5b715563081f52753313f8dbb63ad874201dbac8369b22fc53140f';
function verifyFit(fit,monitor,archive){
  const digest=policy=>sha(JSON.stringify([archive,fit.retainedFactorIds,1,fit.trainCutoffIndex,
    fit.orientation,fit.weights,fit.fitDays,policy]));
  assert.equal(digest(archivedPolicy),monitor.fit);
  assert.equal(digest(fit.algorithmFingerprint),fit.fingerprint);
  assert.equal(fit.algorithmFingerprint,core('factor-candidate-prereg').currentResearchCodeFingerprint());
}
function inputs(){
  const a=read('factors/ablation.json'),m=read('shadow/monitor.json');
  const b=gunzipSync(read('factors/paired.json.gz'));
  assert.equal(sha(a),'b0a16020bf94b9e1d846411b0d5ed44130a50293e313b51dd073ed748ffa7766');
  assert.equal(sha(m),'118141be41edb973f7d8e431bad561ca8f7213e0ca39a58c19bbdf540b0a39a6');
  const ab=JSON.parse(a),monitor=JSON.parse(m),ctx=A.load();
  assert.equal(sha(b),ab.detailSha256);
  const archived=JSON.parse(b)[1];
  const {frame,daily,ids,file}=ctx;
  const registry=E.factorFormulaRegistry(E.loadEvidenceArchives(process.cwd()));
  const definition=registry.definitions.find(d=>d.id===id);
  assert.deepEqual(selectPublicFeatures(set),[id]);
  const fit=E.fitTrainingOnly(daily,ids,1,frame.split,file.sha256);
  verifyFit(fit,monitor,file.sha256);
  assert.equal(monitor.archive.sha256,file.sha256);
  assert.deepEqual(fit.weights,ab.horizons[1].weights);
  assert.deepEqual(fit.weights,monitor.weights);
  assert.deepEqual(fit.orientation,monitor.orientation);
  assert.ok(fit.fitDays[id].every(d=>frame.dates[frame.dates.indexOf(d)+1]<frame.dates[frame.split]));
  const queue=V.freezeDailyCohorts(frame.dates,frame.syms,frame.bySym,frame.split);
  return {ab,monitor,ctx,archived,definition,fit,queue};
}
function inputsForDay(frame,i,symbol){
  const {dates,syms,bySym,panels}=frame;
  const day=dates[i],row=panels[i].rows.find(r=>r.symbol===symbol);
  const fixture=V.recomputationFixture(dates,[symbol],bySym,i,1);
  const checked=featureObservation(fixture.stocks[0],{asOf:day,observedAt:fixture.observedAt,tradingDates:dates,includeTrend:true});
  const bars=dates.slice(0,i+1).map(d=>bySym.get(symbol).get(d));
  const raw=publicFeaturesAt({symbol,bars},i,dates,set);
  assert.ok(Number.isFinite(row.values[id]) && Number.isFinite(checked.values[id]) && Math.abs(checked.values[id]-row.values[id])<1e-12);
  assert.equal(raw.status,'unavailable');
  assert.equal(raw.values[id],null);
  const short=V.factorPanel(bySym,dates.slice(i-19,i+1),syms,19).rows.find(r=>r.symbol===symbol);
  assert.equal(short.values,null);
  return {symbol,day,knownAt:row.knownAt,first:row.inputFirstDay,sessions:row.inputSessions,
    value:row.values[id],unverifiedFixtureValue:checked.values[id],unverifiedFixtureOnly:true,
    insufficientPrefix:short.unavailable,rawConsumer:{status:raw.status,reasons:raw.reasons,canTrade:raw.canTrade}};
}
function observe(frame,entry,i,asOf){
  const {dates,syms,bySym}=frame;
  assert.ok(entry.verified.verified && entry.day===dates[i]);
  const m=V.marketPayload(entry.cohort.feed,dates,syms,bySym,asOf,i);
  const view=evaluateForward(entry.cohort,m,{now:m.observedAt+2000});
  assert.deepEqual(view.records.map(r=>r.symbol),syms);
  return view.records.map(r=>{
    assert.equal(r.forwardRegistration.frozenAt,entry.frozenAt);
    assert.equal(r.signalDate,dates[i]);
    const w=r.windows.find(x=>x.tradingDays===1);
    assert.equal(w.targetDate,dates[i+1]);
    return {signalId:r.signalId,symbol:r.symbol,...w};
  });
}
function reconcile(frame,fit,queue,row,shadow){
  const i=frame.dates.indexOf(row.day);
  const panel=frame.panels[i],entry=queue.cohorts.get(i);
  assert.equal(panel.day,shadow.signal);
  assert.equal(frame.dates[i+1],shadow.day);
  assert.equal(frame.dates[i+2],row.end);
  // Bind the full frozen universe to a feature-only selection BEFORE reading outcomes.
  const features=panel.rows.map(({symbol,values})=>({symbol,values}));
  assert.deepEqual(entry.cohort.signals.map(x=>x.symbol),frame.syms);
  const arms=A.freeze(features,fit,frame.syms);
  assert.deepEqual(arms,row.arms);
  const before=observe(frame,entry,i,i),after=observe(frame,entry,i,i+1);
  assert.ok(before.every(w=>w.status==='pending' && w.priceReturnPct===null));
  assert.ok(after.every(w=>w.status==='observed' && Number.isFinite(w.priceReturnPct)));
  const target=after.map((w,k)=>{
    const label=panel.rows[k].labels[1];
    assert.ok(Number.isFinite(label) && Math.abs(w.priceReturnPct-label*100)<1e-10);
    return label;
  });
  const ic=w=>spearman(E.syntheticScores(features,fit.retainedFactorIds,fit.orientation,w).scores,target);
  assert.equal(ic({}),shadow.baseline);
  assert.equal(ic(fit.weights),shadow.shadow);
  const added=arms.full.filter(x=>!arms[id].some(y=>y.symbol===x.symbol));
  const removed=arms[id].filter(x=>!arms.full.some(y=>y.symbol===x.symbol));
  return {day:row.day,entry:frame.dates[i+1],exit:row.end,signalCount:before.length,cohort:entry.verified,
    selectionDigest:sha(JSON.stringify([entry.verified.fingerprint,features,fit.fingerprint,arms])),
    full:arms.full,without:arms[id],added:added.map(x=>x.symbol),removed:removed.map(x=>x.symbol),
    paperFull:row.results.full,paperWithout:row.results[id],shadow,
    examples:added.map(({symbol})=>({input:inputsForDay(frame,i,symbol),
      asOfSignal:before.find(w=>w.symbol===symbol),asOfTarget:after.find(w=>w.symbol===symbol)}))};
}
function eligible(r){
  return r.phase==='holdout' && !r.blocked && r.featureWarning===false &&
    [r.results?.full,r.results?.[id]].every(x=>x?.action===false && !x.blocked && Number.isFinite(x.netCents?.[1]));
}
function gate(rows,ctx){
  const {file,frame,costs}=ctx;
  const validation=A.paired(rows.filter(r=>r.phase==='validation'),id);
  const holdout=A.paired(rows.filter(r=>r.phase==='holdout'),id);
  const sample=holdout.featureAndPathScreen;
  const side={cohortHash:sha(JSON.stringify([file.sha256,frame.syms,1,id,rows])),
    windowStart:rows.find(r=>r.phase==='holdout').day,windowEnd:rows.at(-1).day,
    benchmarkId:'WB122-common-24',executionBasis:'next-open fixed horizon',
    costBasis:JSON.stringify(costs),sampleCount:sample.n};
  const {verdict,reasons}=assessAblationEvidence({kind:'factor',subjectId:id,baseline:{...side,metric:sample.fullBp},
    ablated:{...side,metric:sample.withoutBp}});
  return {validation,holdout,verdict,reasons};
}
function disposition(monitor){
  const c=W.loadContext(process.cwd()),inventory=W.persistentRecords(c);
  const {budget}=W.trialWindow(inventory.trialArchives,c.dates,c.packHash);
  const definitions=load('./V6_BO/strategies/extended-factor-pack.json').factors.map(f=>({id:f.id,baseWeight:f.weight}));
  const acceptedWeights=Object.fromEntries(definitions.map(d=>[d.id,d.baseWeight]));
  // Negative control only. Never manufacture a seal, preregistration or candidate.
  let refusal=null;
  try { proposeFromSealedResearch({source:monitor,definitions,acceptedWeights,packFingerprint:c.packHash,latestFrozenDay:c.lastRealDay}); }
  catch(e) {refusal=e.message;}
  assert.match(refusal,/缺少有效的历史封存训练报告/);
  return {asOf:c.lastRealDay,officialMember:definitions.some(d=>d.id===id),
    learningLedgerHealthMember:c.formulaIds.includes(id),trialArchives:inventory.trialArchives.length,
    registrations:inventory.preregistrations.length,promotionReviews:inventory.promotionReviews.length,
    archiveEvidence:budget.archiveEvidence,independenceCertified:budget.independenceCertified,
    monitorAsSealedSourceNegativeControl:refusal,formalApproval:null,formalRejection:null};
}
function run(args=inputs()){
  const {ctx,archived,ab,monitor,queue,fit,definition}=args;
  const {frame,daily,file}=ctx,ids=fit.retainedFactorIds;
  const rows=A.review(ctx,fit);
  assert.deepEqual(rows,archived);
  const assessment=gate(rows,ctx);
  assert.deepEqual(assessment,ab.horizons[1].removal[id]);
  const red=E.redundancyAblation(frame,daily,fit,ids,1);
  const residual=E.residualICStudy(frame,fit,ids,1);
  const {days,...residualSummary}=residual.pairs.find(x=>x.candidateFactor===id);
  const base=Object.fromEntries(ids.map(k=>[k,1]));
  const raw=monitor.sensitivity.byDay.map(({signal,day,regime,action,baseline,shadow})=>({signal,day,regime,action,baseline,shadow}));
  const replay=compare(raw,ids,base,fit.weights);
  assert.deepEqual(replay,monitor.sensitivity);
  const pairs=rows.filter(eligible).map(r=>reconcile(frame,fit,queue,r,replay.byDay.find(x=>x.signal===r.day)));
  assert.equal(pairs.length,assessment.holdout.featureAndPathScreen.n);
  const blocked=rows.find(r=>r.day==='2026-12-01'),flagged=rows.find(r=>r.day==='2026-07-20');
  return {mode:'retrospective-research-only',archive:file.sha256,detail:ab.detailSha256,definition,terms:ab.terms,
    fit:{archivedPolicy,archivedFingerprint:monitor.fit,currentPolicy:fit.algorithmFingerprint,
      currentFingerprint:fit.fingerprint,samePolicy:archivedPolicy===fit.algorithmFingerprint,training:fit.fitDayCounts[id],last:fit.fitDays[id].at(-1),
      firstOutOfSample:frame.dates[frame.split],weight:fit.weights[id],orientation:fit.orientation[id]},
    purification:{reliability:red.reliability[id],suppressed:red.redundancy.suppressedFactorIds.includes(id),
      pairs:red.redundancy.pairs.filter(p=>[p.factorA,p.factorB].includes(id)),residualSummary},
    disclosedDays:rows.length,assessment,changedMembership:pairs.filter(p=>p.added.length || p.removed.length).length,pairs,
    exclusions:{priorAction:{day:flagged.day,featureWarning:flagged.featureWarning},
      execution:{day:blocked.day,full:blocked.results.full.blocked,without:blocked.results[id].blocked}},
    shadow:{mature:replay.mature,comparable:replay.comparable,warnings:replay.warnings,daysPaused:replay.daysPaused},
    disposition:disposition(monitor),forwardDaysAdded:0,canTrade:false,canTrain:false,
    productionWeightsChanged:false,autoPromotion:false,independentBlindTest:false};
}
module.exports={verifyFit,inputs,run,observe,reconcile,eligible,disposition};
if(require.main===module)process.stdout.write(JSON.stringify(run(),null,2)+'\n');
