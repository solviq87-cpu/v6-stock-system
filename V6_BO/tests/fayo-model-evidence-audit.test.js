'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../src/core/fayo-model-evidence-audit');
const summary=(ids)=>({samples:ids.map(symbol=>({symbol,status:'valid'}))});
test('F46 paired drift separates new universe and valid coverage from matched score changes',()=>{const a={rows:[{symbol:'600000',x:40},{symbol:'600001',x:100}]},b={rows:[{symbol:'600000',x:50},{symbol:'600002',x:0}]};const r=A.pairedDrift(a,b,'x',summary(['600000','600001']),summary(['600000','600002']));assert.equal(r.commonValid,1);assert.equal(r.pairedMeanShift,10);assert.equal(r.addedSymbols,1);assert.equal(r.removedSymbols,1);assert.equal(r.decayVerified,false);assert.equal(r.unitVersionVerified,false);});
test('F46 missing paired samples never become zero or causal decay',()=>{const a={rows:[{symbol:'600000',x:0}]},b={rows:[{symbol:'600000',x:5}]};const r=A.pairedDrift(a,b,'x',summary(['600000']),summary([]));assert.equal(r.pairedMeanShift,null);assert.equal(r.commonUniverse,1);assert.equal(r.commonValid,0);assert.equal(r.noLongerValid,1);});
const days=()=>Array.from({length:5},(_,i)=>({day:'2026-01-0'+(i+1),targetDate:'2026-01-12',regime:i===0?'systemic-selloff':i===1?'not-systemic-selloff':'unknown',rows:Array.from({length:5},(_,j)=>({symbol:String(600000+j),targetDate:'2026-01-12',values:{a:j*10,b:j*10},returnPct:j-2}))}));
const ics=()=>Array.from({length:5},()=>({originalIC:.1,acceptedIC:.2,proposedIC:.3}));
const weights=[{a:1,b:1},{a:2,b:1},{a:3,b:1}];
test('F46/F47 same matured cross section and regime, gross price labels not net execution',()=>{const r=A.researchScorecard(days(),ics(),['a','b'],weights);assert.deepEqual(r.environment.map(g=>g.signalDays),[1,1,3]);assert.equal(r.environment[0].independentTradingDays,null);assert.equal(r.ranking.pairedDays,5);assert.equal(r.ranking.variants.original.meanGrossPriceReturnPct,1);assert.equal(r.ranking.variants.proposed.netReturnPct,null);assert.equal(r.changesPromotionGate,false);});
test('F47 tied boundary and target mismatch cause common-day abstention',()=>{const d=days();d[0].rows[1].values={a:20,b:20};d[1].rows[0].targetDate='2026-01-13';const r=A.researchScorecard(d,ics(),['a','b'],weights);assert.equal(r.ranking.pairedDays,3);assert.equal(r.ranking.unavailableDays,2);assert.equal(r.ranking.rows[0].ranking,null);});
const node={id:'a'.repeat(64),symbol:'600000',field:'value',value:5,source:'original',status:'derived-unverified',availableAt:10,receivedAt:10};
const rule={id:'rule1',system:'fourteen',version:'v1',status:'pass',value:5,threshold:4,evidenceIds:[node.id]};
const data=()=>({symbol:'600000',asOf:20,conditions:[rule],evidence:[node]});
test('F48 rule evidence shows only actual bound fields and no causal contribution',()=>{const r=A.projectRuleEvidence(data());assert.equal(r.boundConditions,1);assert.equal(r.rows[0].references[0].field,'value');assert.equal(r.rows[0].value,5);assert.equal(r.featureContribution,null);assert.equal(r.canTrade,false);});
test('F48 missing, duplicate, future, wrong-value, wrong-symbol and unknown evidence stay unknown',()=>{for(const evidence of [[],[node,node],[{...node,receivedAt:21}],[{...node,value:6}],[{...node,symbol:'600001'}],[{...node,status:'unknown'}]]){const r=A.projectRuleEvidence({...data(),evidence});assert.equal(r.boundConditions,0);assert.equal(r.rows[0].value,null);assert.deepEqual(r.rows[0].references,[]);}});
test('F48 pagination reports total condition denominator',()=>{const r=A.projectRuleEvidence({...data(),conditions:Array.from({length:105},(_,i)=>({...rule,id:'rule'+i}))});assert.equal(r.conditionTotal,105);assert.equal(r.rows.length,100);assert.equal(r.omittedRows,5);});
const receipt=(extra={})=>({inputFingerprint:'frozen',modelKey:'m',symbol:'600000',provider:'tencent',originDate:'2026-01-02',targets:[{horizon:1,targetDate:'2026-01-05'},{horizon:5,targetDate:'2026-01-09'}],rows:[{horizon:1,status:'observed-unverified'}],latencyMs:0,peakMemoryMb:null,...extra});
test('F50 full registered denominator distinguishes not submitted and calendar unavailable',()=>{const r=A.forwardScopeReport([receipt()],Date.parse('2026-01-10T00:00:00Z'));assert.equal(r.expectedCalendarCoveredHorizons,2);assert.equal(r.submittedHorizons,1);assert.equal(r.dueNotSubmittedHorizons,1);assert.equal(r.calendarUnknownHorizons,2);assert.equal(r.declaredLatencySamples,1);assert.equal(r.realShadowRuns,null);assert.equal(r.verifiedRuntimeCost,null);});
test('F50 duplicate receipt does not expand expected horizons, other model remains separate',()=>{const r=A.forwardScopeReport([receipt(),receipt({rows:[{horizon:1,status:'repeated-origin'},{horizon:5,status:'pending'}]}),receipt({modelKey:'m2',rows:[{horizon:5,status:'input-unavailable'}]})],Date.parse('2026-01-06T00:00:00Z'));assert.equal(r.registeredModelInputs,2);assert.equal(r.expectedCalendarCoveredHorizons,4);assert.equal(r.submittedHorizons,3);assert.equal(r.observedHorizons,1);assert.equal(r.unusableOrRepeatedHorizons,1);assert.equal(r.pendingHorizons,1);assert.equal(r.receiptCount,3);assert.equal(r.notSubmittedHorizons,1);assert.equal(r.canTrade,false);});
test('F50 empty archive does not claim any real runtime',()=>{const r=A.forwardScopeReport([],Date.now());assert.equal(r.status,'no-registered-input');assert.equal(r.realShadowRuns,null);assert.equal(r.approvedForProduction,false);});

test('fixed alert budget uses binary gross labels, tie-averaged DCG and common maturity dates',()=>{
 const d=days()[0];
 // Top ranks have one positive in a two-way tie, then a second positive.
 d.rows.forEach((r,i)=>{r.values={a:[80,80,60,40,20][i],b:[80,80,60,40,20][i]};r.returnPct=[-1,1,2,0,0][i];});
 const original=()=>A.researchScorecard([d],ics(),['a','b'],weights).ranking.rows[0].alertBudgets.map(b=>b.variants.original);
 const [one,three]=original();
 assert.equal(one.status,'tied-cutoff');assert.equal(one.hits,null);
 assert.equal(three.hits,2);assert.equal(three.falseAlerts,1);assert.equal(three.missed,0);
 assert.equal(three.precision,.666667);assert.equal(three.recall,1);
 const ideal=1+1/Math.log2(3),expected=(ideal/2+1/Math.log2(4))/ideal;
 assert.ok(Math.abs(three.ndcg-expected)<1e-6);
 d.rows.reverse();assert.deepEqual(original(),[one,three]);
 d.rows.forEach(r=>{r.returnPct=0;});
 assert.deepEqual(original()[1],{k:3,status:'observed',candidates:5,positives:0,hits:0,falseAlerts:3,missed:0,precision:0,recall:null,ndcg:null});
});

test('paired top-three additions and omissions retain realized price labels from the same candidate set',()=>{
 const d=days()[0];
 d.rows.forEach((row,i)=>{row.values={a:20*i,b:80-20*i};});
 const comparison=A.researchScorecard([d],ics(),['a','b'],[{a:3,b:1},{a:3,b:1},{a:1,b:3}]);
 assert.deepEqual(comparison.ranking.rows[0].proposedVsOriginalTop3,{
  entered:[{symbol:'600000',grossPriceReturnPct:-2},{symbol:'600001',grossPriceReturnPct:-1}],
  left:[{symbol:'600004',grossPriceReturnPct:2},{symbol:'600003',grossPriceReturnPct:1}]});
 assert.equal(comparison.ranking.executionVerified,false);
});

test('top-one remains comparable if the original top-three cutoff is tied',()=>{
 const d=days()[0];
 d.rows.forEach((r,i)=>{r.values={a:[90,80,70,70,10][i],b:[90,80,70,70,10][i]};});
 const day=A.researchScorecard([d],ics(),['a','b'],weights).ranking.rows[0];
 assert.equal(day.alertBudgets[0].paired,true);assert.equal(day.alertBudgets[1].paired,false);
 assert.equal(day.ranking,null);assert.equal(day.proposedVsOriginalTop3,undefined);
});

test('F48 rejects reversed original observation clocks even when all clocks precede decision',()=>{
 for(const extra of [{sourceTimestamp:11},{periodEnd:11},{availableAt:9,sourceTimestamp:10},{receivedAt:9,periodEnd:10}]){
  const r=A.projectRuleEvidence({...data(),evidence:[{...node,...extra}]});
  assert.equal(r.boundConditions,0);assert.equal(r.unboundConditions,1);assert.equal(r.rows[0].value,null);assert.deepEqual(r.rows[0].references,[]);
 }
});
test('F48 cannot bind withdrawn, synthetic, missing or malformed numeric evidence as facts',()=>{
 const bad=[{missingReason:'source missing'},{source:' '},{field:' '},{value:Infinity},{value:NaN},
 ...['simulated','synthetic','mock','fixture','retracted','revoked','withdrawn','invalidated','conflict'].map(k=>({[k]:true}))];
 for(const extra of bad){
  const evidence={...node,...extra},condition={...rule,value:evidence.value};
  const r=A.projectRuleEvidence({...data(),conditions:[condition],evidence:[evidence]});
  assert.equal(r.boundConditions,0);assert.equal(r.rows[0].value,null);assert.deepEqual(r.rows[0].references,[]);
  assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
 }
});
test('F48 all references must be valid; finite zero, false and negative original values remain usable',()=>{
 const second={...node,id:'b'.repeat(64),value:7,withdrawn:true};
 assert.equal(A.projectRuleEvidence({...data(),conditions:[{...rule,evidenceIds:[node.id,second.id]}],evidence:[node,second]}).boundConditions,0);
 for(const value of [0,false,-5,5,'observed']){
  const r=A.projectRuleEvidence({...data(),conditions:[{...rule,value}],evidence:[{...node,value,sourceTimestamp:8,periodEnd:9,missingReason:null,withdrawn:false}]});
  assert.equal(r.boundConditions,1);assert.equal(r.rows[0].value,value);assert.equal(r.featureContribution,null);assert.equal(r.canTrade,false);
 }
});
