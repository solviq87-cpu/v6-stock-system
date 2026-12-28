'use strict';
// Backend-only source and publication checks. Both clients share the
// original clock arithmetic, which remains free of server dependencies.
const {aShareCalendarDate}=require('./a-share-calendar');
const {negativeQuoteDeclaration,declaredDelayedQuote,QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
const {researchInstant,assessObservedTiming}=require('./observed-market-timing');
const declared=(x,k)=>x?.[k]!==undefined&&x[k]!==null;
// Check only declared identifiers of the same kind. A strategy revision,
// source name or candidate ID is not a market batch identifier. Missing IDs
// remain unverified and cannot override another row's explicit contradiction.
const dayFields=['day','date','tradeDate','sourceTradeDate','poolDay','snapshotDay','scoreDate','quoteDate'];
const batchFields=[['batchId'],['snapshotId'],['snapshotVersion','stockSnapshotVersion','stocksVersion'],['rosterHash','rosterSha256']];
// Only these producer-owned receipt layers can restrict a published
// observation. Do not walk unrelated analysis objects or infer new fields.
function researchReceiptLayers(row){
 return [row,row?.quality,row?.feed,row?.feed?.quality,row?.sourceReceipt,row?.sourceReceipt?.quality];
}
function sameResearchDay(row,day){
 return dayFields.every(k=>!declared(row,k)||row[k]===day||
  typeof row[k]==='string'&&typeof day==='string'&&row[k]===day.replaceAll('-',''));
}
function researchBatch(){
 const ids=new Map();
 const accept=row=>{
  for(const group of batchFields)for(const key of group){
   if(!declared(row,key))continue;
   const value=row[key];
   if(!(typeof value==='string'&&value.trim()||Number.isSafeInteger(value))||
      ids.has(group)&&ids.get(group)!==value)return false;
   ids.set(group,value);
  }
  return true;
 };
 return row=>researchReceiptLayers(row).every(accept);
}
const sameResearchBatch=(...rows)=>rows.every(researchBatch());
function invalidResearchDeclaration(row,cutoff){
 if(negativeQuoteDeclaration(row)||declaredDelayedQuote(row)||
    ['status','state','evidenceStatus','feedStatus'].some(k=>typeof row?.[k]==='string'&&
      /^(?:partial|incomplete|unavailable|missing|invalid|pending|unknown|failed|not-realtime)$/i.test(row[k].trim()))||
    ['partial','withdrawn','retracted','revoked','expired','invalidated','superseded','conflict','sourceConflict',
     'quoteSourceConflict','quoteConflict','readOnlyBackup','imported'].some(k=>declared(row,k)&&row[k]!==false))return true;
 for(const key of ['validUntil','expiresAt'])if(declared(row,key)){
  const t=researchInstant(row[key]);
  if(t===null||t<cutoff)return true;
 }
 return false;
}
// Supplementary quality and feed receipts are vetoes, never a substitute
// for a missing primary fact. Check them before projecting the source row.
function validResearchContext(row,day,cutoff,{primary=true}={}){
 const code=row?.code??row?.symbol;
 for(const record of researchReceiptLayers(row)){
  if(record==null||typeof record!=='object')continue;
  if(record!==row&&(Array.isArray(record)||record.complete===false||record.valid===false)||
     !sameResearchDay(record,day)||
     (primary||record!==row)&&invalidResearchDeclaration(record,cutoff))return false;
  if(code!=null&&['code','symbol'].some(k=>declared(record,k)&&String(record[k])!==String(code)))return false;
  // The market capture has its own inter-field chronology below. Candidate
  // facts and scan evidence must already be known when originally published.
  const keys=primary||record!==row?
   ['asOf','observedAt','receivedAt','firstKnownAt','knownAt','availableAt','recordedAt','retrievedAt','capturedAt','revisedAt']:
   ['firstKnownAt','availableAt','recordedAt','capturedAt','revisedAt'];
  for(const key of keys){
   if(!declared(record,key))continue;
   const t=researchInstant(record[key]);
   if(t===null||t>cutoff||aShareCalendarDate(t)!==day)return false;
  }
  if(declared(record,'firstKnownAt')&&declared(record,'knownAt')&&
     researchInstant(record.firstKnownAt)>researchInstant(record.knownAt))return false;
 }
 return true;
}
function researchCandidateAligned(row,stock,snapshot,cutoff,{scores,publication}={}){
 const day=snapshot?.date;
 if(!row||publication&&publication.status!=='matched'||publication?.invalidCodes?.has(String(row.code??row.symbol??''))||
    !validResearchContext(row,day,publication?.finishedAt??cutoff)||
    !sameResearchDay(stock,day)||!sameResearchDay(snapshot,day)||!sameResearchDay(publication,day)||
    !sameResearchBatch(row,stock,snapshot,scores,publication)||invalidResearchDeclaration(row,cutoff))return false;
 // A new public-market fetch can be later than the scan. Its receipt cannot
 // replace a declared old or future candidate clock, or repair crossed clocks.
 const limit=publication?.finishedAt??cutoff;
 let previous,quote;
 for(const key of ['quoteAt','vendorQuoteAt','quoteTimestamp','asOf','observedAt','receivedAt','knownAt','availableAt']){
  if(!declared(row,key))continue;
  const t=researchInstant(row[key]);
  if(t===null||researchInstant(limit)===null||t>limit||aShareCalendarDate(t)!==day||t<previous)return false;
  if(key==='quoteAt'||key==='vendorQuoteAt'||key==='quoteTimestamp'){
   if(quote!==undefined&&quote!==t||cutoff-t>QUOTE_NOTIFY_MAX_AGE_MS)return false;
   quote=t;
  }
  previous=t;
 }
 if(declared(row,'asOf')&&declared(snapshot,'asOf')&&researchInstant(row.asOf)!==researchInstant(snapshot.asOf))return false;
 if(quote!==undefined&&declared(stock,'vendorQuoteAt')&&
    (quote!==stock.vendorQuoteAt||declared(stock,'latestPrice')&&declared(row,'price')&&row.price!==stock.latestPrice||
     declared(row,'pct')&&declared(stock,'pctChange')&&row.pct!==stock.pctChange))return false;
 return true;
}
function assessResearchTiming(snapshot,scores,cutoff){
 const timing=assessObservedTiming(snapshot,scores,cutoff);
 if(timing.status==='blocked')return timing;
 const blocked=reason=>({...timing,status:'blocked',marketAsOf:null,scoreAsOf:null,
   providerTimeCount:0,providerTimeCoverage:null,reason});
 const day=snapshot.date,inBatch=researchBatch();
 if(!validResearchContext(snapshot,day,cutoff,{primary:false})||!inBatch(snapshot))
   return blocked('快照内部交易日、批次或来源声明不一致');
 if(!sameResearchDay(scores,day)||!inBatch(scores))
   return blocked('独立评分内部日期或批次与市场快照不一致');
 if(!validResearchContext(scores,day,cutoff))
   return blocked('独立评分已失效或存在冲突');
 if(declared(scores,'retrievedAt')){
   const receipt=researchInstant(scores.retrievedAt);
   if(['asOf','observedAt'].some(k=>declared(scores,k)&&researchInstant(scores[k])>receipt)||
      ['receivedAt','knownAt'].some(k=>declared(scores,k)&&researchInstant(scores[k])<receipt))
     return blocked('评分观察、接收或可知时序倒置');
 }
 for(const row of snapshot.stocks){
   if(!validResearchContext(row,day,cutoff,{primary:false})||!inBatch(row))
     return blocked('逐股报价交易日、批次或来源声明与市场快照不一致');
 }
 return timing;
}
module.exports={researchReceiptLayers,sameResearchDay,sameResearchBatch,validResearchContext,invalidResearchDeclaration,
 researchCandidateAligned,assessResearchTiming};
