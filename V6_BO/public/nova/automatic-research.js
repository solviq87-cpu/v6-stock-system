import {selectResearchPicks,closeSessionDay,rowsFrom} from './market.js';

const requests=new WeakMap();
export function researchCode(ctx){
 if(/^\d{6}$/.test(ctx.stock||''))return ctx.stock;
 const state=ctx.state||{};
 return selectResearchPicks(state).items[0]?.code||rowsFrom(state.dashboard?.rows||state.pool)[0]?.code||'';
}
export function readAutomatic(ctx,symbol=researchCode(ctx)){
 const scope=ctx.signal||ctx;
 const cache=requests.get(scope)||new Map();requests.set(scope,cache);
 const state=ctx.state||{},key=[closeSessionDay(state)||'live',symbol,state.marketRecovery?.closeWatch?.knownAt||'',state.dabanke?.revision||''].join('/'),prior=cache.get(key);
 if(prior&&prior.until>Date.now())return prior.job;
 const job=ctx.api('/api/research/automatic-evidence'+(symbol?'?symbol='+encodeURIComponent(symbol):''),{signal:ctx.signal,timeoutMs:55000})
  .then(data=>{
   const x=data?.result;
   if(!x?.stock?.bars?.length||symbol&&x.symbol!==symbol)throw Error('该标的本次没有返回可核实的日线');
   return x;
  }).catch(e=>{if(cache.get(key)?.job===job)cache.delete(key);throw e;});
 cache.set(key,{job,until:Date.now()+60000});if(cache.size>32)cache.delete(cache.keys().next().value);return job;
}
export function automaticSummary(x){
 return {symbol:x.symbol,name:x.name,tradeDate:x.tradeDate,provider:x.provider,status:x.name+' '+x.symbol+' · '+x.tradeDate,
  note:'已读取 '+x.stock.bars.length+' 根日线 · '+x.source,observations:x.observations,...(x.patternReadout?{patternReadout:x.patternReadout}:{}),...(x.publicReview?{publicReview:x.publicReview}:{})};
}
// The shell already manages market hours, visibility, reconnect and route cancellation.
export function onResearchRead(ctx,run,invalidate=()=>{}){
 let last='',at=0,reading=false,pending=null;
 const scope=ctx.signal||ctx;
 const read=async(_state,meta={})=>{
  if(ctx.signal?.aborted||globalThis.document?.hidden||globalThis.navigator?.onLine===false)return;
  const changed=meta.invalidate&&(!meta.domains||meta.domains.some(d=>['model','research','evidence','archive'].includes(d)));
  if(changed){
   const cache=requests.get(scope)||new Map();requests.set(scope,cache);
   if(cache.event!==meta){cache.clear();cache.event=meta;}
   invalidate(meta);
  }
  if(reading){if(changed||meta.manual)pending=meta;return;}
  const state=ctx.state||{},day=closeSessionDay(state),key=[day||'live',researchCode(ctx),state.marketRecovery?.closeWatch?.knownAt||'',state.dabanke?.revision||''].join('/');
  if(key===last&&!meta.manual&&!changed&&Date.now()-at<(day||state.marketClock?.trading===false?300000:60000))return;
  last=key;at=Date.now();reading=true;
  try{if(await run(meta)===false){last='';at=0;}}finally{reading=false;const next=pending;pending=null;if(next&&!ctx.signal?.aborted)await read(null,next);}
 };
 queueMicrotask(()=>{void read(null,{initial:true}).catch(()=>{});});ctx.onState?.(read);
 if(ctx.signal)globalThis.addEventListener?.('online',()=>{void read(null,{manual:true}).catch(()=>{});},{signal:ctx.signal});
}
