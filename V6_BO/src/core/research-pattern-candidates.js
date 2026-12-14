'use strict';
// Fixed research definitions. Inputs come from the original technical-pattern
// window gate; these are not installed live strategies or performance claims.
const VERSION='research-bar-patterns-v1';
const mean=values=>values.reduce((s,v)=>s+v,0)/values.length;
const max=(rows,key)=>Math.max(...rows.map(r=>r[key]));
const min=(rows,key)=>Math.min(...rows.map(r=>r[key]));
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const evidence=(id,label,origin,bars,result,thresholds)=>({
 id,label,version:VERSION,origin,status:typeof result?.pass==='boolean'?(result.pass?'pass':'fail'):'unknown',
 windowBars:bars?.length??null,windowStartDate:bars?.[0]?.date??null,windowEndDate:bars?.at(-1)?.date??null,
 eventDate:result?.pass===true?bars.at(-1).date:null,observed:result?.observed??null,thresholds,
 missingReason:typeof result?.pass==='boolean'?null:'原输入窗口不足、异常或计算不可用',
 researchOnly:true,canTrade:false
});
function nReversal(b){
 const [s,m,p]=b,tail=b.slice(3,6),last=b[6],rise=p.close-s.close,peak=max(b.slice(0,3),'high'),
  trough=min(tail,'close'),advancePct=rise/s.close*100,
  retracement=rise>0?(p.close-trough)/rise:null,volumeRatio=last.volume/mean(tail.map(x=>x.volume));
 const impulseOrdered=s.close<m.close&&m.close<p.close, pullbackWithinRange=max(tail,'high')<=peak&&min(tail,'low')>s.low,
  triggerBullish=last.close>last.open;
 const observed={advancePct,retracement,peakHigh:peak,pullbackClose:trough,triggerClose:last.close,volumeRatio,
  impulseOrdered,pullbackWithinRange,triggerBullish};
 if(![advancePct,retracement,peak,trough,last.close,volumeRatio].every(v=>v===null||finite(v)))return null;
 const impulse=impulseOrdered&&advancePct>=6;
 const pullback=retracement!==null&&retracement>=.2&&retracement<=.65&&pullbackWithinRange;
 return {pass:impulse&&pullback&&last.close>peak&&triggerBullish&&volumeRatio>=1.2,observed};
}
function boxBreak(b){
 const prior=b.slice(0,-1),last=b.at(-1),top=max(prior,'high'),bottom=min(prior,'low'),
  rangeRatio=top/bottom-1;
 if(!finite(rangeRatio))return null;
 return {pass:rangeRatio<.08&&last.close>top,observed:{top,bottom,rangeRatio,triggerClose:last.close}};
}
function duckHead(b){
 const t=b.length-1,closes=b.map(x=>x.close),ma=(n,i)=>mean(closes.slice(i-n+1,i+1)),
  m5=ma(5,t),m10=ma(10,t),m60=ma(60,t),priorM60=ma(60,t-5);
 if(![m5,m10,m60,priorM60].every(finite))return null;
 let down=-1;
 for(let i=t-3;i>=t-12;i--)if(ma(5,i-1)>ma(10,i-1)&&ma(5,i)<=ma(10,i)){down=i;break;}
 const recross=ma(5,t-1)<=ma(10,t-1)&&m5>m10;
 const observed={ma5:m5,ma10:m10,ma60:m60,priorMa60:priorM60,downCrossDate:down>=0?b[down].date:null,
  recross,depth:null,pullbackVolumeRatio:null,triggerVolumeRatio:null,aboveLongMean:null,
  downCrossAgeBars:down>=0?t-down:null,sustained:null,triggerClose:closes[t]};
 if(down<0)return {pass:false,observed};
 const run=b.slice(down-5,down),pullback=b.slice(down,t),
  peak=max(run,'high'),low=min(pullback,'low'),depth=(peak-low)/peak,
  baseVolume=mean(run.map(x=>x.volume)),pullbackVolume=mean(pullback.map(x=>x.volume)),
  pullbackVolumeRatio=pullbackVolume/baseVolume,triggerVolumeRatio=b[t].volume/pullbackVolume;
 const means=Array.from({length:t-down+2},(_,i)=>down-1+i).map(i=>[ma(5,i),ma(10,i),ma(60,i)]);
 if(![depth,pullbackVolumeRatio,triggerVolumeRatio,...means.flat()].every(finite))return null;
 const aboveLongMean=means.every(([a,c,d])=>a>d&&c>d);
 const sustained=means.slice(1,-1).every(([a,c])=>a<=c);
 Object.assign(observed,{depth,pullbackVolumeRatio,triggerVolumeRatio,aboveLongMean,sustained});
 return {pass:recross&&sustained&&aboveLongMean&&m60>priorM60&&depth>=.02&&depth<=.15&&
  pullbackVolumeRatio<1&&triggerVolumeRatio>=1.2&&closes[t]>m5&&closes[t]>m10,observed};
}
function projectResearchPatternCandidates(window){
 const specs=[
  ['research/n-reversal','通用N字反转候选','experimental-v1',7,nReversal,
   {impulseBars:3,pullbackBars:3,advancePctAtLeast:6,retracementMin:.2,retracementMax:.65,triggerVolumeRatioAtLeast:1.2,breakout:'close>impulseHigh'}],
  ['research/web-box-break-close','WEB箱体公式·收盘研究','V6_WEB/box_break-close-replay',16,boxBreak,
   {priorBars:15,rangeRatioBelow:.08,breakout:'close>priorHigh'}],
  ['research/old-duck-head','老鸭头再金叉候选','experimental-v1',80,duckHead,
   {ma:[5,10,60],downCrossAgeMin:3,downCrossAgeMax:12,ma60RiseBars:5,depthMin:.02,depthMax:.15,pullbackVolumeRatioBelow:1,triggerVolumeRatioAtLeast:1.2}]
 ];
 const candidates=specs.map(([id,label,origin,count,fn,thresholds])=>{
  const bars=typeof window==='function'?window(count):null;
  let result=null;
  if(Array.isArray(bars)&&bars.length===count)try{result=fn(bars);}catch{}
  return evidence(id,label,origin,Array.isArray(bars)&&bars.length===count?bars:null,result,thresholds);
 });
 // Different patterns may describe the same bar history. A miss on a different
 // pattern is not an opposing vote. Do not alter the existing decision ranker.
 const matched=candidates.filter(x=>x.status==='pass').map(x=>x.id);
 return {schemaVersion:1,version:VERSION,scope:'supplied-daily-bar-research',candidates,
  coObservation:{matchedIds:matched,matchedCount:matched.length,unknownCount:candidates.filter(x=>x.status==='unknown').length,
   independentEvidenceCount:null,combinedScore:null,probability:null,rankingModified:false,sharedInput:true},
  verifiedLive:false,sourceAndFinalityCertified:false,canTrade:false};
}
// --- DTL 32.h: pattern hit quality by pre-declared market environment ---
// Environment definitions were declared BEFORE any stratified run (2026-12-14)
// and are frozen here; choosing a definition after seeing results is forbidden.
// Main: sign of the compounded equal-weight (Shanghai+Shenzhen)/2 daily index
// change over the last 20 derived pairs ending on or before the formation date
// (all known at that date's close); fewer than 20 pairs => 'unknown'; exactly
// zero cumulative => 'flat'. Sensitivity: same-day pair direction:
// both-up / both-down / divergent (any other sign combination incl. flat);
// no pair on the formation date => 'unknown'.
const PATTERN_ENVIRONMENT_DEFINITION=Object.freeze({
 version:'dtl32h-pattern-environment-v1',declaredBeforeRun:true,
 main:'sign of compounded equal-weight two-index change over last 20 derived pairs ending on/before formation date; <20 pairs=unknown; zero=flat',
 sensitivity:'same-day pair both-up/both-down/divergent; no pair that date=unknown',
 horizons:Object.freeze([1,3,5,10,20])});
const ENV_STATES=['pass','fail','unknown'];
function projectPatternEnvironmentQuality({nativeArchive=null,publicArchive=null,indexArchive=null}={}){
 const invalid=reason=>({schemaVersion:1,mode:'pattern-environment-quality',status:'invalid',reason,
  definition:PATTERN_ENVIRONMENT_DEFINITION,patterns:[],cells:{main:[],sensitivity:[]},
  environmentByDate:[],canTrade:false,verifiedLive:false,statisticalAdvantageVerified:false});
 const natRows=nativeArchive?.rows,pubRows=publicArchive?.rows,pairs=indexArchive?.computed?.derivedPairs;
 if(!Array.isArray(natRows)||!Array.isArray(pubRows)||!Array.isArray(pairs)||!natRows.length)return invalid('archive-rows-missing');
 if(natRows.length!==pubRows.length)return invalid('archive-row-count-mismatch');
 const horizons=PATTERN_ENVIRONMENT_DEFINITION.horizons;
 const formations=[];const patternIds=[];
 for(let i=0;i<natRows.length;i++){
  const a=natRows[i],b=pubRows[i];
  if(!a||!b||typeof a.date!=='string'||a.date!==b.date)return invalid('formation-date-mismatch');
  if(i&&!(formations[i-1].date<a.date))return invalid('formation-dates-not-increasing');
  if(!Array.isArray(a.patterns)||!Array.isArray(b.candidates))return invalid('pattern-rows-missing');
  const statuses={};
  for(const p of [...b.candidates,...a.patterns]){
   if(!p||typeof p.id!=='string'||!ENV_STATES.includes(p.status)||p.id in statuses)return invalid('pattern-state-invalid');
   statuses[p.id]=p.status;if(!patternIds.includes(p.id))patternIds.push(p.id);
  }
  if(Object.keys(statuses).length!==patternIds.length)return invalid('pattern-set-mismatch');
  // Both archives must carry identical labels; disagreement fails closed.
  const labelOf=(row,h)=>Array.isArray(row.labels)?row.labels.find(l=>l?.horizon===h):null;
  const labels={};
  for(const h of horizons){
   const la=labelOf(a,h),lb=labelOf(b,h);
   if(!la||!lb||la.state!==lb.state||la.priceChangePct!==lb.priceChangePct)return invalid('label-mismatch');
   if(la.state==='available-price-change'){if(!finite(la.priceChangePct))return invalid('label-value-invalid');}
   else if(la.state==='immature-at-archive-cutoff'){if(la.priceChangePct!==null)return invalid('immature-label-has-value');}
   else return invalid('label-state-unknown');
   labels[h]=la;
  }
  formations.push({date:a.date,statuses,labels});
 }
 // Index pairs must join onto formation dates; only the earliest formation
 // date may lack a pair (no prior close). Any other gap fails closed.
 const dateSet=new Set(formations.map(f=>f.date));const pairByDate=new Map();
 for(const p of pairs){
  if(!p||typeof p.date!=='string'||!dateSet.has(p.date)||pairByDate.has(p.date))return invalid('index-pair-date-join-failed');
  if(!finite(p.shanghai?.priceChangePct)||!finite(p.shenzhen?.priceChangePct))return invalid('index-pair-value-invalid');
  pairByDate.set(p.date,p);
 }
 for(let i=1;i<formations.length;i++)if(!pairByDate.has(formations[i].date))return invalid('index-pair-date-missing');
 const orderedPairs=formations.map(f=>pairByDate.get(f.date)).filter(Boolean);
 const signOf=v=>v>0?'up':v<0?'down':'flat';
 const environmentByDate=formations.map(f=>{
  const usable=orderedPairs.filter(p=>p.date<=f.date);
  let main='unknown',cumulativePct=null;
  if(usable.length>=20){
   cumulativePct=(usable.slice(-20).reduce((acc,p)=>acc*(1+(p.shanghai.priceChangePct+p.shenzhen.priceChangePct)/200),1)-1)*100;
   main=signOf(cumulativePct);
  }
  const same=pairByDate.get(f.date);
  const sensitivity=!same?'unknown':(same.shanghai.priceChangePct>0&&same.shenzhen.priceChangePct>0)?'both-up'
   :(same.shanghai.priceChangePct<0&&same.shenzhen.priceChangePct<0)?'both-down':'divergent';
  return {date:f.date,main,mainCumulativePct:cumulativePct,mainPairsUsed:Math.min(usable.length,20),sensitivity};
 });
 const median=values=>{const s=[...values].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
 const cellsFor=key=>{const cells=[];
  for(const id of patternIds)for(const state of ENV_STATES){
   const envs=[...new Set(environmentByDate.map(e=>e[key]))].sort();
   for(const environment of envs)for(const horizon of horizons){
    const rows=formations.filter((f,i)=>f.statuses[id]===state&&environmentByDate[i][key]===environment);
    const values=rows.filter(f=>f.labels[horizon].state==='available-price-change').map(f=>f.labels[horizon].priceChangePct);
    cells.push({patternId:id,state,environment,horizon,formationRows:rows.length,n:values.length,
     immature:rows.length-values.length,meanPct:values.length?mean(values):null,
     medianPct:values.length?median(values):null});
   }
  }return cells;};
 const patterns=patternIds.map(id=>({id,counts:Object.fromEntries(ENV_STATES.map(s=>[s,formations.filter(f=>f.statuses[id]===s).length]))}));
 return {schemaVersion:1,mode:'pattern-environment-quality',status:'observed',
  definition:PATTERN_ENVIRONMENT_DEFINITION,formationRows:formations.length,indexPairs:pairs.length,
  from:formations[0].date,through:formations.at(-1).date,patterns,environmentByDate,
  cells:{main:cellsFor('main'),sensitivity:cellsFor('sensitivity')},
  overlappingWindows:true,independentSamples:null,canTrade:false,verifiedLive:false,
  statisticalAdvantageVerified:false};
}
module.exports={projectResearchPatternCandidates,projectPatternEnvironmentQuality,PATTERN_ENVIRONMENT_DEFINITION};
