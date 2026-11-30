'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const D=require('../src/core/research-workspace-decision'),A=require('../src/core/research-workspace-analytics');
const {fixture,native,event,at,dates}=require('./helpers/research-workspace-fixtures');
const build=i=>D.buildWorkspaceDecision(fixture({index:i}),native(i));
const history=()=>[event(build(70)),event(build(140),2)];
const outcome=(r,id,h=1)=>r.observations.find(o=>o.runId===id&&o.system==='python'&&o.horizon===h);

test('later calendar deletion cannot move a frozen signal to a different entry or exit',()=>{
 const events=history(),before=outcome(A.scorecards(events,{asOf:at(140)}),events[0].hash);
 events[1].data.tradeDates=dates.filter(d=>d!==dates[71]);
 const after=outcome(A.scorecards(events,{asOf:at(140)}),events[0].hash);
 assert.equal(after.entryDate,before.entryDate);assert.equal(after.exitDate,before.exitDate);
 assert.equal(after.status,'calendar-revision-conflict');assert.equal(after.netReturnPct,null);
});
test('later calendar cannot backfill a missing original evaluation window',()=>{
 const events=history();events[0].data.tradeDates=[];
 const row=A.scorecards(events,{asOf:at(140)}).attempts.find(o=>o.runId===events[0].hash&&o.system==='python'&&o.horizon===1);
 assert.equal(row.status,'missing');assert.equal(row.evaluationReason,'original-calendar-unavailable');assert.equal(row.netReturnPct,null);
});
test('target session still open is pending until the original closed-bar evaluation cutoff',()=>{
 const events=[event(build(70)),event(build(71),2)],r=A.scorecards(events,{asOf:at(72,'11:00')});
 const g=r.groups.find(g=>g.system==='python'&&g.horizon===1);
 assert.equal(g.pending,2);assert.equal(g.missing,0);
 const row=r.attempts.find(o=>o.runId===events[0].hash&&o.system==='python'&&o.horizon===1);
 assert.equal(row.status,'pending');assert.equal(row.evaluationDueAt,at(72,'15:10'));assert.equal(row.netReturnPct,null);
});
test('complete attempt records retain rejected, unknown, pending, missing and unparticipable samples',()=>{
 const events=history();events[0].data.systems[0].verdict='fail';events[0].data.systems[1].verdict='unknown';events[1].data.bars[71].suspended=true;
 const r=A.scorecards(events,{asOf:at(140)});
 assert.equal(r.attempts.length,r.groups.reduce((n,g)=>n+g.total,0));
 for(const s of ['rejected','unknown','pending','unverified-execution'])assert.ok(r.attempts.some(o=>o.status===s),s);
 assert.ok(r.attempts.every(o=>o.runId&&o.sampleId&&o.specificationHash&&o.strategyVersion));
 assert.ok(r.attempts.every(o=>o.protocolHash===null&&o.preregistered===false));
 assert.ok(r.attempts.filter(o=>o.status!=='paper-estimate').every(o=>o.netReturnPct===null));
 const missing=history();missing[1].data.bars=missing[1].data.bars.filter(b=>b.date!==dates[72]);
 assert.equal(outcome(A.scorecards(missing,{asOf:at(140)}),missing[0].hash).status,'missing');
});
test('explicitly conflicting benchmark dates cannot choose a favorable first observation',()=>{
 const events=history();events[1].data.benchmarkSeries={provider:'tencent',symbol:'000001',source:'synthetic-index',priceBasis:'unadjusted',frequency:'1d',bars:[{date:dates[71],open:100,knownAt:at(71)},{date:dates[72],open:101,knownAt:at(72)},{date:dates[72],open:10,knownAt:at(72)}]};
 const row=outcome(A.scorecards(events,{asOf:at(140)}),events[0].hash);
 assert.equal(row.status,'paper-estimate');assert.equal(row.benchmarkStatus,'missing-matching-open-series');assert.equal(row.benchmarkNetReturnPct,null);
});
test('benchmark timing and exact finite prices remain bound to the original snapshot',()=>{
 for(const patch of [{knownAt:null},{knownAt:at(72,'09:29')},{open:'101'},{open:Infinity}]){
  const events=history();events[1].data.benchmarkSeries={provider:'tencent',symbol:'000001',source:'synthetic-index',priceBasis:'unadjusted',frequency:'1d',bars:[{date:dates[71],open:100,knownAt:at(71)},{date:dates[72],open:101,knownAt:at(72),...patch}]};
  const row=outcome(A.scorecards(events,{asOf:at(140)}),events[0].hash);assert.equal(row.benchmarkStatus,'missing-matching-open-series');assert.equal(row.benchmarkNetReturnPct,null);
 }
});
test('same-window benchmark discloses both original gross and equal-cost comparisons',()=>{
 const events=history();events[1].data.benchmarkSeries={provider:'tencent',symbol:'000001',source:'synthetic-index',priceBasis:'unadjusted',frequency:'1d',bars:[{date:dates[71],open:100,knownAt:at(71)},{date:dates[72],open:101,knownAt:at(72)}]};
 const r=A.scorecards(events,{asOf:at(140)}),row=outcome(r,events[0].hash);
 assert.equal(row.benchmarkStatus,'matched-open-to-open');assert.ok(Math.abs(row.benchmarkReturnPct-1)<1e-10);
 assert.ok(row.benchmarkNetReturnPct<row.benchmarkReturnPct);
 assert.ok(Math.abs(row.matchedCostExcessReturnPct-(row.netReturnPct-row.benchmarkNetReturnPct))<.0002);
 assert.equal(row.benchmarkComparisonBasis,'same-window-same-proportional-costs');assert.equal(r.canTrade,false);
});
test('legacy outcome rows cannot hide explicit source conflicts, incompatible identity or later child receipts',()=>{
 const patches=[{sourceConflict:true},{synthetic:true},{conflict:true},{status:'withdrawn'},
  {source:'eastmoney'},{provider:'eastmoney'},{priceBasis:'forward-adjusted'},{symbol:'600999'},
  {currency:'USD'},{availableAt:at(140)+1}];
 for(const patch of patches){
  const events=history();Object.assign(events[1].data.bars[72],patch);
  const o=outcome(A.scorecards(events,{asOf:at(140)}),events[0].hash);
  assert.equal(o.netReturnPct,null,JSON.stringify(patch));assert.equal(o.status,'missing');
  assert.equal(o.evaluationReason,'entry-or-exit-outcome-invalid-or-unavailable');
 }
});
test('benchmark parent and child declarations remain part of comparison eligibility for legacy archives',()=>{
 const buildBenchmark=()=>({provider:'tencent',symbol:'000001',source:'synthetic-index',priceBasis:'unadjusted',frequency:'1d',bars:[{date:dates[71],open:100,knownAt:at(71)},{date:dates[72],open:101,knownAt:at(72)}]});
 const cases=[...['retracted','simulated','sourceConflict','conflict','synthetic'].map(flag=>({level:'row',patch:{[flag]:true}})),
  {level:'row',patch:{closed:false}},{level:'row',patch:{status:'withdrawn'}},{level:'row',patch:{symbol:'000300'}},
  {level:'row',patch:{provider:'eastmoney'}},{level:'row',patch:{availableAt:at(140)+1}},
  ...['retracted','simulated','sourceConflict'].map(flag=>({level:'series',patch:{[flag]:true}})),
  {level:'series',patch:{recordedAt:at(140)+1}},{level:'series',patch:{currency:'USD'}},{level:'series',patch:{code:'000300'}}];
 for(const {level,patch} of cases){
  const events=history(),benchmark=buildBenchmark();Object.assign(level==='row'?benchmark.bars[1]:benchmark,patch);events[1].data.benchmarkSeries=benchmark;
  const o=outcome(A.scorecards(events,{asOf:at(140)}),events[0].hash);
  assert.equal(o.status,'paper-estimate');assert.equal(o.benchmarkStatus,'missing-matching-open-series',JSON.stringify({level,patch}));
  assert.equal(o.benchmarkNetReturnPct,null);assert.equal(o.matchedCostExcessReturnPct,null);
 }
});
