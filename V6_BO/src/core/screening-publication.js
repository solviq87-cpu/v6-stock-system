'use strict';
// #168 C03 MD12 MD13. Private, per-scan checks. A cache or a later
// supplement may invalidate a publication, never renew its quote clocks.
const {watchQuoteBatch}=require('./quote-batch-watch');
const {baseQuoteEligibility,BASE_QUOTE_MAX_AGE_MS}=require('./quote-observation-view');
const {candidateRiskVeto}=require('./candidate-entry-receipt');
const {continuousDeadline}=require('./market-snapshot-quote-time');
const {levelWindow}=require('./decision-market-input');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');

function startScreening(batch,now){
 const source=Array.isArray(batch.rows)?batch.rows:[];
 const {at,version}=batch;
 batch.startedAt=now;
 // Legacy adapters used opaque counters. A dated, hashed publication must
 // have a real receipt. A non-hashed clock cannot extend visibility past now.
 batch.originalAt=/^[a-f0-9]{64}$/.test(version||'')?at??null:
   Number.isSafeInteger(at)&&at>=1e12?Math.min(at,now):now;
 batch.validUntil=continuousDeadline(now)??now;
 const checks=[watchQuoteBatch(source)];
 batch.inputsCurrent=()=>checks.every(check=>check());
 const unique=new Map(),seen=new Set();
 for(const row of source){
  const code=row?.code;
  if(typeof code!=='string'||!/^\d{6}$/.test(code))continue;
  if(seen.has(code)){unique.delete(code);continue;}
  seen.add(code);
  if(Number.isFinite(row.pct)&&Number.isFinite(row.price)&&row.price>0)unique.set(code,row);
 }
 function eligible(row,at=now){
  return !candidateRiskVeto(row)&&baseQuoteEligibility(row,at,batch.originalAt).screeningEligible;
 }
 function include(row){
  const observation=baseQuoteEligibility(row,now,batch.originalAt);
  batch.validUntil=Math.min(batch.validUntil,observation.validUntil??Infinity,row.quoteAt+BASE_QUOTE_MAX_AGE_MS);
 }
 // A forming daily tail may be retained. An explicit contradiction or
 // future visibility in either the series or its receipt cannot be dropped.
 function history(code,rows,receipt,state,at){
  const snapshot=receipt?.meta?.snapshot;
  const cutoff=snapshot?.receivedAt??at;
  const window=levelWindow([snapshot,...rows],code,cutoff,at);
  if(!window)return false;
  const bound=aShareCalendarDate(cutoff);
  if(rows.some((r,i)=>!r||!isAShareCalendarDate(r.date)||r.date>bound||i&&r.date<=rows[i-1].date||
   !Number.isFinite(r.close)||r.close<=0))return false;
  const cache=state.klines,original=cache?.get?.(code);
  const linked=original&&(original.rows===rows||receipt?.meta?.cacheLayer==='memory'||
   snapshot?.receivedAt!=null&&original.receivedAt===snapshot.receivedAt&&original.src===snapshot.src);
  let originalWindow;
  if(linked){
   if(!Array.isArray(original.rows)||original.receivedAt!=null&&original.receivedAt!==cutoff)return false;
   originalWindow=levelWindow([original,...original.rows],code,cutoff,at);
   if(!originalWindow)return false;
  }
  const current=watchQuoteBatch([snapshot,rows,linked?original:null]);
  checks.push(()=>current()&&(!linked||state.klines===cache&&cache.get(code)===original));
  batch.validUntil=Math.min(batch.validUntil,window.validUntil??Infinity,originalWindow?.validUntil??Infinity);
  return true;
 }
 return {rows:[...unique.values()],eligible,include,history};
}
module.exports={startScreening};
