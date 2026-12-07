'use strict';
// Deterministic arithmetic probes, never market data or profitability evidence.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'../../../../..');
const {adaptiveMovingAverageComparison,METHODS}=require(path.join(root,'V6_BO/src/core/research-adaptive-moving-averages'));
const day=i=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10);
const asOf=Date.parse('2026-12-08T16:00:00+08:00'),period=20,changeIndex=160,length=320;
const paths={
 constant:Array(length).fill(100),ramp:Array.from({length},(_,i)=>100+i*.05),
 step:Array.from({length},(_,i)=>i<changeIndex?100:110),
 alternating:Array.from({length},(_,i)=>100+(i%2?-1:1)),
 pulse:Array.from({length},(_,i)=>i===changeIndex?110:100),
 suspension:Array(length).fill(100),companyAction:Array.from({length},(_,i)=>i<changeIndex?100:50)
};
const results=[];
for(const [name,values] of Object.entries(paths)){
 const bars=values.map((close,i)=>({date:day(i),open:close,high:close+.5,low:close-.5,close,volume:100,complete:true,
  knownAt:Date.parse(day(i)+'T15:01:00+08:00')}));
 if(name==='suspension'){bars[changeIndex].suspended=true;bars[changeIndex].volume=0;}
 if(name==='companyAction')bars[changeIndex].corporateAction={type:'cash-and-shares',source:'synthetic-arithmetic',shareMultiplier:2,netCashPerShare:0};
 const started=performance.now(),r=adaptiveMovingAverageComparison(bars,{period,asOf,priceBasis:'unadjusted',source:'synthetic-arithmetic',sampleSet:'test'});
 const elapsedMs=performance.now()-started;
 results.push({name,inputSha256:crypto.createHash('sha256').update(JSON.stringify(bars)).digest('hex'),observations:bars.length,
  elapsedMs,comparison:r.comparison,currentStatus:r.status,currentReason:r.reason,gaps:r.gaps,
  methods:Object.fromEntries(METHODS.map(method=>{
   const first=r.points.find(p=>Number.isFinite(p.values[method])),after=r.points.filter(p=>p.index>=changeIndex&&Number.isFinite(p.values[method]));
   return [method,{firstValidIndex:first?.index??null,firstValidAvailability:first?.signalAvailableAt??null,
    ...(name==='step'?{halfAmplitudeDelayBars:after.find(p=>p.values[method]>=105)?.index-changeIndex,
     maximumOvershootAbove110:after.length?Math.max(0,...after.map(p=>p.values[method]-110)):null}:{}),
    currentReason:r.methodAvailability[method].currentReason}];
  }))});
}
const source=fs.readFileSync(path.join(root,'V6_BO/src/core/research-adaptive-moving-averages.js'));
const result={schemaVersion:1,original41Id:'D01',originalResearchIds:['S2-A01','S3-A08'],
 sourceSha256:crypto.createHash('sha256').update(source).digest('hex'),formulaVersion:'fayo-s2-a01-hl2-adaptive-v1',
 parameters:{period,changeIndex,length},inputPurpose:'deterministic-synthetic-arithmetic',
 frozenProbe:'Half-amplitude means the first post-step observation at or above105 after an input100→110 step. It is not a trading threshold.',
 statisticalLimit:'The paths are mathematical probes, not an independent financial sample. No candidate selected, ranked or promoted.',
 safety:{marketRequests:0,fees:0,productionWrites:0,externalMessages:0,tradePermission:false,original41AcceptedDelta:0},results};
fs.writeFileSync(path.join(__dirname,'response-study.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({cases:results.length,allOriginalMethods:METHODS.length,maxElapsedMs:Math.max(...results.map(r=>r.elapsedMs)),
 stepDelays:results.find(r=>r.name==='step').methods},null,2));
