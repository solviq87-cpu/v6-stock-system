'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const dir='/workspace/recovery-evidence/dat-breadth-review';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const planRaw=fs.readFileSync(dir+'/NEXT_22_25_26_PLAN.json');
if(sha(planRaw)!=='aefaaa6c62ee7d07e9da94f620ea79386074ac8ed62235f13ecb314c519e6489')throw Error('Plan identity mismatch');
const plan=JSON.parse(planRaw),pinned={};
for(const [key,ref]of Object.entries(plan.sourceRefs)){
 const bytes=fs.readFileSync(ref.path);if(bytes.length!==ref.bytes||sha(bytes)!==ref.sha256)throw Error('Input/source changed '+key);pinned[key]=bytes;
}
const market=JSON.parse(pinned.marketStudy),indexes=JSON.parse(pinned.oldIndexStudy),mapping=JSON.parse(pinned.sourceOriginals);
for(const r of market.records){const m=mapping.find(x=>x.path===r.path),b=fs.readFileSync(r.path);if(!m||b.length!==m.size||sha(b)!==m.sha256||sha(b)!==r.sha256||!r.valid)throw Error('Original source changed/invalid '+r.day);}
const {classifyMarket}=require(plan.sourceRefs.classificationSource.path);
const {projectRegimeTransitions}=require(plan.sourceRefs.transitionSource.path);
const dates=plan.window.dates,referenceDay=plan.window.referenceQuoteDay,asOf='2026-12-15';
const indexData=indexes.rows.map(r=>({code:r.code,name:r.name,source:r.source,declaredKnownAt:r.sourceDeclaredKnownAt,reference:r.inputBars.find(x=>x[0]===referenceDay)?.[1],prices:new Map(r.inputBars.map(([d,p])=>[d,p])),changes:new Map(r.inputSessions.map(x=>[x.tradeDate,x.indexChangePct]))}));
if(indexData.length!==3||indexData.some(r=>!(r.reference>0)))throw Error('Original reference missing');
let previous=null;
const joined=dates.map(day=>{
 const m=market.records.find(r=>r.day===day);if(!m?.valid)throw Error('Market join missing '+day);
 const r=m.distribution,n=r.observed;
 const qs=indexData.map(x=>{const p=x.prices.get(day),change=x.changes.get(day);if(!(p>0)||!Number.isFinite(change))throw Error('Original index join missing '+x.code+'/'+day);return{code:x.code,name:x.name,source:x.source,originalQuotePrice:p,referenceDay,originalReferencePrice:x.reference,alreadyCalculatedDailyChangePct:change,newPriceVsReferencePct:100*(p/x.reference-1),atOrAboveReference:p>=x.reference,sourceDeclaredKnownAt:x.declaredKnownAt};});
 const allUp=qs.every(x=>x.alreadyCalculatedDailyChangePct>0),allDown=qs.every(x=>x.alreadyCalculatedDailyChangePct<0),allRef=qs.every(x=>x.atOrAboveReference);
 const net=r.adv-r.dec;
 const easing=previous?{decliningShareLower:r.dec*previous.observed<previous.dec*n,limitDownShareLower:r.downLimit*previous.observed<previous.downLimit*n,both:r.dec*previous.observed<previous.dec*n&&r.downLimit*previous.observed<previous.downLimit*n,comparedWith:previous.day}:null;
 previous=r;
 const b=Number((100*r.adv/n).toFixed(2));
 const partial=classifyMarket({breadthScore:b});
 const interval={rawAttackLower:0.28*b-12,rawAttackUpper:0.28*b+60,defensiveLower:0.25*(100-b),defensiveUpper:100-0.25*b};
 const possible=['risk_on','risk_off','trend','mean_reversion','neutral'].filter(x=>x==='risk_on'?interval.rawAttackUpper>=66:x==='trend'?b>=52:true);
 return{day,marketOriginal:{path:m.path,sha256:m.sha256,declaredScope:r.scope,declaredSource:r.source,observed:n,total:r.total,adv:r.adv,dec:r.dec,flat:r.flat,downLimit:r.downLimit,quoteAt:r.quoteAt,declaredKnownAt:r.knownAt,coverage:n/r.total},indexes:qs,observableFacts:{allThreeDailyUp:allUp,allThreeDailyDown:allDown,netAdvancers:net,netBreadth:net/n,allThreeAtOrAbovePreWindowReference:allRef,indexReboundWithoutPositiveBreadth:allUp&&net<0,observedDecliningShare:r.dec/n,observedLimitDownShare:r.downLimit/n,observedRiskPressureEasing:easing},classificationIdentifiability:{conditionalReportedBreadthFeature:b,notQualifiedStockSnapshot:true,originalPartialConsumerOutput:partial,legacyRegimeIsDiagnosticNotObserved:true,unknownIndependentScoreCount:5,interval,possibleRegimesGivenOnlyThisFeature:possible,ruledOutByExistingRuleBounds:['risk_on','risk_off','trend','mean_reversion','neutral'].filter(x=>!possible.includes(x)),observedScientificMarketRegime:null}};
});
const jointRepairs=[];
for(let i=0;i<joined.length-1;i++){
 const a=joined[i],b=joined[i+1];
 if(a.observableFacts.allThreeAtOrAbovePreWindowReference&&b.observableFacts.allThreeAtOrAbovePreWindowReference&&a.observableFacts.netBreadth>=0&&b.observableFacts.netBreadth>=0)jointRepairs.push({referenceRegainedDate:a.day,confirmationDate:b.day,originalDatePair:[i,i+1]});
}
const first=jointRepairs[0]??null,after=first?joined.filter(r=>r.day>first.confirmationDate).map(r=>({day:r.day,netBreadth:r.observableFacts.netBreadth,netAdvancers:r.observableFacts.netAdvancers,allThreeDailyDown:r.observableFacts.allThreeDailyDown,allThreeStillAtOrAboveReference:r.observableFacts.allThreeAtOrAbovePreWindowReference})):[];
const transitionRows=joined.map(r=>({date:r.day,knownAt:asOf,regime:null}));
const transition=projectRegimeTransitions(transitionRows,{tradeDates:dates,asOf});
const allHaveCommon=joined.every(r=>r.classificationIdentifiability.possibleRegimesGivenOnlyThisFeature.includes('neutral')&&r.classificationIdentifiability.possibleRegimesGivenOnlyThisFeature.includes('risk_off'));
const result={kind:'actual-next-batch-original22b25a26a-joined-facts-and-identifiability-study',originalIds:plan.originalIds,planSha256:sha(planRaw),sourceRefs:plan.sourceRefs,recordedAfterCalculationUtc:new Date().toISOString(),asOf,selection:plan.window,originalEntryCalls:{classifyMarketRealPartialBreadthCalls:joined.length,projectRegimeTransitionsExplicitUnknownRowsCalls:1,old57MeasurementReruns:0,originalMarketStudyReruns:0,providerRequests:0},joined,
 original22b:{scienceClassAssigned:false,indexReboundWithoutPositiveBreadthDays:joined.filter(x=>x.observableFacts.indexReboundWithoutPositiveBreadth).map(x=>x.day),observedRiskPressureBothEaseDays:joined.filter(x=>x.observableFacts.observedRiskPressureEasing?.both).map(x=>x.day),allFirstReferenceJointRepairPairs:jointRepairs,firstJointRepair:first,allSubsequentJoinedObservations:after,firstLaterNegativeBreadth:after.find(x=>x.netBreadth<0)??null,conclusion:'Actual index-price repair, weak breadth and risk-pressure observations are distinguishable factual signatures. They do not uniquely identify weak rebound/trend repair/risk release/true reversal science classes. First joint repair followed by negative breadth is retained as concrete counterevidence to equating reference repair with persistent full-market reversal.'},
 original25a:{actualObservedRegimeDays:joined.filter(x=>x.classificationIdentifiability.originalPartialConsumerOutput.observedRegime!==null).length,unknownRegimeDays:joined.filter(x=>x.classificationIdentifiability.originalPartialConsumerOutput.observedRegime===null).length,partialCoverage:'reported breadth feature1/6; other5 independent scores not observed',alwaysFeasibleNeutralAndRiskOff:allHaveCommon,conditionalRiskOnExcludedDays:joined.filter(x=>x.classificationIdentifiability.ruledOutByExistingRuleBounds.includes('risk_on')).map(x=>x.day),conditionalTrendExcludedDays:joined.filter(x=>x.classificationIdentifiability.ruledOutByExistingRuleBounds.includes('trend')).map(x=>x.day),eightUserStatesNotFullyMapped:true,conclusion:'The existing fixed rules are non-identifiable from available breadth alone on all12 dates. Conditional rule exclusions are evidence, not observed classifications; no legacy50 or fixture score is promoted to data.'},
 original26a:{originalUnknownProjection:transition,actualKnownTransitions:null,countedKnownTransitionsMeansNotActualZero:true,logicalFeasibleTransitionCountBounds:allHaveCommon?{minimum:0,maximum:joined.length-1,allIntegersInBetweenFeasible:true,proof:'Each day permits both neutral and risk_off under the unchanged scoring rules. A constant assignment permits0; alternate on any firstk edges then retain last state permits each k=0..11. These are logical completions of missing inputs, not observations or market experiment trials.'}:null,conclusion:'Actual strong-to-weak/weak-to-strong and other scientific market-state transitions cannot be identified from this input. Unknowns remain unknown; actual0 transitions is not asserted.'},
 limits:plan.limitations,notOriginalConditionCompletedByText:true,formalAcceptanceChanged:false,officialStrategyThresholdsChanged:false,canTrade:false,canNotify:false};
fs.writeFileSync(dir+'/NEXT_22_25_26_RESULT.json',JSON.stringify(result,null,2)+'\n');
process.stdout.write(JSON.stringify({joinedDays:joined.length,indexQuoteJoinCells:joined.length*3,indexReboundButBreadthNegative:result.original22b.indexReboundWithoutPositiveBreadthDays,firstJointRepair:first,firstLaterNegativeBreadth:result.original22b.firstLaterNegativeBreadth,actualObservedRegimeDays:result.original25a.actualObservedRegimeDays,conditionalRiskOnExcludedDays:result.original25a.conditionalRiskOnExcludedDays,conditionalTrendExcludedDays:result.original25a.conditionalTrendExcludedDays,originalUnknownProjection:{unknownSessions:transition.unknownSessions,transitionCount:transition.transitionCount},logicalBounds:result.original26a.logicalFeasibleTransitionCountBounds},null,2)+'\n');
