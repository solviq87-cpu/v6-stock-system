'use strict';

const {producerMs:TARGET_MS}=require('./refresh-cadence').REFRESH_LAYERS.focus;
const {QUOTE_NOTIFY_MAX_AGE_MS,quoteUseEligibility,quoteRecordId,retainableQuote,providerQuoteEvidence}=require('./quote-observation-view');
const {aShareCalendarDate}=require('./a-share-calendar');
const {chinaMarketWindowHint}=require('./market-snapshot-quote-time');
const WINDOW_MS=60000;
const FIVE_MINUTES_MS=5*WINDOW_MS;
const MIN_GAP_MS=5000;
const THRESHOLD_PCT=1;
const RECENT_MS=180000;
const nativeByResult=new WeakMap();

function nativeTick(row,now){
 const quoteRecord=quoteRecordId(row);
 if(!quoteRecord)return null;
 const sourceFields={};
 for(const key of ['speed','fiveMinuteChangePct','volumeRatio']){
  const proof=providerQuoteEvidence(row,key,now);
  if(proof)sourceFields[key]={...proof,canTrade:false,canNotify:false};
 }
 if(!Object.keys(sourceFields).length)return null;
 const {code,quoteAt,receivedAt,price,priceBasis,quoteSource}=row;
 return {code,quoteAt,receivedAt,price,priceBasis,quoteSource,quoteRecordId:quoteRecord,sourceFields,canTrade:false,canNotify:false};
}

function withNativeTicks(result,now,trading){
 const rows=nativeByResult.get(result);
 if(!rows||trading!==true||!Number.isSafeInteger(now)||now<result.checkedAt||
    aShareCalendarDate(now)!==result.tradeDate)return result;
 const session=chinaMarketWindowHint(now);
 if(!session.continuousTradingWindowHint)return result;
 const nativeTicks=rows.filter(row=>now-row.quoteAt<=QUOTE_NOTIFY_MAX_AGE_MS&&
  chinaMarketWindowHint(row.quoteAt).window===session.window);
 return nativeTicks.length?{...result,nativeTicks:structuredClone(nativeTicks)}:result;
}

// An exact one-minute return and a rise from a local low answer different
// questions. Never time-scale a shorter move or substitute a daily return.
// The existing window retains the two original receipts, not interpolations.
function intervalChange(row,points,now,phase,windowMs){
 // 11:30:00.000 is the last source instant. A receipt in that same
 // second can still document the close, never a post-close observation.
 const close=row.quoteAt-(row.quoteAt+28800000)%86400000+690*60000;
 if((phase==='morning'&&(row.quoteAt>close||now>=close+(row.quoteAt===close?1000:0)))||
    !['morning','afternoon'].includes(phase)||row.priceBasis!=='unadjusted'||
    phaseAt(row.quoteAt)!==phase||!quoteUseEligibility(row,now).canNotify)return null;
 const base=points.find(p=>p.at===row.quoteAt-windowMs);
 if(!base||base.basis!==row.priceBasis||phaseAt(base.at)!==phase||!base.recordId||
    base.receivedAt>=row.receivedAt||base.receivedAt-base.at>QUOTE_NOTIFY_MAX_AGE_MS||
    base.receivedAt<base.at||base.at>=row.quoteAt||!Number.isFinite(base.price)||base.price<=0)return null;
 const recordId=quoteRecordId(row);
 if(!recordId)return null;
 const value=(row.price/base.price-1)*100;
 if(!Number.isFinite(value))return null;
 return {kind:windowMs===WINDOW_MS?'computed-60s':'computed-300s',code:row.code,source:row.quoteSource,windowMs,
  baseAt:base.at,basePrice:base.price,baseReceivedAt:base.receivedAt,baseRecordId:base.recordId,
  price:row.price,quoteAt:row.quoteAt,receivedAt:row.receivedAt,recordId,computedAt:now,
  value,unit:'percent',priceBasis:row.priceBasis,canTrade:false,canNotify:false};
}

function phaseAt(at){
 const bj=new Date(at+28800000),m=bj.getUTCHours()*60+bj.getUTCMinutes();
 if(m>=555&&m<560)return 'auction-revocable';
 if(m>=560&&m<565)return 'auction-fixed';
 if(m>=570&&m<=690)return 'morning';
 if(m>=780&&m<897)return 'afternoon';
 return null;
}

const disputeKey=({code,quoteSource,quoteAt})=>typeof code==='string'&&typeof quoteSource==='string'&&
 Number.isSafeInteger(quoteAt)?JSON.stringify([code,quoteSource,quoteAt]):null;

function createFastStockMoves(){
 const history=new Map(),recent=new Map(),sessions=new Map(),disputed=new Map(),nativeClocks=new Map();
 let day='',lastCheckedAt=null,previousResult;
 function observe(codes,rows,now,{startedAt=now,failed=false,rejected:upstream=null,conflictTicks=[]}={}){
  nativeByResult.delete(previousResult);
  const phase=phaseAt(now),tradeDate=aShareCalendarDate(now),observations=new Map(),seen=new Set(),duplicates=new Set();
  const requested=new Set(codes),items=[],minuteSpeeds=[],fiveMinuteReturns=[],nativeTicks=[];
  // A regressed local clock cannot retain observations or counts from its future.
  if(day!==tradeDate||lastCheckedAt!==null&&now<lastCheckedAt){
   history.clear();recent.clear();sessions.clear();disputed.clear();nativeClocks.clear();day=tradeDate;
  }
  // Keep only disputed original ticks that can still be replayed as fresh.
  // A new receipt cannot extend this lifetime, even when a symbol left the plan.
  for(const [key,at] of disputed)if(now-at>QUOTE_NOTIFY_MAX_AGE_MS)disputed.delete(key);
  // Intervals describe observed completions, not timer firings. Never
  // attribute a gap to a particular skipped job without a scheduler receipt.
  const intervalMs=phase&&day===tradeDate&&lastCheckedAt!==null&&now>=lastCheckedAt&&
   aShareCalendarDate(lastCheckedAt)===tradeDate&&phaseAt(lastCheckedAt)===phase?now-lastCheckedAt:null;
  const cadence={targetMs:TARGET_MS,intervalMs,retractedClues:0,noRow:0,duplicate:0,conflict:0,invalid:0,
   staleAtReceipt:0,expiredWaiting:0,overAge:0,unchanged:0,longInterval:0,withinTarget:0,unpaired:0};
  const rejected=new Map(),nativeConflicts=new Map();
  lastCheckedAt=now;
  let comparable=0;
  function rememberDispute(row){
   const key=disputeKey(row);
   if(key&&row.quoteAt>0&&now>=row.quoteAt&&
      now-row.quoteAt<=QUOTE_NOTIFY_MAX_AGE_MS&&phaseAt(row.quoteAt)===phase&&
      row.quoteSource.trim())disputed.set(key,row.quoteAt);
  }
  function rejectNativeClock(row){
   if(Number.isSafeInteger(row.quoteAt)&&row.quoteAt>0&&row.quoteAt<=now&&
      now-row.quoteAt<=QUOTE_NOTIFY_MAX_AGE_MS&&phaseAt(row.quoteAt)===phase)
    nativeConflicts.set(row.code,Math.max(row.quoteAt,nativeConflicts.get(row.code)??0));
  }
  function invalidate(row,proof){
   // An exact-source correction to either endpoint invalidates that clue.
   // Inspect even duplicate rows; ordinary missing/failed data or another
   // supplier's quote does not retroactively disprove a recorded observation.
   const contradicted=(at,price)=>row.quoteAt===at&&
    (!proof||proof.missingReason==='conflicting-quote-evidence'||proof.canNotify&&row.price!==price);
   const prior=recent.get(row.code),window=history.get(row.code);
   if(prior&&prior.phase===phase&&prior.quoteSource===row.quoteSource&&
      (contradicted(prior.quoteAt,prior.price)||contradicted(prior.baseAt,prior.basePrice))){
    rememberDispute(row);
    recent.delete(row.code);cadence.retractedClues++;
   }
   if(window&&window.source===row.quoteSource&&window.points.some(p=>contradicted(p.at,p.price))){
    rememberDispute(row);
    history.delete(row.code);
   }
  }
  // The provider layer withholds disputed rows from live consumers.
  // Only a matching source and endpoint can retract a retained clue.
  if(phase)for(const tick of conflictTicks){
   if(requested.has(tick?.code)&&Number.isSafeInteger(tick.quoteAt)&&tick.quoteAt<=now){
    rememberDispute(tick);
    invalidate(tick,null);
    rejectNativeClock(tick);
   }
  }
  if(phase)for(const row of rows){
   if(!requested.has(row?.code))continue;
   const proof=quoteUseEligibility(row,now);
   invalidate(row,proof);
   if(seen.has(row.code)){
    duplicates.add(row.code);
    const first=observations.get(row.code);
    if(first)rejectNativeClock(first);
    if(proof.canNotify||proof.missingReason==='conflicting-quote-evidence')rejectNativeClock(row);
    if(first&&proof.canNotify&&first.quoteAt===row.quoteAt&&first.quoteSource===row.quoteSource&&
       first.priceBasis===row.priceBasis&&first.price!==row.price)rememberDispute(row);
    continue;
   }
   seen.add(row.code);
   if(disputed.has(disputeKey(row))||proof.missingReason==='conflicting-quote-evidence'){
    rejected.set(row.code,'conflict');
    rejectNativeClock(row);
   }
   else if(proof.canNotify&&proof.tradeDate===tradeDate&&phaseAt(proof.quoteAt)===phase){
    // Observation-only seats never populate the paper price cache. Use the
    // existing source clock here too, before a delayed low can seed a rebound.
    if(proof.quoteAt<nativeClocks.get(row.code)?.quoteAt)rejected.set(row.code,'invalid');
    else observations.set(row.code,row);
   }
   else if(proof.missingReason==='stale-original-time'&&proof.receivedAt!=null&&proof.quoteAt!=null)
    rejected.set(row.code,proof.receivedAt-proof.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS?'staleAtReceipt':'expiredWaiting');
  }
  for(const code of duplicates)observations.delete(code);
  const nativeSession=chinaMarketWindowHint(now);
  for(const [code,prior] of nativeClocks){
   if(now-prior.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS)nativeClocks.delete(code);
   else if(failed||!observations.has(code))prior.active=false;
  }
  for(const [code,quoteAt] of nativeConflicts)if(quoteAt>=(nativeClocks.get(code)?.quoteAt??0))
   nativeClocks.set(code,{quoteAt,signature:null,active:false});
  if(phase)for(const code of requested)if(!observations.has(code)){
   const prior=upstream?.get(code);
   const reason=duplicates.has(code)?'duplicate':rejected.get(code)||
    (['conflict','expiredWaiting','staleAtReceipt','invalid'].includes(prior)?prior:seen.has(code)?'invalid':'noRow');
   cadence[reason]++;
  }
  for(const code of history.keys())if(!observations.has(code))history.delete(code);
  const agesBySource=new Map();
  for(const [code,row] of observations){
   const {quoteAt,price,quoteSource}=row;
   if(nativeSession.continuousTradingWindowHint&&chinaMarketWindowHint(quoteAt).window===nativeSession.window){
    const prior=nativeClocks.get(code);
    const allowed=!failed&&upstream?.get(code)!=='conflict';
    const tick=allowed&&nativeTick(row,now);
    const signature=tick?JSON.stringify(tick):null;
    // Repeats can display the identical original receipt only. A changed
    // receipt, conflict or missed round cannot reopen the same source clock.
    const active=allowed&&(!prior||quoteAt>prior.quoteAt||
     quoteAt===prior.quoteAt&&prior.active&&signature===prior.signature);
    if(!prior||quoteAt>=prior.quoteAt)nativeClocks.set(code,{quoteAt,signature,active});
    else prior.active=false;
    if(active&&tick)nativeTicks.push(tick);
   }
   if(!agesBySource.has(quoteSource))agesBySource.set(quoteSource,[]);
   agesBySource.get(quoteSource).push(now-quoteAt);
   const recorded=history.get(code),latest=recorded?.points.at(-1);
   const same=recorded?.tradeDate===tradeDate&&recorded.phase===phase&&recorded.source===quoteSource&&recorded.basis===row.priceBasis;
   // A fresh-looking repeat cannot prove a new five-second quote. Require
   // both clocks to advance and the end quote itself to be within target.
   if(now-quoteAt>TARGET_MS)cadence.overAge++;
   if(!same||intervalMs===null||quoteAt<latest.at||quoteAt===latest.at&&price!==latest.price)cadence.unpaired++;
   else if(quoteAt===latest.at)cadence.unchanged++;
   else if(intervalMs>TARGET_MS||quoteAt-latest.at>TARGET_MS)cadence.longInterval++;
   else if(intervalMs>0&&now-quoteAt<=TARGET_MS)cadence.withinTarget++;
   else cadence.unpaired++;
   // A provenance change, backward clock, conflicting same-timestamp observation,
   // or missed symbol starts a new comparison window.
   let points=same&&(latest.at<quoteAt||latest.at===quoteAt&&latest.price===price)?recorded.points:[];
   // Retain a bounded, in-memory sequence only for the current watched
   // security and session. This never extends the low-to-high signal window.
   points=points.filter(point=>quoteAt-point.at<=FIVE_MINUTES_MS);
   if(points.at(-1)?.at!==quoteAt)points.push({at:quoteAt,price,basis:row.priceBasis,receivedAt:row.receivedAt,recordId:quoteRecordId(row)});
   if(!same||latest.at!==quoteAt){
    const speed=intervalChange(row,points,now,phase,WINDOW_MS);
    const five=intervalChange(row,points,now,phase,FIVE_MINUTES_MS);
    if(speed)minuteSpeeds.push(speed);
    if(five)fiveMinuteReturns.push(five);
   }
   const rawName=typeof row.name==='string'?row.name.trim():'';
   const name=rawName&&rawName!==code?rawName:(same?recorded.name:null);
   history.set(code,{tradeDate,phase,source:quoteSource,basis:row.priceBasis,points,name});
   // A drop early in the window can hide a short rebound if the oldest quote
   // is the only baseline. Use the lowest eligible quote; ties use the latest.
   let base=null;
   for(const point of points){
    if(quoteAt-point.at>WINDOW_MS)continue;
    if(quoteAt-point.at<MIN_GAP_MS)break;
    if(!base||point.price<=base.price)base=point;
   }
   if(!base)continue;
   const spanMs=quoteAt-base.at;
   comparable++;
   const risePct=(price/base.price-1)*100;
   if(!Number.isFinite(risePct)||risePct+1e-10<THRESHOLD_PCT)continue;
   const item={code,name:name||code,price,pct:Number.isFinite(row.pct)?row.pct:null,
    risePct:Number(risePct.toFixed(3)),basePrice:base.price,baseAt:base.at,
    spanMs,quoteAt,vendorQuoteAt:quoteAt,receivedAt:row.receivedAt,quoteSource,canTrade:false,canNotify:false};
   items.push(item);
   const previous=recent.get(code);
   // Repeated delivery of an unchanged supplier timestamp cannot extend retention.
   if(previous?.quoteAt!==quoteAt||previous?.phase!==phase)recent.set(code,{...item,phase,detectedAt:now});
  }
  items.sort((a,b)=>b.risePct-a.risePct||b.quoteAt-a.quoteAt||a.code.localeCompare(b.code));
  for(const [code,item] of recent)if(!requested.has(code)||item.phase!==phase||now-item.detectedAt>=RECENT_MS)recent.delete(code);
  const currentCodes=new Set(items.map(item=>item.code));
  const recentItems=[...recent.values()].filter(item=>!currentCodes.has(item.code))
   .sort((a,b)=>b.detectedAt-a.detectedAt||a.code.localeCompare(b.code)).slice(0,20);
  if(phase){
   const old=sessions.get(phase)||{phase,rounds:0,requested:0,observed:0,comparable:0,failedRounds:0};
   sessions.set(phase,{phase,rounds:old.rounds+1,requested:old.requested+requested.size,
    observed:old.observed+observations.size,comparable:old.comparable+comparable,
    failedRounds:old.failedRounds+Number(failed),checkedAt:now,
    overTargetRounds:(old.overTargetRounds??0)+Number(intervalMs!==null&&intervalMs>TARGET_MS),
    withinTarget:(old.withinTarget??0)+cadence.withinTarget});
  }
  const sources=[...agesBySource].map(([source,ages])=>{
   ages.sort((a,b)=>a-b);
   return {source,observed:ages.length,medianAgeMs:ages[Math.ceil(ages.length*0.5)-1],
    p95AgeMs:ages[Math.ceil(ages.length*0.95)-1]};
  });
  const result={tradeDate,phase,minuteSpeeds,fiveMinuteReturns,cadence:phase?cadence:null,checkedAt:now,requested:requested.size,observed:observations.size,comparable,
   count:items.length,items:items.slice(0,20),recentItems,sources,fetchMs:Math.max(0,now-startedAt),
   failed,sessionTotals:[...sessions.values()],windowSeconds:WINDOW_MS/1000,thresholdPct:THRESHOLD_PCT};
  if(nativeTicks.length)nativeByResult.set(result,nativeTicks);
  previousResult=result;
  return result;
 }
 // Compare before the provider reduces a batch to its latest tick. The
 // caller receives a boolean only. A late packet may disprove an endpoint,
 // never supply a new value, timestamp, identity or permission.
 observe.disputesEndpoint=row=>{
  const window=history.get(row?.code),prior=recent.get(row?.code);
  if(!Number.isSafeInteger(row?.quoteAt)||!Number.isSafeInteger(row.receivedAt)||
     row.quoteAt<=0||row.quoteAt>row.receivedAt||row.receivedAt>8e15||!Number.isFinite(row.price)||row.price<=0||
     aShareCalendarDate(row.quoteAt)!==day||aShareCalendarDate(row.receivedAt)!==day||
     row.tradeDate!=null&&row.tradeDate!==day||!retainableQuote(row))return false;
  if(row.receivedAt-row.quoteAt<=QUOTE_NOTIFY_MAX_AGE_MS&&disputed.has(disputeKey(row)))return true;
  if(window&&window.source===row.quoteSource&&window.basis===row.priceBasis&&
     window.points.some(p=>p.at===row.quoteAt&&p.price!==row.price))return true;
  return !!prior&&prior.quoteSource===row.quoteSource&&row.priceBasis==='unadjusted'&&
    (prior.baseAt===row.quoteAt&&prior.basePrice!==row.price||prior.quoteAt===row.quoteAt&&prior.price!==row.price);
 };
 return observe;
}

module.exports={createFastStockMoves,withNativeTicks};
