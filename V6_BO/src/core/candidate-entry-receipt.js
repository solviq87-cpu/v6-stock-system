'use strict';
// A candidate is a dated basis for analysis. A paper fill separately needs
// the paper ledger's own instant quote. Neither receipt can renew the other.
const {baseQuoteEligibility,quoteConstraints,nestedScreeningVeto,publicationQuote}=require('./quote-observation-view');
const {aShareCalendarDate}=require('./a-share-calendar');
const vetoes=['riskBlocked','riskWarning','isST','blocked','suspended','halt','excluded','bad','blacklisted',
 'heldRecord','buyHeld','fixture','mock','synthetic','simulated','quoteScreeningVeto'];
// Deliberately reduce account and permission metadata to a veto. Do not
// expose a position, its cost, a blacklist or a decision record to readers.
function candidateRiskVeto(row){
 return !row||row.symbol!=null&&row.symbol!==row.code||vetoes.some(key=>row[key]===true)||
   !!row.heldRecord||row.canOpen===false||row.currentSourceConfirmed===false||
   row.tradable===false||row.selectionEvidenceStatus==='incomplete'||row.cap==='空仓'||
   ['suspended','halted'].includes(row.tradeStatus)||row.decisionReview?.action==='sell';
}
function allowed(row){
 return !candidateRiskVeto(row)&&typeof row.code==='string'&&/^\d{6}$/.test(row.code)&&
  !/^(?:S\*?ST|\*+\s*ST|ST)|退市/i.test(String(row.name||'').trim());
}
function candidateCurrent(row,now,state,{display=false}={}){
 if(!allowed(row))return false;
 const scan=state?.candidateScanReceipt;
 if(scan&&(!Number.isSafeInteger(scan.receivedAt)||!Number.isSafeInteger(scan.finishedAt)||
  scan.finishedAt<scan.receivedAt||scan.finishedAt>now||scan.day!==aShareCalendarDate(now)||
  !/^[a-f0-9]{64}$/.test(scan.snapshotVersion)||scan.snapshotVersion!==state.stocksVersion||
  state.stocksAt!==scan.receivedAt||row.scanVersion!=null&&row.scanVersion!==scan.snapshotVersion||
  row.scanFinishedAt!=null&&row.scanFinishedAt!==scan.finishedAt))return false;
 const published=scan?.receivedAt??now;
 if(baseQuoteEligibility(row,now,published).screeningEligible)return true;
 return display&&row.receivedAt<=published&&!(quoteConstraints(row).quoteAvailableAt>published)&&
  publicationQuote(row,aShareCalendarDate(now),now);
}
// Preserve the stricter nested cutoff even where a later root value exists.
// Normalize an instant timeout only when the original screening receipt passed.
function screeningFields(row,now){
 const limits=quoteConstraints(row);
 const fields={...limits};
 if(candidateRiskVeto(row)||nestedScreeningVeto(row)||row?.baseAnalysisAllowed===false)fields.quoteScreeningVeto=true;
 if(row?.baseAnalysisAllowed===true&&row.quoteFreshness==='stale'&&
    baseQuoteEligibility(row,now).screeningEligible){
  fields.baseAnalysisAllowed=true;
  fields.quoteFreshness='stale';
  fields.quoteMissingReason=row.quoteMissingReason;
  fields.canNotify=false;
  fields.canTrade=false;
 }
 return fields;
}
module.exports={candidateCurrent,screeningFields,candidateRiskVeto};
