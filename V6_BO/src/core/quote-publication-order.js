'use strict';

// Decide on provider time before asking whether the chosen row can fill.
// Equal-clock contradictions survive retries until a strictly newer quote.
function decision(prior,row){
 if(!prior||row.quoteAt>prior.quoteAt)return 'replace';
 if(row.quoteAt<prior.quoteAt||prior.conflict)return 'hold';
 if(prior.price!==row.price)return 'conflict';
 return 'same';
}
function complete(q){
 return Number.isFinite(Number(q.preClose))&&Number(q.preClose)>0&&
   require('./paper-input-provenance').executionVolume(q)!==null;
}
function select(state,now,eligible,onlyCode){
 const rows=new Map();
 function consider(row,origin){
  if(row?.canTrade!==true||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||!eligible(row,now).canTrade)return;
  const prior=rows.get(row.code);
  const action=decision(prior,row);
  if(action==='hold'||action==='same'&&(complete(prior.row)||!complete(row)))return;
  if(action==='conflict')rows.set(row.code,{quoteAt:row.quoteAt,conflict:true});
  else rows.set(row.code,{quoteAt:row.quoteAt,price:row.price,row,origin});
 }
 const cache=onlyCode?[[onlyCode,state.lastPx?.get(onlyCode)]]:state.lastPx||[];
 for(const [code,tick] of cache){
  if(tick?.priceConflict===true||tick?.incompleteWire===true)
   rows.set(code,{quoteAt:tick.quoteAt,conflict:true});
  else if(tick?.wireQuote?.code===code)consider(tick.wireQuote,'S.lastPx.wireQuote');
 }
 for(const row of state.stocks||[])if(!onlyCode||row?.code===onlyCode)consider(row,'S.stocks');
 return rows;
}
function cacheAction(previous,row){
 return decision(previous&&{quoteAt:previous.quoteAt,price:previous.p,conflict:previous.priceConflict},row);
}
function quarantine(cache,previous,row,t){
 cache.set(row.code,{t,quoteAt:row.quoteAt,priceConflict:true,canNotify:false,wireQuote:null,
   sources:[previous.quoteSource,row.quoteSource].map(v=>String(v).slice(0,80))});
}
// A focus request can finish after a later all-market publication. Exclude
// older values before they reach the watch list, movement or funds engines.
function guardFocus(cache,rows,now,rejected,ticks){
 if(!cache)return rows;
 for(const tick of ticks){
  const prior=cache.get(tick.code);
  if(prior&&prior.quoteAt===tick.quoteAt&&prior.quoteSource===tick.quoteSource)
   quarantine(cache,prior,tick,now);
 }
 const {quoteUseEligibility}=require('./quote-observation-view');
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
module.exports={cacheAction,quarantine,guardFocus,complete,select};
