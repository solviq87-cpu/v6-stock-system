'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const home=process.cwd()+'/V6_BO';
const {runAdaptiveResearch:run,indexForecast}=require(home+'/src/core/adaptive-market-lab');
const {runAdaptiveJob}=require(home+'/src/server/adaptive-research-job');
const {fixture}=require(home+'/tests/helpers/adaptive-fixture');
test('FN095 STR08 late receipt cannot produce a historical forecast or mature feedback',()=>{
  const clean=fixture().indices.shanghai.bars;
  const early=indexForecast(clean.slice(0,60));
  const stamp=clean[62].knownAt;
  for(const key of ['recordedAt','receivedAt','firstKnownAt','availableAt','observedAt','retrievedAt']){
    const b=structuredClone(clean);
    b[60][key]=key==='receivedAt'?Date.parse(stamp):stamp;
    const r=indexForecast(b);
    assert.deepEqual(r.history.slice(0,early.history.length),early.history);
    assert.ok(r.history.filter(x=>x.date===b[60].date||x.date===b[61].date).every(x=>x.state===null));
    assert.ok(!r.outOfSample.feedback.some(x=>x.outcomeDate===b[60].date));
    assert.equal(b[60].knownAt,clean[60].knownAt);
  }
});
test('FN095 late weight and sector receipt cannot enter opening eligibility or learning',()=>{
  const input=fixture(),clean=run(input);
  for(const name of ['sectorEvidence','weightEvidence']){
    const x=structuredClone(input), late=x[name][46];
    late.receivedAt=late.tradeDate+'T09:30:00.001+08:00';
    x.simulation={start:45,end:70,topN:2};
    const result=run(x);
    assert.ok(result.learning.state.fourteen.samples<clean.learning.state.fourteen.samples);
    assert.ok(result.simulation.orders.some(o=>o.day===46&&o.side==='buy'&&o.status==='blocked'));
    late.receivedAt=late.tradeDate+'T09:30:00.000+08:00';
    assert.deepEqual(run(x).learning.state,clean.learning.state);
  }
});
test('FN095 malformed or withdrawn inputs cannot become a valid ranking',()=>{
  const x=fixture();
  x.indices.a50.bars.at(-1).receivedAt='no time zone';
  assert.throws(()=>run(x),/时点/);
  for(const mutate of [s=>s.indices.shanghai.bars.at(-1).withdrawn=true,s=>s.weightEvidence.at(-1).revoked=true,
    s=>s.sectorEvidence.at(-1).sourceConflict=true,s=>s.stocks[1].bars.at(-1).retracted=true]){
    const data=fixture();
    mutate(data);
    assert.throws(()=>run(data),/失效/);
  }
});
test('FN095 actual archived stock-only worker replay never supplies missing indices or labels',async t=>{
  const a=require(process.cwd()+'/docs/validation/fayo-wb122-real-market-input-20261225.json');
  const asOf=a.tradeDates.at(-1);
  const data={schemaVersion:1,source:'imported',version:'WB122',provider:a.provider,asOf,
    decisionAt:asOf+'T16:00:00+08:00',stocks:a.stocks};
  const {ok,result:r,error}=await runAdaptiveJob(data);
  assert.equal(ok,true,error);
  assert.equal(r.canTrade,false);
  assert.equal(r.latest.ranking.length,24);
  assert.ok(r.latest.ranking.every(s=>!s.eligible&&s.gate.reasons.includes('MISSING_FOUR_INDEX_CONTEXT')));
  assert.equal(r.learning.autoUpdated,false);
  assert.equal(r.learning.liveRulesChanged,false);
  t.diagnostic(JSON.stringify({fingerprint:r.datasetFingerprint,day:asOf,stocks:r.latest.ranking.length,
    market:r.market,models:r.indexModels,learning:r.learning.state,liveRulesChanged:r.learning.liveRulesChanged}));
});
test('FN095 batch withdrawal and receipt use the final cutoff without redating the entire history',()=>{
  const clean=fixture(), state=run(clean).learning.state;
  for(const parent of [x=>x,x=>x.stocks[0],x=>x.indices.shanghai]){
    const x=fixture(),batch=parent(x);
    batch.receivedAt=x.decisionAt;
    assert.deepEqual(run(x).learning.state,state);
    batch.receivedAt=Date.parse(x.decisionAt)+1;
    assert.throws(()=>run(x),/时点/);
    batch.receivedAt=x.decisionAt;
    batch.withdrawn=true;
    assert.throws(()=>run(x),/失效/);
  }
});
test('STR08 source, observation and revision clocks cannot backdate an opening decision',()=>{
  for(const k of ['quoteAt','sourceTimestamp','firstObservedAt','revisedAt']){
    const x=fixture(), row=x.weightEvidence[46];
    x.simulation={start:45,end:70,topN:2};
    row[k]=row.tradeDate+'T09:30:00.001+08:00';
    if(k==='revisedAt'){
      assert.throws(()=>run(x),/时点/);
      row.receivedAt=row[k];
    }
    const buy=run(x).simulation.orders.filter(o=>o.day===46&&o.side==='buy');
    assert.ok(buy.length>0&&buy.every(o=>o.status==='blocked'),k);
  }
  const b=fixture().indices.shanghai.bars;
  b[60].publishedAt=b[62].knownAt;
  assert.equal(indexForecast(b).history.find(r=>r.date===b[60].date).state,null);
});
