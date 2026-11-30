'use strict';
// Deterministic logic evidence. These synthetic prices/calendar are not market
// samples, not investment performance, and not an independent strategy trial.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'),{createHash}=require('node:crypto');
const repo=path.resolve(process.env.FAYO_REPO_ROOT||path.join(__dirname,'../../../..')),bo=path.join(repo,'V6_BO');
const revision='15cbd5186c54ee3c84359bcba5c2d9d56d4d24bb',file='V6_BO/src/core/research-workspace-analytics.js';
const original=execFileSync('git',['show',revision+':'+file],{cwd:repo,encoding:'utf8'});
const originalModule=new Module(path.join(bo,'src/core/__baseline_scorecards__.js'),module);
originalModule.filename=path.join(bo,'src/core/__baseline_scorecards__.js');
originalModule.paths=Module._nodeModulePaths(path.dirname(originalModule.filename));
originalModule._compile(original,originalModule.filename);
const baseline=originalModule.exports,current=require(path.join(bo,'src/core/research-workspace-analytics'));
const D=require(path.join(bo,'src/core/research-workspace-decision'));
const {digest}=require(path.join(bo,'src/core/research-workspace-store'));
const {fixture,native,event,at,dates}=require(path.join(bo,'tests/helpers/research-workspace-fixtures'));
const sha=s=>createHash('sha256').update(s).digest('hex');
const build=i=>D.buildWorkspaceDecision(fixture({index:i}),native(i));
const history=()=>[event(build(70)),event(build(140),2)];
const costs={feeBps:8,slippageBps:10,sellTaxBps:5};
const freezeEvents=events=>events.map(e=>event(structuredClone(e.data),e.sequence,e.recordedAt));
const select=(r,events)=>(r.attempts||r.observations).find(o=>o.runId===events[0].hash&&o.system==='python'&&o.horizon===1);
const brief=o=>o?Object.fromEntries(['status','entryDate','exitDate','evaluationDueAt','netReturnPct','benchmarkStatus','benchmarkReturnPct','benchmarkNetReturnPct','matchedCostExcessReturnPct','evaluationMode','evaluationReason'].map(k=>[k,o[k]??null])):null;
const scenario=(id,events,asOf,details={})=>{
 events=freezeEvents(events);const before=JSON.stringify(events);
 const b=baseline.scorecards(events,{asOf,...costs}),a=current.scorecards(events,{asOf});
 assert.equal(JSON.stringify(events),before,'comparison implementations must not mutate frozen inputs');
 return {id,inputFingerprint:digest(events),asOf,costs,originalSignalId:events[0].hash,
  signalAt:events[0].data.asOf,serverRecordedAt:events[0].recordedAt,
  baseline:brief(select(b,events)),improved:brief(select(a,events)),...details};
};
const scenarios=[];
let events=history(),r=scenario('unchanged_valid_same_window',events,at(140));
assert.equal(r.baseline.netReturnPct,r.improved.netReturnPct);scenarios.push(r);
events=history();events[1].data.tradeDates=dates.filter(d=>d!==dates[71]);
r=scenario('later_calendar_cannot_move_original_holding_window',events,at(140),{originalFixedWindow:{entry:dates[71],exit:dates[72]}});
assert.notEqual(r.baseline.entryDate,r.improved.entryDate);assert.equal(r.improved.status,'calendar-revision-conflict');assert.equal(r.improved.netReturnPct,null);scenarios.push(r);
events=history();events[0].data.tradeDates=[];
r=scenario('missing_original_calendar_cannot_be_reconstructed_after_outcome',events,at(140));
assert.equal(r.baseline.status,'paper-estimate');assert.equal(r.improved.status,'missing');scenarios.push(r);
events=[event(build(70)),event(build(71),2)];
const intradayAt=at(72,'11:00'),b=baseline.scorecards(events,{asOf:intradayAt,...costs}),a=current.scorecards(events,{asOf:intradayAt});
const counts=x=>Object.fromEntries(['total','passed','rejected','unknown','pending','missing','blocked','modeledCount'].map(k=>[k,x.groups.filter(g=>g.system==='python'&&g.horizon===1).reduce((n,g)=>n+g[k],0)]));
r=scenario('intraday_target_is_immature_until_closed_evidence_cutoff',events,intradayAt,{baselineCounts:counts(b),improvedCounts:counts(a)});
assert.equal(r.baselineCounts.missing,1);assert.equal(r.improvedCounts.missing,0);assert.equal(r.improvedCounts.pending,2);scenarios.push(r);
const benchmark=(symbol='000001')=>({provider:'tencent',symbol,source:'synthetic-index',priceBasis:'unadjusted',frequency:'1d',bars:[{date:dates[71],open:100,knownAt:at(71)},{date:dates[72],open:101,knownAt:at(72)}]});
events=history();events[1].data.benchmarkSeries=benchmark();
r=scenario('matched_window_adds_equal_proportional_cost_benchmark',events,at(140),{interpretation:'The original stock-net minus index-gross column is preserved; an additional same-cost index comparison is explicitly labeled. No index tradability or economic improvement is certified.'});
assert.equal(r.baseline.netReturnPct,r.improved.netReturnPct);assert.equal(r.baseline.benchmarkReturnPct,r.improved.benchmarkReturnPct);assert.ok(Number.isFinite(r.improved.matchedCostExcessReturnPct));scenarios.push(r);
events=history();events[1].data.benchmarkSeries=benchmark();events[1].data.benchmarkSeries.bars.push({date:dates[72],open:10,knownAt:at(72)});
r=scenario('duplicate_benchmark_dates_cannot_select_favorable_first_row',events,at(140));
assert.equal(r.baseline.benchmarkStatus,'matched-open-to-open');assert.equal(r.improved.benchmarkStatus,'missing-matching-open-series');scenarios.push(r);
events=history();events[1].data.benchmarkSeries=benchmark();events[1].data.benchmarkSeries.bars[1].retracted=true;
r=scenario('withdrawn_benchmark_evidence_cannot_produce_relative_performance',events,at(140));
assert.equal(r.baseline.benchmarkStatus,'matched-open-to-open');assert.equal(r.improved.benchmarkStatus,'missing-matching-open-series');assert.equal(r.improved.matchedCostExcessReturnPct,null);scenarios.push(r);
events=history();events[1].data.bars[72].sourceConflict=true;
r=scenario('conflicting_original_stock_evidence_cannot_produce_paper_return',events,at(140));
assert.equal(r.baseline.status,'paper-estimate');assert.equal(r.improved.status,'missing');assert.equal(r.improved.netReturnPct,null);scenarios.push(r);
events=history();events[0].data.systems[0].verdict='fail';events[0].data.systems[1].verdict='unknown';events[1].data.bars[71].suspended=true;
events=freezeEvents(events);
const before=baseline.scorecards(events,{asOf:at(140),...costs}),after=current.scorecards(events,{asOf:at(140)});
const groupTotal=x=>x.groups.reduce((n,g)=>n+g.total,0),statusCounts={};for(const o of after.attempts)statusCounts[o.status]=(statusCounts[o.status]||0)+1;
assert.equal(groupTotal(before),groupTotal(after));assert.equal(groupTotal(after),after.attempts.length);
scenarios.push({id:'all_attempts_retain_denominator_and_nonwinning_states',inputFingerprint:digest(events),asOf:at(140),costs,
 baseline:{groupTotal:groupTotal(before),individualObservationRows:before.observations.length,attemptsAvailable:false},
 improved:{groupTotal:groupTotal(after),individualObservationRows:after.observations.length,individualAttempts:after.attempts.length,statusCounts},
 interpretation:'The previous group totals already retained denominator counts. The improvement adds traceable individual records for rejected, unknown, pending and missing attempts without deleting the original outcome observations.'});
events=history();events[0].data.benchmarkSeries={...benchmark(),bars:[{date:dates[70],open:99,knownAt:at(70)}]};
events[0].data.evaluationProtocol=current.buildEvaluationProtocol(events[0].data,{recordedAt:events[0].recordedAt});
events[0]=event(events[0].data,1);events[1].data.benchmarkSeries=benchmark('000300');
r=scenario('primary_relative_assessment_cannot_switch_benchmark_after_signal',events,at(140));
assert.equal(r.baseline.benchmarkStatus,'matched-open-to-open');assert.equal(r.improved.benchmarkStatus,'benchmark-identity-conflict');assert.equal(r.improved.matchedCostExcessReturnPct,null);scenarios.push(r);
const frozenCosts={feeBps:32,slippageBps:50,sellTaxBps:5};events=history();
events[0].data.evaluationProtocol=current.buildEvaluationProtocol(events[0].data,{recordedAt:events[0].recordedAt,costs:frozenCosts});events[0]=event(events[0].data,1);
events=freezeEvents(events);
const bp=select(baseline.scorecards(events,{asOf:at(140),...frozenCosts}),events),ap=select(current.scorecards(events,{asOf:at(140)}),events);
assert.equal(bp.netReturnPct,ap.netReturnPct);
scenarios.push({id:'frozen_primary_costs_equal_explicit_same_cost_baseline',inputFingerprint:digest(events),asOf:at(140),costs:frozenCosts,
 baseline:brief(bp),improved:brief(ap),interpretation:'Exactly the same proportional cost assumptions produce the same result. The change freezes those assumptions before participation and separates later sensitivity views.'});
const output={schemaVersion:1,evidenceType:'synthetic-logic-comparison-only',investmentValue:'unknown',independentMaturedMarketSamples:0,
 baselineRevision:revision,baselineFile:file,baselineSourceSha256:sha(original),
 improvedSourceSha256:sha(fs.readFileSync(path.join(repo,file))),protocolSourceSha256:sha(fs.readFileSync(path.join(bo,'src/core/research-evaluation-protocol.js'))),
 execution:'Original analytics implementation is loaded from the exact base commit. Both implementations consume the same frozen synthetic input and shared support functions; no past market sample or candidate version is claimed.',
 scope:{security:'600000',provider:'synthetic fields using tencent identity',calendar:'explicit weekday-only fixture, not a certified exchange holiday calendar',signalDate:dates[70],horizons:[1,5,20,60],participation:'original T+1, status, limit, corporate-action and volume gates retained'},
 costFormula:'100 * (exitOpen * (1 - slippageBps/10000) * (1 - (feeBps+sellTaxBps)/10000) / (entryOpen * (1 + slippageBps/10000) * (1 + feeBps/10000)) - 1)',
 limitations:['Synthetic fixtures validate causality, comparison scope and denominator behavior only.','No real execution, calibrated probability, strategy uplift, independent holdout, capacity or live deployment is certified.','Legacy snapshots stay descriptive. Existing latest-available price correction policy remains explicitly labeled.'],scenarios};
fs.writeFileSync(path.join(__dirname,'same-conditions-comparison.json'),JSON.stringify(output,null,2)+'\n');
process.stdout.write(JSON.stringify({ok:true,scenarios:scenarios.length,evidenceType:output.evidenceType,investmentValue:output.investmentValue,baselineRevision:revision})+'\n');
