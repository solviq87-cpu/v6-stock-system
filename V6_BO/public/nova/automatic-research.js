import {selectResearchPicks,closeSessionDay,rowsFrom} from './market.js';

const requests=new WeakMap();
export function researchCode(ctx){
 if(/^\d{6}$/.test(ctx.stock||''))return ctx.stock;
 const state=ctx.state||{};
 return selectResearchPicks(state).items[0]?.code||rowsFrom(state.dashboard?.rows||state.pool)[0]?.code||'';
}
// The strategy reader consumes original checks. It never infers a hit from
// a score, a historical condition list or the absence of an error.
export function validRuleReport(r,owner){
 const time=t=>Number.isSafeInteger(t)&&t>0&&t<=owner.asOf;
 const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 const usable=x=>x&&[x,x.quality,x.feed,x.feed?.quality,x.sourceReceipt].filter(v=>v!=null).every(v=>
  typeof v==='object'&&!Array.isArray(v)&&v.canTrade!==true&&v.canNotify!==true&&
  !['code','symbol'].some(k=>v[k]!=null&&v[k]!==owner.symbol)&&
  !['withdrawn','revoked','retracted','invalidated','superseded','conflict','sourceConflict','partial','simulated','fixture','synthetic','mock']
    .some(k=>v[k]!=null&&v[k]!==false||v[k+'At']!=null)&&
  !['status','state','feedStatus','evidenceStatus'].some(k=>/^(?:partial|incomplete|invalid|withdrawn|revoked|retracted|superseded|simulated|conflict|unavailable|unknown)$/i.test(String(v[k]??'').trim()))&&
  !['knownAt','firstKnownAt','receivedAt','capturedAt','revisedAt','observedAt','availableAt','recordedAt']
    .some(k=>v[k]!=null&&(!time(v[k])||x.recordedAt!=null&&v[k]>x.recordedAt)));
 if(!usable(r)||r.pipeline!=null&&!usable(r.pipeline)||r.schemaVersion!==1||r.code!==owner.symbol||r.asOf!==owner.asOf||!time(r.asOf)||r.asOf>Date.now()||
    r.researchOnly!==true||r.canTrade!==false||r.canNotify!==false||r.productionWeightsChanged!==false||
    r.verifiedLive===true||r.predictionProbability!=null||!r.catalogVersion||!hash(r.configHash)||!hash(r.inputHash)||
    owner.observationHash!=null&&(r.pipeline?.observationHash??r.observationHash)!==owner.observationHash||
    !Array.isArray(r.evaluations)||r.evaluations.length!==36)return false;
 const seen=new Set();let matched=0;
 for(const row of r.evaluations){
  if(!usable(row)||typeof row.id!=='string'||!row.id||seen.has(row.id)||!row.version||!hash(row.configHash)||
    row.canTrade!==false||row.productionEnabled!==false||row.predictionProbability!=null||
    !Number.isFinite(row.weight)||row.weight<0||!Array.isArray(row.checks)||!row.checks.length)return false;
  seen.add(row.id);let pass=0,missing=0;
  for(const c of row.checks){
   if(!usable(c)||!c.field)return false;
   if(c.missing){if(c.value!==null||c.pass!==null)return false;missing++;continue;}
   const p=c.evidence;
   if(typeof c.pass!=='boolean'||!(Number.isFinite(c.value)||typeof c.value==='boolean')||
     !usable(p)||p.code!==owner.symbol||p.unit!==c.unit||!p.source||!p.evidenceId||
     ![p.observedAt,p.availableAt,p.recordedAt].every(time)||p.observedAt>p.availableAt||p.availableAt>p.recordedAt)return false;
   if(c.pass)pass++;
  }
  const count=row.checks.length;
  if(row.score!==(missing?null:Math.round(100*pass/count))||
    row.status!=='disabled'&&(row.weight===0||row.status!==(missing?'insufficient_data':pass===count?'research_candidate':'not_matched')))return false;
  if(row.status==='research_candidate')matched++;
 }
 return r.matched===matched;
}
function automaticCache(ctx){
 let cache=requests.get(ctx);
 if(!cache||cache.signal!==ctx.signal){
  cache=new Map();cache.signal=ctx.signal;cache.generation=0;requests.set(ctx,cache);
 }
 return cache;
}
export function readAutomatic(ctx,symbol=researchCode(ctx),afterCapture=0){
 const cache=automaticCache(ctx),generation=cache.generation,signal=ctx.signal;
 function scopeKey(){
  const state=ctx.state||{};
  return [closeSessionDay(state)||'live',symbol,state.closeScan?.snapshotId||'',state.marketRecovery?.closeWatch?.knownAt||'',state.dabanke?.revision||''].join('/');
 }
 const key=scopeKey(),prior=cache.get(key);
 const check=()=>{
  if(ctx.canEdit===false||ctx.role!==undefined&&ctx.role!=='edit'||signal?.aborted||signal!==ctx.signal){
   cache.clear();cache.generation++;throw Error('研究授权或页面已变化，请重新核对');
  }
  if(requests.get(ctx)!==cache||cache.generation!==generation||scopeKey()!==key)throw Error('研究依据已变化，请重新读取');
 };
 try{check();}catch(error){return Promise.reject(error);}
 if(prior&&prior.until>Date.now()){
  return prior.job.then(result=>{
   check();
   if(!afterCapture||result.asOf>=afterCapture)return result;
   if(cache.get(key)===prior)cache.delete(key);
   return readAutomatic(ctx,symbol,afterCapture);
  });
 }
 const job=ctx.api('/api/research/automatic-evidence'+(symbol?'?symbol='+encodeURIComponent(symbol):''),{signal,timeoutMs:55000})
  .then(data=>{
   check();
   const x=data?.result;
   if(data?.ok!==undefined&&data.ok!==true||!Array.isArray(x?.stock?.bars)||!x.stock.bars.length||!/^\d{6}$/.test(x.symbol)||symbol&&x.symbol!==symbol||
      x.stock.symbol!==x.symbol||x.stock.code!=null&&x.stock.code!==x.symbol||
      !x.tradeDate||x.stock.bars.at(-1)?.date!==x.tradeDate||afterCapture&&!(x.asOf>=afterCapture)||
      x.asOf!=null&&(!Number.isSafeInteger(x.asOf)||x.asOf<=0||x.asOf>Date.now())||x.canTrade===true||x.canNotify===true)
     throw Error('该标的本次没有返回可核实的日线');
   // The stock observations remain available if only the rule edition is invalid.
   if(x.research36!=null&&!validRuleReport(x.research36,x))return {...x,research36:null,ruleObservationIssue:'original-evidence-inconsistent'};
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
 const read=async(_state,meta={})=>{
  if(ctx.signal?.aborted||globalThis.document?.hidden||globalThis.navigator?.onLine===false)return;
  const changed=meta.invalidate&&(!meta.domains||meta.domains.some(d=>['model','research','evidence','archive'].includes(d)));
  if(changed){
   const cache=automaticCache(ctx);
   if(cache.event!==meta){cache.clear();cache.generation++;cache.event=meta;}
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
