'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {projectCninfoTitle,disclosureTitleDemand}=require('../src/core/fayo-e3-evidence-bridge');
const t=Date.parse('2026-11-30T18:00:00+08:00');
function opts(extra={}){
 const bytes=Buffer.from(JSON.stringify({announcements:[{secCode:'003025',announcementId:'123',announcementTitle:'回购进展公告',adjunctUrl:'finalpage/2026-11-30/123.PDF',announcementTime:t-3600000,...extra}]}));
 const rawSha256=createHash('sha256').update(bytes).digest('hex');
 return {pages:[{page:1,receivedAt:t-1000,bytes}],query:{code:'003025',start:'2026-11-30',end:'2026-11-30',now:t},id:'123',maxAgeMs:86400000,permitResearch:()=>true,archiveReceiptFor:()=>({sourceId:'cninfo',rawSha256,receiptId:'original-receipt-123',receivedAt:t-1000,recordedAt:t,validUntil:t+86400000})};
}
test('E1 scope is declared title only, not an operating fact',()=>{const r=projectCninfoTitle(opts());assert.equal(r.records.length,1);assert.equal(r.demand.factKey,'source-declared-disclosure-title');assert.equal(r.records[0].subject,'CN:003025');assert.equal(r.records[0].value,'回购进展公告');assert.equal(r.records[0].observedAt,t-3600000);assert.equal(r.records[0].knownAt,t-1000);assert.equal(r.operatingFactConfirmed,false);assert.equal(r.dispatchAllowed,false);assert.equal(r.reason,'E1_RECEIPT_VERIFICATION_REQUIRED');});
test('permission is strict, absent/false/throw/async denies',()=>{for(const permitResearch of [undefined,()=>false,()=>{throw Error('deny');},async()=>true])assert.equal(projectCninfoTitle({...opts(),permitResearch}).reason,'SOURCE_PERMISSION_UNVERIFIED');});
test('unknown and midnight times cannot be converted to exact publication',()=>{for(const announcementTime of [null,Date.parse('2026-11-30T00:00:00+08:00')])assert.equal(projectCninfoTitle(opts({announcementTime})).reason,'SOURCE_TIME_OR_VALUE_UNQUALIFIED');});
test('receipt must bind exact bytes, source, timestamp and expiry',()=>{const o=opts(),base=o.archiveReceiptFor();for(const x of [{rawSha256:'a'.repeat(64)},{sourceId:'sse-disclosure'},{receivedAt:t-1001},{recordedAt:t+1},{validUntil:t},{receiptId:''}])assert.equal(projectCninfoTitle({...o,archiveReceiptFor:()=>({...base,...x})}).reason,'ARCHIVE_RECEIPT_UNBOUND');});
test('missing and conflict cannot create an observed record',()=>{assert.equal(projectCninfoTitle({...opts(),id:'999'}).records.length,0);const o=opts(),p=opts({announcementTitle:'不同标题'});assert.equal(projectCninfoTitle({...o,pages:[o.pages[0],{...p.pages[0],page:2}]}).records.length,0);});
test('demand rejects unresolved identifiers and single-group promotion',()=>{assert.throws(()=>disclosureTitleDemand({code:'茅台',id:'123',maxAgeMs:1}));assert.throws(()=>disclosureTitleDemand({code:'003025',id:'123',maxAgeMs:1,minimumGroups:1}));});
