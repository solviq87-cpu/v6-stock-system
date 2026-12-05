'use strict';
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {nextReviewSlot}=require('../core/pick-review-horizons');
const {digest}=require('../core/research-workspace-store');
const {noticeAuthorityVersion}=require('../research/shortline-notice-scheduler');
const minute=60000,successCooldown=6*60*minute;
function historyReceipt(reply,due){
 if(reply?.ok===false&&reply.code==='WORKSPACE_BUSY')return 'busy';
 if(reply?.ok===false&&([401,403].includes(reply.httpStatus)||['WORKSPACE_AUTH_REVOKED','WORKSPACE_AUTHORIZATION'].includes(reply.code)))return 'denied';
 const result=reply?.result,stock=result?.stock,workspace=result?.workspace;
 if(reply?.ok===true&&stock?.symbol===due.symbol&&stock.provider===due.provider&&stock.priceBasis==='unadjusted'&&
    workspace?.status==='saved'&&typeof workspace.runId==='string'&&/^[a-f0-9]{64}$/.test(workspace.runId))return 'saved';
 return 'failed';
}
function createDailyPickRuntime({enabled,session,decision,job,collect,indices=()=>[],options,now=Date.now}){
 const attempts=new Map();
 let flight=null,lastKey=null,cursor='',lastSweep=0,prioritySlot=0;
 async function sweep(){
   const epoch=noticeAuthorityVersion(),current=()=>epoch===noticeAuthorityVersion()&&enabled()&&epoch===noticeAuthorityVersion();
   if(!current())return;
   const at=now(),s=session(at),active=s.openDay&&(s.minute>=570&&s.minute<690||s.minute>=780&&s.minute<897);
   if(active){
    const board=await decision();
    if(!current()||!board.sessionOpen)return;
    const {controlInputs,selectedInputs}=require('../core/daily-pick-review');
    const key=digest([board.day,board.weather.status,board.ruleVersion,board.ruleFingerprint||null,board.scan,board.reviewStudy||null,board.cards.map(selectedInputs),(board.reviewControls||[]).map(controlInputs)]);
    if(key===lastKey)return;
    const result=await job({...options(),action:'daily-pick-freeze',board,guardWorkspaceWrite:true},{authorize:current});
    if(!result.ok)throw Error('当次选股尚未冻结');
    if(current())lastKey=key;
   }else if(at-lastSweep>=60000){
    const result=await job({...options(),action:'daily-pick-update',after:cursor,prioritySlot,through:aShareCalendarDate(at),indexSeries:indices(),guardWorkspaceWrite:true},{authorize:current});
    if(!result.ok)throw Error('到期观察尚未补齐');
    if(!current())return;
    if(result.result.backlog)cursor=result.result.day||'';
    prioritySlot=nextReviewSlot(prioritySlot);lastSweep=at;
    for(const [key,attempt] of attempts)if(attempt.expires<=at)attempts.delete(key);
    const due=result.result.needed?.find(row=>typeof row?.symbol==='string'&&/^[0-9]{6}$/.test(row.symbol)&&['eastmoney','tencent'].includes(row.provider)&&
     (attempts.get(row.provider+'/'+row.symbol)?.retryAt??0)<=at);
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
      if(current())attempts.set(key,{retryAt:finished+delay,expires:finished+successCooldown,failureDelay});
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
