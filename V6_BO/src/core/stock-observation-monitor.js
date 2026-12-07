'use strict';
const {processStockObservationQueue,readStockObservationQueue}=require('./stock-observation-queue');
const {runStockObservationJob}=require('../server/stock-observation-job');
const {researchPaths}=require('./stock-observation-research');
const {readPriceEventResearch}=require('./price-event-research-agent');
const {scheduleStockResearchFollowup,processStockResearchFollowups,readStockResearchFollowups}=require('./stock-research-followups');
const {noticeAuthorityVersion}=require('../research/shortline-notice-scheduler');
function readStockResearchStatus(options,{now=Date.now}={}){
 const roots=researchPaths(options),asOf=now();
 return {queue:readStockObservationQueue(options.queueRoot||require('node:path').join(require('node:path').dirname(options.observationRoot),'stock-observation-queue'),{now:asOf}),
  researchFollowups:readStockResearchFollowups(roots.followupRoot,{now:asOf}),
  priceEventResearch:readPriceEventResearch(roots.priceEventRoot,{asOf}),
  dailyResearch:require('./stock-research-watchlist').readResearchWatchlist(roots.watchRoot,{now:asOf})};
}

function createStockObservationMonitor({queueRoot,jobOptions,intervalMs=60000,keepAlive=false},dependencies={}){
 if(!Number.isSafeInteger(intervalMs)||intervalMs<60000||intervalMs>3600000)throw Error('观察队列间隔应为60秒至1小时');
 const {setTimer=setTimeout,clearTimer=clearTimeout,now=Date.now,readCalendar,isPrimary=()=>true,capture=async (intent,{authorize})=>{
  if(typeof authorize!=='function'||!authorize())throw Error('研究观察授权缺失');
  const result=await runStockObservationJob({symbol:intent.symbol,provider:intent.provider||'auto',historyDays:120,includeContext:true,
    trigger:intent.hypothesisHash?'target-close-revisit':intent.targetDate?'daily-research-observation':intent.trigger==='stock-pool-publication'?'stock-pool-observation':'push-attempt-observation',
    origin:{kind:intent.trigger||'research-revisit',intentId:intent.id||null,
      ...(intent.trigger==='stock-pool-publication'?{publishedAt:intent.decisionAt,publication:intent.publication}:{pushDecisionAt:intent.decisionAt||null}),
      signalRefs:intent.signalRefs||[],messageHash:intent.messageHash||null}},
   {...jobOptions,jobGroup:'automatic'},{authorize});
  const captured=result?.result,stock=captured?.stock;
  // The default worker lane must return the exact captured security and
  // supplier. A successful transport envelope is not a research receipt.
  if(result?.ok!==true||captured?.status!=='captured'||stock?.symbol!==intent.symbol||
    (stock.code!=null&&stock.code!==intent.symbol)||!['eastmoney','tencent','sina'].includes(stock.provider)||
    stock.source!==stock.provider||stock.priceBasis!=='unadjusted'||captured.history?.provider!==stock.provider||
    (intent.provider&&intent.provider!=='auto'&&intent.provider!==stock.provider)||
    (jobOptions?.workspaceRoot&&captured.workspace?.status!=='saved'))throw Error('研究观察身份或封存回执未通过');
  if(!result.ok||result.result?.memory?.status==='failed'||result.result?.priceEventResearch?.status==='failed'||result.result?.watch?.status==='failed'||result.result?.watch?.registered===false||result.result?.researchFollowups?.status==='blocked')throw Error('研究观察未完成');
  if(intent.hypothesisHash&&(!result.result.priceEventResearch||result.result.priceEventResearch.pendingTargets?.some(t=>t.hypothesisHash===intent.hypothesisHash)||!result.result.priceEventResearch.forwardValidation?.evaluated))throw Error('目标研究结果尚未封存');
  return result.result;
 }}=dependencies;
 let running=false,halted=false,timer=null,inFlight=null,last=null;
 function runOnce(){
  if(inFlight)return inFlight;
  // The server supplies its original role predicate. A standalone private CLI
  // keeps its explicit opt-in contract. A fresh round can resume after promotion;
  // a round started before revocation can never regain its old authority.
  const authority=noticeAuthorityVersion();
  const allowed=()=>{try{return authority===noticeAuthorityVersion()&&isPrimary()===true&&authority===noticeAuthorityVersion();}catch{return false;}};
  const paused=(result={processed:0,results:[],running:false})=>{
   last={status:'paused-authorization',checkedAt:now()};
   return {...result,status:'paused-authorization',researchOnly:true,verifiedLive:false,canTrade:false,canNotify:false};
  };
  if(!allowed())return Promise.resolve(paused());
  const guardedCapture=intent=>{if(!allowed())throw Error('研究观察授权已撤销');return capture(intent,{authorize:allowed});};
  inFlight=processStockObservationQueue(queueRoot,{capture:guardedCapture,now,maxJobs:1,authorize:allowed}).then(async result=>{
    if(!allowed()||result.status==='paused-authorization')return paused(result);
    // An unverified wall clock must not start another research queue in this round.
    if(result.status==='paused-clock'){last={status:'paused-clock',checkedAt:null};return result;}
    let followups={processed:0},dailyResearch={processed:0};
    if(jobOptions){
     const roots=researchPaths(jobOptions),research=readPriceEventResearch(roots.priceEventRoot,{asOf:now()});
     if(!allowed())return paused(result);
     for(const pending of research.pendingTargets){
      if(!allowed())return paused(result);let receipt;
      try{receipt=scheduleStockResearchFollowup(roots.followupRoot,pending,()=>{if(!allowed())throw Error('研究复访授权已撤销');});}
      catch(error){if(!allowed())return paused(result);throw error;}
      if(!receipt.scheduled)throw Error('研究复访队列未接收');
     }
     if(!allowed())return paused(result);
     followups=await processStockResearchFollowups(roots.followupRoot,{capture:guardedCapture,now,maxJobs:1,authorize:allowed});
     if(!allowed()||followups.status==='paused-authorization')return paused({...result,followups,dailyResearch});
     dailyResearch=await require('./stock-research-watchlist').processResearchWatchlist(roots.watchRoot,{capture:guardedCapture,now,calendarFile:jobOptions.calendarFile,readCalendar,maxJobs:1,authorize:allowed});
     if(!allowed()||dailyResearch.status==='paused-authorization')return paused({...result,followups,dailyResearch});
    }
    last={status:'checked',processed:result.processed,followups:followups.processed,dailyResearch:dailyResearch.processed,checkedAt:now()};
    return {...result,followups,dailyResearch};
   })
   .finally(()=>{inFlight=null;});return inFlight;
 }
 async function tick(){
  try{await runOnce();}catch{last={status:'blocked-invalid-queue',checkedAt:now()};running=false;halted=true;}
  if(running){timer=setTimer(()=>{timer=null;void tick();},intervalMs);if(!keepAlive)timer?.unref?.();}
 }
 function start(){if(halted)throw Error('研究队列需核查后重启');if(running)return;running=true;void tick();}
 function wake(){if(!running||inFlight)return;if(timer!==null){clearTimer(timer);timer=null;}void tick();}
 async function stop(){running=false;if(timer!==null){clearTimer(timer);timer=null;}if(inFlight)await inFlight;}
 function status({lifecycleOnly=false}={}){
  if(lifecycleOnly)return {running,halted,inFlight:!!inFlight,last,researchOnly:true,canTrade:false,canNotify:false};
  let queue;try{queue=readStockObservationQueue(queueRoot,{now:now()});}catch{queue={status:'blocked-invalid-queue'};}
  let research={};if(jobOptions)try{research=readStockResearchStatus(jobOptions,{now});}catch{research={researchStatus:'blocked-invalid-archive'};}
  return {running,halted,inFlight:!!inFlight,last,queue,...research,researchOnly:true,canTrade:false,canNotify:false};
 }
 return {start,wake,runOnce,stop,status};
}
module.exports={createStockObservationMonitor,readStockResearchStatus};
