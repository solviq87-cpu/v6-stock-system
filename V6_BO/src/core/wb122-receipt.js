'use strict';
const {validPublication}=require('./corporate-actions');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const clocks=['sourceTimestamp','quoteAt','firstObservedAt','publishedAt','revisedAt','firstKnownAt','receivedAt','retrievedAt','availableAt','recordedAt'];
// WB122 dates each cross-section by its last observedAt. An explicit later
// receipt would invalidate that vintage, even if replayed much later.
function consistentReceipt(bar,close,known,observed) {
  if (marketEvidenceAdverse(bar,{historical:true}) ||
      ['halt','suspended','corporateAction'].some(k=>Object.hasOwn(bar,k)&&bar[k]!==false) ||
      Object.hasOwn(bar,'tradable')&&bar.tradable!==true) return false;
  let last=known,recorded;
  for(const key of clocks){
    if(!Object.hasOwn(bar,key))continue;
    const value=bar[key];
    const at=Number.isSafeInteger(value)?value:validPublication(value)?Date.parse(value):NaN;
    if(!(at>=close && at<=observed))return false;
    if(['sourceTimestamp','quoteAt','publishedAt','revisedAt','firstKnownAt'].includes(key)&&at>known)return false;
    if(key==='recordedAt')recorded=at;
    else last=Math.max(last,at);
  }
  return recorded===undefined||last<=recorded;
}
module.exports={consistentReceipt};
