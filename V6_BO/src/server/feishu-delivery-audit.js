'use strict';

// Metadata only for the original sender and original pushlog. This module has
// no transport, persistence, retry, recipient lookup or sending authority.
const MAX_EVENTS=8;
const MAX_ATTEMPTS=3;
const integer=value=>Number.isSafeInteger(value)&&value>=0?value:null;
const instant=value=>Number.isSafeInteger(value)&&value>0&&value<=8640000000000000?value:null;
const outcomes=new Set(['accepted','rejected','unknown']);

function createFeishuDeliveryAudit({recipientClass,channelRevision,authority,capturedAt,clock}={}){
 if(!['private','public'].includes(recipientClass)||typeof clock!=='function')throw TypeError('invalid Feishu audit scope');
 const binding=Object.freeze({schemaVersion:1,recipientClass,channelRevision:integer(channelRevision),
  authorityRevision:integer(authority?.revision),authorityEpoch:integer(authority?.epoch),capturedAt:instant(capturedAt)});
 let attempts=0,truncated=false;
 const events=[];
 const time=()=>{try{return instant(clock());}catch{return null;}};
 function record(phase,attemptNo,gatewayStatus){
  const outcome=outcomes.has(gatewayStatus)?gatewayStatus:null;
  const event=Object.freeze({...binding,phase,attemptNo,at:time(),gatewayStatus:phase==='receipt'?outcome:null,
   queueOutcome:phase==='settled'?outcome:null,receiverConfirmed:false});
  if(events.length<MAX_EVENTS)events.push(event);else truncated=true;
  return event;
 }
 const snapshot=()=>Object.freeze({...binding,attemptCount:attempts,truncated,receiverConfirmed:false,
  events:Object.freeze(events.map(event=>Object.freeze({...event})))});
 return Object.freeze({
  attempt(){if(attempts>=MAX_ATTEMPTS){truncated=true;return null;}attempts++;record('attempt',attempts,null);return attempts;},
  receipt(attemptNo,gatewayStatus){
   if(!Number.isSafeInteger(attemptNo)||attemptNo<1||attemptNo>attempts)return null;
   return record('receipt',attemptNo,gatewayStatus);
  },
  settle(gatewayStatus){record('settled',attempts||null,gatewayStatus);return snapshot();},
  snapshot
 });
}

module.exports={MAX_EVENTS,MAX_ATTEMPTS,createFeishuDeliveryAudit};
