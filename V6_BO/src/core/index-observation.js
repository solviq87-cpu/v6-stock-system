'use strict';
const {quoteObservationView,quoteConstraints,retainableQuote}=require('./quote-observation-view');
const differs=(a,b)=>a.price!==b.price||(a.pct!=null&&b.pct!=null&&a.pct!==b.pct);
// Across independent providers allow one display rounding unit. Intra-source
// corrections at the same original timestamp are ambiguous, not a new tick.
const crossDiffers=(a,b)=>Math.abs(a.price-b.price)>0.01000001||
  a.pct!=null&&b.pct!=null&&Math.abs(a.pct-b.pct)>0.01000001;

// A repeat receipt cannot renew the same supplier observation. Never borrow
// a deadline from another index, provider or tick, even at the same price.
function boundedIndexObservation(row,peer){
  if(!peer||row.code!==peer.code||row.quoteAt!==peer.quoteAt||
      typeof row.quoteSource!=='string'||typeof peer.quoteSource!=='string'||
      row.quoteSource.trim()!==peer.quoteSource.trim())return row;
  const limits=quoteConstraints(row,peer);
  if(!retainableQuote(row)||!retainableQuote(peer))limits.evidenceStatus='invalidated';
  return {...row,...limits,canTrade:false,canNotify:false,verifiedLive:false};
}

module.exports={boundedIndexObservation,sameSourceIndexDiffers:differs,crossSourceIndexDiffers:crossDiffers};
