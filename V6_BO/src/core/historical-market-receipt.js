'use strict';
const {researchInstant}=require('./observed-market-timing');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {MAX_MARKET_INSTANT}=require('./a-share-calendar');
const record=o=>o!=null&&typeof o==='object'&&!Array.isArray(o);
const valid=t=>Number.isSafeInteger(t)&&t>0&&t<=MAX_MARKET_INSTANT;
const instant=t=>valid(t)?t:researchInstant(t);
const clocks=new Set(['publishedAt','firstKnownAt','knownAt','availableAt','firstObservedAt',
 'receivedAt','retrievedAt','capturedAt','recordedAt','observedAt','revisedAt','sourceTimestamp',
 'quoteAt','vendorQuoteAt','quoteAvailableAt','priceKnownAt','amountKnownAt']);
const prerequisites=new Set(['firstKnownAt','publishedAt','revisedAt','quoteAvailableAt','receivedAt',
 'availableAt','observedAt','sourceTimestamp','quoteAt','vendorQuoteAt']);
// firstObservedAt can mark a retrospective bulk import after a published
// close. Retain that delay for scan diagnostics. Strict ledger uploads
// independently require a same-day first observation.
const statuses=new Set(['state','status','evidenceStatus','feedStatus','quoteStatus']);
const veto=/^(?:withdrawn|retracted|revoked|superseded|invalidated|expired|conflict(?:ing)?|unavailable|incomplete|partial|rejected|denied|stale)$/i;
const affirmative=new Set(['complete','isClosed','closed','final','finalized','valid','usable','ok']);
const negative=new Set(['stale','partial','denied','quoteConflict','locked']);
const branches=new Set(['quality','feed','sourceReceipt','provenance']);

// Validate the supplied version BEFORE any projection can drop its receipt.
// Non-tradability, suspension and ST are historical facts, not a bad receipt.
// A legacy record without a receipt remains unverified and confers no authority.
function historicalReceiptOK(row,cutoff,{bar=false,simulated=false,undatedFeed=false,legacySimulation=false}={}){
 if(!record(row)||!valid(cutoff))return false;
 const legacy=legacySimulation&&bar&&undatedFeed&&row.source==='simulated'&&row.simulated===true;
 // A bulk download may be much later than the price the caller claims was
 // already known. Never backdate that price using a later source publication.
 let known=cutoff;
 if(bar&&(row.knownAt??row.priceKnownAt)!=null){
  const at=instant(row.knownAt??row.priceKnownAt);
  if(at===null||at>cutoff)return false;
  known=at;
 }
 function inspect(part,depth){
  if(!record(part)||depth>4)return false;
  let evidence=part;
  if(legacy){
   // Only the declared simulation flag is provenance in these clockless
   // research rows. Every other adverse flag must survive this check.
   if(Object.hasOwn(part,'source')&&part.source!=='simulated')return false;
   if(Object.hasOwn(part,'simulated')){
    if(part.simulated!==true)return false;
    evidence={...part};delete evidence.simulated;
   }
  }else if(simulated&&(part.simulated||part.synthetic||part.fixture||part.mock||part.testSample)){
   evidence={...part};
   for(const key of ['simulated','synthetic','fixture','mock','testSample'])delete evidence[key];
  }
  if(marketEvidenceAdverse(evidence))return false;
  for(const key of Object.keys(part)){
   const value=part[key];
   if(legacy&&(clocks.has(key)||key==='timestamp'||branches.has(key)&&key!=='quality'))return false;
   if(clocks.has(key)){
    // Direct legacy simulations can mark a prior close unknown. The
    // opening-limit gate rejects orders depending on that price and keeps
    // their blocked order records. Imports always have a feed timestamp.
    if(value===null&&bar&&undatedFeed&&depth===0&&key==='knownAt')continue;
    if(value===null&&(key==='sourceTimestamp'||key==='quoteAt'))continue;
    const at=instant(value);
    if(at===null||at>cutoff)return false;
    if(at>known&&prerequisites.has(key))return false;
    if(depth>0&&key==='knownAt'&&at>known)return false;
   }else if(key==='timestamp'&&bar&&depth>0){
    const at=instant(value);
    if(at===null||at>known)return false;
   }else if(statuses.has(key)){
    if(typeof value==='string'&&veto.test(value.trim()))return false;
   }else if(negative.has(key)){
    if(value!==false)return false;
   }else if(affirmative.has(key)){
    if(value!==true)return false;
   }else if(branches.has(key)&&value!=null){
    if(!inspect(value,depth+1))return false;
   }
  }
  return !(part.firstKnownAt!=null&&part.knownAt!=null&&instant(part.firstKnownAt)>instant(part.knownAt));
 }
 return inspect(row,0);
}

function historicalSeriesOK(stock,stop,cutoff=Date.now(),{upload=false}={}){
 const stamp=stock?.feed?.timestamp;
 if(stamp!==undefined&&(!valid(stamp)||(!upload&&stamp>cutoff)))return false;
 const at=Math.min(stamp??cutoff,cutoff),simulated=stock?.feed?.source==='simulated';
 if(!historicalReceiptOK(stock,at,{simulated}))return false;
 for(let i=0;i<=stop;i++)if(!historicalReceiptOK(stock.bars[i],at,{bar:true,simulated,undatedFeed:stamp===undefined}))return false;
 return true;
}
module.exports={historicalReceiptOK,historicalSeriesOK};
