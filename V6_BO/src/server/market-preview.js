'use strict';

// An acquisition can expose an observed page to the owner before the atomic
// universe is ready. Never write this working set to S, signals or archives.
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {continuousDeadline}=require('../core/market-snapshot-quote-time');
const {baseQuoteEligibility,quoteUseEligibility,BASE_QUOTE_MAX_AGE_MS,QUOTE_NOTIFY_MAX_AGE_MS,quoteRecordId}=require('../core/quote-observation-view');
const {cacheAction,deniedTick,notificationDenied}=require('../core/quote-publication-order');
const {MONITOR_CAPACITY}=require('../core/monitor-capacity');
const {comparisonWitnesses,latestQuote}=require('../core/stock-measurements');
const {ownerDisplayPair}=require('../core/dashboard-view');
const providers=new Set(['eastmoney','tencent']);
const validTime=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const validCode=v=>typeof v==='string'&&/^\d{6}$/.test(v);
function parseDisplayCodes(params){
 const value=params.get('codes');
 if(params.getAll('codes').length!==1||!value||value.length>349||
    [...params.keys()].some(k=>k!=='codes'&&k!=='token'))return null;
 const codes=value.split(',');
 return codes.length<=50&&codes.every(validCode)&&new Set(codes).size===codes.length?codes:null;
}
function usableRoster(roster,at){
 return roster?.identity?.verifiedMembership===true&&roster.changes?.status!=='differences-pending'&&
  validTime(roster.receivedAt)&&roster.receivedAt<=at&&roster.day===aShareCalendarDate(at)&&
  roster.day===aShareCalendarDate(roster.receivedAt)&&/^[a-f0-9]{64}$/.test(roster.sha256)&&
  roster.codes?.size>0&&roster.codes.size<=6000;
}
// Most adapter rows contain only scalars. Snapshot those once; still
// detach every nested receipt, correction, or conflict witness before yield.
function copyObservation(row){
 const copy={...row};
 for(const key in copy){
  const value=copy[key];
  if(value!==null&&typeof value==='object')copy[key]=structuredClone(value);
 }
 return copy;
}
function createMarketPreview({active,notify,clock=Date.now,priceCache}){
 const runs={base:null,focus:null};
 let published=null;
 // A supplier may shorten the same original observation on either path.
 // Keep only restrictive deadlines, never the focus TTL or another price.
 const limits=new Map();
 const keyOf=q=>q.code+'|'+q.quoteSource+'|'+q.quoteAt;
 const limitOf=q=>q&&limits.size?limits.get(keyOf(q))?.until:undefined;
 let trimAfter=0;
 function restrict(row){
  if(row?.validUntil==null||row.validUntil>=row.quoteAt+BASE_QUOTE_MAX_AGE_MS||
     row.validUntil>=(limitOf(row)??Infinity))return;
  limits.set(keyOf(row),{until:row.validUntil,through:row.quoteAt+BASE_QUOTE_MAX_AGE_MS});
 }
 const signal=()=>{try{notify();}catch{/* Display hints cannot fail acquisition. */}};
 const current=(r,roster,now)=>r&&now>=r.startedAt&&now<=r.until&&
  now>=r.publishedAt&&process.env.V6_LOCAL_READONLY_MARKET!=='1'&&active()&&
  usableRoster(roster,r.startedAt)&&roster.sha256===r.sha256&&roster.receivedAt===r.listedAt&&
  roster.codes.size===r.expected;
 function start(kind,roster,startedAt,scope){
  runs[kind]=null;
  const focus=kind==='focus',maxAge=focus?QUOTE_NOTIFY_MAX_AGE_MS:BASE_QUOTE_MAX_AGE_MS;
  if(!validTime(startedAt)||focus&&(!scope.size||scope.size>MONITOR_CAPACITY))return null;
  const until=continuousDeadline(startedAt);
  if(!until||!usableRoster(roster,startedAt))return null;
  if(limits.size&&startedAt>=trimAfter){
   for(const [key,cap] of limits)if(cap.through<startedAt)limits.delete(key);
   trimAfter=startedAt+60000;
  }
  const r=runs[kind]={startedAt,until:Math.min(until,startedAt+maxAge),
   day:roster.day,expected:roster.codes.size,listedAt:roster.receivedAt,sha256:roster.sha256,
   rows:new Map(),revision:0,publishedAt:0,receivedAt:0,observed:0};
  let sealed=false;
  const allowed=code=>validCode(code)&&roster.codes.has(code)&&(!focus||scope.has(code));
  function receive(rows,meta){
   const now=clock();
   if(sealed||runs[kind]!==r||!current(r,roster,now)||!providers.has(meta?.provider)||meta.notDispatched||
      !validTime(meta.startedAt)||meta.startedAt<startedAt||!validTime(meta.attemptEndedAt)||
      meta.attemptEndedAt<meta.startedAt||meta.attemptEndedAt>now)return;
   const requested=focus||meta.provider==='tencent'?new Set(meta.requestedCodes):null;
   const accepts=code=>allowed(code)&&(!requested||requested.has(code));
   const changes=new Map();
   function block(code,quoteAt){
    if(!accepts(code)||!validTime(quoteAt)||quoteAt>meta.attemptEndedAt||
       now-quoteAt>maxAge||continuousDeadline(quoteAt)!==until)return;
    const prior=changes.get(code)||r.rows.get(code);
    if(prior&&(prior.quoteAt>quoteAt||prior.quoteAt===quoteAt&&prior.blocked))return;
    changes.set(code,{quoteAt,blocked:true,receivedAt:meta.attemptEndedAt});
   }
   for(const denied of meta.withdrawn||[])block(denied.code,denied.quoteAt);
   if(meta.outcome==='returned')for(const row of rows){
    if(!accepts(row?.code)||row.quoteSource!==meta.provider||row.priceBasis!=='unadjusted'||
       row.tradeDate!==r.day||!validTime(row.receivedAt)||row.receivedAt<meta.startedAt||
       row.receivedAt>meta.attemptEndedAt||!validTime(row.quoteAt)||row.quoteAt>row.receivedAt)continue;
    const {code,quoteAt}=row,prior=changes.get(code)||r.rows.get(code);
    if(prior&&(quoteAt<prior.quoteAt||quoteAt===prior.quoteAt&&prior.blocked))continue;
    if(row.sourceConflict){block(code,quoteAt);continue;}
    const gate=baseQuoteEligibility(row,now);
    // Identity, unadjusted basis, provider and original clocks were
    // checked above. The gate verifies price, conflicts and all nested
    // limits. Only projected rows need the SHA-256 receipt identifier.
    if(!gate.screeningEligible||focus&&!quoteUseEligibility(row,now).canNotify){
     if(prior?.quoteAt===quoteAt&&prior.row?.quoteSource===row.quoteSource)block(code,quoteAt);
     continue;
    }
    const same=prior?.quoteAt===quoteAt;
    if(same&&comparisonWitnesses(prior.row,now)(row)){block(code,quoteAt);continue;}
    // A repair may shorten an earlier receipt, never renew it by repeating it.
    const witness=copyObservation(row);
    const limit=Math.min(same?prior.row.validUntil??Infinity:Infinity,gate.validUntil??Infinity);
    if(limit!==Infinity)witness.validUntil=limit;
    changes.set(code,{row:witness,quoteAt,receivedAt:row.receivedAt});
   }
   if(!changes.size)return;
   const publishedAt=clock();
   if(publishedAt<now||!current(r,roster,publishedAt))return;
   for(const [code,item] of changes){
    restrict(item.row);
    r.observed+=Number(!!item.row)-Number(!!r.rows.get(code)?.row);
    r.receivedAt=Math.max(r.receivedAt,item.receivedAt);
    r.rows.set(code,{...item,publishedAt});
   }
   r.publishedAt=publishedAt;
   r.revision++;
   signal();
  }
  receive.finish=(rows,missingCodes)=>{
   if(sealed||runs[kind]!==r)return;
   sealed=true;
   if(!focus)return;
   runs.focus=null;
   const now=clock();
   if(!current(r,roster,now))return;
   // Authorization by exact receipt only. The settlement callback runs
   // after guardFocus/ingestPx. Hold no second cache of committed prices.
   const previous=current(published,roster,now)?published.rows:new Map();
   const receipts=new Map(),cache=priceCache?.();
   if(Array.isArray(rows))for(const row of rows){
    if(!allowed(row?.code)||!providers.has(row.quoteSource)||row.tradeDate!==r.day||
       row.receivedAt<startedAt||!quoteUseEligibility(row,now).canNotify)continue;
    const gate=baseQuoteEligibility(row,now),id=quoteRecordId(row);
    if(!id||!gate.screeningEligible)continue;
    const pending=r.rows.get(row.code),old=previous.get(row.code);
    if(pending?.blocked&&pending.quoteAt>=row.quoteAt)continue;
    const validUntil=Math.min(gate.validUntil??Infinity,limitOf(row)??Infinity,row.quoteAt+maxAge,
      pending?.quoteAt===row.quoteAt?pending.row.validUntil??Infinity:Infinity,
      old?.quoteAt===row.quoteAt?old.validUntil??Infinity:Infinity);
    receipts.set(row.code,{id,quoteAt:row.quoteAt,validUntil,publishedAt:cache?.get?.(row.code)?.t});
   }
   // Only a confirmed absence at both providers may keep the immediately
   // preceding public receipt. No rejection, retry or failed round can do so.
   if(Array.isArray(rows)&&Array.isArray(missingCodes)&&cache){
    const returned=new Set(rows.map(q=>q?.code));
    for(const code of missingCodes){
     const prior=previous.get(code);
     if(!allowed(code)||returned.has(code)||r.rows.has(code)||!prior||prior.priorObservation||
        !validTime(prior.publishedAt)||prior.validUntil<now)continue;
     const tick=publicTick(code,cache,prior,now);
     if(!tick||!quoteUseEligibility(tick.row,now).canTrade||notificationDenied(cache,tick.row,now)||limitOf(tick.row)<now||
        !baseQuoteEligibility(tick.row,now,tick.publishedAt).screeningEligible)continue;
     receipts.set(code,{...prior,priorObservation:true});
    }
   }
   // A withdrawal must wake readers even when no replacement was usable.
   // Do not announce a second event for an unchanged provisional receipt.
   let changed=false;
   for(const code of new Set([...previous.keys(),...r.rows.keys(),...receipts.keys()])){
    const last=r.rows.get(code),settled=receipts.get(code);
    const prior=last?.row?{id:quoteRecordId(last.row),
     validUntil:Math.min(last.row.validUntil??Infinity,last.quoteAt+maxAge)}:previous.get(code);
    if(last?.blocked||prior?.id!==settled?.id||prior?.validUntil!==settled?.validUntil||
       prior?.priorObservation!==settled?.priorObservation)changed=true;
   }
   published={...r,rows:receipts,publishedAt:now,until:Math.min(until,now+maxAge)};
   if(changed)signal();
  };
  return receive;
 }
 function read(roster,now){
  const run=runs.base,base=run?.revision&&current(run,roster,now);
  const focus=runs.focus?.revision&&current(runs.focus,roster,now)?runs.focus.rows:null;
  const receipts=published?.rows.size&&current(published,roster,now)?published.rows:null;
  if(!base&&!focus&&!receipts&&(!limits.size||!active()||!usableRoster(roster,now)))return null;
  let summary=null;
  if(base){
   const {day,startedAt,publishedAt,receivedAt,revision,observed,expected}=run;
   summary={day,startedAt,publishedAt,receivedAt,revision,observed,expected,
    completeForScope:false,canTrade:false,canNotify:false,verifiedLive:false};
  }
  return {summary,rows:base?run.rows:new Map(),focus,receipts,limitOf};
 }
 return {begin:(roster,at)=>start('base',roster,at),
  beginFocus:(roster,at,codes)=>start('focus',roster,at,new Set(codes)),
  read,committed(){runs.base=null;}};
}

// Re-read the original committed public wire, never a private or substituted
// lastPx entry. A later equal-tick constraint can still shorten its lifetime.
function publicTick(code,lastPx,receipt,now){
 if(!receipt||receipt.validUntil<now)return null;
 const tick=lastPx?.get?.(code),wire=tick?.wireQuote;
 if(!wire||wire.code!==code||wire.quoteAt!==tick.quoteAt||wire.receivedAt!==tick.receivedAt||
    tick.p!==wire.price||tick.quoteSource!==wire.quoteSource||tick.priceConflict||tick.incompleteWire||
    !validTime(tick.t)||tick.t<wire.receivedAt||tick.t>now||quoteRecordId(wire)!==receipt.id||
    receipt.publishedAt!=null&&tick.t!==receipt.publishedAt||
    !quoteUseEligibility({...wire,...tick},now).canNotify)return null;
 const validUntil=Math.min(receipt.validUntil,wire.validUntil??Infinity);
 return {row:{...tick.display,...wire,validUntil},publishedAt:tick.t,focus:true,priorObservation:receipt.priorObservation};
}

// Resolve the latest original source time before looking at price or age.
// A failed newer observation cannot revive an older instant quotation.
function select(entries,code,state,now,day){
 if(!entries.length)return {};
 const review={},rows=entries.map(e=>e.row);
 const winner=latestQuote(rows,code,now,review);
 if(review.status==='conflict')return {blocked:review.quoteAt};
 if(!winner||!providers.has(winner.quoteSource)||winner.priceBasis!=='unadjusted')return {};
 const selected=entries.find(e=>e.row===winner);
 const equal=entries.filter(e=>e.row.quoteAt===winner.quoteAt);
 if(equal.some(e=>!baseQuoteEligibility(e.row,now,e.publishedAt).screeningEligible))return {};
 const prior=state.lastPx?.get?.(code);
 if(deniedTick(state.lastPx,winner,now)||prior?.quoteAt===winner.quoteAt&&
    (cacheAction(prior,winner)==='conflict'||prior.priceConflict))return {blocked:winner.quoteAt};
 const at=Math.max(...equal.map(e=>e.publishedAt));
 const pair=ownerDisplayPair(equal.map(e=>e.row),at,state.lastPx,now,day);
 if(pair.quoteReview?.status==='conflict')return {blocked:pair.quoteReview.quoteAt};
 function project(q,base){
  if(!q||!providers.has(q.quoteSource)||q.priceBasis!=='unadjusted'||q.tradeDate!==day||
     !q.quoteRecordId||base&&selected.focus)return null;
  const deadline=continuousDeadline(q.quoteAt);
  const validUntil=Math.min(deadline,q.validUntil??Infinity,q.quoteAt+(base?BASE_QUOTE_MAX_AGE_MS:QUOTE_NOTIFY_MAX_AGE_MS));
  if(!deadline||now>validUntil)return null;
  const source=equal.find(e=>e.row.receivedAt===q.receivedAt&&e.row.quoteSource===q.quoteSource)??selected;
  const mode=source.row.quoteMode??source.row.mode??'public-unverified';
  if(!['public-live-unverified','public-unverified'].includes(mode))return null;
  return {code,price:q.price,pct:q.pct,priceBasis:q.priceBasis,quoteAt:q.quoteAt,receivedAt:q.receivedAt,
   quoteSource:q.quoteSource,source:q.quoteSource,mode,tradeDate:q.tradeDate,
   quoteRecordId:q.quoteRecordId,quoteStatus:q.quoteStatus,freshness:q.quoteStatus,missingReason:null,
   measuredAt:now,quoteAgeMs:now-q.quoteAt,publishedAt:source.publishedAt,validUntil,
   quoteUse:'display-only',incremental:source.incremental===true,...(source.focus?{focus:true}:{}),
   ...(source.priorObservation?{priorObservation:true}:{}),
   canTrade:false,canNotify:false,verifiedLive:false};
 }
 const currentQuote=equal.some(e=>notificationDenied(state.lastPx,e.row,now))?null:project(pair.currentQuote,false);
 return {currentQuote,baseQuote:project(pair.baseQuote,true)};
}

// One authenticated lookup for the currently visible codes. No source,
// history or scheduling side effects. Focus prices never become base prices.
function displayBatch({state,preview,roster,now,marketClock,codes}){
 const day=aShareCalendarDate(now);
 const open=marketClock.openDay===true&&marketClock.trading===true&&day===marketClock.day&&!!continuousDeadline(now);
 const listed=open&&usableRoster(roster,now);
 const wanted=new Set(codes),groups=new Map();
 if(open&&validTime(state.stocksAt)&&state.stocksAt<=now&&aShareCalendarDate(state.stocksAt)===day&&
    /^[a-f0-9]{64}$/.test(state.stocksVersion)&&Array.isArray(state.stocks)){
  for(const row of state.stocks){
   if(!wanted.has(row?.code)||!validTime(row.quoteAt)||row.quoteAt>state.stocksAt)continue;
   if(!groups.has(row.code))groups.set(row.code,[]);
   groups.get(row.code).push({row,publishedAt:state.stocksAt});
  }
 }
 const items=codes.map(code=>{
  const base=groups.get(code)||[];
  const member=listed&&roster.codes.has(code);
  const staged=member?preview?.rows.get(code):null;
  const focus=member?preview?.focus?.get(code):null;
  const tick=member?publicTick(code,state.lastPx,preview?.receipts?.get(code),now):null;
  const label=(member?roster.names?.get(code):null)??base[0]?.row.name??staged?.row?.name;
  const result={code,name:typeof label==='string'?label.slice(0,64):'',currentQuote:null,baseQuote:null};
  if(!open)return result;
  if(staged?.row)base.push({...staged,incremental:true});
  const all=[...base];
  if(tick)all.push(tick);
  if(focus?.row)all.push({...focus,incremental:true,focus:true});
  for(const entry of all){
   const cap=preview?.limitOf?.(entry.row);
   if(cap<(entry.row.validUntil??Infinity))entry.row={...entry.row,validUntil:cap};
  }
  const newest=all.reduce((at,e)=>Math.max(at,e.row.quoteAt),0);
  const withdrawal=Math.max(staged?.blocked?staged.quoteAt:0,focus?.blocked?focus.quoteAt:0);
  const conflict=quoteAt=>({...result,quoteReview:{code,status:'conflict',quoteAt}});
  if(withdrawal&&withdrawal>=newest)return conflict(withdrawal);
  const reading=select(all,code,state,now,day);
  if(reading.blocked)return conflict(reading.blocked);
  const wide=all.length===base.length?reading:select(base,code,state,now,day);
  const baseQuote=wide.baseQuote??null;
  return {...result,currentQuote:reading.currentQuote??null,baseQuote:withdrawal>=baseQuote?.quoteAt?null:baseQuote};
 });
 return {ok:true,authenticated:true,sessionRole:'edit',now,marketClock,marketPreview:listed?preview?.summary??null:null,items};
}
module.exports={parseDisplayCodes,createMarketPreview,displayBatch};
