'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const root=path.resolve(__dirname,'../../../../..'),helper=path.join(root,'V6_BO/src/core/research-moving-average-comparison.js');
const {movingAverageComparison}=require(helper),names=['sma','ema','dema','tema'];
const date=i=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),cutoff=Date.parse(date(199)+'T16:00:00+08:00'),period=5;
const bar=(close,i)=>({date:date(i),close,volume:100,complete:true,knownAt:Date.parse(date(i)+'T15:01:00+08:00')});
const paths={constant:Array(200).fill(100),step:Array.from({length:200},(_,i)=>i<80?100:110),ramp:Array.from({length:200},(_,i)=>100+i/5),
 alternatingNoise:Array.from({length:200},(_,i)=>100+(i%2?-1:1)),missing:Array.from({length:200},(_,i)=>i===80?null:i<80?100:110),
 suspension:Array.from({length:200},(_,i)=>i<80?100:110),priceGap:Array.from({length:200},(_,i)=>i<80?100:130),
 companyAction:Array.from({length:200},(_,i)=>i<80?100:50),lateKnown:Array.from({length:200},(_,i)=>i<80?100:110),overflow:Array.from({length:200},(_,i)=>i===199?1.7e308:100)};
const scenarios={};
for(const [name,values] of Object.entries(paths)){
 const input=values.map(bar);
 if(name==='suspension')input[80].suspended=true;
 if(name==='companyAction')input[80].corporateAction={type:'cash-and-shares',source:'isolated-fixture',netCashPerShare:0,shareMultiplier:2,
  referenceClose:50,publishedAt:date(79)+'T16:00:00+08:00',cashDate:date(80),sharesAvailableDate:date(80)};
 if(name==='lateKnown')input[80].knownAt=cutoff+1;
 const report=movingAverageComparison(input,{asOf:cutoff,period,priceBasis:'unadjusted',source:'isolated-synthetic-s2-a01',sampleSet:'test',symbol:'SYNTHETIC'});
 scenarios[name]={samplePurpose:report.samplePurpose,asOf:report.asOf,inputDateRange:[input[0].date,input.at(-1).date],inputCount:input.length,
  inputSha256:crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex'),inputFingerprint:report.inputFingerprint,status:report.status,reason:report.reason,
  conventions:report.warmup,gaps:report.gaps,comparison:report.comparison,
  eventWindow:report.points.filter(p=>[79,80,81,84,88,92,93,199].includes(p.index)).map(p=>({index:p.index,date:p.date,knownAt:p.knownAt,close:p.close,
   issue:p.issue,status:p.status,consecutiveObservations:p.consecutiveObservations,values:p.values})),current:report.current};
 if(name==='step')scenarios[name].analyticalResponse={eventIndex:80,targetFraction:0.9,
  first90PercentOffsets:Object.fromEntries(names.map(n=>{const p=report.points.find(p=>p.index>=80&&p.values[n]!==null&&p.values[n]>=109);return[n,p?p.index-80:null];})),
  maximumOvershoot:Object.fromEntries(names.map(n=>[n,Math.max(...report.points.slice(80).map(p=>Math.max(0,p.values[n]-110)))]))};
 if(name==='alternatingNoise')scenarios[name].knownSteadyState={inputAmplitude:1,emaGain:1/period,demaGain:2/period-1/period**2,
  temaGain:3/period-3/period**2+1/period**3,lastDeviationFrom100:Object.fromEntries(names.map(n=>[n,Math.abs(report.current.values[n]-100)]))};
}
const result={schemaVersion:1,original41Id:'D01',originalTaskId:'S2-A01',kind:'deterministic-offline-synthetic-comparison',period,cutoff,cutoffISO:new Date(cutoff).toISOString(),
 source:'Generated deterministic arithmetic paths only; not downloaded market data.',helperSha256:crypto.createHash('sha256').update(fs.readFileSync(helper)).digest('hex'),
 calendarCoverageCertified:false,pointInTimeCertified:false,independentContribution:'not-established',candidateDisposition:'research-not-promoted',liveRequests:0,newDependencies:0,scenarios};
fs.writeFileSync(path.join(__dirname,'comparison-scenarios.json'),JSON.stringify(result,null,2)+'\n');
process.stdout.write(JSON.stringify({scenarios:Object.keys(scenarios).length,helperSha256:result.helperSha256,step:scenarios.step.analyticalResponse,
 noise:scenarios.alternatingNoise.knownSteadyState,companyActionGap:scenarios.companyAction.gaps,overflowStatus:scenarios.overflow.status})+'\n');
