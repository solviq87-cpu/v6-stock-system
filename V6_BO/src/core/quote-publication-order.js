'use strict';
const {executionVolume,executionPreClose,executionLimits}=require('./paper-input-provenance');
const {boardOf,priceToTickCents}=require('./a-share-price-limit');
const {executionQuoteLayers,requireConsistentExecutionQuote}=require('./paper-fill-evidence');
const {conflictingReceiptPrice,quoteReceiptLayers,quoteConstraints,quoteConstraintsBlock,QUOTE_NOTIFY_MAX_AGE_MS,BASE_QUOTE_MAX_AGE_MS,declaredDelayedQuote,negativeQuoteDeclaration,nonMarketQuote,conflictingQuoteIdentity,snapshotSourceConflict}=require('./quote-observation-view');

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
function complete(q){
 return executionPreClose(q.preClose)!==null&&
   executionVolume(q)!==null;
}
// A compatible sparse retry cannot improve a complete same-clock wire.
// A newer packet always takes precedence, even if it cannot support a fill.
function redundantRetry(prior,row){
 if(row.preClose!=null&&row.volume!=null)return false;
 if(row.volume==null&&row.volumeShares!=null)return false;
 if(!prior||!complete(prior)||row.volumeUnitConflict||row.canNotify===false||
    (row.name!=null&&row.name!==prior.name))return false;
 if(row.preClose!=null&&executionPreClose(row.preClose)===null)return false;
 if(row.volume!=null&&executionVolume(row)===null)return false;
 return true;
}
// Consult the original before deriving a clean execution quote. An adverse
// observation is still a time witness; never fall back to an older fill.
function paperEvidenceBlocked(row,limitPctFor){
 if(row.provider!=null&&row.provider!==row.quoteSource||row.timestamp!=null&&row.timestamp!==row.quoteAt)return true;
 const layers=executionQuoteLayers(row);
 const unadjusted=layers.some(p=>['priceBasis','adjust','adjustment','priceAdjustment'].some(k=>p[k]==='unadjusted'));
 if(unadjusted&&boardOf(row.code)&&priceToTickCents(row.price)===null)return true;
 if(layers.some(p=>p.upperLimit!=null||p.lowerLimit!=null||p.limitUpPrice!=null||p.limitDownPrice!=null)){
  const previous=executionPreClose(row.preClose);
  if(previous===null||typeof limitPctFor!=='function')return true;
  const {upperLimit,lowerLimit}=executionLimits(previous,limitPctFor(row.code,row.name));
  if(row.upperLimit!=null&&row.upperLimit!==upperLimit||row.lowerLimit!=null&&row.lowerLimit!==lowerLimit)return true;
  row={...row,upperLimit,lowerLimit};
 }
 try{requireConsistentExecutionQuote(row);return false;}
 catch(error){if(error.reasonCodes?.includes('EXECUTION_QUOTE_CONFLICT'))return true;throw error;}
}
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
function streamWithdrawal(row,now){
 if(declaredDelayedQuote(row))return false;
 const limits=quoteConstraints(row);
 if(limits.quoteAvailableAt>now)return false;
 const layers=quoteReceiptLayers(row);
 // The outer tick already passed the original time and identity checks in
 // withdrawRejected. A broken receipt must not expose an older fill merely
 // because the older packet arrived after this one.
 if(!layers)return true;
 const day=require('./a-share-calendar').aShareCalendarDate(row.quoteAt);
 const unrelated=p=>nonMarketQuote(p)||declaredDelayedQuote(p)||
    [p.code,p.symbol].some(v=>v!=null&&v!==row.code)||
    [p.day,p.tradeDate].some(v=>v!=null&&v!==day)||
    p.sourceTradeDate!=null&&p.sourceTradeDate!==day&&p.sourceTradeDate!==day.replaceAll('-','')||
    p.quoteSource!=null&&p.quoteSource!==row.quoteSource||
    conflictingQuoteIdentity({...p,quoteSource:row.quoteSource,quoteAt:row.quoteAt,code:row.code})||
    p.quoteAt!=null&&p.quoteAt!==row.quoteAt||
    p.receivedAt!=null&&(!Number.isSafeInteger(p.receivedAt)||p.receivedAt<row.quoteAt||p.receivedAt>now);
 for(const {part:p,parents} of layers){
  if(unrelated(p)||parents.some(unrelated))continue;
  if(p.tradable===false||p.canTrade===false||conflictingReceiptPrice(p,row)||
     ['suspended','halt','retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>p[k]===true)||
     ['status','state','quoteStatus','feedStatus','evidenceStatus','quoteMissingReason'].some(k=>
        typeof p[k]==='string'&&/^(suspended|halted|halt|retracted|withdrawn|revoked|invalidated|superseded|expired)$/i.test(p[k].trim())))return true;
 }
 return false;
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
function noticeKey(row){
 const mode=row.quoteMode??row.mode;
 return JSON.stringify([row.code,row.quoteSource,row.quoteAt,mode,row.mode!=null&&row.mode!==mode?row.mode:null]);
}
// A later receipt may shorten, but never extend, this provider tick's deadline.
// Canonicalise the two mode spellings like quoteSnapshotFields. Never index
// other symbols, historical copies or noncausal receipts under a live tick.
function retainNoticeLimit(cache,row,limits,now){
 if(limits.canNotify!==false&&limits.validUntil==null)return cache;
 if(!cache||typeof row.quoteSource!=='string'||!row.quoteSource.trim()||row.quoteSource.length>240||
    [row.mode,row.quoteMode].some(x=>x!=null&&(typeof x!=='string'||x.length>240))||
    !Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||now-row.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS||
    !Number.isSafeInteger(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>now||
    row.tradeDate!=null&&row.tradeDate!==require('./a-share-calendar').aShareCalendarDate(row.quoteAt)||
    row.readOnlyBackup||row.imported||nonMarketQuote(row)||declaredDelayedQuote(row)||conflictingQuoteIdentity(row))return cache;
 if(!(cache instanceof QuotePriceCache))cache=new QuotePriceCache(cache);
 retainDisplayLimit(cache,row,now,limits.validUntil);
 let seen=noticeLimits.get(cache);
 if(!seen){seen=new Map();noticeLimits.set(cache,seen);}
 const key=noticeKey(row),old=seen.get(key)?.until??Infinity;
 const until=limits.canNotify===false?0:Math.min(old,limits.validUntil);
 seen.delete(key);
 while(seen.size){
  const [oldest,entry]=seen.entries().next().value;
  if(seen.size<32768&&now-entry.at<=QUOTE_NOTIFY_MAX_AGE_MS)break;
  seen.delete(oldest);
 }
 seen.set(key,{at:now,until});
 return cache;
}
function notificationDenied(cache,row,now){
 if(!cache||!row||!Number.isSafeInteger(row.quoteAt)||now-row.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS)return false;
 if(noticeLimits.get(cache)?.get(noticeKey(row))?.until<now||deniedTick(cache,row,now))return true;
 // Review snapshots may retain just quoteMode, or both aliases. Inspect
 // the equivalent original keys without relaxing the shared cache gate.
 const mode=row.quoteMode??row.mode;
 if(!denials.has(cache)||!mode||row.mode!=null&&row.mode!==mode)return false;
 const base={code:row.code,quoteSource:row.quoteSource,quoteAt:row.quoteAt};
 return deniedTick(cache,{...base,quoteMode:mode},now)||deniedTick(cache,{...base,mode},now)||
   deniedTick(cache,{...base,quoteMode:mode,mode},now);
}
function rememberVeto(cache,row,now){
 if(!cache||typeof row.quoteSource!=='string'||!row.quoteSource.trim()||row.quoteSource.length>240||
    [row.mode,row.quoteMode].some(x=>x!=null&&(typeof x!=='string'||x.length>240)))return;
 retainDisplayLimit(cache,row,now,0);
 let seen=denials.get(cache);
 if(!seen){seen=new Map();denials.set(cache,seen);}
 // Entries are inserted in callback order, which may differ from provider time.
 while(seen.size){
  const [key,{at}]=seen.entries().next().value;
  if(seen.size<32768&&now-at<=QUOTE_NOTIFY_MAX_AGE_MS)break;
  seen.delete(key);
 }
 const through=streamWithdrawal(row,now),key=vetoKey(row,through);
 const last=seen.get(key)?.through??0;
 seen.delete(key);
 seen.set(key,{at:now,through:through?Math.max(last,row.quoteAt):0});
}
// A same-source withdrawal may arrive with canTrade already disabled. Apply
// these vetoes after normal selection, so packet order cannot revive a tick.
// Read-only, synthetic, unrelated or noncausal rows cannot evict good data.
function withdrawRejected(rejected,now,findPrior,withdraw,limitPctFor,cache){
 for(const row of rejected){
  if(!Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||now-row.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS||
     !Number.isSafeInteger(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>now)continue;
  if(row.tradeDate!=null&&row.tradeDate!==require('./a-share-calendar').aShareCalendarDate(row.quoteAt)||
     row.readOnlyBackup||row.imported||nonMarketQuote(row)||conflictingQuoteIdentity(row))continue;
  const veto=quoteConstraintsBlock(quoteConstraints(row),now);
  const disabled=row.canTrade!==undefined&&row.canTrade!==true;
  if(disabled||veto||negativeQuoteDeclaration(row)||row.suspended===true||row.tradable===false||
     row.halt===true||['withdrawn','revoked','retracted','invalidated','superseded','expired'].some(k=>row[k]===true))
    rememberVeto(cache,row,now);
  const prior=findPrior(row.code);
  if(!prior||prior.code!==row.code||prior.quoteSource!==row.quoteSource||prior.quoteAt>row.quoteAt)continue;
  // Only an explicit correction of this provider tick may veto its live copy.
  // A separate historical or simulated mode is never a comparable correction.
  const delayed=declaredDelayedQuote(row);
  if(delayed&&row.quoteAt!==prior.quoteAt)continue;
  if(['quoteMode','mode'].some(k=>row[k]!=null&&row[k]!==prior[k]&&
     !(delayed&&typeof row[k]==='string'&&/^delay(?:ed)?$/i.test(row[k].trim()))))continue;
  // An explicit contradiction in the same provider's original is a veto.
  // Sparse volume metadata alone cannot supersede a complete prior tick.
  const conflict=snapshotSourceConflict(row)&&(Number.isFinite(row.volume)&&row.volume>0||
    ['sourceConflict','quoteSourceConflict','quoteConflict','conflict'].some(k=>row[k]===true)||
    row.quoteMissingReason==='conflicting-quote-evidence');
  if(conflict||delayed||row.tradable===false||disabled&&row.quoteAt===prior.quoteAt||streamWithdrawal(row,now)||veto||['suspended','retracted','withdrawn','revoked','invalidated','superseded','expired'].some(k=>row[k]===true)||
     negativeQuoteDeclaration(row)||paperEvidenceBlocked(row,limitPctFor))withdraw(row);
 }
}
function select(state,now,eligible,onlyCode,limitPctFor){
 const rows=new Map(),rejected=[];
 function consider(row,origin,witness){
  if(typeof row?.code!=='string'||!/^\d{6}$/.test(row.code))return;
  if(row.canTrade!==true||!eligible(row,now).canTrade){rejected.push(row);return;}
  const prior=rows.get(row.code);
  const action=decision(prior,row);
  if(action==='hold')return;
  if(action==='conflict'||deniedTick(state.lastPx,row,now)||paperEvidenceBlocked(row,limitPctFor)){
   rows.set(row.code,{quoteAt:row.quoteAt,conflict:true,invalid:action!=='conflict'});
   return;
  }
  const facts=witness||executionFacts(row,action==='same'?prior.facts:null);
  const limits=quoteConstraints(row,action==='same'?prior.row:null);
  if(action==='same'&&(complete(prior.row)||!complete(row))){
   prior.facts=facts;
   if(Object.keys(limits).length)prior.row={...prior.row,...limits};
  }else rows.set(row.code,{quoteAt:row.quoteAt,price:row.price,row:Object.keys(limits).length?{...row,...limits}:row,origin,facts});
 }
 const cache=onlyCode?[[onlyCode,state.lastPx?.get(onlyCode)]]:state.lastPx||[];
 for(const [code,tick] of cache){
  if(tick?.priceConflict===true||tick?.incompleteWire===true)
   rows.set(code,{quoteAt:tick.quoteAt,conflict:true});
  else if(tick?.wireQuote?.code===code)consider(tick.wireQuote,'S.lastPx.wireQuote',tick.executionFacts);
 }
 for(const row of state.stocks||[])if(!onlyCode||row?.code===onlyCode)consider(row,'S.stocks');
 withdrawRejected(rejected,now,code=>rows.get(code)?.row,row=>rows.set(row.code,{quoteAt:row.quoteAt,conflict:true}),limitPctFor);
 return rows;
}
function cacheAction(previous,row){
 return decision(previous&&{quoteAt:previous.quoteAt,price:previous.p,conflict:previous.priceConflict,facts:previous.executionFacts},row);
}
function quarantine(cache,previous,row,t){
 if(previous.wireQuote&&previous.quoteSource===row.quoteSource&&previous.quoteAt===row.quoteAt)
  retainDisplayLimit(cache,previous.wireQuote,t,0);
 cache.set(row.code,{t,quoteAt:row.quoteAt,priceConflict:true,canNotify:false,wireQuote:null,
   sources:[...new Set([previous.quoteSource,row.quoteSource])].map(v=>String(v).slice(0,80))});
}
// A focus request can finish after a later all-market publication. Exclude
// older values before they reach the watch list, movement or funds engines.
function guardFocus(cache,rows,now,rejected,ticks){
 if(!cache)return rows;
 const {quoteUseEligibility,QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
 for(const tick of ticks){
  // A conflict is itself an observation. A failed batch may have no
  // accepted row, and the next request may use a different provider.
  if(!/^\d{6}$/.test(tick?.code)||!Number.isSafeInteger(tick.quoteAt)||
     tick.quoteAt<=0||tick.quoteAt>now||!tick.quoteSource)continue;
  const prior=cache.get(tick.code);
  if(prior?.quoteAt>tick.quoteAt)continue;
  const same=prior?.quoteAt===tick.quoteAt;
  if(same&&prior.priceConflict)continue;
  if(!same&&now-tick.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS)continue;
  quarantine(cache,same?prior:tick,tick,now);
  if(same&&prior.quoteSource&&prior.quoteSource!==tick.quoteSource)
   ticks.push({...tick,quoteSource:prior.quoteSource});
 }
 return rows.filter(row=>{
  if(row&&deniedTick(cache,row,now)){rejected.set(row.code,'invalid');return false;}
  const prior=cache.get(row?.code);
  if(!prior||!Number.isSafeInteger(row.quoteAt))return true;
  const action=cacheAction(prior,row);
  if(action==='hold'){
   if(!rejected.has(row.code))rejected.set(row.code,prior.priceConflict?'conflict':'invalid');
   return false;
  }
  // The focus feed is consumed before ingestPx. A retry must not regain
  // notification permission at the watch or signal stages in between.
  if(action==='same'&&prior.wireQuote&&(prior.wireQuote.canNotify===false||
     quoteConstraintsBlock(quoteConstraints(prior.wireQuote),now))){
   rejected.set(row.code,'invalid');
   return false;
  }
  if(action!=='conflict'||!quoteUseEligibility(row,now).canNotify)return true;
  quarantine(cache,prior,row,now);
  rejected.set(row.code,'conflict');
  for(const quoteSource of new Set([prior.quoteSource,row.quoteSource]))
   ticks.push({code:row.code,quoteAt:row.quoteAt,quoteSource});
  return false;
 });
}
module.exports={QuotePriceCache,publicationDenials,deniedTick,retainNoticeLimit,notificationDenied,withdrawRejected,paperEvidenceBlocked,redundantRetry,executionFacts,contradicts,cacheAction,quarantine,guardFocus,complete,select};
