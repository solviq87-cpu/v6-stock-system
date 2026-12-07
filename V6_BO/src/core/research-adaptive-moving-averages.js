'use strict';
// Original S2-A01 / original41 D01. All twelve methods below receive the same
// admitted HL2 observations. The existing four-method close study stays intact.
const {createHash}=require('node:crypto');
const {ema}=require('../strategy/historical-indicators');
const {movingAverageSeries,movingAverageComparison}=require('./research-moving-average-comparison');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const METHODS=Object.freeze(['sma','ema','dema','tema','kama','vidya','frama','mcginley','alma','hma','zlema','t3']);
const FLAGS=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,autoPromotion:false,rankingAuthorized:false});
const VERSION='fayo-s2-a01-hl2-adaptive-v1';
const DEFAULTS=Object.freeze({period:20,kamaFast:2,kamaSlow:30,framaLong:198,almaSigma:6,almaOffset:0.85,t3Factor:0.7});
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');

function parameters(options){
 if(!options||typeof options!=='object'||Array.isArray(options))return null;
 const p=Object.fromEntries(Object.entries(DEFAULTS).map(([k,v])=>[k,options[k]??v]));
 if(!Number.isSafeInteger(p.period)||p.period<2||p.period>500||p.period%2!==0)return null;
 if(![p.kamaFast,p.kamaSlow,p.framaLong].every(Number.isSafeInteger)||p.kamaFast<1||p.kamaFast>=p.kamaSlow||p.kamaSlow>1000||p.framaLong<2||p.framaLong>1000)return null;
 if(!finite(p.almaSigma)||p.almaSigma<=0||p.almaSigma>100||!finite(p.almaOffset)||p.almaOffset<0||p.almaOffset>1||!finite(p.t3Factor)||p.t3Factor<0||p.t3Factor>1)return null;
 return p;
}
function metadata(p){
 const n=p.period,half=n/2,root=Math.round(Math.sqrt(n)),lag=Math.floor((n-1)/2);
 return {parameters:{...p,hmaHalf:half,hmaRoot:root,zlemaLag:lag},
  warmup:{sma:n,ema:n,dema:2*n-1,tema:3*n-2,kama:n+1,vidya:n+1,frama:n+1,mcginley:n,alma:n,hma:n+root-1,zlema:n+lag,t3:6*n-5},
  formulas:{sma:'Existing trailing SMA',ema:'Existing first-observation EMA',dema:'Existing 2*EMA1-EMA2',tema:'Existing 3*EMA1-3*EMA2+EMA3',
   kama:'ER=abs(x[t]-x[t-n])/sum(abs(diff(x)),n); alpha=(ER*(2/(fast+1)-2/(slow+1))+2/(slow+1))^2',
   vidya:'Rolling CMO variant: alpha=2/(n+1)*abs(sum(gains)-sum(losses))/(sum(gains)+sum(losses))',
   frama:'D=log2((N1+N2)/N3); alpha=clamp(exp(log(2/(long+1))*(D-1)),0.01,1); N use high/low ranges divided by their window lengths',
   mcginley:'MD[t]=MD[t-1]+(x[t]-MD[t-1])/(n*(x[t]/MD[t-1])^4); coefficient k=1',
   alma:'Normalized Gaussian weights, oldest index 0: m=floor(offset*(n-1)), s=n/sigma, w[i]=exp(-(i-m)^2/(2*s^2))',
   hma:'WMA(round(sqrt(n)), 2*WMA(n/2,x)-WMA(n,x)); WMA weights 1..n oldest to newest',
   zlema:'Existing EMA(n) of x[t]+(x[t]-x[t-floor((n-1)/2)])',
   t3:'GD(GD(GD(x))); GD=EMA1+factor*(EMA1-EMA2), with each EMA stage masked until its own n observations'},
  seedPolicy:{kama:'Previous price immediately before the first complete n-difference window',vidya:'Previous price immediately before the first complete n-difference window',
   frama:'HL2 of the nth contiguous bar; first adaptive update on bar n+1',mcginley:'Existing SMA of the first n contiguous observations',
   zlema:'Existing first-observation EMA of the first available lag-adjusted price',t3:'Existing first-observation EMA at each stage; each GD waits for both levels'},
  conventions:['All methods use the same HL2 price and complete OHLC range; no close-versus-HL2 comparison.',
   'Period must be even for the two equal FRAMA halves. ZLEMA uses floor lag, explicitly differing from the referenced library rounding.',
   'Warmup is an arithmetic minimum, not seed convergence, stable cycle estimation or statistical adequacy.',
   'Zero ER/CMO path variation gives ratio 0. Zero FRAMA ranges give dimension 0 and alpha 1.',
   'Nonfinite arithmetic and nonpositive McGinley recursive states are unavailable, never clipped or replaced by a prior success.',
   'No library equivalence is claimed; seeds, double precision, gap handling and warmup differ.']};
}
function contiguous(values){let n=0;return values.map(x=>n=finite(x)?n+1:0);}
function readyEma(values,n){const count=contiguous(values);return ema(values,n).map((x,i)=>count[i]>=n&&finite(x)?x:null);}
function weighted(values,n,weights=null){
 const w=weights||Array.from({length:n},(_,i)=>2*(i+1)/(n*(n+1))),count=contiguous(values);
 return values.map((_,i)=>{
  if(count[i]<n)return null;
  let value=0;for(let j=0;j<n;j++)value+=values[i-n+1+j]*w[j];
  return finite(value)?value:null;
 });
}
function efficiency(values,i,n){
 const diffs=[];for(let j=i-n+1;j<=i;j++)diffs.push(Math.abs(values[j]-values[j-1]));
 const scale=Math.max(...diffs);if(scale===0)return 0;
 const variation=diffs.reduce((s,x)=>s+x/scale,0);
 const ratio=(Math.abs(values[i]-values[i-n])/scale)/variation;
 return finite(ratio)&&ratio>=0&&ratio<=1+1e-12?Math.min(1,ratio):null;
}
function adaptiveMovingAverageSeries(input,options={}){
 const p=parameters(options),unknown=reason=>({status:'unknown',reason,points:[],...FLAGS});
 if(!p)return unknown('invalid-adaptive-parameters');
 if(!Array.isArray(input)||input.length>6000)return unknown('invalid-values');
 for(let i=0;i<input.length;i++){
  const r=input[i];if(!Object.hasOwn(input,i)||r!==null&&(!r||![r.price,r.high,r.low].every(x=>finite(x)&&x>0)||r.low>r.price||r.price>r.high||r.price!==r.high/2+r.low/2))return unknown('invalid-values');
 }
 const contract=metadata(p),n=p.period,values=input.map(r=>r?.price??null),counts=contiguous(values);
 const base=movingAverageSeries(values,{period:n});
 const output=Object.fromEntries(METHODS.map(k=>[k,k in base.warmup?base.points.map(r=>r.values[k]):Array(values.length).fill(null)]));
 const mcginleyIssues=Array(values.length).fill(null);
 let kama=null,vidya=null,frama=null,md=null,mdIssue=null;
 for(let i=0;i<values.length;i++){
  const x=values[i],count=counts[i];
  if(x===null){kama=vidya=frama=md=null;mdIssue=null;continue;}
  if(count===n){kama=vidya=frama=x;md=output.sma[i];output.mcginley[i]=md;}
  if(count<=n)continue;
  const er=efficiency(values,i,n);
  const sc=er===null?NaN:(er*(2/(p.kamaFast+1)-2/(p.kamaSlow+1))+2/(p.kamaSlow+1))**2;
  kama=kama===null||!finite(sc)?null:sc*x+(1-sc)*kama;
  vidya=vidya===null||er===null?null:(2/(n+1)*er)*x+(1-2/(n+1)*er)*vidya;
  output.kama[i]=finite(kama)?kama:null;output.vidya[i]=finite(vidya)?vidya:null;
  const window=input.slice(i-n+1,i+1),range=xs=>Math.max(...xs.map(r=>r.high))-Math.min(...xs.map(r=>r.low));
  // Form the dimensionless ratio before dividing by window lengths. Dividing
  // a positive subnormal range by n first can turn a real range into zero.
  const first=range(window.slice(0,n/2)),second=range(window.slice(n/2)),whole=range(window);
  const dimension=first+second>0&&whole>0?Math.log2(2*(first/whole+second/whole)):0;
  const alpha=Math.max(.01,Math.min(1,Math.exp(Math.log(2/(p.framaLong+1))*(dimension-1))));
  frama=frama===null||!finite(alpha)?null:alpha*x+(1-alpha)*frama;
  output.frama[i]=finite(frama)?frama:null;
  if(mdIssue===null){
   const denominator=finite(md)&&md>0?n*(x/md)**4:NaN;
   const next=finite(denominator)&&denominator>0?md+(x-md)/denominator:NaN;
   if(!finite(next))mdIssue='numerical-instability';
   else if(next<=0)mdIssue='nonpositive-recursive-state';
   else md=next;
  }
  output.mcginley[i]=mdIssue===null?md:null;mcginleyIssues[i]=mdIssue;
 }
 const m=Math.floor(p.almaOffset*(n-1)),s=n/p.almaSigma;
 const weights=Array.from({length:n},(_,i)=>Math.exp(-(((i-m)/s)**2)/2)),total=weights.reduce((a,b)=>a+b,0);
 output.alma=weighted(values,n,weights.map(x=>x/total));
 const fast=weighted(values,n/2),slow=weighted(values,n);
 output.hma=weighted(values.map((_,i)=>finite(fast[i])&&finite(slow[i])?fast[i]+(fast[i]-slow[i]):null),contract.parameters.hmaRoot);
 const lag=contract.parameters.zlemaLag;
 output.zlema=readyEma(values.map((x,i)=>counts[i]>lag?x+(x-values[i-lag]):null),n);
 const gd=xs=>{const a=readyEma(xs,n),b=readyEma(a,n);return a.map((x,i)=>finite(x)&&finite(b[i])&&finite(x+p.t3Factor*(x-b[i]))?x+p.t3Factor*(x-b[i]):null);};
 output.t3=gd(gd(gd(values)));
 const points=values.map((value,i)=>{
  const result={},unavailable={};
  for(const name of METHODS){
   const reason=value===null?'missing-observation':counts[i]<contract.warmup[name]?'contiguous-warmup':
    name==='mcginley'&&mcginleyIssues[i]?mcginleyIssues[i]:!finite(output[name][i])?'numerical-instability':null;
   result[name]=reason?null:output[name][i];if(reason)unavailable[name]=reason;
  }
  const reasons=Object.values(unavailable);
  return {index:i,consecutiveObservations:counts[i],status:reasons.some(r=>r!=='contiguous-warmup')?'unknown':reasons.length?'warmup':'ok',values:result,unavailable};
 });
 return {status:points.at(-1)?.status||'unknown',reason:points.length?null:'no-observations',formulaVersion:VERSION,...contract,points,...FLAGS};
}
function mean(values){
 if(!values.length||!values.every(finite))return null;
 let value=0;for(let i=0;i<values.length;i++)value=value*(i/(i+1))+values[i]/(i+1);
 return finite(value)?value:null;
}
function admitResearchHL2(bars,options={}){
 // Inherit the existing explicit availability, suspension, withdrawal, finality
 // and corporate-action admission. No new data source or permissive fallback.
 const inherited=movingAverageComparison(bars,{...options,period:options?.period??20,includePoints:true});
 if(!inherited.comparison)return {inherited,observed:null};
 const byDate=new Map(bars.map(b=>[b.date,b]));
 let segmentAvailableAt=null;
 const observed=inherited.points.map(row=>{
  const bar=byDate.get(row.date),extraClocks=['highKnownAt','lowKnownAt','ohlcKnownAt'].filter(k=>Object.hasOwn(bar,k)).map(k=>bar[k]);
  const clocksValid=extraClocks.every(t=>Number.isSafeInteger(t)&&t>0&&t<=8e15);
  const knownAt=clocksValid&&row.knownAt!==null?Math.max(row.knownAt,...extraClocks):null;
  const closeAt=Date.parse(row.date+'T15:00:00+08:00');
  let issue=row.issue;
  if(!issue&&(!clocksValid||knownAt===null))issue='invalid-availability-time';
  if(!issue&&knownAt>options.asOf)issue='not-known-by-cutoff';
  if(!issue&&knownAt<closeAt)issue='availability-precedes-close';
  if(!issue&&(![bar.high,bar.low].every(x=>finite(x)&&x>0)||bar.high<bar.low||bar.close<bar.low||bar.close>bar.high))issue='invalid-or-missing-high-low';
  const price=issue?null:bar.high/2+bar.low/2;
  segmentAvailableAt=issue?null:Math.max(segmentAvailableAt??0,knownAt,closeAt);
  return {date:row.date,knownAt,signalAvailableAt:segmentAvailableAt,price,high:issue?null:bar.high,low:issue?null:bar.low,issue};
 });
 return {inherited,observed};
}
function adaptiveMovingAverageComparison(bars,options={}){
 const p=parameters(options),includePoints=options?.includePoints!==false;
 const base={schemaVersion:1,originalTaskId:'S2-A01',original41Id:'D01',formulaVersion:VERSION,
  mode:'adaptive-moving-average-descriptive-research',inputPrice:'hl2',methods:[...METHODS],
  candidateDisposition:'research-not-promoted',independentContribution:'not-established',pointInTimeCertified:false,
  calendarCoverageCertified:false,seriesDetail:includePoints?'full-series':'summary-only',...FLAGS};
 const unknown=reason=>({...base,status:'unknown',reason,...(includePoints?{points:[]}:{}),current:null,comparison:null});
 if(!p)return unknown('invalid-adaptive-parameters');
 const {inherited,observed}=admitResearchHL2(bars,{...options,period:p.period});
 if(observed===null)return unknown(inherited.reason);
 const series=adaptiveMovingAverageSeries(observed.map(r=>r.issue?null:r),p);
 const points=observed.map((row,i)=>({...row,...series.points[i]})),common=points.filter(p=>p.status==='ok');
 const adjacent=common.filter(p=>p.index>0&&points[p.index-1].status==='ok');
 const metrics=Object.fromEntries(METHODS.map(name=>{
  const errors=common.map(r=>Math.abs(r.values[name]-r.price));
  const steps=adjacent.map(r=>Math.abs(r.values[name]-points[r.index-1].values[name]));
  const excess=common.map(r=>{
   const window=observed.slice(r.index-p.period+1,r.index+1).map(v=>v.price);
   return Math.max(0,r.values[name]-Math.max(...window),Math.min(...window)-r.values[name]);
  });
  return [name,{observations:common.length,meanAbsoluteTrackingError:mean(errors),meanAbsoluteStep:mean(steps),
   maximumTrailingEnvelopeExcess:excess.length&&excess.every(finite)?Math.max(...excess):null}];
 }));
 const current=points.at(-1)||null;
 return {...base,...metadata(p),asOf:inherited.asOf,symbol:inherited.symbol,source:inherited.source,priceBasis:inherited.priceBasis,
  samplePurpose:inherited.samplePurpose,status:current?.status==='ok'?'descriptive-only':current?.status||'unknown',
  reason:current?current.issue||Object.values(current.unavailable)[0]||null:'no-closed-observations-by-cutoff',
  observationCount:observed.length,inputFingerprint:hash({inherited:inherited.inputFingerprint,parameters:p,observed}),
  gaps:Object.fromEntries([...new Set(observed.map(r=>r.issue).filter(Boolean))].map(issue=>[issue,observed.filter(r=>r.issue===issue).length])),
  methodAvailability:Object.fromEntries(METHODS.map(name=>[name,{matureObservations:points.filter(r=>finite(r.values[name])).length,
   currentReason:current?.unavailable[name]||null}])),
  ...(includePoints?{points}:{}),current,
  comparison:{status:common.length?'descriptive-only':'unknown',reason:common.length?null:'no-common-mature-observations',
   commonObservations:common.length,adjacentPairs:adjacent.length,from:common[0]?.date??null,to:common.at(-1)?.date??null,
   unit:'same admitted HL2 price units',commonDateFingerprint:hash(common.map(r=>r.date)),inputMeanAbsoluteStep:mean(adjacent.map(r=>Math.abs(r.price-points[r.index-1].price))),metrics,
   metricPolicy:'All twelve methods use exactly the same mature-date intersection. Adjacent changes never cross a missing or immature point; null never means zero.'},
  limitations:['HL2 arithmetic is not an executable price, return or predictive target.',
   'Missing exchange dates, undisclosed corporate actions and source truth are not certified by observed timestamps.',
   'No independent real sample contribution, cycle estimate, strategy ranking or production promotion is certified.']};
}
module.exports={adaptiveMovingAverageSeries,adaptiveMovingAverageComparison,admitResearchHL2,METHODS};
