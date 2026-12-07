'use strict';
const {aShareCalendarDate,isAShareCalendarDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const stamp=at=>Number.isSafeInteger(at)&&at>0&&at<=MAX_MARKET_INSTANT;
const dayOfSession=(s,at)=>{
 const day=aShareCalendarDate(at),declared=s?.day;
 if(declared==null)return day; // legacy injected adapters did not return day
 const normalized=typeof declared==='string'?declared.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'):null;
 return isAShareCalendarDate(normalized)&&normalized===day?day:null;
};
const activePhase=s=>s?.openDay===true&&(s.minute>=570&&s.minute<690||s.minute>=780&&s.minute<897);
const {nextReviewSlot}=require('../core/pick-review-horizons');
const {validRadarDemand}=require('../core/radar-review-demand');
const {digest}=require('../core/research-workspace-store');
const {noticeAuthorityVersion}=require('../research/shortline-notice-scheduler');
const minute=60000,successCooldown=6*60*minute;
function historyReceipt(reply,due){
 if(reply?.ok===false&&reply.code==='WORKSPACE_BUSY')return 'busy';
 if(reply?.ok===false&&([401,403].includes(reply.httpStatus)||['WORKSPACE_AUTH_REVOKED','WORKSPACE_AUTHORIZATION'].includes(reply.code)))return 'denied';
 const result=reply?.result,stock=result?.stock,workspace=result?.workspace;
 if(reply?.ok===true&&stock?.symbol===due.symbol&&(stock.code==null||stock.code===due.symbol)&&stock.provider===due.provider&&
    (stock.source==null||stock.source===due.provider)&&stock.priceBasis==='unadjusted'&&
    workspace?.status==='saved'&&typeof workspace.runId==='string'&&/^[a-f0-9]{64}$/.test(workspace.runId))return 'saved';
 return 'failed';
}
function createDailyPickRuntime({enabled,session,decision,job,collect,indices=()=>[],options,now=Date.now}){
 const attempts=new Map();
 let flight=null,lastKey=null,cursor='',lastSweep=0,prioritySlot=0,lastClock=0,radarCursor=null,preferRadar=false;
 async function sweep(){
   const epoch=noticeAuthorityVersion(),at=now();
   if(!stamp(at)||at<lastClock||!enabled())return;
   const s=session(at),day=dayOfSession(s,at),active=activePhase(s);
   if(!s||typeof s.openDay!=='boolean'||s.calendarKnown===false||!day)return;
   lastClock=at;
   const current=()=>{try{
    const time=now(),live=session(time);
    if(!stamp(time)||time<lastClock||!live||typeof live.openDay!=='boolean'||live.calendarKnown===false||
     dayOfSession(live,time)!==day||activePhase(live)!==active||live.openDay!==s.openDay)return false;
    lastClock=time;
    return epoch===noticeAuthorityVersion()&&enabled()&&epoch===noticeAuthorityVersion();
   }catch{return false;}};
   if(!current())return;
   if(active){
    const board=await decision();
    if(!current()||board?.sessionOpen!==true||board.day!==day)return;
    const {controlInputs,selectedInputs}=require('../core/daily-pick-review');
    const key=digest([board.day,board.weather.status,board.ruleVersion,board.ruleFingerprint||null,board.scan,board.reviewStudy||null,board.cards.map(selectedInputs),(board.reviewControls||[]).map(controlInputs)]);
    if(key===lastKey)return;
    const result=await job({...options(),action:'daily-pick-freeze',board,guardWorkspaceWrite:true},{authorize:current});
    if(!result.ok)throw Error('当次选股尚未冻结');
    if(current())lastKey=key;
   }else if(at-lastSweep>=60000){
    const config=options();
    const result=await job({...config,action:'daily-pick-update',after:cursor,prioritySlot,through:aShareCalendarDate(at),indexSeries:indices(),guardWorkspaceWrite:true,...(config.radarRoot?{radarReviewCursor:radarCursor}:{})},{authorize:current});
    if(!result.ok)throw Error('到期观察尚未补齐');
    if(!current())return;
    if(!result.result||typeof result.result!=='object')throw Error('到期观察回执无效');
    if(result.result.day!=null&&(!isAShareCalendarDate(result.result.day)||result.result.day>day))throw Error('到期观察日期超出请求范围');
    if(result.result.backlog)cursor=result.result.day||'';
    prioritySlot=nextReviewSlot(prioritySlot);lastSweep=at;
    for(const [key,attempt] of attempts)if(attempt.expires<=at)attempts.delete(key);
    const radar=config.radarRoot&&validRadarDemand(result.result.radarReview,{day,now:lastClock})?result.result.radarReview:null;
    const keyOf=row=>row.provider+'/'+row.symbol;
    const eligible=row=>typeof row?.symbol==='string'&&/^[0-9]{6}$/.test(row.symbol)&&['eastmoney','tencent'].includes(row.provider)&&
     (attempts.get(keyOf(row))?.retryAt??0)<=at;
    const original=Array.isArray(result.result.needed)?result.result.needed.find(eligible):null;
    const radarDue=radar?.needed.find(eligible);
    // Stay on a page while any demand is still eligible. Move on only when
    // its available candidates were handled, cooled down or no longer needed.
    if(radar&&!radarDue)radarCursor=radar.nextCursor;
    // Fair sharing of the original single collection slot; the same source/code
    // uses the same retry state, including when both streams request it.
    const distinct=original&&radarDue&&keyOf(original)!==keyOf(radarDue);
    const due=distinct&&preferRadar?radarDue:original||radarDue;
    if(distinct&&due&&collect)preferRadar=!preferRadar;
    if(due&&collect&&current()){
     const key=due.provider+'/'+due.symbol;
     let status='failed';
     try{
      const reply=await collect(due,{authorize:current});
      status=current()?historyReceipt(reply,due):'denied';
     }finally{
      const finished=now();
      // A busy worker admitted no request. A missing/mismatched receipt is a
      // failed collection even when the worker's transport envelope says OK.
      const failureDelay=status==='failed'?Math.min(60*minute,Math.max(5*minute,(attempts.get(key)?.failureDelay||0)*2)):0;
      const delay=status==='saved'?successCooldown:status==='busy'?minute:status==='denied'?30*minute:failureDelay;
      if(stamp(finished)&&finished>=at&&current())attempts.set(key,{retryAt:finished+delay,expires:finished+successCooldown,failureDelay});
     }
     return {collection:status};
    }
   }
 }
 function tick(){
  if(!enabled())return Promise.resolve();
  if(!flight)flight=Promise.resolve().then(sweep).finally(()=>{flight=null;});
  return flight;
 }
 return {tick};
}
module.exports={createDailyPickRuntime};
