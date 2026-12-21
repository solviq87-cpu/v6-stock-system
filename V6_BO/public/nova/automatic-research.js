import {selectResearchPicks,closeSessionDay,rowsFrom} from './market.js';

const requests=new WeakMap();
export function researchCode(ctx){
 if(/^\d{6}$/.test(ctx.stock||''))return ctx.stock;
 const state=ctx.state||{};
 return selectResearchPicks(state).items[0]?.code||rowsFrom(state.dashboard?.rows||state.pool)[0]?.code||'';
}
export function readAutomatic(ctx,symbol=researchCode(ctx),afterCapture=0){
 const scope=ctx.signal||ctx;
 const cache=requests.get(scope)||new Map();requests.set(scope,cache);
 const state=ctx.state||{},key=[closeSessionDay(state)||'live',symbol,state.closeScan?.snapshotId||'',state.marketRecovery?.closeWatch?.knownAt||'',state.dabanke?.revision||''].join('/'),prior=cache.get(key);
 if(prior&&prior.until>Date.now()){
  if(!afterCapture)return prior.job;
  return prior.job.then(result=>{
   if(result.asOf>=afterCapture)return result;
   // Discard only this scope. Other views may be reviewing an older report.
   if(cache.get(key)===prior)cache.delete(key);
   return readAutomatic(ctx,symbol);
  });
 }
 const job=ctx.api('/api/research/automatic-evidence'+(symbol?'?symbol='+encodeURIComponent(symbol):''),{signal:ctx.signal,timeoutMs:55000})
  .then(data=>{
   const x=data?.result;
   if(!Array.isArray(x?.stock?.bars)||!x.stock.bars.length||!/^\d{6}$/.test(x.symbol)||symbol&&x.symbol!==symbol||
      x.stock.symbol!==x.symbol||x.stock.code!=null&&x.stock.code!==x.symbol||
      !x.tradeDate||x.stock.bars.at(-1)?.date!==x.tradeDate)throw Error('该标的本次没有返回可核实的日线');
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

// The stock observation worker accepts a single request. Share its pending
// state across both panels, including late-mounted extensions. Never queue writes.
const observationScopes=new WeakMap();
export function observationControls(ctx){
 const scope=ctx.signal||ctx;
 if(observationScopes.has(scope))return observationScopes.get(scope);
 const controls=new Set(),held=new Set();
 let busy=false;
 function hold(control){
  if(!control.disabled){control.disabled=true;held.add(control);}
 }
 const group={
  bind(control){controls.add(control);if(busy)hold(control);return control;},
  async run(read){
   if(busy||ctx.signal?.aborted)throw Error('股票或板块取证尚未结束，请稍后重试。');
   busy=true;
   for(const control of controls)hold(control);
   try{return await read();}
   finally{
    if(!ctx.signal?.aborted)for(const control of held)control.disabled=false;
    held.clear();busy=false;
   }
  }
 };
 observationScopes.set(scope,group);
 return group;
}

// Validate the cohort before drawing any results, including partial persistence.
export function verifyLinkedStudy(result,input){
 const research=r=>r?.canTrade===false&&r.canNotify===false&&r.verifiedLive===false;
 if(!research(result)||result.schemaVersion!==1||result.mode!=='linked-market-intelligence'||
    result.asOf!==input.asOf||result.productionWeightsChanged!==false||result.autoPromotion!==false||
    !Array.isArray(result.stocks)||result.stocks.length!==input.stocks.length)
   throw Error('联动结果与本次研究模式或截点不一致。');
 const failed=[];
 for(const [i,row] of result.stocks.entries()){
  const stock=input.stocks[i],code=stock.symbol??stock.code,f=row?.forecast,m=row?.memory;
  if(!research(row)||row.symbol!==code||!research(f)||f.mode!=='stock-history-intelligence'||
     f.symbol!==code||f.asOf!==input.asOf||f.coverage?.provided!==stock.bars.length||
     f.source!==(stock.source||'').trim().slice(0,160)||f.priceBasis!==(stock.priceBasis||'').trim().slice(0,80)||
     input.selectedDay&&f.lastBarDate!==input.selectedDay||
     f.lastBarDate!=null&&!stock.bars.some(b=>b.date===f.lastBarDate))
   throw Error('联动结果与本次股票、日期或历史来源不一致。');
  if(!input.persist){
   if(m?.status!=='not-requested')throw Error('本次仅作观察，归档回执异常，请核对研究记忆。');
  }else if(m?.status!=='saved'||!Number.isSafeInteger(m.revision)||m.revision<1||
     !/^[a-f0-9]{64}$/.test(m.eventHash)||typeof m.reused!=='boolean'||!research(m))failed.push(code);
 }
 return failed;
}
