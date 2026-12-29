'use strict';
const {BASE_QUOTE_MAX_AGE_MS,QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
// A withdrawal can precede a good-looking retry in a separate callback.
// Keep no price or payload and never create a tradable cache entry for it.
// Bind an explicit, causal provider withdrawal to its stream, including
// earlier ticks from that stream. Ambiguous receipts deny only the exact
// tick. A strictly newer quote is always evaluated independently.
const denials=new WeakMap();
// A notification-only withdrawal cannot make an executable quote disappear.
// Keep this bounded, per-cache evidence separate from trading restrictions.
const noticeLimits=new WeakMap();
// A newer focus wire replaces its predecessor before the ten-minute card
// expires. Keep only the old tick's display bound, never its price or grants.
const displayLimits=new WeakMap();
class QuotePriceCache extends Map{
 clear(){denials.delete(this);noticeLimits.delete(this);displayLimits.delete(this);super.clear();}
 clonePriceCache(){
  const copy=new QuotePriceCache(this);
  if(denials.has(this))denials.set(copy,new Map(denials.get(this)));
  if(noticeLimits.has(this))noticeLimits.set(copy,new Map(noticeLimits.get(this)));
  if(displayLimits.has(this))displayLimits.set(copy,new Map(displayLimits.get(this)));
  return copy;
 }
}
function vetoKey(row,through=false){
 return JSON.stringify([row.code,row.quoteSource,through?null:row.quoteAt,row.quoteMode??null,row.mode??null]);
}
function deniedAt(cache,row,now){
 const seen=denials.get(cache);
 if(!seen?.size||now-row.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS)return null;
 const through=seen.get(vetoKey(row,true))?.through;
 return through>=row.quoteAt?through:seen.has(vetoKey(row))?row.quoteAt:null;
}
function deniedTick(cache,row,now){
 return deniedAt(cache,row,now)!==null;
}
function retainDisplayLimit(cache,row,now,until){
 if(!(cache instanceof QuotePriceCache)||!Number.isSafeInteger(until))return;
 let seen=displayLimits.get(cache);
 if(!seen){seen=new Map();displayLimits.set(cache,seen);}
 const key=vetoKey(row),old=seen.get(key);
 seen.delete(key);
 while(seen.size){
  const [first,entry]=seen.entries().next().value;
  if(seen.size<32768&&now-entry.at<=BASE_QUOTE_MAX_AGE_MS)break;
  seen.delete(first);
 }
 seen.set(key,{at:now,until:Math.min(old?.until??Infinity,until)});
}
// Project the denial from the actual stored publication (including its
// provider mode). No new price, supplier metadata or receipt is persisted.
function publicationDenials(state,now,includePending=false){
 const byCode=new Map(),limits=displayLimits.get(state.lastPx);
 if(!Array.isArray(state.stocks)||!limits?.size&&!denials.has(state.lastPx))return byCode;
 for(const row of state.stocks){
  if(!row||!Number.isSafeInteger(row.quoteAt)||row.quoteAt>now||now-row.quoteAt>BASE_QUOTE_MAX_AGE_MS)continue;
  const through=deniedAt(state.lastPx,row,now),prior=byCode.get(row.code);
  if(through!==null&&(through>(prior?.through??0)||through===prior?.through&&prior.validUntil!=null))
   byCode.set(row.code,{quoteAt:row.quoteAt,source:row.quoteSource,through});
  const limit=limits?.get(vetoKey(row));
  if(!limit||limit.at>now||(!includePending&&limit.until>=now)||row.quoteAt<=(byCode.get(row.code)?.through??0))continue;
  byCode.set(row.code,{quoteAt:row.quoteAt,source:row.quoteSource,through:row.quoteAt,
   ...(limit.until>0?{validUntil:limit.until,expired:limit.until<now}:{})});
 }
 return byCode;
}
module.exports={denials,noticeLimits,displayLimits,QuotePriceCache,vetoKey,deniedAt,deniedTick,retainDisplayLimit,publicationDenials};
