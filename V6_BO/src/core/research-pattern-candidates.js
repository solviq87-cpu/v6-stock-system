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
module.exports={projectResearchPatternCandidates};
