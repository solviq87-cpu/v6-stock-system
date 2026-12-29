'use strict';
// Accept provider decimal strings without coercing booleans, arrays or hex.
// Preserve the raw input in the fill record; historical validation stays unchanged.
function executionPreClose(raw){
 if(typeof raw==='string'){
  if(raw.length>120||!/^\d+(?:\.\d+)?$/.test(raw.trim()))return null;
  raw=Number(raw);
 }
 return Number.isFinite(raw)&&raw>0?raw:null;
}
// Preserve v1 engine rows verbatim. Provider units must survive the wire cache
// and the ledger. A conflicting declaration cannot supply execution capacity.
function executionVolume(stock){
 const rawValue=stock.volume;
 if(!Number.isFinite(rawValue)||rawValue<=0||stock.volumeUnitConflict===true)return null;
 const legacy=!Object.hasOwn(stock,'volumeUnit');
 if(legacy&&(stock.volumeShares!=null||stock.sharesPerLot!=null))return null;
 const rawUnit=legacy?'engine-100-share-lot':stock.volumeUnit;
 const lots=legacy||rawUnit==='lots'||rawUnit==='手';
 if(!lots&&!['shares','share','股'].includes(rawUnit))return null;
 const value=legacy?rawValue*100:require('./quote-evidence').quoteMeasureFields(stock).volumeShares;
 if(!Number.isSafeInteger(value)||value<=0)return null;
 return {value,rawValue,rawUnit,unit:'shares',calculation:lots?'rawValue * 100':'rawValue'};
}
// Bounded comparison witnesses only. Never complete an order input with
// another packet's values, even when both prices and clocks agree.
function executionFacts(row,prior){
 const volumeShares=row?.volume===0?0:executionVolume(row||{})?.value;
 return {preClose:executionPreClose(row?.preClose)??prior?.preClose,
   volumeShares:volumeShares??prior?.volumeShares};
}
function contradicts(facts,next){
 if(!facts||!next)return false;
 return ['preClose','volumeShares'].some(k=>facts[k]!=null&&next[k]!=null&&facts[k]!==next[k]);
}
// Decide on provider time before asking whether the chosen row can fill.
// Equal-clock contradictions survive retries until a strictly newer quote.
function decision(prior,row){
 if(!prior||row.quoteAt>prior.quoteAt)return 'replace';
 if(row.quoteAt<prior.quoteAt||prior.conflict)return 'hold';
 if(prior.price!==row.price||prior.facts&&contradicts(prior.facts,executionFacts(row)))return 'conflict';
 return 'same';
}
function cacheAction(previous,row){
 return decision(previous&&{quoteAt:previous.quoteAt,price:previous.p,conflict:previous.priceConflict,facts:previous.executionFacts},row);
}
module.exports={executionPreClose,executionVolume,executionFacts,contradicts,decision,cacheAction};
