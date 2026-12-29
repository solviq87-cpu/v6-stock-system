'use strict';
// Called by the one owner scheduler. Requests run independently of HTTP and
// each page awaits the owner's publication before the next page is processed.
const path=require('node:path');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay}=require('../core/settled-calendar');
const {REFRESH_LAYERS,baseCollectionSlot}=require('../core/refresh-cadence');
const {chinaMarketWindowHint}=require('../core/market-snapshot-quote-time');
const {fetchEastmoneySnapshot,fetchFocusPage}=require('../core/eastmoney-market-snapshot');
const {createFastStockWatch}=require('../core/fast-stock-watch');
const {digest,options}=require('../selection/checkpoint');
const {permitted,location,segment}=require('../selection/market-intake');
const {writePrivateSettings}=require('./settings-paths');
const {collectIndices,indices}=require('../core/session-index-quote');
function marketCycle(root,{owner,focus,clock=Date.now,baseRead=fetchEastmoneySnapshot,focusRead=fetchFocusPage,
  indexRead=collectIndices,indexPermission=()=>permitted(undefined,'tencent'),permission=permitted}={}){
 const watch=createFastStockWatch(path.join(root,'data','fast-stock-watch.json'));
 const file=path.join(root,location);
 const daily=require('../selection/supply-daily').createDailySupply(root,{clock});
 let cursor=0,waiting=0;
 function priorities(rotate=false){
  const list=[...new Set([...watch.read().map(x=>x.code),...(focus?.()||[])])];
  waiting=Math.max(0,list.length-220);
  if(!waiting)return list;
  const rest=list.slice(60),start=cursor%rest.length;
  if(rotate)cursor=start+160;
  return list.slice(0,60).concat(rest.slice(start),rest.slice(0,start)).slice(0,220);
 }
 // Only commitment is serialized. Network jobs share the original governor.
 // A page cannot be overwritten during its worker pass by a faster request.
 let tail=Promise.resolve(),retryAt=null,retried=false;
 function commit(fn){
  const next=tail.then(fn);
  tail=next.catch(()=>{});
  return next;
 }
 let indexPacket=null,indexAt=null;
 let packet=null,activeDigest=null,session=null,day=null,baseAt=null,focusAt=null,status='idle';
 const jobs=new Map();
 function poll(primary,changed){
  const now=clock(),date=aShareCalendarDate(now);
  const validOwner=()=>primary()&&owner?.()===true&&process.env.V6_LOCAL_READONLY_MARKET!=='1'&&
    aShareCalendarDate(clock())===date&&tradeDay(date);
  const authorized=()=>validOwner()&&permission();
  const window=segment(now),opening=window==='matched';
  const check=()=>authorized()&&segment(clock())===window&&
   (opening||chinaMarketWindowHint(clock()).continuousTradingWindowHint);
  const indexOK=()=>validOwner()&&indexPermission()&&chinaMarketWindowHint(clock()).continuousTradingWindowHint;
  if(!indexOK())indexPacket=null;
  else if(!jobs.has('index')&&(indexAt==null||now-indexAt>=15000)){
   indexAt=now;
   run('index',async()=>{
    const sample=await indexRead({clock,check:indexOK});
    if(!indexOK())return;
    return commit(async()=>{
     if(!indexOK())return;
     const next=indices(sample,date,clock()),old=indices(indexPacket,date,clock());
     if(old&&next&&next.items.some(r=>old.items.some(o=>o.code===r.code&&o.quoteAt>r.quoteAt)))return;
     indexPacket=next?sample:null;
     try{require('./personal-evidence').capture(root,date,sample,digest(sample),indexOK,'index');}
     catch{status='evidence-error';}
     await changed();
    });
   });
  }
  if(authorized()&&now>=Date.parse(date+'T15:10:00+08:00')&&!jobs.has('daily')){
   run('daily',()=>daily.poll({check:authorized,changed,focus:priorities()}));
  }
  if(!check()){activeDigest=null;status=!permission()?'permission-pending':'standby';return;}
  if(day!==date||session!==window){
   session=window;activeDigest=null;retryAt=null;retried=false;
   day=date;packet={day,base:[],focus:null};baseAt=null;focusAt=null;
  }
  function run(kind,read){
   const task=Promise.resolve().then(read).catch(()=>{
    status='interrupted';
    if(kind==='base'&&!retried&&check())retryAt=clock()+REFRESH_LAYERS.focus.maxGapMs;
   }).finally(()=>jobs.delete(kind));
   jobs.set(kind,task);
  }
  async function publish(next,sample){
   if(!check())throw Error('行情采集权限变化');
   const sha256=digest(next),bytes=JSON.stringify({packet:next,sha256});
   if(Buffer.byteLength(bytes)>options.maxBytes)throw Error('行情接收超限');
   writePrivateSettings(file,bytes,{beforeRename(){if(!check())throw Error('行情原件不可提交');}});
   packet=next;activeDigest=sha256;status='received';
   try{require('./personal-evidence').capture(root,day,sample,sha256,check);}catch{status='evidence-error';}
   await changed();
  }
  if(!jobs.has('focus')&&(focusAt==null||now-focusAt>=REFRESH_LAYERS.focus.producerMs)){
   focusAt=now;
   run('focus',async()=>{
    const codes=priorities(true);
    if(!codes.length||!check())return;
    const sample=await focusRead(codes,{check,clock});
    await commit(()=>publish({...packet,focus:sample},sample));
   });
  }
  // The original opening decision is first rechecked at 09:25:20.
  // A matched print is never substituted for the earlier indicative tape.
  const matchAt=Date.parse(date+'T09:25:00+08:00');
  const slot=t=>opening?Math.floor((t-matchAt)/60000)+Number(t>=matchAt+20000):baseCollectionSlot(t,true);
  const retry=retryAt!==null&&now>=retryAt&&slot(now)===slot(baseAt);
  if(!jobs.has('base')&&(baseAt==null||slot(now)>slot(baseAt)||retry)){
   baseAt=now;retried=retry;retryAt=null;
   run('base',()=>baseRead({now,clock,check,includeBeijing:true,onBatch:page=>commit(()=>{
    const base=page.pn===1?[]:packet.base;
    if(page.pn!==base.length+1)throw Error('行情页码异常');
    return publish({...packet,base:[...base,page]},page);
   })}));
  }
 }
 return {poll,index:()=>indexPacket,activeDigest:()=>activeDigest,status:()=>({status,daily:daily.status(),baseAt,focusAt,retryAt,focusOverflow:waiting,pages:packet?.base.length??0}),settled:()=>Promise.all([...jobs.values()])};
}
module.exports={marketCycle};
