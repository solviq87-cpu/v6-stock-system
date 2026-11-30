'use strict';

const {readAssistantPreferences,assistantSubscription}=require('../core/investment-assistant-preferences');
const {reviewRecommendationEvidence}=require('../core/recommendation-evidence-review');

function freeze(value){
 if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}
 return value;
}
function read(callback){
 const value=callback();
 if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});throw Error('synchronous original source required');}
 return value;
}
const instant=value=>Number.isSafeInteger(value)&&value>0&&value<=8e15;

// Only the existing ordinary holding-wash observation uses this boundary.
// The adjacent distribute warning keeps its independent risk path. Neither
// the pattern score nor a preference match creates an approved opportunity.
function createWashObservationNotice({purpose,source,configured,readSource,readConfiguration,readHoldings,isAuthorized,clock}={}){
 let original,signature,createdAt,lastClock=0,text='',blocked=null,requiresConfigured=configured===true;
 const deny=reason=>blocked||(blocked=Object.freeze({ok:false,reason,why:'原持仓洗盘观察已暂停：'+reason}));
 try{
  original=freeze(structuredClone(source));signature=JSON.stringify(original);createdAt=read(clock);
  if(purpose!=='holding-wash-observation'||typeof configured!=='boolean'||
   !/^\d{6}$/.test(original?.code||'')||typeof original.name!=='string'||
   !Array.isArray(original.rows)||original.rows.length<15||original.rows.length>30||
   original.result?.verdict!=='wash'||!Array.isArray(original.result.reasons))throw Error('original wash scope unavailable');
  const reasons=original.result.reasons.filter(row=>row.side==='wash').map(row=>row.text).slice(0,2).join('；');
  text=`═══ 🧹 持仓历史形态观察·疑似洗盘 ═══\n${original.name}(${original.code})\n数据日期 ${original.row.researchEvidence.tradeDate} · 来源 ${original.row.researchEvidence.source}\n判定：洗盘（得分 +${original.result.score}）\n依据：${reasons||'缩量回踩、下方有承接'}\n历史形态观察，不代表当前交易指令。`;
 }catch{deny('original-wash-scope-unavailable');}

 function preferences(holdings){
  const current=read(readConfiguration);
  if(!current||typeof current.configured!=='boolean'||current.configured!==(current.preferences!==undefined))
   return deny('saved-settings-unavailable');
  if(!current.configured)return requiresConfigured?deny('saved-settings-removed'):{ok:true};
  requiresConfigured=true;
  const selected=readAssistantPreferences(current.preferences);
  if(!selected.schedule.monitor)return deny('ordinary-monitor-disabled');
  const match=assistantSubscription(selected,{center:'portfolio',kind:'summary',codes:[original.code],holdings,
   contentCategories:['stock','portfolio'],authorization:{authorized:true,allowHoldings:true}});
  return match.matches===true?{ok:true}:deny(match.reason);
 }
 function beforeSend(){
  if(blocked)return blocked;
  try{
   const now=read(clock);
   if(!instant(createdAt)||!instant(now)||now<createdAt||now<lastClock)return deny('original-observation-clock-invalid');
   lastClock=now;
   if(read(isAuthorized)!==true)return deny('original-private-window-unavailable');
   const holdings=read(readHoldings);
   if(!Array.isArray(holdings)||!holdings.includes(original.code))return deny('original-held-symbol-unavailable');
   const selection=preferences(holdings);if(!selection.ok)return selection;
   const current=read(readSource);
   if(!current||JSON.stringify(current)!==signature)return deny('original-wash-source-changed');
   // Reuse the original dated-observation review. Cache refresh intervals are
   // not notification TTLs and never renew this frozen evidence's timestamp.
   if(reviewRecommendationEvidence(original.row,{purpose:'dated-observation',now:createdAt}).canObserve!==true||
    reviewRecommendationEvidence(original.row,{purpose:'dated-observation',now}).canObserve!==true)
    return deny('original-dated-observation-unavailable');
   if(read(isAuthorized)!==true)return deny('original-private-window-unavailable');
   const latestHoldings=read(readHoldings);
   if(!Array.isArray(latestHoldings)||!latestHoldings.includes(original.code))return deny('original-held-symbol-unavailable');
   return preferences(latestHoldings);
  }catch{return deny('original-wash-observation-unavailable');}
 }
 return Object.freeze({text,beforeSend});
}

module.exports={createWashObservationNotice};
