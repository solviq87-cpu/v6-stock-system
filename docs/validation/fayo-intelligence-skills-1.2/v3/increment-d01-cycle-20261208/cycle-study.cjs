'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../../../..');
const {causalMesaSeries,causalCycleSeries}=require(path.join(root,'V6_BO/src/core/research-causal-cycle'));
const {movingAverageSeries}=require(path.join(root,'V6_BO/src/core/research-moving-average-comparison'));
const length=1200,burnIn=400,mean=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
const day=i=>new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10);
const definitions=[...[10,20,40,100].map(period=>({name:'stationary-'+period,truth:period,values:Array.from({length},(_,i)=>100+5*Math.sin(2*Math.PI*i/period))})),
 {name:'constant',truth:null,values:Array(length).fill(100)},
 {name:'trend-only',truth:null,values:Array.from({length},(_,i)=>100+i/20)},
 {name:'noisy20',truth:20,values:Array.from({length},(_,i)=>100+5*Math.sin(2*Math.PI*i/20)+((i*37)%19-9)/10)}];
const unclipped20=Array.from({length},(_,i)=>100+5*Math.sin(2*Math.PI*i/20));
definitions.push({name:'upper-clipped20',truth:20,values:unclipped20.map(x=>Math.min(102.5,x)),reference:unclipped20});
let phase=0;definitions.push({name:'period20-to40',truth:null,values:Array.from({length},(_,i)=>{const value=100+5*Math.sin(phase);phase+=2*Math.PI/(i<burnIn?20:40);return value;})});
function projection(values,period,offset){
 const xs=values.slice(burnIn);if(xs.some(x=>!Number.isFinite(x)))return null;
 let sine=0,cosine=0;for(let j=0;j<xs.length;j++){const t=j+burnIn,y=xs[j]-offset;sine+=y*Math.sin(2*Math.PI*t/period);cosine+=y*Math.cos(2*Math.PI*t/period);}
 sine*=2/xs.length;cosine*=2/xs.length;const angle=Math.atan2(cosine,sine);
 return {gainAgainstInputAmplitude5:Math.hypot(sine,cosine)/5,principalPhaseRadians:angle,principalPhaseDelayObservations:-angle/(2*Math.PI/period)};
}
const results=definitions.map(d=>{
 const mesa=causalMesaSeries(d.values),estimates=mesa.points.slice(burnIn).map(p=>p.values.dominantCycle).filter(Number.isFinite);
 const baseline=movingAverageSeries(d.values,{period:20});
 const bandpass=causalCycleSeries(d.values.map((close,i)=>({day:day(i),close})),{period:20,bandwidth:.3});
 let delay=null;
 if(d.name==='period20-to40')for(let i=burnIn;i+10<=length;i++){
  if(mesa.points.slice(i,i+10).every(p=>Number.isFinite(p.values.dominantCycle)&&Math.abs(p.values.dominantCycle-40)<=4)){delay=i-burnIn;break;}
 }
 let clipping;
 if(d.reference){
  const reference=causalMesaSeries(d.reference),rmse=xs=>Math.sqrt(mean(xs.map(x=>x*x)));
  clipping={ceiling:102.5,rule:'min(102.5,100+5*sin(2*pi*t/20))',
   scope:'Fixed absolute-price clipping probe only; not an exchange daily-price-limit model or actual limit-up history.',
   clippedObservations:d.values.filter((x,i)=>x!==d.reference[i]).length,
   inputRootMeanSquareDistortion:rmse(d.values.slice(burnIn).map((x,i)=>x-d.reference[i+burnIn])),
   outputRootMeanSquareDifferenceFromUnclipped:Object.fromEntries(['mama','fama','dominantCycle'].map(name=>[name,
    rmse(mesa.points.slice(burnIn).map((p,i)=>p.values[name]-reference.points[i+burnIn].values[name]))])),
   realLimitUpRegimeValidation:'unknown'};
 }
 return {name:d.name,knownSyntheticCycle:d.truth,observations:length,evaluationBurnIn:burnIn,
  inputSha256:crypto.createHash('sha256').update(JSON.stringify(d.values)).digest('hex'),
  estimator:{available:estimates.length,unavailable:length-burnIn-estimates.length,mean:mean(estimates),
   minimum:estimates.length?Math.min(...estimates):null,maximum:estimates.length?Math.max(...estimates):null,
   meanAbsoluteError:d.truth&&estimates.length?mean(estimates.map(x=>Math.abs(x-d.truth))):null},
  ...(d.name==='period20-to40'?{trackingDelayTo10ConsecutiveWithin10PercentOf40:delay}:{}),
  ...(clipping?{clipping}:{}),
  ...(d.name.startsWith('stationary-')?{stationaryFundamental:Object.fromEntries([
   ['mama',projection(mesa.points.map(p=>p.values.mama),d.truth,100)],['fama',projection(mesa.points.map(p=>p.values.fama),d.truth,100)],
   ['sma20',projection(baseline.points.map(p=>p.values.sma),d.truth,100)],['ema20',projection(baseline.points.map(p=>p.values.ema),d.truth,100)],
   ['inheritedS4Bandpass20',projection(bandpass.points.map(p=>p.value),d.truth,0)]])}:{}),
  inheritedBandpassWarmup:bandpass.warmup,cycleAccuracyCertified:false,financialContribution:'not-established'};
});
const sourceFile=path.join(root,'V6_BO/src/core/research-causal-cycle.js');
const output={schemaVersion:1,original41Id:'D01',originalResearchId:'S2-A05',formulaVersion:'fayo-s2-a05-causal-mesa-v1',
 sourceSha256:crypto.createHash('sha256').update(fs.readFileSync(sourceFile)).digest('hex'),purpose:'deterministic-synthetic-cycle-and-delay-study',
 frozenParameters:{fastLimit:.5,slowLimit:.05,sourceWarmup:33,zeroStateInitialization:true,length,evaluationBurnIn:burnIn},
 phaseConvention:'Principal fundamental phase delay is modulo one synthetic period, frequency-specific, and not a future-data permission or an actual execution timestamp.',
 estimatorLimit:'Raw period is bounded6..50 before causal smoothing. A100-period result near50 is a limitation, not successful100-period identification. Trend-only data has no known cyclic truth.',
 inheritedFilter:'Original S4-A05 causalCycleSeries and its fixed initialization-error budget are reused unchanged; no bandpass was renamed as Hilbert.',
 noncausalComparison:'No centered/symmetric future-window output is generated or admitted as an online candidate. Prefix mutation tests independently verify the one-sided implementation.',
 newMarketRequests:0,newDependencies:0,fees:0,productionWrites:0,autoPromotion:false,results};
fs.writeFileSync(path.join(__dirname,'cycle-study.json'),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({cases:results.length,estimates:results.map(r=>({name:r.name,mean:r.estimator.mean,meanAbsoluteError:r.estimator.meanAbsoluteError,trackingDelay:r.trackingDelayTo10ConsecutiveWithin10PercentOf40}))},null,2));
