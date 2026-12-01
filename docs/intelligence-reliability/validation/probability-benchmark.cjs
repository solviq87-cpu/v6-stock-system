'use strict';
const path=require('node:path');
const {register,freezePrediction,evaluate}=require(path.resolve(process.argv[2],'V6_BO/src/core/probability-reliability'));
const dates=Array.from({length:75},(_,i)=>new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10));
const t=(i,h)=>Date.parse(dates[i]+'T'+h+':00+08:00');
const h='a'.repeat(64),c={schemaVersion:1,exchange:'SSE',source:'test-fixture',from:dates[0],to:dates.at(-1),sessions:dates.map(date=>({date,open:true}))};
const plan=register({scope:'test',source:'test-fixture',target:'ztNext',modelVersion:'fixture-v1',modelFingerprint:h,trainingEndedAt:t(0,'10:00'),calibrationStartAt:t(1,'09:00'),validationStartAt:t(31,'09:00'),validationEndAt:t(70,'16:00'),horizonTradingDays:1},{now:t(0,'16:00')});
const predictions=[],outcomes=[];
for(const start of [2,32])for(let i=start;i<start+20;i++)for(let j=0;j<50;j++){
 const at=t(i,'10:00');
 const f=freezePrediction(plan,{scope:'test',source:'test-fixture',id:i+'-'+j,code:String(j+1).padStart(6,'0'),sourceFingerprint:h,target:plan.target,modelVersion:plan.modelVersion,modelFingerprint:h,value:.55,predictedAt:at,observedAt:at,
 regimeEvidence:{regime:'trend',source:'test-fixture',version:'v1',fingerprint:h,knownAt:at,date:dates[i],usable:true}},c,{now:at});
 predictions.push(f);outcomes.push({scope:'test',source:'test-fixture',sourceFingerprint:h,predictionId:f.id,predictionFingerprint:f.fingerprint,target:plan.target,targetDay:f.targetDay,value:j%2===0,quality:'standard',availableAt:t(i+1,'15:10')});
}
const evalOnce=()=>evaluate(plan,predictions,outcomes,c,{now:t(72,'10:00')});
const check=evalOnce();
const samples=[],usageBefore=process.cpuUsage();
for(let i=0;i<7;i++){ const a=performance.now();evalOnce();samples.push(+(performance.now()-a).toFixed(1)); }
const cpu=process.cpuUsage(usageBefore);
process.stdout.write(JSON.stringify({node:process.version,inputs:predictions.length,matched:check.pairedComparison.samples,brier:check.validationRaw.brier,ms:samples,medianMs:[...samples].sort((a,b)=>a-b)[3],userPlusSystemMs:(cpu.user+cpu.system)/1000,maxRSSKiB:process.resourceUsage().maxRSS})+'\n');
