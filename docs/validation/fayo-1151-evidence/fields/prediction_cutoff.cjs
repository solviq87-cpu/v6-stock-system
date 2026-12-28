'use strict';
// #168 STR08 / SYS42. Node 22, V6_BO. Local test only. Reuse the native
// probability-store suite's isolated historical date, registration and writer.
// No production endpoint, account, live quote, outgoing transport or model.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const file=path.resolve('tests/probability-reliability-store.test.js');
const req=require('node:module').createRequire(file),source=fs.readFileSync(file,'utf8');
const one=source.indexOf('\ntest('),two=source.indexOf('function originalSignal('),
 three=source.indexOf('\ntest(',two),four=source.indexOf('  const dir=root(t)',three),
 five=source.indexOf('  const e=originalSignal()',four);
assert.ok(one>0&&two>one&&three>two&&four>three&&five>four);
const setup=Function('require','t',source.slice(0,one)+source.slice(two,three)+source.slice(four,five)+
 '\nreturn {dir,signalRoot,registered,sourcePolicy,run,originalSignal,SignalJournal,Source,Evidence,dates,at}');
function assess(name,edit,pass){
 const callbacks=[];
 try{
  const {dir,signalRoot,registered,sourcePolicy,run,originalSignal,SignalJournal,Source,Evidence,dates,at}=setup(req,{after:f=>callbacks.push(f)});
  const t=at(2),baseline=originalSignal(),raw=structuredClone(baseline);
  edit(raw,t);
  const e=originalSignal(raw),ref={date:dates[2],code:e.code,signalId:e.signalId};
  const fixed=t+1;
  SignalJournal.appendEvidence(signalRoot,e,{clock:()=>fixed});
  const review=Evidence.reviewProductionSignalEvidence(e);
  const plan={...registered.result.plan,sourcePolicy},options={now:fixed,signalRoot};
  let prediction;
  try{prediction=Source.archivedPrediction(plan,ref,options)}catch{}
  const result=run(dir,{operation:'freeze',scope:'formal',requestId:'formal-freeze',
   planFingerprint:plan.fingerprint,prediction:ref},options);
  const accepted=result.status==='accepted';
  assert.equal(accepted,!!prediction,name);
  if(pass){
   assert.equal(accepted,true,name);
   assert.equal(result.result.predictions[0].value,.6);
   assert.equal(result.result.predictions[0].predictedAt,t);
  }
  return {name,pass,review:review.status,accepted};
 }finally{for(const f of callbacks.reverse())f()}
}

const checks=[
 ['original',()=>{},true],['no-order',e=>e.quote.canTrade=false,true],
 ['quality-no-order',e=>e.inputs.qualityEvidence.canTrade=false,true],
 ['no-authority',e=>e.inputs.qualityEvidence.canNotify=false],
 ['revoked-quote',e=>e.quote.revoked=true],
 ['delayed-quote',e=>e.quote.quoteFreshness='delayed'],
 ['late-condition',(e,t)=>e.conditions[0].updatedAt=t+1],
 ['late-condition-source',(e,t)=>e.inputs.metrics={originalRecord:{code:e.code,receivedAt:t+1}}],
 ['foreign-condition-source',e=>e.inputs.metrics={originalRecord:{code:'600099',quoteAt:e.triggerAt}}],
 ['later-reported-source',(e,t)=>e.inputs.metrics={originalRecord:{code:e.code,publishedAt:t+1}}],
 ['after-receipt',(e,t)=>e.capturedAt=t+2],
 ['after-publication',(e,t)=>e.inputs.news.originalEvidence[0].publishedAt=t+1],
 ['late-announcement',(e,t)=>e.inputs.news.originalEvidence[0].firstKnownAt=t+1],
 ['late-bar',(e,t)=>e.inputs.bars[0].priceKnownAt=t+1],
 ['future-day',e=>e.inputs.bars[0].date='2026-01-04'],
 ['late-funds',(e,t)=>e.inputs.funds={source:'eastmoney',receivedAt:t+1}],
 ['later-model',(e,t)=>e.strategyDependencies.files[0].firstKnownAt=t+1],
 ['mismatched-known',(e,t)=>e.inputs.qualityEvidence.receivedAt=t+1],
 ['mislabelled-source',e=>e.inputs.qualityEvidence.quoteSource='tencent'],
 ['future-source',(e,t)=>e.quote.firstKnownAt=t+1],
 ['future-quote-publication',(e,t)=>e.quote.publishedAt=t+1]
];
for(const [where,target] of [
 ['source',e=>e.inputs.qualityEvidence],['nested',e=>(e.quote.feed={quality:{}}).quality],
 ['old-source',e=>e.inputs.metrics={originalRecord:{code:e.code}}],
 ['bar',e=>e.inputs.bars[0]],['funds',e=>e.inputs.funds={source:'eastmoney'}],
 ['announcement',e=>e.inputs.news.originalEvidence[0]]
]){
 for(const [k,v] of Object.entries({revoked:true,withdrawn:true,authorized:false,simulated:true,available:false})){
  checks.push([where+'-'+k,e=>{const p=target(e); (p.originalRecord||p)[k]=v}]);
 }
}
checks.push(['restored',()=>{},true]);
const results=checks.map(([name,edit,pass=false])=>assess(name,edit,pass));
const hits=results.filter(x=>!x.pass&&x.accepted).map(x=>x.name);
console.log(JSON.stringify({controlled:true,dispatch:false,controls:results.filter(x=>x.pass).length,
 denials:results.filter(x=>!x.pass).length,hits}));
if(hits.length)process.exitCode=1;
