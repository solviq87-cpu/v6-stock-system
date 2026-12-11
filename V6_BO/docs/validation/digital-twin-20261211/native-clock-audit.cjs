'use strict';
// Original DTL03/05/31/60: reproduce native admission only, never repair it here.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=x=>sha(JSON.stringify(x));
const {runNativeDaily}=require(path.join(root,'V6_BO/src/core/native-strategy-daily-runner'));
const {dailyModelClock}=require(path.join(root,'V6_BO/src/strategy/model-evidence-clock'));
const pack=require(path.join(root,'V6_BO/strategies/a-share-strategy-pack.json'));
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10)),target=32;
const at=(date,hour)=>Date.parse(date+'T'+hour+':00:00+08:00');
const original={source:'fixture',asOf:dates.at(-1),stocks:[{code:'000001',bars:dates.map((date,i)=>({date,open:10+i*.1,high:11+i*.1,low:9+i*.1,close:10+i*.1,volume:10000,knownAt:at(date,'20'),receivedAt:at(date,'20'),recordedAt:at(date,'20')}))}]};
// The independent GPT/Python channels below are copied from the existing
// phase4-native-daily-evidence test fixture, not market factors or real Python runs.
const options={snapshots:{},pythonEvidence:{}};
for(const i of [target,target+1]){
 const date=dates[i],key='000001/'+date,knownAt=at(date,'20');
 const fields=[...new Set(pack.strategies.flatMap(s=>s.rules.map(r=>r.field)))];
 options.snapshots[key]={symbol:'000001',observedThrough:date,knownAt,gptSnapshotObservedThrough:date,
  gptSnapshot:Object.fromEntries(fields.map(k=>[k,k==='riskScore'?0:90])),
  market:{breadthScore:70,indexTrendScore:70,marketVolumeScore:70,riskScore:0,volatilityScore:20,sentimentScore:70}};
 options.pythonEvidence[key]={symbol:'000001',date,observedThrough:date,knownAt,evaluatorVersion:'python-native/fixture-v1',
  provenance:'python-runtime:isolated-fixture',rounds:[1,2,3].map(round=>({round,verdict:'pass',reason:'原测试式合成独立通道回执',observedThrough:date}))};
}
const protocols=[
 {id:'baseline',fields:{},expectedVisible:true},
 {id:'closed-false-existing-rejection-control',fields:{closed:false},expectedVisible:false},
 {id:'complete-false',fields:{complete:false},expectedVisible:false},
 {id:'final-false',fields:{final:false},expectedVisible:false},
 {id:'quality-usable-false',fields:{quality:{usable:false}},expectedVisible:false},
 {id:'quality-fresh-false',fields:{quality:{fresh:false}},expectedVisible:false},
 {id:'unreceived-revision-old-receipts',fields:{revisedAt:at(dates[target],'21')},expectedVisible:false},
 {id:'received-revision-legal-evening',fields:{revisedAt:at(dates[target],'21'),knownAt:at(dates[target],'22'),receivedAt:at(dates[target],'22'),recordedAt:at(dates[target],'22')},expectedVisible:true},
 {id:'legal-late-same-day-receipt',fields:{knownAt:at(dates[target],'23'),receivedAt:at(dates[target],'23'),recordedAt:at(dates[target],'23')},expectedVisible:true}
];
const before=hash({original,options});
const baseline=runNativeDaily(structuredClone(original),structuredClone(options));
function projectedProvenance(history,i,start,system){
 const bars=history.stocks[0].bars.slice(start,i+1),rows=bars.map((b,j)=>({...b,pct:j?100*(b.close/bars[j-1].close-1):null}));
 const key='000001/'+dates[i],context=options.snapshots[key]||{};
 return `native-daily/${system}/${hash({key,system,rows,context}).slice(0,20)}`;
}
function inspectAt(result,history,i){
 const cutoff=Date.parse(dates[i]+'T23:59:59.999+08:00');let lastGap=-1;
 for(let j=0;j<=i;j++){const clock=dailyModelClock(history.stocks[0].bars[j]);if(!Number.isFinite(clock)||clock>cutoff)lastGap=j;}
 const referenceStart=lastGap+1,actual=result.details[i].results,signals=Object.fromEntries(['fourteen','bazi'].map(system=>[system,result.signals.find(s=>s.system===system&&s.date===dates[i]).provenance]));
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 return {index:i,date:dates[i],dailyResearchCutoff:cutoff,referenceSuffixStart:referenceStart,referenceSuffixBars:i-referenceStart+1,
  results:actual,actualPriceProvenance:signals,
  unavailableReason:Object.fromEntries(['fourteen','bazi'].map(system=>[system,/收盘K线在决策时点不可用/.test(actual[system].reason||'')])),
  fullPrefixProvenanceMatched:Object.fromEntries(['fourteen','bazi'].map(system=>[system,signals[system]===projectedProvenance(history,i,0,system)])),
  sharedReferenceSuffixProvenanceMatched:Object.fromEntries(['fourteen','bazi'].map(system=>[system,signals[system]===projectedProvenance(history,i,referenceStart,system)])),
  priceResultsEqualBaseline:Object.fromEntries(['fourteen','bazi'].map(system=>[system,same(actual[system],baseline.details[i].results[system])])),
  independentChannelsEqualBaseline:Object.fromEntries(['gpt','python'].map(system=>[system,same(actual[system],baseline.details[i].results[system])]))};
}
const records=protocols.map(protocol=>{
 const history=structuredClone(original);Object.assign(history.stocks[0].bars[target],protocol.fields);
 const result=protocol.id==='baseline'?baseline:runNativeDaily(history,structuredClone(options));
 const clock=dailyModelClock(history.stocks[0].bars[target]);const targetView=inspectAt(result,history,target),nextView=inspectAt(result,history,target+1);
 const referenceVisible=Number.isFinite(clock)&&clock<=targetView.dailyResearchCutoff;
 return {id:protocol.id,classification:'synthetic-native-evidence-admission-audit-not-market-or-trade',expectedVisible:protocol.expectedVisible,
  inputFingerprint:hash(history),optionsFingerprint:hash(options),mutatedBar:history.stocks[0].bars[target],
  sharedClockReference:{function:'dailyModelClock compared with original 23:59:59.999 daily research cutoff, not 15:00',clock:Number.isFinite(clock)?clock:null,clockState:Number.isFinite(clock)?'finite':'unavailable-Infinity',referenceVisible},
  prefixBeforeTargetIdentical:JSON.stringify(result.details.slice(0,target))===JSON.stringify(baseline.details.slice(0,target)),target:targetView,next:nextView,
  nativePriceAdmission:targetView.unavailableReason.fourteen&&targetView.unavailableReason.bazi?'explicit-current-bar-rejection':'price-factor-path-entered',
  counterexample:!referenceVisible&&!targetView.unavailableReason.fourteen&&!targetView.unavailableReason.bazi,
  canTrade:result.canTrade,verifiedLive:result.verifiedLive,internallyCalledOriginalPaperReplay:true,
  tradeOrReturnMetricsCopied:false,coverage:result.coverage};
});
assert.equal(hash({original,options}),before,'caller input mutated');
const body={schemaVersion:1,originalItems:[3,5,31,60],classification:'one-bounded-synthetic-native-clock-audit-no-core-fix',
 targetIndex:target,targetDate:dates[target],targetCutoff:dates[target]+'T23:59:59.999+08:00',fixture:original,independentChannelFixture:options,
 protocolCases:protocols,records,sourceBeforeAfterCallerInputStable:true,canTrade:false,canNotify:false,productionChanged:false,
 actualNativeCalls:protocols.length,independentClockRole:'existing quality reference only; does not change native code or its daily cutoff',
 limitations:['price-factor admission can be wrong while native overall verdict stays unknown','GPT/Python inputs are original-test-style explicit synthetic independent receipts, not actual model outputs','original native internally invokes its own paper replay; no trade/return metrics are copied or interpreted','not a production signal/real market failure or upgrade authorization']};
body.resultFingerprint=hash(body);process.stdout.write(JSON.stringify(body)+'\n');
