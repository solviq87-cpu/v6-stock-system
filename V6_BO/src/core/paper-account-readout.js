'use strict';
const {orderExpired}=require('./paper-order-expiry');
/** Read-only, date-bound projection of the original validated lots/orders.
 * Does not mutate the ledger, choose a different cost method or authorize sales.
 */
const {availableLotQuantity}=require('./paper-account-ledger');
function projectPaperPositionReadout(book,{tradeDate,checkedAt}){
 const pendingSells=new Map();
 for(const item of Object.values(book.orders))if(!item.state.terminal&&item.state.side==='sell'&&!orderExpired(item.order,tradeDate,checkedAt)){
  const previous=pendingSells.get(item.state.symbol)??0,total=previous+item.state.remainingQuantity;
  pendingSells.set(item.state.symbol,pendingSells.get(item.state.symbol)===null||!Number.isSafeInteger(total)?null:total);
 }
 const positions=Object.entries(book.account.positions).sort(([a],[b])=>a.localeCompare(b)).map(([symbol,position])=>{
  let costCents=0,quantity=0,costKnown=true,sellableQuantity=0,lotReservedQuantity=0,unreservedSellable=0;
  for(const lot of position.lots){
   quantity+=lot.quantity;
   const cents=typeof lot.cost==='number'?Math.round(lot.cost*100):NaN;
   if(!Number.isSafeInteger(cents)||cents<0||cents/100!==lot.cost||!Number.isSafeInteger(costCents+cents))costKnown=false;
   else costCents+=cents;
   // Reuse the original ledger's ordinary T+1 and explicitly available
   // corporate-action lots. Cached position.sellable has no current-day claim.
   sellableQuantity+=availableLotQuantity({...lot,reserved:0},tradeDate);
   unreservedSellable+=availableLotQuantity(lot,tradeDate);
   lotReservedQuantity+=lot.reserved??0;
  }
  if(quantity!==position.quantity)costKnown=false;
  const pendingSellQuantity=pendingSells.has(symbol)?pendingSells.get(symbol):0;
  return {symbol,quantity:position.quantity,remainingCost:costKnown?costCents/100:null,costKnown,lotCount:position.lots.length,
   recordedSellableQuantity:position.sellable??null,sellableQuantity,lotReservedQuantity,pendingSellQuantity,
   availableQuantity:pendingSellQuantity===null?null:Math.max(0,unreservedSellable-pendingSellQuantity)};
 });
 return {version:1,accountRevision:book.revision,snapshotFingerprint:book.fingerprint,accountFingerprint:book.account.fingerprint,
  tradeDate,checkedAt,readOnly:true,canTrade:false,source:'original-authority-lots-and-orders',positions};
}
module.exports={projectPaperPositionReadout};
