'use strict';

const {readAssistantPreferences,assistantSubscription}=require('../core/investment-assistant-preferences');

function freeze(value){
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))freeze(child);
    Object.freeze(value);
  }
  return value;
}

// The actual review builder supplies this envelope. It describes its original
// mixed body and source inputs, never a new rule/source/strategy approval.
function createReviewProducerNotice({report,manual=false,readConfiguration,readCurrentReport,readState,isAuthorized,clock}={}){
  let original,signature,createdAt,createdDay,text='',blocked=null,requireConfigured=false,lastClock=0;
  const deny=reason=>blocked||(blocked=Object.freeze({ok:false,reason,why:'原收盘复盘已暂停：'+reason}));
  try{
    original=freeze(structuredClone(report));signature=JSON.stringify(original);createdAt=clock();createdDay=readState().today;
    if(typeof original.text!=='string'||!original.text.trim()||!/^\d{8}$/.test(original.source?.review?.date||'')||
      !Array.isArray(original.source.review.items)||!Array.isArray(original.contentCategories))throw Error('unknown review');
    text=manual&&original.source.review.date!==createdDay
      ?'📌 补发 · 数据日 '+original.source.review.date+'\n'+original.text:original.text;
  }catch{deny('original-review-unavailable');}

  function preferences(){
    const current=readConfiguration();
    if(!current||typeof current.configured!=='boolean'||current.configured!==(current.preferences!==undefined))
      return deny('saved-settings-unavailable');
    if(!current.configured)return requireConfigured?deny('saved-settings-removed'):{ok:true};
    requireConfigured=true;
    const selected=readAssistantPreferences(current.preferences);
    if(!selected.schedule.close.enabled)return deny('close-report-disabled');
    const allowed=assistantSubscription(selected,{center:'market',kind:'summary',
      contentCategories:original.contentCategories,codes:[],sectors:[],authorization:{authorized:true}});
    return allowed.matches===true?{ok:true}:deny(allowed.reason||'review-subscription-mismatch');
  }
  function beforeSend(){
    if(blocked)return blocked;
    try{
      const now=clock();
      if(!Number.isSafeInteger(createdAt)||createdAt<=0||!Number.isSafeInteger(now)||now<createdAt||now<lastClock)
        return deny('original-review-clock-invalid');
      lastClock=now;
      if(isAuthorized()!==true)return deny('original-private-authority-unavailable');
      const selected=preferences();if(!selected.ok)return selected;
      const state=readState(),dataDay=original.source.review.date;
      if(state?.today!==createdDay||state.held!==false)return deny('original-review-day-or-state-changed');
      if(manual){
        if(dataDay!==state.dataDay&&dataDay!==state.today)return deny('original-manual-review-date-misaligned');
      }else if(dataDay!==state.today||state.automaticWindow!==true)
        return deny('original-automatic-review-date-or-window-changed');
      if(!original.source.review.items.length&&state.confirmedEmpty!==true)
        return deny('original-empty-review-unconfirmed');
      if(JSON.stringify(readCurrentReport())!==signature)return deny('original-review-body-or-inputs-changed');
      if(isAuthorized()!==true)return deny('original-private-authority-unavailable');
      return preferences();
    }catch{return deny('original-review-recheck-unavailable');}
  }
  return Object.freeze({text,beforeSend});
}

module.exports={createReviewProducerNotice};
