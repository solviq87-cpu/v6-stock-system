'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {verifiedRows}=require('../src/core/fund-history-cache');
const {readLhbPages}=require('../src/core/lhb-evidence');
const day='2026-11-30',at=Date.parse(day+'T16:00:00+08:00');
const raw={date:day,source:'eastmoney',main:0,fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',retrievedAt:at,sourceTimestamp:null};
test('existing fund cache rejects invalidated or falsely authoritative original receipts',()=>{
 assert.equal(verifiedRows([raw],{day,now:at,code:'600001'})[0].main,0);
 for(const patch of [{retracted:true},{revoked:true},{withdrawn:true},{sourceConflict:true},{testSample:true},{canTrade:true},{verifiedLive:true},{fundsStatus:'expired'},{evidenceStatus:'conflict'},{supersededAt:at}]){
  assert.equal(verifiedRows([{...raw,...patch}],{day,now:at,code:'600001'}),null,JSON.stringify(patch));
 }
});
test('same-day LHB cannot dispatch before close or mistake an unfinished day for a disclosure',async()=>{
 let calls=0;
 await assert.rejects(readLhbPages(day,{clock:()=>Date.parse(day+'T14:59:59+08:00'),request:async()=>{calls++;throw Error('should not request');}}),/尚未成熟/);
 assert.equal(calls,0);
});
