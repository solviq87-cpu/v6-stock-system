'use strict';
/**
 * Audits redundant frozen factor ranks using TRAINING data only. This cannot
 * measure incremental alpha causally, and never alters formal weights.
 *
 * Only strong positive rank co-movement between TWO independently reliable,
 * positive-direction factors can trigger a conservative shadow-only penalty.
 * Strong inverse relationships are flagged for review, not auto-pruned.
 */
const MIN_DAYS=15,MIN_COVERAGE=.75,MIN_CORRELATION=.92,MIN_STRONG_DAYS=.8;
const MAX_DAYS=400,MIN_PAIR_ROWS=5,SHADOW_PENALTY=-.02;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const denseFinite=xs=>Array.isArray(xs)&&Array.from({length:xs.length},(_,i)=>
 Object.hasOwn(xs,i)&&finite(xs[i])).every(Boolean);
function ownIC(reliability,id){
 const r=Object.hasOwn(reliability,id)?reliability[id]:null;
 return r&&typeof r==='object'&&!Array.isArray(r)&&Object.hasOwn(r,'meanIC')&&
  finite(r.meanIC)&&Math.abs(r.meanIC)<=1?r.meanIC:null;
}
function reliablePositive(reliability,id){
 const r=Object.hasOwn(reliability,id)?reliability[id]:null,ic=ownIC(reliability,id);
 return r&&typeof r==='object'&&Object.hasOwn(r,'reliable')&&r.reliable===true&&ic!==null&&ic>=.03;
}
const round=(x,n=6)=>x===null?null:+x.toFixed(n);
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const validLabel=v=>typeof v==='string'&&v.length>0&&v.length<=128&&v.trim()===v&&!/[\x00-\x1f\x7f]/.test(v);
const mean=x=>x.reduce((s,v)=>s+v,0)/x.length;
const median=x=>{
 const v=[...x].sort((a,b)=>a-b),m=Math.floor(v.length/2);
 return v.length%2?v[m]:(v[m-1]+v[m])/2;
};
function ranks(values){
 const ordered=values.map((value,index)=>({value,index}))
  .sort((a,b)=>a.value-b.value);
 const out=new Array(values.length);
 for(let i=0;i<ordered.length;){
  let j=i+1;while(j<ordered.length&&ordered[j].value===ordered[i].value)j++;
  const rank=(i+j-1)/2;
  for(let k=i;k<j;k++)out[ordered[k].index]=rank;
  i=j;
 }
 return out;
}
function correlationOfRanks(a,b){
 const am=mean(a),bm=mean(b);
 let cov=0,aa=0,bb=0;
 for(let i=0;i<a.length;i++){
  const dx=a[i]-am,dy=b[i]-bm;cov+=dx*dy;aa+=dx*dx;bb+=dy*dy;
 }
 return aa&&bb?cov/Math.sqrt(aa*bb):null;
}
function spearman(x,y){
 if(!Array.isArray(x)||!Array.isArray(y)||x.length!==y.length||x.length<MIN_PAIR_ROWS||!denseFinite(x)||!denseFinite(y))return null;
 return correlationOfRanks(ranks(x),ranks(y));
}
function assessFactorRedundancy(train,ids,reliability){
 if(!Array.isArray(train)||train.length>MAX_DAYS||
    !Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length||
    Array.from(ids).some(id=>typeof id!=='string'||!id)||
    !reliability||typeof reliability!=='object'||Array.isArray(reliability))
  throw Error('冻结因子冗余评估协议无效');
 const seenDays=new Set();
 for(const [i,d] of train.entries()){
  if(!d||!validDay(d.day)||seenDays.has(d.day)||i>0&&train[i-1].day>=d.day||
     !Array.isArray(d.rows)||d.rows.length<MIN_PAIR_ROWS)
   throw Error('冻结因子冗余训练日日期无效、重复、顺序异常或横截面不足');
  seenDays.add(d.day);
  // Existing value-only diagnostic inputs remain compatible, but whenever
  // identities are declared, a partial or repeated cross-section is not
  // independent evidence. Market is part of a declared security identity.
  const identified=d.rows.some(row=>row&&['symbol','code','market'].some(k=>Object.hasOwn(row,k)));
  if(identified){
   const securities=new Set();
   for(const row of d.rows){
    const symbol=row?.symbol??row?.code,market=row?.market;
    if(!validLabel(symbol)||row.symbol!=null&&row.code!=null&&row.symbol!==row.code||
       market!=null&&!validLabel(market))
     throw Error('冻结因子冗余证券身份无效或缺失');
    const key=JSON.stringify([market??null,symbol]);
    if(securities.has(key))throw Error('冻结因子冗余横截面证券身份重复');
    securities.add(key);
   }
  }
 }
 const requiredDays=Math.max(MIN_DAYS,Math.ceil(train.length*MIN_COVERAGE));
 // Reuse frozen per-day ranks for small/medium inputs. Bound memory by
 // original observation count; larger studies retain the existing path.
 const cells=train.reduce((sum,d)=>sum+d.rows.length,0)*ids.length;
 const rankedDays=Number.isSafeInteger(cells)&&cells<=500000&&ids.length<=128?train.map(d=>ids.map(id=>{
  const values=Array.from(d.rows,row=>{
   const v=row?.values,x=v?.[id];
   if(!v||typeof v!=='object'||Array.isArray(v)||!Object.hasOwn(v,id)||!finite(x)||x<0||x>100)
    throw Error('因子冗余评估不可补造缺失或无效冻结分数');
   return x;
  });
  return {values,rank:ranks(values)};
 })):null;
 const pairs=[];
 for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
  const a=ids[i],b=ids[j],daily=[];let comparedRows=0,exactEqualRows=0,exactEqualDays=0;
  for(const [dayIndex,d] of train.entries()){
   const cached=rankedDays?.[dayIndex],xa=cached?cached[i].values:[],xb=cached?cached[j].values:[];
   if(!cached)for(const row of d.rows){
    const values=row?.values;
    const x=values?.[a],y=values?.[b];
    if(!values||typeof values!=='object'||Array.isArray(values)||!Object.hasOwn(values,a)||!Object.hasOwn(values,b)||
       !finite(x)||!finite(y)||x<0||x>100||y<0||y>100)
     throw Error('因子冗余评估不可补造缺失或无效冻结分数');
    xa.push(x);xb.push(y);
   }
   comparedRows+=xa.length;const equal=xa.filter((x,k)=>x===xb[k]).length;exactEqualRows+=equal;if(equal===xa.length)exactEqualDays++;
   const corr=cached?correlationOfRanks(cached[i].rank,cached[j].rank):spearman(xa,xb);
   daily.push(corr);
  }
  // Partition the declared chronological training window before removing
  // missing observations. Otherwise late correlations can masquerade as early.
  const observed=daily.filter(finite),count=observed.length;
  const med=count?median(observed):null;
  const split=Math.floor(daily.length/2);
  const earlyRows=daily.slice(0,split).filter(finite),recentRows=daily.slice(split).filter(finite);
  const early=earlyRows.length?mean(earlyRows):null,recent=recentRows.length?mean(recentRows):null;
  const halfCoverage=split>0&&earlyRows.length>=Math.ceil(split*MIN_COVERAGE)&&
   recentRows.length>=Math.ceil((daily.length-split)*MIN_COVERAGE);
  const positiveStrong=count?observed.filter(x=>x>=.9).length/count:0;
  const negativeStrong=count?observed.filter(x=>x<=-.9).length/count:0;
  const stablePositive=halfCoverage&&count>=requiredDays&&med>=MIN_CORRELATION&&
   early>=.9&&recent>=.9&&positiveStrong>=MIN_STRONG_DAYS;
  const stableNegative=halfCoverage&&count>=requiredDays&&med<=-MIN_CORRELATION&&
   early<=-.9&&recent<=-.9&&negativeStrong>=MIN_STRONG_DAYS;
  const eligiblePositive=stablePositive&&
   reliablePositive(reliability,a)&&reliablePositive(reliability,b);
  pairs.push({factorA:a,factorB:b,trainingDays:train.length,
   comparableDays:count,requiredDays,medianRankCorrelation:round(med),
   earlyMeanRankCorrelation:round(early),recentMeanRankCorrelation:round(recent),
   positiveStrongDayPct:round(positiveStrong*100,2),
   negativeStrongDayPct:round(negativeStrong*100,2),
   exactValueEvidence:{basis:'original-frozen-training-values',comparedRows,exactEqualRows,exactEqualDays,expectedDays:train.length,
    status:train.length<MIN_DAYS?'insufficient-training-days':exactEqualDays===train.length?'identical-observed-values':'not-identical-across-window',
    definitionEquivalent:null,changesOriginalSuppression:false},
   relationship:stablePositive?'strong-positive':
    stableNegative?'strong-inverse':'not-established',
   eligibleForSuppression:eligiblePositive});
 }
 // Keep the best previously reliable, positive IC factor in each observed
 // positive-collinearity cluster. This is deterministic under any id order.
 const ordered=[...ids].sort((a,b)=>{
  const strength=id=>reliablePositive(reliability,id)?ownIC(reliability,id):-1;
  const delta=strength(b)-strength(a);
  return Math.abs(delta)>1e-10?delta:a.localeCompare(b);
 });
 const retained=[],suppressed=[];
 for(const id of ordered){
  const duplicateOf=retained.find(kept=>pairs.some(p=>
   p.eligibleForSuppression&&
   ((p.factorA===id&&p.factorB===kept)||
    (p.factorA===kept&&p.factorB===id))));
  if(duplicateOf)suppressed.push({factorId:id,duplicateOf,
   maxShadowAdjustment:SHADOW_PENALTY});
  else retained.push(id);
 }
 return {status:train.length<MIN_DAYS?'insufficient-training-days':'screened',
  evidenceBasis:'frozen-training-only',trainingDays:train.length,
  requiredPairDays:requiredDays,rankCorrelationCutoff:MIN_CORRELATION,
  conservativeShadowPenalty:SHADOW_PENALTY,pairs,exactValueDuplicatePairs:pairs.filter(p=>p.exactValueEvidence.status==='identical-observed-values').map(p=>({factorA:p.factorA,factorB:p.factorB,...p.exactValueEvidence})),suppressedFactors:suppressed,
  suppressedFactorIds:suppressed.map(x=>x.factorId),
  canTrade:false,productionWeightsChanged:false};
}
// The original rank consumer uses fractional membership at a Top-K boundary.
// Keep that same selection for both its return calculation and overlap audit;
// correlations and equal scores alone are not observed signal overlap.
function frozenTopKSelection(values,k){
 if(!denseFinite(values)||!Number.isSafeInteger(k)||k<1||k>values.length)throw Error('invalid-frozen-top-k');
 const threshold=[...values].sort((a,b)=>b-a)[k-1],greater=values.filter(v=>v>threshold).length,ties=values.filter(v=>v===threshold).length;
 return {weights:values.map(v=>v>threshold?1:v===threshold?(k-greater)/ties:0),tiedBoundary:greater+ties>k};
}
function assessSignalOverlap({universe,signals}={}){
 const base={mode:'same-universe-frozen-selection-overlap',status:'unknown',reason:null,universeRows:0,universeFingerprint:null,signals:[],pairs:[],
  interpretation:'descriptive-selection-overlap; not independent alpha or executed orders',changesOriginalSuppression:false,canTrade:false,productionWeightsChanged:false};
 const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,160}$/.test(v);
 if(!Array.isArray(universe)||universe.length<1||universe.length>500||!Array.isArray(signals)||signals.length<2||signals.length>14||
    !Array.from(universe).every(r=>r&&validId(r.market)&&validId(r.code))||
    !Array.from(signals).every(s=>s&&validId(s.id)&&denseFinite(s.weights)&&s.weights.length===universe.length&&s.weights.every(v=>v>=0&&v<=1))||
    new Set(signals.map(s=>s.id)).size!==signals.length)return {...base,reason:'invalid-or-incomplete-original-selections'};
 const keys=universe.map(r=>JSON.stringify([r.market,r.code]));
 if(new Set(keys).size!==keys.length)return {...base,reason:'duplicate-security-in-original-universe'};
 const canonical=keys.map((key,i)=>({key,i})).sort((a,b)=>a.key.localeCompare(b.key));
 const digest=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
 const frozen=signals.map(s=>({id:s.id,selectedRows:s.weights.filter(v=>v>0).length,selectedSlots:s.weights.reduce((a,b)=>a+b,0),
  membershipFingerprint:digest(canonical.map(({key,i})=>[key,s.weights[i]])),
  members:canonical.filter(({i})=>s.weights[i]>0).map(({i})=>({market:universe[i].market,code:universe[i].code,weight:s.weights[i]}))}));
 const pairs=[];
 for(let i=0;i<signals.length;i++)for(let j=i+1;j<signals.length;j++){
  const a=signals[i],b=signals[j];let intersectionRows=0,unionRows=0,intersectionSlots=0,unionSlots=0;
  for(let k=0;k<keys.length;k++){if(a.weights[k]>0&&b.weights[k]>0)intersectionRows++;if(a.weights[k]>0||b.weights[k]>0)unionRows++;
   intersectionSlots+=Math.min(a.weights[k],b.weights[k]);unionSlots+=Math.max(a.weights[k],b.weights[k]);}
  pairs.push({signalA:a.id,signalB:b.id,intersectionRows,unionRows,intersectionSlots,unionSlots,
   weightedJaccard:unionSlots?intersectionSlots/unionSlots:null,
   sharedFractionA:frozen[i].selectedSlots?intersectionSlots/frozen[i].selectedSlots:null,
   sharedFractionB:frozen[j].selectedSlots?intersectionSlots/frozen[j].selectedSlots:null});
 }
 return {...base,status:'measured',universeRows:universe.length,universeFingerprint:digest(canonical.map(r=>r.key)),signals:frozen,pairs};
}
module.exports={assessFactorRedundancy,spearman,frozenTopKSelection,assessSignalOverlap};
