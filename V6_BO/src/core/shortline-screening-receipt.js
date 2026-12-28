'use strict';
// POOL22 / FD116. This is a projection of a published selection. It cannot
// renew the source clocks or promote a research row to an immediate signal.
const {aShareCalendarDate}=require('./a-share-calendar');
const {continuousDeadline}=require('./market-snapshot-quote-time');
const {researchInstant}=require('./observed-market-timing');
const {researchReceiptLayers,validResearchContext,sameResearchBatch,sameResearchDay,invalidResearchDeclaration}=require('./market-research-context');
const {candidateRiskVeto}=require('./candidate-entry-receipt');
const {watchQuoteBatch}=require('./quote-batch-watch');
const {baseQuoteEligibility,BASE_QUOTE_MAX_AGE_MS,QUOTE_NOTIFY_MAX_AGE_MS,retainableQuote,negativeQuoteDeclaration,
 quoteConstraints,quoteConstraintsBlock,nestedScreeningVeto}=require('./quote-observation-view');
const negative=record=>record?.valid===false||record?.complete===false||record?.currentSourceConfirmed===false||
 record?.ok===false||record?.pending===true||record?.blocked===true||record?.error;
function visibleUntil(rows,day,observedAt,now){
 if(!Number.isSafeInteger(observedAt)||observedAt>now||aShareCalendarDate(observedAt)!==day)return null;
 let end=Infinity;
 for(const row of rows){
  if(!row||typeof row!=='object'||Array.isArray(row)||!validResearchContext(row,day,observedAt))return null;
  for(const item of researchReceiptLayers(row)){
   if(item==null)continue;
   if(negative(item))return null;
   for(const key of ['validUntil','expiresAt'])if(item[key]!=null){
    const t=researchInstant(item[key]);
    if(t===null||t<now)return null;
    end=Math.min(end,t);
   }
   for(const key of ['publishedAt','quoteAvailableAt','sourceObservedAt'])if(item[key]!=null){
    const t=researchInstant(item[key]);
    if(t===null||t>observedAt||aShareCalendarDate(t)!==day)return null;
   }
  }
 }
 return end;
}
// Previous-day descriptions may actually have been received on a later
// date. Keep that real clock, while binding the observation to its own day.
function archiveTime(value){
 // Preserve the original Beijing-calendar meaning of an archived daily
 // label (knowledgeCutoff). No such conversion is allowed for a live tick.
 const m=typeof value==='string'&&/^(\d{4}-\d\d-\d\d)(?:[ T](\d\d:\d\d)(:\d\d)?)?$/.exec(value);
 return m?researchInstant(m[1]+'T'+(m[2]||'15:00')+(m[3]||':00')+'+08:00'):researchInstant(value);
}
function archiveUntil(rows,day,now){
 let end=Infinity;
 const floor=Date.parse(day+'T00:00:00+08:00');
 if(!Number.isFinite(floor))return null;
 for(const row of rows){
  const code=row?.code;
  if(!row||typeof row!=='object'||Array.isArray(row))return null;
  for(const r of researchReceiptLayers(row)){
   if(r==null)continue;
   if(negative(r)||invalidResearchDeclaration(r,now)||!sameResearchDay(r,day)||
      code!=null&&['code','symbol'].some(k=>r[k]!=null&&r[k]!==code))return null;
   for(const k of ['validUntil','expiresAt'])if(r[k]!=null)end=Math.min(end,researchInstant(r[k]));
   for(const k of ['knownAt','firstKnownAt','asOf','observedAt','receivedAt','availableAt','recordedAt',
     'retrievedAt','capturedAt','revisedAt','publishedAt','sourceObservedAt'])if(r[k]!=null){
    const at=archiveTime(r[k]);
    if(at===null||at<floor||at>now)return null;
   }
   if(r.firstKnownAt!=null&&r.knownAt!=null&&archiveTime(r.firstKnownAt)>archiveTime(r.knownAt))return null;
  }
 }
 return end;
}
function shortlineBinding(state,pool,binding,day,now){
 const {stocks,stocksAt,stocksVersion}=state;
 if(!Array.isArray(pool)||!pool.length||!binding||!Number.isSafeInteger(binding.finishedAt)||
    binding.published!=null&&binding.published!==pool.length||binding.finishedAt<stocksAt||binding.receivedAt!==stocksAt||
    !Number.isSafeInteger(stocksAt)||aShareCalendarDate(stocksAt)!==day||now-stocksAt>BASE_QUOTE_MAX_AGE_MS||
    binding.snapshotVersion!==stocksVersion||!/^[a-f0-9]{64}$/.test(stocksVersion||'')||!Array.isArray(stocks))return null;
 const receipt=binding.scanEvidence;
 const sources=receipt==null?[binding]:[binding,receipt];
 const end=visibleUntil(sources,day,binding.finishedAt,now);
 if(end==null||!sameResearchBatch(...sources))return null;
 // Old adapters expose only a timestamped list. When a complete scan
 // receipt is supplied compare the actual funnel, not just its final count.
 if(receipt!=null&&!require('./market-display-snapshot').candidatePublication(
    binding,day.replaceAll('-',''),now,pool.length))return null;
 const close=continuousDeadline(now);
 if(!close||continuousDeadline(stocksAt)!==close||continuousDeadline(binding.finishedAt)!==close)return null;
 return Math.min(end,close,stocksAt+BASE_QUOTE_MAX_AGE_MS);
}
function boardUntil(proof,q,day,observedAt,now){
 if(proof==null)return Infinity;
 const heightRows=Array.isArray(proof.evidence)?proof.evidence.filter(r=>r?.basis==='same-original-quote-limitUpCount'):[];
 // A previous close is not a same-tick height. A missing supplemental
 // risk assessment leaves the existing, independent boards field intact.
 const check=proof.status==='unknown'?{...proof,status:undefined}:proof;
 const until=archiveUntil([check,...heightRows],day,observedAt);
 if(until==null||until<now||proof.maximumKnownConsecutive>=4||proof.status==='blocked'||
    proof.code!=null&&proof.code!==q.code||proof.reviewedAt!=null&&
    (!Number.isSafeInteger(proof.reviewedAt)||proof.reviewedAt<q.receivedAt||proof.reviewedAt>observedAt)||
    heightRows.some(h=>h.tradeDate!==day||h.knownAt!==q.receivedAt||h.sourceObservedAt!==q.quoteAt||
      h.source!==q.quoteSource||h.consecutiveLimitUps!==q.limitUpCount||
      researchReceiptLayers(h).some(layer=>layer&&['code','symbol'].some(k=>layer[k]!=null&&layer[k]!==q.code))))return null;
 return until;
}
function rowObservation(q,row,binding,day,now){
 const quote=baseQuoteEligibility(q,now,binding.receivedAt);
 if(!quote.screeningEligible)return {reason:'quote'};
 if(candidateRiskVeto(q)||candidateRiskVeto(row)||row.boardRiskEvidence?.blocked===true||
    [q,row].some(r=>/^(?:S\*?ST|\*+\s*ST|ST)|退市/i.test(String(r.name||'').trim()))||
    q.boardRiskEvidence?.blocked===true||[q,row].some(source=>researchReceiptLayers(source).some(r=>r&&
      (candidateRiskVeto(r.symbol!=null&&r.code==null?{...r,code:q.code}:r)||negative(r)))))return {reason:'security'};
 const quoteProof=boardUntil(q.boardRiskEvidence,q,day,binding.receivedAt,now);
 const rowProof=boardUntil(row.boardRiskEvidence,q,day,binding.finishedAt,now);
 if(quoteProof==null||rowProof==null)return {reason:'board'};
 const limits=quoteConstraints(row);
 // The original stock supplies clocks for a sparse candidate. A candidate's
 // own source can still veto it. Only the ordinary instant timeout can coexist
 // with a previously qualified, longer-lived research observation.
 const timedOut=row.quoteFreshness==='stale'&&now-q.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS&&
   (row.quoteMissingReason==='stale'||row.baseAnalysisAllowed===true);
 if(quoteConstraintsBlock(limits,now)||limits.quoteAvailableAt>binding.finishedAt||nestedScreeningVeto(row)||
    !validResearchContext(row,day,binding.finishedAt,{primary:false})||
    !validResearchContext(q,day,binding.receivedAt,{primary:false})||
    !sameResearchBatch(q,row,binding,binding.scanEvidence)||!retainableQuote(row)||
    row.baseAnalysisAllowed!=null&&row.baseAnalysisAllowed!==true||negativeQuoteDeclaration(row,{expiredInstant:timedOut})||row.scanVersion!=null&&row.scanVersion!==binding.snapshotVersion||
    row.scanFinishedAt!=null&&row.scanFinishedAt!==binding.finishedAt||
    ['quoteAt','receivedAt','quoteSource','price','pct'].some(k=>Object.hasOwn(row,k)&&row[k]!==q[k])||
    [row,q].some(r=>researchReceiptLayers(r).some(layer=>{
      if(layer==null)return false;
      if(['vendorQuoteAt','quoteTimestamp'].some(k=>layer[k]!=null&&layer[k]!==q.quoteAt))return true;
      if(layer.sourceObservedAt==null)return false;
      const observedAt=researchInstant(layer.sourceObservedAt);
      return observedAt==null||aShareCalendarDate(observedAt)!==day||observedAt>(r===q?binding.receivedAt:binding.finishedAt);
    })))return {reason:'candidate'};
 return {validUntil:Math.min(quoteProof,rowProof,q.quoteAt+BASE_QUOTE_MAX_AGE_MS,quote.validUntil??Infinity,limits.validUntil??Infinity)};
}
function watchShortline(state){
 const {stocks,stocksAt,stocksVersion,candidatePool,candidateScanReceipt}=state;
 const fallback=candidatePool?.length?null:state.preselect;
 const current=watchQuoteBatch([stocks,candidatePool,candidateScanReceipt,fallback]);
 return ()=>state.stocks===stocks&&state.stocksAt===stocksAt&&state.stocksVersion===stocksVersion&&
  state.candidatePool===candidatePool&&state.candidateScanReceipt===candidateScanReceipt&&
  (candidatePool?.length||state.preselect===fallback)&&current();
}
module.exports={visibleUntil,archiveUntil,shortlineBinding,rowObservation,watchShortline};
