'use strict';

const {randomUUID}=require('node:crypto');
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const {readAssistantPreferences}=require('../core/investment-assistant-preferences');
const instant=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const counter=value=>Number.isSafeInteger(value)&&value>=0;
function synchronous(value){
  if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});return false;}
  return true;
}

// A single explicit editor request, not a classified assistant event. It has
// no automatic priority, investment approval or retry authority. The original
// private queue still owns transport, spacing, quotas and uncertain outcomes.
function createManualNoteRequest({createdAt,authorized,readConfiguration,readAuthority,
  privateReady,clock=Date.now,record,isUnknown}={}){
  const requestId=randomUUID();
  let captured=null,denied=null,lastClock=createdAt,admission=null,terminal=null;
  const deny=reason=>denied||(denied=Object.freeze({ok:false,reason,why:
    reason==='manual-note-paused'?'通知总开关已暂停，本条未发送。':'本条通知的权限、配置或私密通道已变化，未发送。'}));
  if(!instant(createdAt)||[authorized,readConfiguration,readAuthority,privateReady,clock,record,isUnknown]
    .some(value=>typeof value!=='function'))deny('manual-note-authority-unavailable');

  function readCurrent(){
    const now=clock();
    if(!synchronous(now)||!instant(now)||now<createdAt||now<lastClock)return deny('manual-note-clock-invalid');
    lastClock=now;
    const editor=authorized(),ready=privateReady();
    if(!synchronous(editor)||editor!==true||!synchronous(ready)||ready!==true)
      return deny('manual-note-editor-or-channel-unavailable');
    const config=readConfiguration(),authority=readAuthority();
    if(!synchronous(config)||!config||typeof config!=='object'||Array.isArray(config)||
      typeof config.configured!=='boolean'||!counter(config.revision)||
      config.configured!==(config.preferences!==undefined)||
      !synchronous(authority)||!authority||typeof authority!=='object'||Array.isArray(authority)||
      !counter(authority.revision)||!counter(authority.epoch)||authority.revision!==config.revision)
      return deny('manual-note-authority-unavailable');
    const channel=authority.channel;
    if(!channel||typeof channel.id!=='string'||!channel.id||typeof channel.secret!=='string'||!counter(channel.revision))
      return deny('manual-note-channel-unavailable');
    if(config.configured&&!readAssistantPreferences(config.preferences).enabled)return deny('manual-note-paused');
    // Route secrets remain inside this request closure. Receipts contain no
    // token, channel, arbitrary body or fingerprint derived from a secret.
    const binding=JSON.stringify([config.revision,config.configured,authority.epoch,channel.id,channel.secret,channel.revision]);
    if(captured===null)captured=binding;
    else if(binding!==captured)return deny('manual-note-authority-changed');
    return {ok:true};
  }
  function beforeSend(){
    if(denied)return denied;
    try{
      const first=readCurrent();if(!first.ok)return first;
      // Readers and editor checks can change authority while executing. Read
      // the same original binding again before allowing the native attempt.
      const second=readCurrent();if(!second.ok)return second;
      const editor=authorized(),now=clock();
      if(!synchronous(editor)||editor!==true||!synchronous(now)||!instant(now)||now<lastClock)
        return deny('manual-note-editor-or-clock-unavailable');
      lastClock=now;
      return {ok:true};
    }catch{return deny('manual-note-authority-unavailable');}
  }
  const result=(status,extra={})=>Object.freeze({ok:['queued','accepted','unknown'].includes(status),status,requestId,purpose:'editor-manual-note',
    automaticClassification:false,private:true,gatewayAccepted:status==='accepted'?true:
      ['blocked','rejected'].includes(status)?false:null,receiverConfirmed:false,...extra});
  function emit(status){
    let at=null;try{const value=clock();if(instant(value)&&value>=createdAt)at=value;}catch{}
    const receipt=Object.freeze({schemaVersion:1,requestId,createdAt,at,status,
      purpose:'editor-manual-note',automaticClassification:false,private:true,
      gatewayAccepted:status==='accepted'?true:['blocked','rejected'].includes(status)?false:null,receiverConfirmed:false});
    try{record(receipt);}catch{}
    return receipt;
  }
  function admit(sent){
    if(admission)return admission;
    // The current native sender reports through a Promise, after this call.
    // Preserve monotonic state if a future native callback returns earlier:
    // actual acceptance or uncertainty cannot be downgraded by a local return.
    const status=terminal?.status||(sent===true?'queued':'blocked');
    if(!terminal)emit(status);
    admission=result(status,status==='blocked'?{error:denied?.why||'原推送门禁未通过，本条未发送。',
      reason:denied?.reason||'original-sender-blocked'}:status==='rejected'?{
      error:'网关明确拒绝，本条未获受理。',reason:'original-gateway-rejected'}:{});
    return admission;
  }
  function onReceipt(receipt){
    if(terminal||admission?.status==='blocked')return;
    let status='unknown';
    try{
      const uncertain=isUnknown(receipt?.msg);
      if(receipt?.localReview&&receipt.localReview.ok!==true)status='blocked';
      else if(!synchronous(uncertain)||typeof uncertain!=='boolean'||receipt?.status==='unknown'||uncertain)status='unknown';
      else if(receipt?.ok===true&&(receipt.status===undefined||receipt.status==='accepted'))status='accepted';
      else if(receipt?.ok===false&&(receipt.status===undefined||receipt.status==='rejected')&&
        typeof receipt.msg==='string'&&receipt.msg.trim())status='rejected';
    }catch{}
    terminal=emit(status);
  }
  beforeSend();
  return Object.freeze({requestId,beforeSend,admit,onReceipt});
}

module.exports={createManualNoteRequest};
