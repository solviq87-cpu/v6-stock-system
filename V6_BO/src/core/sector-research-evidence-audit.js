'use strict';
/** Read-only diagnostic for sector research evidence; never repairs missing data. */
const {classifyQuoteTime,snapshotCaptureWindow}=require('./market-snapshot-quote-time');
const {aShareCalendarDate}=require('./a-share-calendar');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function auditSectorResearchInputs(snapshot,membership,{asOf,maxQuoteAgeMs=300000}={}){
 const reasons=[],tally={total:0,fresh:0,stale:0,missingTime:0,invalidReturn:0,
  mixedSource:0,duplicateSymbol:0,unmapped:0,classified:0};
 const fail=reason=>({schemaVersion:1,status:'blocked',reasons:[reason],tally,
  canTrade:false,autoPromotion:false,weightsChanged:false});
 if(!snapshot||!Array.isArray(snapshot.stocks)||!Number.isInteger(snapshot.universeSize)||
  snapshot.universeSize<1||snapshot.stocks.length>10000||
  !membership||!Array.isArray(membership.sectors)||
  !Number.isSafeInteger(maxQuoteAgeMs)||maxQuoteAgeMs<1000||maxQuoteAgeMs>300000)
  return fail('invalid-input-contract');
 const {originalRetrievedAt:ended,invalidStart}=snapshotCaptureWindow(snapshot),clock=asOf??ended;
 if(!Number.isSafeInteger(clock)||!Number.isSafeInteger(ended)||invalidStart||clock<ended||
  clock-ended>600000||aShareCalendarDate(clock)!==snapshot.date||
  membership.tradeDate!==snapshot.date)
  return fail('inconsistent-snapshot-or-membership-date');
 const assigned=new Set();
 for(const sector of membership.sectors){
  if(!Array.isArray(sector?.members))return fail('malformed-sector-members');
  for(const symbol of sector.members)assigned.add(symbol);
 }
 const identities=new Map();
 for(const stock of snapshot.stocks)if(typeof stock?.code==='string'&&/^\d{6}$/.test(stock.code))identities.set(stock.code,(identities.get(stock.code)||0)+1);
 const duplicates=new Set([...identities].filter(([,n])=>n>1).map(([code])=>code));
 const seen=new Set();let freshMapped=0;tally.total=snapshot.stocks.length;
 if(identities.size>snapshot.universeSize)return fail('snapshot-universe-count-conflict');
 for(const stock of snapshot.stocks){
  const symbol=stock?.code;
  // Preserve every explicit mixed-provider diagnostic even when the identity
  // is independently ambiguous; such a row can never count as coverage.
  const mixed=stock?.source!==undefined&&stock.source!==snapshot.source;
  if(mixed)tally.mixedSource++;
  if(typeof symbol!=='string'||!/^[0-9]{6}$/.test(symbol)||seen.has(symbol)){
   tally.duplicateSymbol++;continue;
  }
  seen.add(symbol);
  // An ambiguous identity cannot contribute its first row either.
  if(duplicates.has(symbol))continue;
  if(assigned.has(symbol))tally.classified++;else tally.unmapped++;
  if(mixed)continue;
  const q=classifyQuoteTime(stock,{requestDate:snapshot.date,retrievedAt:clock,originalRetrievedAt:ended,maxAgeMs:maxQuoteAgeMs});
  if(q.quoteTimeStatus!=='recent-source-unverified'){
   if(stock.vendorQuoteAt===undefined||stock.vendorQuoteAt===null)tally.missingTime++;
   else tally.stale++;
   continue;
  }
  if(!finite(stock.pctChange)||stock.pctChange< -100||stock.pctChange>100){
   tally.invalidReturn++;continue;
  }
  tally.fresh++;
  if(assigned.has(symbol))freshMapped++;
 }
 const ratio=(x,d)=>d?Number((100*x/d).toFixed(3)):0;
 const metrics={snapshotCompletenessPct:ratio(seen.size-duplicates.size,snapshot.universeSize),
  freshQuoteCoveragePct:ratio(tally.fresh,snapshot.universeSize),
  mappedStockCoveragePct:ratio(tally.classified,snapshot.universeSize),
  freshMappedCoveragePct:ratio(freshMapped,snapshot.universeSize)};
 if(tally.duplicateSymbol)reasons.push('duplicate-or-invalid-symbol');
 if(tally.mixedSource)reasons.push('mixed-quote-providers');
 if(metrics.snapshotCompletenessPct<80)reasons.push('snapshot-incomplete');
 if(metrics.freshQuoteCoveragePct<80)reasons.push('fresh-quote-coverage-below-80');
 if(metrics.mappedStockCoveragePct<80)reasons.push('classification-coverage-below-80');
 if(metrics.freshMappedCoveragePct<80)reasons.push('fresh-classified-coverage-below-80');
 return {schemaVersion:1,status:reasons.length?'blocked':'observed-unverified',
  reasons,tally,metrics,quoteSource:snapshot.source,
  membershipSource:membership.provider,tradeDate:snapshot.date,
  canTrade:false,autoPromotion:false,weightsChanged:false,
  note:'诊断只统计已提供的逐股原始时点与冻结成分，不修复、不补零、不授权交易'};
}
module.exports={auditSectorResearchInputs};
