// One view of the existing, authenticated publication. No provider reads,
// page polling, writes to selection records or signals for other consumers.
import {baseWindowClose} from './pool-receipt.mjs';
import {projectCardPrices,cardQuoteExpiry} from './market-evidence.js';
import {createExpiryRepaint} from './ui.js';

const codeOK=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const at=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const china=t=>new Date(t+28800000).toISOString().slice(0,10);
const readonly=q=>q?.canTrade===false&&q.canNotify===false&&q.verifiedLive===false;
const safe=v=>v&&!['invalid','locked','denied','readOnly','hidden','needPassword','needAuth','stale','expired',
 'conflict','sourceConflict','quoteSourceConflict','withdrawn','revoked','retracted','delayed','isDelayed',
 'mock','fixture','simulated','synthetic','readOnlyBackup','historicalOnly','historicalClose']
 .some(k=>v[k]!==undefined&&v[k]!==false);
const keys=(o,fields)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>fields.has(k));
const quoteKeys=new Set(('code price pct priceBasis quoteAt receivedAt quoteSource source mode tradeDate quoteRecordId '+
 'quoteStatus freshness missingReason measuredAt quoteAgeMs publishedAt validUntil quoteUse incremental focus priorObservation canTrade canNotify verifiedLive').split(' '));
const batchKeys=new Set(['ok','authenticated','sessionRole','now','marketClock','marketPreview','items']);
const itemKeys=new Set(['code','name','currentQuote','baseQuote','quoteReview']);

export function displaySession(receipt,now=Date.now()){
 const clock=receipt?.marketClock,end=baseWindowClose(now);
 return end&&receipt?.authenticated===true&&receipt.sessionRole==='edit'&&safe(receipt)&&
   receipt.trading!==false&&clock?.openDay===true&&clock.trading===true&&clock.nextOpenAt==null&&
   at(receipt.now)&&receipt.now<=now&&baseWindowClose(receipt.now)===end&&clock.day===china(now)?end:null;
}
export function progressOf(receipt,now=Date.now()){
 const p=receipt?.marketPreview,end=displaySession(receipt,now);
 if(!end||!readonly(p)||!safe(p)||!['collecting','incomplete'].includes(p.status)||
    p.day!==receipt.marketClock.day||p.completeForScope!==false||
    ![p.startedAt,p.publishedAt,p.receivedAt].every(at)||p.startedAt>p.receivedAt||
    p.receivedAt>p.publishedAt||p.publishedAt>receipt.now||baseWindowClose(p.startedAt)!==end||
    ![p.observed,p.expected,p.revision].every(Number.isSafeInteger)||p.revision<1||p.observed<0||
    p.expected<=0||p.observed>p.expected)return null;
 return {at:p.receivedAt,observed:p.observed,expected:p.expected,revision:p.revision,started:p.startedAt,
    expires:Math.min(end,p.startedAt+600001),status:p.status};
}
function observation(q,base,code,batch,now){
 const clock=batch.marketClock,end=baseWindowClose(now);
 if(!keys(q,quoteKeys)||!readonly(q)||q.code!==code||q.tradeDate!==clock.day||
    !['eastmoney','tencent'].includes(q.quoteSource)||q.source!==q.quoteSource||
    !['public-live-unverified','public-unverified'].includes(q.mode)||q.priceBasis!=='unadjusted'||
    !Number.isFinite(q.price)||q.price<=0||q.pct!=null&&!Number.isFinite(q.pct)||
    q.quoteStatus!==(base?'base-observation':'recent-unverified')||q.quoteStatus!==q.freshness||
    q.missingReason!==null||q.quoteUse!=='display-only'||typeof q.incremental!=='boolean'||
    (q.focus!==undefined&&(base||q.focus!==true))||typeof q.quoteRecordId!=='string'||
    (q.priorObservation!==undefined&&(q.priorObservation!==true||q.focus!==true||q.incremental||base))||
    !/^[a-f0-9]{64}$/.test(q.quoteRecordId)||![q.quoteAt,q.receivedAt,q.publishedAt,q.validUntil].every(at)||
    q.measuredAt!==batch.now||q.quoteAgeMs!==batch.now-q.quoteAt||q.quoteAt>q.receivedAt||
    q.receivedAt>q.publishedAt||q.publishedAt>batch.now||baseWindowClose(q.quoteAt)!==end||
    q.validUntil>q.quoteAt+(base?600000:15000)||q.validUntil>=end||q.validUntil<now)return null;
 if(!base&&!projectCardPrices({code},q,now).current)return null;
 return {code,price:q.price,pct:q.pct??null,source:q.quoteSource,at:q.quoteAt,received:q.receivedAt,
  until:cardQuoteExpiry(q,base),base,incremental:q.incremental,focus:q.focus===true,prior:q.priorObservation===true};
}
// Reject a mixed or reordered response as a whole. A bad quote or one
// missing provider affects only its own code. Never age a future quote in.
export function projectDisplayBatch(batch,codes,now=Date.now()){
 const end=displaySession(batch,now);
 if(!end||!keys(batch,batchKeys)||batch.ok!==true||!Array.isArray(codes)||codes.length<1||
    codes.length>50||!codes.every(codeOK)||new Set(codes).size!==codes.length||
    !Array.isArray(batch.items)||batch.items.length!==codes.length||
    !codes.every((c,i)=>c===batch.items[i]?.code))return null;
 return batch.items.map(row=>{
  const {code}=row;
  const empty={code,read:batch.now,at:0,end};
  if(!keys(row,itemKeys))return empty;
  if(row.quoteReview!=null){
   const r=row.quoteReview;
   if(r.code===code&&r.status==='conflict'&&at(r.quoteAt)&&r.quoteAt<=batch.now&&baseWindowClose(r.quoteAt)===end)
     return {...empty,at:r.quoteAt,blocked:true};
   return empty;
  }
  const current=observation(row.currentQuote,false,code,batch,now),base=observation(row.baseQuote,true,code,batch,now);
  const latest=Math.max(current?.at||0,base?.at||0);
  if(current&&base&&current.at===base.at&&current.price!==base.price)return {...empty,at:latest,blocked:true};
  return {...empty,at:latest,current:current?.at===latest?current:null,base:base?.at===latest?base:null};
 });
}
export function combineDisplay(previous,next){
 if(!previous)return next;
 if(previous.code!==next.code||next.read<previous.read)return previous;
 if(previous.end!==next.end)return next;
 if(next.at>previous.at)return next;
 // An older quote cannot reappear on a later read or after a withdrawal.
 if(next.at<previous.at){
  if(next.at&&next.read===previous.read)return previous;
  return {...next,current:null,base:null,at:previous.at,blocked:previous.blocked,
    history:previous.current||previous.base||previous.history};
 }
 const a=previous.current||previous.base,b=next.current||next.base;
 if(previous.blocked||next.blocked||a&&b&&a.price!==b.price)
  return {code:next.code,at:next.at,read:next.read,end:next.end,blocked:true};
 const limit=(q,prior)=>q&&prior?{...q,until:Math.min(q.until,prior.until)}:null;
 // A focus-only publication may precede the independent market page at
 // this tick. Admit its first matching base, never renew a withdrawn one.
 const seenBase=!!(previous.seenBase||previous.base);
 const firstBase=!seenBase&&previous.current?.focus&&next.base&&
   previous.current.source===next.base.source&&previous.current.price===next.base.price;
 return {...next,current:limit(next.current,previous.current),seenBase,
   base:firstBase?next.base:limit(next.base,previous.base),
   history:previous.history||a};
}
export function visibleObservation(entry,now=Date.now()){
 if(!entry||entry.read>now||baseWindowClose(now)!==entry.end)return null;
 if(entry.blocked)return {blocked:true,code:entry.code,at:entry.at,until:entry.end};
 const current=[entry.current,entry.base].find(q=>q&&q.until>now);
 if(current)return current;
 const old=entry.current||entry.base||entry.history;
 return old?{...old,historical:true,base:false,until:entry.end}:null;
}

// The existing state / stream controller drives reads. Only the current
// viewport subscribes, and coincident cards share one request per 50 codes.
export function createDisplayReader({api,visible,targets,signal,progress,now=Date.now,page=globalThis.document}){
 const prices=new Map();
 let active=null,queued=false,dirty=false,closed=false,lastKey='',lastAt=-Infinity;
 const expiry=createExpiryRepaint({signal,page,now,repaint:paint});
 function paint(){
  if(closed||signal?.aborted)return;
  const time=now(),deadlines=[];
  const usable=visible();
  for(const target of targets()){
   const item=usable?visibleObservation(prices.get(target.code),time):null;
   if(item)deadlines.push(item.until);
   target.paint(item);
  }
  expiry.watch(deadlines);
 }
 function cancel(){
  const pending=active;active=null;dirty=false;
  pending?.owner.abort();
 }
 function refresh(force=false){
  if(signal?.aborted||closed)return;
  if(!visible()){cancel();paint();return;}
  const list=[...new Set(targets().map(t=>t.code).filter(codeOK))],key=list.join(',');
  if(active&&active.key!==key)cancel();
  paint();
  if(!list.length){lastKey='';return;}
  if(active){dirty||=force;return;}
  const started=globalThis.performance.now();
  if(!force&&lastKey===key&&started-lastAt<1000)return;
  lastKey=key;lastAt=started;
  const owner=new AbortController(),request=active={owner,key};
  const read=async codes=>{
   try{
    const batch=await api('/api/search?codes='+codes.join(','),{signal:owner.signal,timeoutMs:1700});
    if(closed||owner.signal.aborted||active!==request||!visible())return;
    const time=now(),projected=projectDisplayBatch(batch,codes,time);
    if(!projected)return;
    for(const item of projected)prices.set(item.code,combineDisplay(prices.get(item.code),item));
    paint();
    if(progress)progress(progressOf(batch,time),batch.now);
   }catch{/* Isolate a missing projection. The last valid tick still expires. */}
  };
  const jobs=[];
  for(let i=0;i<list.length;i+=50)jobs.push(read(list.slice(i,i+50)));
  Promise.all(jobs).finally(()=>{
   if(request!==active)return;
   active=null;
   if(dirty){dirty=false;requestRead(true);}
  });
 }
 let invalidated=false;
 function requestRead(force=false){
  invalidated||=force;
  if(queued||closed)return;
  queued=true;
  queueMicrotask(()=>{queued=false;const again=invalidated;invalidated=false;refresh(again)});
 }
 function clear(){
  cancel();prices.clear();lastKey='';paint();
 }
 function stop(){
  closed=true;cancel();prices.clear();expiry.stop();
  signal?.removeEventListener('abort',stop);
 }
 signal?.addEventListener('abort',stop,{once:true});
 return {request:requestRead,paint,clear,stop};
}

// The alternate Nova routes use the same projection. Observe only mounted
// quote slots, never the text of a card or its contents as a source of data.
export function attachMarketDisplay({api,signal,receipt,page=globalThis.document}){
 const selector='[data-batch-code]';
 const active=()=>!signal.aborted&&!page.hidden&&!!displaySession(receipt());
 const slots=()=>[...page.querySelectorAll(selector)].flatMap(node=>{
  const code=node.dataset.batchCode,host=node.parentElement;
  if(!codeOK(code)||!host||host.closest('[hidden]')||!host.getClientRects().length)return [];
  return [{code,paint:q=>{
   if(!node.isConnected||node.dataset.batchCode!==code)return;
   const at=Number(node.dataset.recordAt),price=Number(node.dataset.recordPrice);
   if(q&&at>q.at)q=null;
   const denied=q?.blocked||q&&q.at===at&&price>0&&price!==q.price;
   const drawer=host.classList.contains('fy-stock-drawer');
   if(drawer&&q&&at===q.at&&!denied&&!q.base&&!q.prior&&!q.historical)q=null;
   const show=!!q;
   if(node.hidden===show)node.hidden=!show;
   if(host.classList.contains('fy-stock-prices')){
    // Leave the original record untouched and visible for comparison.
    for(const part of host.querySelectorAll('[data-price-role=current],[data-price-role=base]')){
     if(part.hidden!==show)part.hidden=show;
     const meta=part.nextElementSibling;
     if(meta?.classList.contains('fy-quote-time')&&meta.hidden!==show)meta.hidden=show;
    }
   }else if(node.previousElementSibling?.classList.contains('fy-search-quote')){
    node.previousElementSibling.hidden=show;
   }
   const time=q?new Date(q.at+28800000).toISOString().slice(q.historical?0:11,19).replace('T',' '):'';
   const text=!q?'':denied?'同刻报价冲突 · '+time:
     '¥'+q.price.toFixed(2)+(Number.isFinite(q.pct)?' '+(q.pct>0?'+':'')+q.pct.toFixed(2)+'%':'')+
     (q.historical?' · 历史价 · 非即时':q.base?' · 10 分钟基础价 · 非即时':q.prior?' · 上轮 · 仅观察':' · 15 秒内 · 仅观察')+
     ' · '+time+' '+(q.source==='tencent'?'腾讯':'东财');
   if(node.textContent!==text)node.textContent=text;
  }}];
 });
 const reader=createDisplayReader({api,signal,visible:active,targets:slots,page});
 const contains=node=>node.nodeType===1&&(node.matches(selector)||node.querySelector(selector));
 const observer=new MutationObserver(records=>{
  if(records.some(r=>r.type==='attributes'||[...r.addedNodes,...r.removedNodes].some(contains)))reader.request();
 });
 observer.observe(page.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-batch-code','data-record-at']});
 const resume=()=>reader.request(true);
 page.addEventListener('visibilitychange',resume);
 signal.addEventListener('abort',()=>{
  observer.disconnect();
  page.removeEventListener('visibilitychange',resume);
 },{once:true});
 return reader;
}
