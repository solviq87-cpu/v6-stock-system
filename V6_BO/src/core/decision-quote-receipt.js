'use strict';
// The strategy print may predate the current 15 s window. Refreshing the
// observation must not remove restrictions attached to that strategy.
const {quoteConstraints,quoteConstraintsBlock,quoteUseEligibility,quoteSnapshotFields}=require('./quote-observation-view');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const clock=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;

function decisionSourceVeto(row,at,{anchor=false}={}){
 try{
  const receipt=quoteSnapshotFields(row);
  if(!row||typeof row!=='object'||Array.isArray(row)||!clock(at)||
    row.quoteAt!=null&&(!clock(row.quoteAt)||row.quoteAt>at)||
    row.receivedAt!=null&&(!clock(row.receivedAt)||row.receivedAt>at||row.receivedAt<row.quoteAt)||
    receipt.sourceConflict||receipt.canTrade===false||receipt.canNotify===false||
    quoteConstraintsBlock(receipt,at)||marketEvidenceAdverse(row)||
    row?.tradable===false||row?.suspended===true||row?.halt===true)return true;
  return !anchor&&!quoteUseEligibility(row,at).canNotify;
 }catch{return true;}
}

// Repeated transmissions of the same print may have different reception
// times. Their availability windows intersect. Never copy supplier objects.
function decisionWindow(rows){
 let limits;
 for(const row of rows)limits=quoteConstraints(row,limits);
 return {...(limits?.quoteAvailableAt!=null?{quoteAvailableAt:limits.quoteAvailableAt}:{}),
   ...(limits?.validUntil!=null?{validUntil:limits.validUntil}:{})};
}
// Legacy boards carry the original price and time only in quoteBasis.
// Check all other copies when supplied, including the complete ledger.
function frozenQuoteWindow(card,entry,at){
 const basis=card.quoteBasis;
 const aliases={quoteSource:'source',price:'price',quoteAt:'quoteAt',receivedAt:'receivedAt',quoteMode:'mode'};
 if(!basis||Object.entries(aliases).some(([field,key])=>Object.hasOwn(card,field)&&card[field]!==basis[key]))return null;
 const parts=[card,basis];
 if(entry){
  const ledger=entry.quoteBasis;
  if(!ledger||['code','price','quoteAt','receivedAt','source','mode','quoteAvailableAt','validUntil']
    .some(k=>ledger[k]!==basis[k]))return null;
  if(entry.day!==card.day||entry.priceBasis!==(card.priceBasis??null)||entry.strategyAt!==card.strategyAt||
     entry.score!==card.score||entry.qualified!==true||entry.exclusionKind!=null||
     ['buyLow','buyHigh','stop','target','positionPct'].some(k=>entry.plan?.[k]!==card.plan?.[k]))return null;
  // A missing basis is represented as null only in the normalized ledger.
  const record={...entry};
  if(record.priceBasis===null)delete record.priceBasis;
  parts.push(record,ledger);
 }
 if(parts.some(row=>row.quoteSource!=null&&row.quoteSource!==basis.source||
   row.quoteAt!=null&&row.quoteAt!==basis.quoteAt||row.receivedAt!=null&&row.receivedAt!==basis.receivedAt||
   row.price!=null&&row.price!==basis.price||row.symbol!=null&&row.symbol!==card.code||
   row.source!=null&&row!==card&&row.source!==basis.source))return null;
 const rows=parts.map(row=>({...row,code:card.code,quoteAt:basis.quoteAt,quoteSource:basis.source,price:basis.price}));
 if(rows.some(row=>decisionSourceVeto(row,at,{anchor:true})))return null;
 return decisionWindow(rows);
}
module.exports={decisionSourceVeto,decisionWindow,frozenQuoteWindow};
