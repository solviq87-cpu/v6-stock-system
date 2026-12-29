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
const {permitted,location}=require('../selection/market-intake');
const {writePrivateSettings}=require('./settings-paths');
function marketCycle(root,{owner,focus,clock=Date.now,baseRead=fetchEastmoneySnapshot,focusRead=fetchFocusPage,
  permission=permitted}={}){
 const watch=createFastStockWatch(path.join(root,'data','fast-stock-watch.json'));
 const file=path.join(root,location);
 const daily=require('../selection/supply-daily').createDailySupply(root,{clock});
 const priorities=()=>[...new Set([...watch.read().map(x=>x.code),...(focus?.()||[])])].slice(0,220);
 let packet=null,day=null,baseAt=null,focusAt=null,status='idle';
 const jobs=new Map();
 function poll(primary,changed){
  const now=clock(),date=aShareCalendarDate(now);
  const authorized=()=>primary()&&owner?.()===true&&process.env.V6_LOCAL_READONLY_MARKET!=='1'&&
    permission()&&aShareCalendarDate(clock())===date&&tradeDay(date);
  const check=()=>authorized()&&chinaMarketWindowHint(clock()).continuousTradingWindowHint;
  if(authorized()&&now>=Date.parse(date+'T15:10:00+08:00')&&!jobs.has('daily')){
   run('daily',()=>daily.poll({check:authorized,changed,focus:priorities()}));
  }
  if(!check()){status=!permission()?'permission-pending':'standby';return;}
  if(day!==date){
   day=date;packet={day,base:[],focus:null};baseAt=null;focusAt=null;
  }
  function run(kind,read){
   const task=Promise.resolve().then(read).catch(()=>{status='interrupted';}).finally(()=>jobs.delete(kind));
   jobs.set(kind,task);
  }
  async function publish(next){
   if(!check())throw Error('行情采集权限变化');
   const bytes=JSON.stringify({packet:next,sha256:digest(next)});
   if(Buffer.byteLength(bytes)>options.maxBytes)throw Error('行情接收超限');
   writePrivateSettings(file,bytes,{beforeRename(){if(!check())throw Error('行情原件不可提交');}});
   packet=next;status='received';
   await changed();
  }
  if(!jobs.has('focus')&&(focusAt==null||now-focusAt>=REFRESH_LAYERS.focus.producerMs)){
   focusAt=now;
   run('focus',async()=>{
    const codes=priorities();
    if(!codes.length||!check())return;
    const sample=await focusRead(codes,{check,clock});
    await publish({...packet,focus:sample});
   });
  }
  if(!jobs.has('base')&&(baseAt==null||baseCollectionSlot(now,true)>baseCollectionSlot(baseAt,true))){
   baseAt=now;
   run('base',()=>baseRead({now,clock,check,includeBeijing:true,onBatch:page=>{
    const base=page.pn===1?[]:packet.base;
    if(page.pn!==base.length+1)throw Error('行情页码异常');
    return publish({...packet,base:[...base,page]});
   }}));
  }
 }
 return {poll,status:()=>({status,daily:daily.status(),baseAt,focusAt,pages:packet?.base.length??0}),settled:()=>Promise.all([...jobs.values()])};
}
module.exports={marketCycle};
