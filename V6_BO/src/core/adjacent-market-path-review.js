'use strict';
// Additional research projections of the existing adjacent-sample tracker.
// Two snapshots are not a complete price path, a tape, or actual orders.
const {createHash}=require('node:crypto');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const pct=x=>finite(x)&&Math.abs(x)<=100;
const seal=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const real=x=>!!x&&!['synthetic','simulated','fixture','mock','testSample','quoteSourceConflict','conflict','sourceConflict','retracted','withdrawn','revoked','expired'].some(k=>Object.hasOwn(x,k)&&x[k]!==false)&&!['conflict','retracted','withdrawn','revoked','expired','invalid'].some(s=>[x.status,x.evidenceStatus,x.quoteStatus].includes(s))&&!['test','demo','synthetic','fixture','simulated'].includes(x.sampleSet);
const source='eastmoney-clist-unverified-live',unit='provider-CNY-unverified';
const lotUnit='provider-lots-not-shares';
const flags={canTrade:false,canNotify:false,causalInferenceVerified:false,independentValueVerified:false,completePath:false};
const avg=a=>a.length?a.reduce((s,n)=>s+n/a.length,0):null;
const q=x=>finite(x)?+x.toFixed(8):null;
// Sector rows already passed the original point-in-time member bridge. Only
// full observed member coverage can support comparisons across two captures.
function freezeSectorProjection(p,{date,source,universeSize,asOf,rows}){
 if(!real(p)||p.status!=='imported-unverified'||p.quoteProvider!==source||p.tradeDate!==date||p.observedAt!==asOf||p.canTrade!==false||p.universeSize!==universeSize||p.freshQuotes!==rows.size||typeof p.classificationVersion!=='string'||!p.classificationVersion||typeof p.membershipProvider!=='string'||!p.membershipProvider||!Array.isArray(p.study?.sectors)||p.study.sectors.length>300)return null;
 const byId=new Map();
 for(const s of p.study.sectors){
  if(!real(s)||!['imported-unverified','partial-evidence'].includes(s.status)||!['industry','concept'].includes(s.category)||typeof s.code!=='string'||!s.code||!seal(s.memberSetHash)||!Number.isSafeInteger(s.memberCount)||s.memberCount<5||s.memberCount!==s.observedStocks||s.coveragePct!==100||!pct(s.changePct)||!pct(s.medianPct)||!finite(s.upPct)||s.upPct<0||s.upPct>100||!Array.isArray(s.leaders)||s.leaders.length>3)continue;
  const id=s.category+'|'+s.code;
  if(byId.has(id))return null;
  const leaders=s.leaders;
  if(!leaders.every((l,i)=>l&&rows.has(l.symbol)&&pct(l.changePct)&&l.changePct>0&&Math.abs(rows.get(l.symbol).pct-l.changePct)<=.00051&&(!i||leaders[i-1].changePct>=l.changePct))||new Set(leaders.map(l=>l.symbol)).size!==leaders.length)continue;
  const uniqueLeader=leaders.length&&(leaders.length===1||leaders[0].changePct>leaders[1].changePct)?leaders[0].symbol:null;
  byId.set(id,{id,memberSetHash:s.memberSetHash,memberCount:s.memberCount,mean:s.changePct,median:s.medianPct,upPct:s.upPct,leader:uniqueLeader});
 }
 return {provider:p.membershipProvider,version:p.classificationVersion,rows:byId,fingerprint:digest([p.membershipProvider,p.classificationVersion,[...byId].sort(([a],[b])=>a.localeCompare(b))])};
}
// A fall has no known cause. Preserve the last credible counter through the
// decline and exclude the interval that first regains it. Keep only exceptions.
function advanceCounterFloors(a,b){
 const floors=new Map();
 for(const [id,row] of b.rows){
  const before=a.rows.get(id),prior=a.counterFloors?.get(id);
  if(!before)continue;
  for(const field of ['amount','volumeLots']){
   const sameUnit=field==='amount'?a.unit===unit&&b.unit===unit:a.volumeUnit===lotUnit&&b.volumeUnit===lotUnit;
   const floor=prior?.[field]??before[field];
   if(!sameUnit||floor==null||row[field]!=null&&row[field]>=floor)continue;
   if(!floors.has(id))floors.set(id,{});
   floors.get(id)[field]=floor;
  }
 }
 return floors;
}
function compareAdjacentPath(a,b,afterGap=false){
 const volume={unit:lotUnit,deltaLots:null,usablePairs:0,quarantinedPairs:0,coverage:null,evidenceHash:null};

 const empty={mode:'paired-original-price-turnover-v1',status:'unknown',reason:null,baselineAt:a.asOf,through:b.asOf,observed:a.rows.size,usablePairs:0,coverage:null,turnoverDeltaCny:null,meanPriceReturnPct:null,meanAbsolutePriceReturnPct:null,returnPerMillionCny:null,zeroTurnoverPriceChanges:null,patterns:null,evidenceHash:null,volume,quarantinedAmountPairs:0,scope:'two sampled provider quotes and cumulative turnover differences; not traded direction or realized impact',...flags};
 if(afterGap)return {...empty,reason:'counter-baseline-required-after-gap'};
 if(a.source!==source||b.source!==source)return {...empty,reason:'same-provider-monetary-unit-unavailable'};
 const pairs=[],lotPairs=[];
 let totalLots=0;
 const knownLotUnit=a.volumeUnit===lotUnit&&b.volumeUnit===lotUnit;
 const hasCoverage=n=>n>0&&n/b.rows.size>=Math.max(.8,b.minCoverage)&&n/b.universeSize>=b.minCoverage;
 for(const [id,r] of b.rows){
  const old=a.rows.get(id);
  if(!old||r.at<=old.at)continue;
  const prior=a.counterFloors?.get(id),next=b.counterFloors?.get(id);
  if(knownLotUnit){
   if(prior?.volumeLots!=null||next?.volumeLots!=null)volume.quarantinedPairs++;
   else if(old.volumeLots!=null&&r.volumeLots!=null&&r.volumeLots>=old.volumeLots){
    lotPairs.push([id,old.at,r.at,old.volumeLots,r.volumeLots]);
    totalLots+=r.volumeLots-old.volumeLots;
   }
  }
  if(prior?.amount!=null||next?.amount!=null){empty.quarantinedAmountPairs++;continue;}
  if(!finite(old.price)||old.price<=0||!finite(r.price)||r.price<=0||!finite(old.amount)||old.amount<0||!finite(r.amount)||r.amount<old.amount||r.at<=old.at)continue;
  const change=100*(r.price/old.price-1),turnover=r.amount-old.amount;
  if(!finite(change)||!finite(turnover)||Math.abs(change)>100)continue;
  pairs.push({id,oldAt:old.at,at:r.at,oldPrice:old.price,price:r.price,oldAmount:old.amount,amount:r.amount,change,turnover});
 }
 if(knownLotUnit){
  volume.usablePairs=lotPairs.length;
  volume.coverage=volume.usablePairs/b.universeSize;
  if(hasCoverage(volume.usablePairs)&&Number.isSafeInteger(totalLots)){
   volume.deltaLots=totalLots;
   volume.evidenceHash=digest(lotPairs.sort(([left],[right])=>left.localeCompare(right)));
  }
 }
 if(a.unit!==unit||b.unit!==unit)return {...empty,reason:'same-provider-monetary-unit-unavailable'};
 // Do not impute unknown cumulative turnover as zero or select only favorable rows.
 const coverage=pairs.length/b.universeSize;
 if(!hasCoverage(pairs.length))return {...empty,reason:'paired-price-turnover-coverage-insufficient',usablePairs:pairs.length,coverage};
 const total=pairs.reduce((s,r)=>s+r.turnover,0),returns=pairs.map(r=>r.change),mean=avg(returns),absolute=avg(returns.map(Math.abs));
 const zeroChanges=pairs.filter(r=>r.turnover===0&&r.change!==0).length;
 // A changed quote with no increase in cumulative turnover is a data limitation,
 // not free liquidity or a measured price impact. Report it separately.
 const nonzero=pairs.filter(r=>r.turnover>0),efficiency=nonzero.map(r=>Math.abs(r.change)/(r.turnover/1e6));
 const positive=nonzero.filter(r=>r.change>0).length,negative=nonzero.filter(r=>r.change<0).length,flat=nonzero.length-positive-negative;
 if(![total,mean,absolute].every(finite))return {...empty,reason:'numeric-overflow',usablePairs:pairs.length,coverage};
 return {...empty,status:'descriptive-unverified',usablePairs:pairs.length,coverage,turnoverDeltaCny:total,meanPriceReturnPct:q(mean),meanAbsolutePriceReturnPct:q(absolute),returnPerMillionCny:efficiency.length&&efficiency.every(finite)?q(avg(efficiency)):null,zeroTurnoverPriceChanges:zeroChanges,patterns:{priceUpWithTurnover:positive,priceDownWithTurnover:negative,priceFlatWithTurnover:flat,zeroTurnover:pairs.length-nonzero.length},evidenceHash:digest(pairs.sort((x,y)=>x.id.localeCompare(y.id))),efficiencyBasis:'unweighted mean absolute sampled price change in percentage points per million CNY of cumulative turnover increase; not market impact or institutional orders'};
}
function compareSectorPath(a,b){
 const base={mode:'adjacent-frozen-sector-transition-v1',status:'unknown',baselineAt:a.asOf,through:b.asOf,comparableSectors:0,unknownSectors:null,rows:[],...flags};
 if(!a.sectors||!b.sectors||a.sectors.provider!==b.sectors.provider||a.sectors.version!==b.sectors.version)return {...base,reason:'comparable-frozen-membership-unavailable'};
 if(!Number.isSafeInteger(a.asOf)||!Number.isSafeInteger(b.asOf)||a.asOf>=b.asOf||a.source!==b.source||a.date!==b.date||a.window!==b.window)
  return {...base,reason:'noncomparable-sector-capture-window'};
 const pairedLeader=symbol=>{
  if(!symbol)return null;const before=a.rows.get(symbol),after=b.rows.get(symbol);
  if(!before||!after||!pct(before.pct)||!pct(after.pct)||!Number.isSafeInteger(before.at)||!Number.isSafeInteger(after.at)||
    before.at>=after.at||before.at>a.asOf||after.at>b.asOf)return null;
  return {symbol,previousPct:before.pct,currentPct:after.pct,deltaPctPoints:q(after.pct-before.pct),previousQuoteAt:before.at,currentQuoteAt:after.at};
 };
 const out=[],ids=new Set([...a.sectors.rows.keys(),...b.sectors.rows.keys()]);
 for(const id of ids){const x=a.sectors.rows.get(id),y=b.sectors.rows.get(id);if(!x||!y||x.memberSetHash!==y.memberSetHash||x.memberCount!==y.memberCount)continue;
  const change=q(y.mean-x.mean),breadth=q(y.upPct-x.upPct);
  // An original leader's observed change is evidence for a descriptive
  // follow-through review, not an input to re-rank the source sector.
  const leader=pairedLeader(x.leader);
  const followThrough=leader?{status:'paired-original-leader-observation',...leader,
   equalWeightProxyContributionDeltaPctPoints:q(leader.deltaPctPoints/x.memberCount),
   basis:'same-declared-frozen-member-set; equal-weight return proxy, not index attribution',
   causalContributionVerified:false,feedbackToSourceRanking:false}:null;
  out.push({id,memberSetHash:x.memberSetHash,memberCount:x.memberCount,previousLeader:x.leader,currentLeader:y.leader,leaderChanged:x.leader&&y.leader?x.leader!==y.leader:null,leaderFollowThrough:followThrough,meanReturnDeltaPctPoints:change,medianReturnDeltaPctPoints:q(y.median-x.median),upShareDeltaPctPoints:breadth,pattern:x.mean>0&&y.mean>0&&breadth<0?'positive-sector-breadth-contraction':x.mean>0&&y.mean<=0?'positive-to-nonpositive':x.mean<=0&&y.mean>0?'nonpositive-to-positive':'other-transition',causalLeadLag:null});
 }
 out.sort((x,y)=>x.id.localeCompare(y.id));
 return {...base,status:out.length?'descriptive-unverified':'unknown',comparableSectors:out.length,unknownSectors:ids.size-out.length,rows:out,evidenceHash:out.length?digest(out):null,reason:out.length?null:'no-matched-sector-membership'};
}
module.exports={freezeSectorProjection,advanceCounterFloors,compareAdjacentPath,compareSectorPath};
