'use strict';
// Original144-A08 fixed arithmetic probes. They are never registered signals.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../../../..');
const {adaptiveMovingAverageComparison,METHODS}=require(path.join(root,'V6_BO/src/core/research-adaptive-moving-averages'));
const {causalMesaComparison}=require(path.join(root,'V6_BO/src/core/research-causal-cycle'));
const day=i=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10);
const names=[...METHODS,'mama','fama'];
function probeEpisodes(rows,{level,origin=160}){
 const episodes=[];let active=null,previous=null;
 const finish=reason=>{if(active){episodes.push({...active,complete:reason==='below-level'&&!active.leftCensored,endReason:reason});active=null;}};
 for(const row of rows){
  if(!row.eligible||!Number.isFinite(row.value)||!Number.isFinite(row.price)){
   finish('unavailable');previous=null;continue;
  }
  if(row.value>=level){
   if(!active)active={start:row.index,end:row.index,durationObserved:0,leftCensored:previous===null};
   active.end=row.index;active.durationObserved++;
  }else finish('below-level');
  previous=row;
 }
 finish('end-of-sample');
 const starts=episodes.filter(e=>!e.leftCensored),first=starts.find(e=>e.start>=origin);
 const horizons=Object.fromEntries([1,3,5].map(h=>{
  const c={starts:starts.length,mature:0,inputBelowLevel:0,outputBelowLevel:0,pending:0,unavailable:0};
  for(const e of starts){
   const target=e.start+h;
   if(target>=rows.length){c.pending++;continue;}
   if(rows.slice(e.start,target+1).some(r=>!r.eligible||!Number.isFinite(r.value)||!Number.isFinite(r.price))){c.unavailable++;continue;}
   c.mature++;if(rows[target].price<level)c.inputBelowLevel++;if(rows[target].value<level)c.outputBelowLevel++;
  }
  return [h,{...c,inputBelowLevelFraction:c.mature?c.inputBelowLevel/c.mature:null,outputReversionFraction:c.mature?c.outputBelowLevel/c.mature:null}];
 }));
 return {level,eligibleObservations:rows.filter(r=>r.eligible).length,starts:starts.length,episodes,
  completedEpisodes:episodes.filter(e=>e.complete).length,completedDurationTotal:episodes.filter(e=>e.complete).reduce((n,e)=>n+e.durationObserved,0),
  censoredEpisodes:episodes.filter(e=>!e.complete).length,firstPostOriginStart:first?.start??null,
  firstPostOriginDelay:first?first.start-origin:null,horizons};
}
function run(){
 const length=320,origin=160,period=20,asOf=Date.parse('2026-12-08T16:00:00+08:00');
 const definitions=[
  {name:'step',level:105,values:Array.from({length},(_,i)=>i<origin?100:110)},
  {name:'pulse',level:100.5,values:Array.from({length},(_,i)=>i===origin?110:100)},
  {name:'alternating',level:100,values:Array.from({length},(_,i)=>100+(i%2?-1:1))}
 ];
 const results=definitions.map(d=>{
  const bars=d.values.map((close,i)=>({date:day(i),open:close,close,high:close+.5,low:close-.5,volume:100,complete:true,
   knownAt:Date.parse(day(i)+'T15:01:00+08:00')}));
  const options={period,asOf,priceBasis:'unadjusted',source:'synthetic-arithmetic',sampleSet:'test'};
  const ma=adaptiveMovingAverageComparison(bars,options),cycle=causalMesaComparison(bars,options);
  const value=(i,name)=>ma.points[i].values[name]??cycle.points[i].values[name];
  const eligible=ma.points.map((p,i)=>names.every(name=>Number.isFinite(value(i,name))));
  const methods=Object.fromEntries(names.map(name=>{
   const rows=ma.points.map((p,i)=>({index:i,price:p.price,value:value(i,name),eligible:eligible[i]}));
   const probe=probeEpisodes(rows,{level:d.level,origin});
   const first=rows.find(r=>Number.isFinite(r.value));
   return [name,{firstAvailableOutputIndex:first?.index??null,...probe}];
  }));
  for(const method of Object.values(methods))method.relativeFirstCrossingLead={
   sma:method.firstPostOriginStart!==null&&methods.sma.firstPostOriginStart!==null?methods.sma.firstPostOriginStart-method.firstPostOriginStart:null,
   ema:method.firstPostOriginStart!==null&&methods.ema.firstPostOriginStart!==null?methods.ema.firstPostOriginStart-method.firstPostOriginStart:null};
  return {name:d.name,level:d.level,inputSha256:crypto.createHash('sha256').update(JSON.stringify(bars)).digest('hex'),
   commonMatureObservations:eligible.filter(Boolean).length,methods};
 });
 const output={schemaVersion:1,original41Id:'D01',originalResearchId:'S3-A08',purpose:'fixed-synthetic-arithmetic-probes',
  priorEvidence:'../increment-d01-adaptive-20261208/response-study.json retains the earlier7-path smoothing/response study unchanged.',
  protocol:{frozenBeforeResultInterpretation:true,period,origin,length,methods:names,
   definitions:definitions.map(({name,level})=>({name,level})),comparison:'All14 moving-average outputs use the same mature-date intersection.',
   trigger:'A known below-level observation followed by a known value>=level. The first available above-level run is left-censored, not a new observed trigger.',
   persistence:'Consecutive above-level observations. Gaps and the sample end censor an episode; no completed duration is invented.',
   outcomes:'At1/3/5 observations after each start, retain mature/pending/unavailable denominators, input below preset level and indicator below level separately.',
   relativeLead:'SMA/EMA first actual crossing after the same fixed synthetic origin minus candidate crossing. Null means no comparable crossing; repeated waves are not unique financial events.',
   retrospectiveOutcomeLabelling:true},
  historicalSignalFailureRate:{status:'unknown',reason:'No frozen real same-definition candidate signals and mature independent outcomes were supplied.'},
  originalA08Inherited:'close-response-replay.js already covers positiveRun3 and priorHigh20 historical episodes; neither is relabelled as a new MA signal.',
  financialContribution:'not-established',autoPromotion:false,canTrade:false,newMarketRequests:0,results};
 fs.writeFileSync(path.join(__dirname,'response-study.json'),JSON.stringify(output,null,2)+'\n');
 console.log(JSON.stringify({cases:results.length,outputs:names.length,commonCounts:results.map(r=>[r.name,r.commonMatureObservations]),
  stepDelays:Object.fromEntries(Object.entries(results[0].methods).map(([name,m])=>[name,m.firstPostOriginDelay]))},null,2));
 return output;
}
if(require.main===module)run();
module.exports={probeEpisodes,run};
