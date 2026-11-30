'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {beginAssistantDeliveryHistory:begin,appendAssistantDeliveryHistory:append}=require('../../src/server/assistant-delivery-history');
const {normalizeAssistantDispatchPolicy}=require('../../src/server/investment-assistant-runtime');
const {normalizeRecord}=require('../../src/server/assistant-dispatch-index');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const AT=Date.parse('2026-11-20T08:50:00+08:00');
function dataset(count=40){
  let index={version:1,day:'2026-11-20',entries:{}},history=begin({index,at:AT}).history;
  const all=[];
  for(let n=0;n<count;n++){
    const createdAt=AT+Math.floor(n/5)*86400000+(n%5)*1000+1,day=new Date(createdAt+28800000).toISOString().slice(0,10);
    const reportKey=['premarket','auction','noon','close','evening'][n%5],eventId=hash('investment-assistant:'+day+':'+reportKey),messageId=hash('query:'+eventId),expiresAt=createdAt+300000;
    const policy=normalizeAssistantDispatchPolicy({decision:'allow',ruleVersion:'isolated-query-v1',sourceKind:'repository-rule-catalog',eventId,
      sourceMessageId:messageId,category:'B',priority:'P3',expiresAt,privacy:'private',reasonCodes:[],
      sourcePolicy:{schemaVersion:1,messageId,category:'B01',priority:'P3',generatedAt:createdAt,expiresAt,eventId,eventVersion:1,phase:'first',
        severity:'info',privateChannel:true,sensitiveKind:'private',bypassOrdinaryQuota:false,urgent:false,purpose:'report'},
      deliveryScope:{schemaVersion:1,userId:'PRIVATE_OWNER_SENTINEL',accountId:'PRIVATE_ACCOUNT_SENTINEL',eventVersion:1,change:'first'}},eventId,createdAt);
    let row=normalizeRecord({schemaVersion:1,eventId,messageId,reportKey,day,createdAt,at:createdAt,expiresAt,sourceRefs:[],policy,
      gatewayAccepted:null,receiverConfirmed:false,sequence:1,status:'queued',reason:'queued'});
    assert.ok(row);
    for(const [status,reason,accepted] of [['queued','queued',null],['sending','dispatch-persisted',null],
      [n%2?'gateway-accepted':'unknown',n%2?'gateway-accepted':'transport-unknown',n%2?true:null]]){
      if(status!=='queued')row={...row,sequence:row.sequence+1,at:row.at+1,status,reason,gatewayAccepted:accepted};
      const next={version:1,day,entries:{...(index.day===day?index.entries:{}),[eventId]:row}};
      const changed=append(history,{previousIndex:index,nextIndex:next,record:row,at:row.at,expected:{revision:history.revision,digest:history.digest}});
      assert.equal(changed.ok,true,changed.reason);history=changed.history;index=changed.index;all.push(row);
    }
  }
  return {history,index,all};
}

module.exports={dataset,AT};
