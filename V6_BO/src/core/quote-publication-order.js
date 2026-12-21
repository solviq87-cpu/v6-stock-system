'use strict';
const {executionVolume,executionPreClose}=require('./paper-input-provenance');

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
function select(state,now,eligible,onlyCode){
 const rows=new Map();
 function consider(row,origin,witness){
  if(row?.canTrade!==true||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||!eligible(row,now).canTrade)return;
  const prior=rows.get(row.code);
  const action=decision(prior,row);
  if(action==='hold')return;
  if(action==='conflict'){
   rows.set(row.code,{quoteAt:row.quoteAt,conflict:true});
   return;
  }
  const facts=witness||executionFacts(row,action==='same'?prior.facts:null);
  if(action==='same'&&(complete(prior.row)||!complete(row)))prior.facts=facts;
  else rows.set(row.code,{quoteAt:row.quoteAt,price:row.price,row,origin,facts});
 }
 const cache=onlyCode?[[onlyCode,state.lastPx?.get(onlyCode)]]:state.lastPx||[];
 for(const [code,tick] of cache){
  if(tick?.priceConflict===true||tick?.incompleteWire===true)
   rows.set(code,{quoteAt:tick.quoteAt,conflict:true});
  else if(tick?.wireQuote?.code===code)consider(tick.wireQuote,'S.lastPx.wireQuote',tick.executionFacts);
 }
 for(const row of state.stocks||[])if(!onlyCode||row?.code===onlyCode)consider(row,'S.stocks');
 return rows;
}
function cacheAction(previous,row){
 return decision(previous&&{quoteAt:previous.quoteAt,price:previous.p,conflict:previous.priceConflict,facts:previous.executionFacts},row);
}
function quarantine(cache,previous,row,t){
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
  const prior=cache.get(row?.code);
  if(!prior||!Number.isSafeInteger(row.quoteAt))return true;
  const action=cacheAction(prior,row);
  if(action==='hold'){
   if(!rejected.has(row.code))rejected.set(row.code,prior.priceConflict?'conflict':'invalid');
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
module.exports={redundantRetry,executionFacts,contradicts,cacheAction,quarantine,guardFocus,complete,select};
