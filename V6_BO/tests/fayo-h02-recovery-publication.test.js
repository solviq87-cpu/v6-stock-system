'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createMarketRecovery}=require('../src/research/market-recovery');
const day='2026-11-20',next='2026-11-23',at=Date.parse('2026-11-23T16:00:00+08:00');
const data=(date,upLimit=1)=>({rows:[{date,knownAt:at,source:'fixture',upLimit}]});
function deferred(){let resolve;return {promise:new Promise(r=>resolve=r),resolve};}
test('H02 old-day collection is fenced before archive and projection',async()=>{
 let target=day,saves=0;const d=deferred();
 const r=createMarketRecovery({getDay:()=>target,clock:()=>at,collect:()=>d.promise,save:async()=>{saves++;return true;}});
 const p=r.tick();target=next;d.resolve(data(day));
 assert.deepEqual(await p,[]);assert.equal(saves,0);assert.equal(r.display().lastSuccessAt,null);
});
for(const initialReplica of [false,true])test('H02 role change fences public work: initial replica='+initialReplica,async()=>{
 let replica=initialReplica,saves=0;const d=deferred();
 const r=createMarketRecovery({getDay:()=>day,clock:()=>at,isReplica:()=>replica,replicaPublicReads:true,collect:()=>d.promise,save:async()=>{saves++;return true;}});
 const p=r.tick();replica=!replica;d.resolve(data(day));
 assert.deepEqual(await p,[]);assert.equal(saves,0);assert.equal(r.display().lastSuccessAt,null);
});
test('H02 failed archive never refreshes current success or cached history',async()=>{
 let clock=at,calls=0;
 const r=createMarketRecovery({getDay:()=>day,clock:()=>clock,collect:async()=>data(day,++calls),save:async()=>calls===1});
 await r.tick();const good=r.display().lastSuccessAt;clock+=3600000;await r.tick();
 assert.equal(r.display().lastSuccessAt,good);assert.equal(r.display().metrics.upLimit.value,1);assert.equal(r.rows(day)[0].upLimit,1);assert.equal(r.display().phase,'partial');
});
test('H02 archive receipt arriving after rollover cannot publish stale results',async()=>{
 let target=day;const started=deferred(),done=deferred();
 const r=createMarketRecovery({getDay:()=>target,clock:()=>at,collect:async()=>data(day),save:()=>{started.resolve();return done.promise;}});
 const p=r.tick();await started.promise;target=next;done.resolve(true);
 assert.deepEqual(await p,[]);assert.equal(r.display().lastSuccessAt,null);assert.deepEqual(r.rows(day),[]);
});
test('H02 one synchronous detail error does not cancel independently valid evidence',async()=>{
 let received=0;
 const r=createMarketRecovery({getDay:()=>day,clock:()=>at,collect:async()=>({rows:[{date:day,knownAt:at,upLimit:1,structurePools:[{date:day,source:'fixture',scope:'scope',knownAt:at,complete:true,totalCount:1,sealed:[{code:'600001',level:1}]}]}]}),save:async()=>true,
 readFlow:()=>{throw Error('offline');},readFlags:()=>{received++;return {day,code:'600001',aboveMa5:true,breakHigh:false,barSource:'fixture',barKnownAt:at};}});
 await r.tick();for(let i=0;i<20;i++)await Promise.resolve();
 assert.equal(received,1);assert.equal(r.display().closeWatch.items[0].aboveMa5,true);
});
test('H02 normal collection still coalesces readers and archives once',async()=>{
 let calls=0,saves=0;
 const r=createMarketRecovery({getDay:()=>day,clock:()=>at,collect:async()=>{calls++;return data(day);},save:async()=>{saves++;return true;}});
 await Promise.all([r.tick(),r.tick()]);
 assert.equal(calls,1);assert.equal(saves,1);assert.equal(r.display().lastSuccessAt,at);assert.equal(r.rows(day)[0].upLimit,1);
});

test('H02 structured archive receipt distinguishes fixed failure classes and requires a valid revision',()=>{
 const {archiveReceiptIssue,archiveWorkerIssue}=require('../src/research/market-collection-issue');
 assert.equal(archiveReceiptIssue(true),null);
 assert.equal(archiveReceiptIssue({ok:true,result:{revision:1}}),null);
 for(const malformed of [null,{},[],1,'true',{ok:true},{ok:true,result:{revision:0}},{ok:true,result:{revision:-1}},
  {ok:true,result:{revision:1.5}},{ok:true,result:{revision:1},error:'inconsistent'},{ok:true,result:{revision:1},code:'WORKSPACE_BUSY'}])
  assert.equal(archiveReceiptIssue(malformed),'MARKET_ARCHIVE_INVALID_RECEIPT');
 for(const [error,expected] of [
  [{httpStatus:413},'MARKET_ARCHIVE_CAPACITY'],[{httpStatus:403},'MARKET_ARCHIVE_AUTHORITY'],
  [{code:'WORKSPACE_AUTH_REVOKED'},'MARKET_ARCHIVE_AUTHORITY'],[{lockCode:'ACCOUNT_BUSY'},'MARKET_ARCHIVE_LOCK_BUSY'],
  [{lockCode:'ACCOUNT_LOCK_FAILED'},'MARKET_ARCHIVE_LOCK_FAILED'],[{message:'私有研究档案校验失败，请检查受控备份'},'MARKET_ARCHIVE_INTEGRITY'],
  [{code:'ENOSPC'},'MARKET_ARCHIVE_STORAGE_FULL'],[{code:'EDQUOT'},'MARKET_ARCHIVE_STORAGE_FULL'],
  [{code:'EACCES'},'MARKET_ARCHIVE_STORAGE_UNWRITABLE'],[{code:'EROFS'},'MARKET_ARCHIVE_STORAGE_UNWRITABLE'],
  [{code:'EIO'},'MARKET_ARCHIVE_STORAGE_IO'],
  [{code:'SHORTLINE_ARCHIVE_MEMORY_PRESSURE',httpStatus:503},'MARKET_ARCHIVE_MEMORY_PRESSURE'],
  [{code:'ERR_WORKER_OUT_OF_MEMORY'},'MARKET_ARCHIVE_WORKER_OUT_OF_MEMORY'],
  [{message:'synthetic private path'},'MARKET_ARCHIVE_REJECTED']]){
  assert.equal(archiveWorkerIssue(error),expected);
  assert.equal(archiveReceiptIssue({ok:false,code:expected,error:'synthetic secret'}),expected);
 }
 for(const code of ['WORKSPACE_BUSY','MARKET_ARCHIVE_WORKER_TIMEOUT','MARKET_ARCHIVE_WORKER_EXIT','MARKET_ARCHIVE_WORKER_START','MARKET_ARCHIVE_WORKER_ERROR'])
  assert.equal(archiveReceiptIssue({ok:false,code,httpStatus:503}),code);
 assert.equal(archiveReceiptIssue({ok:false,httpStatus:503,code:'synthetic private path'}),'MARKET_ARCHIVE_WORKER_UNAVAILABLE');
 assert.equal(archiveReceiptIssue({ok:false,httpStatus:413}),'MARKET_ARCHIVE_CAPACITY');
 assert.equal(archiveReceiptIssue(false),'MARKET_ARCHIVE_REJECTED');
});
test('H02 capacity rejection preserves old receipts and later valid archive clears the diagnostic',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-archive-recovery-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'market.json');let clock=at,target=day,reply={ok:true,result:{revision:1}},value=1;
 const opts={file,getDay:()=>target,clock:()=>clock,collect:async()=>({rows:[{date:target,knownAt:clock,source:'fixture',upLimit:value}]}),save:async()=>reply};
 const r=createMarketRecovery(opts);await r.tick();const first=r.display().lastSuccessAt;
 assert.equal(first,at);assert.equal(r.display().lastArchiveIssue,null);
 clock+=3600000;value=2;reply={ok:false,httpStatus:413,code:'MARKET_ARCHIVE_CAPACITY',error:'synthetic private path'};
 await r.tick();let view=r.display();assert.equal(view.lastAttemptIssue,'archive-failed');
 assert.equal(view.lastArchiveIssue,'MARKET_ARCHIVE_CAPACITY');assert.equal(view.lastSuccessAt,first);
 assert.equal(view.metrics.upLimit.value,1);assert.equal(r.rows(day)[0].upLimit,1);
 assert.ok(!fs.readFileSync(file,'utf8').includes('synthetic private path'));
 const replica=createMarketRecovery({...opts,isReplica:()=>true});assert.equal(replica.display().lastArchiveIssue,'MARKET_ARCHIVE_CAPACITY');
 target=next;assert.equal(r.display().lastArchiveIssue,null);target=day;
 clock=view.nextRetryAt;reply={ok:true,result:{revision:2}};await r.tick();
 view=r.display();assert.equal(view.lastArchiveIssue,null);assert.equal(view.lastAttemptIssue,null);
 assert.equal(view.lastSuccessAt,clock);assert.equal(view.metrics.upLimit.value,2);
});
test('H02 malformed successful-looking archive receipt cannot advance the public snapshot',async()=>{
 const r=createMarketRecovery({getDay:()=>day,clock:()=>at,collect:async()=>data(day),save:async()=>({ok:true,result:{revision:0}})});
 await r.tick();assert.equal(r.display().lastAttemptIssue,'archive-failed');
 assert.equal(r.display().lastArchiveIssue,'MARKET_ARCHIVE_INVALID_RECEIPT');
 assert.equal(r.display().lastSuccessAt,null);assert.deepEqual(r.rows(day),[]);assert.equal(r.display().metrics.upLimit,undefined);
});
test('H02 thrown archive capacity error is classified without exposing its original text',async()=>{
 const r=createMarketRecovery({getDay:()=>day,clock:()=>at,collect:async()=>data(day),save:async()=>{throw Object.assign(Error('synthetic private path'),{httpStatus:413});}});
 await r.tick();assert.equal(r.display().lastAttemptIssue,'archive-failed');assert.equal(r.display().lastArchiveIssue,'MARKET_ARCHIVE_CAPACITY');
 assert.equal(r.display().lastSuccessAt,null);assert.ok(!JSON.stringify(r.display()).includes('synthetic private path'));
});

test('H02 capacity telemetry follows only current durable receipts and never authorizes stale publication',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-capacity-recovery-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'market.json');let clock=at,target=day,value=1,reply={ok:true,result:{revision:1,archiveCapacityState:'critical'}};
 const opts={file,getDay:()=>target,clock:()=>clock,collect:async()=>({rows:[{date:target,knownAt:clock,source:'fixture',upLimit:value}]}),save:async()=>reply};
 const r=createMarketRecovery(opts);await r.tick();
 assert.equal(r.display().lastArchiveCapacityState,'critical');assert.equal(r.display().lastSuccessAt,at);
 assert.equal(createMarketRecovery({...opts,isReplica:()=>true}).display().lastArchiveCapacityState,'critical');
 clock+=3600000;value=2;reply={ok:false,httpStatus:413,code:'MARKET_ARCHIVE_CAPACITY',archiveCapacityState:'over-limit'};
 await r.tick();let d=r.display();assert.equal(d.lastArchiveCapacityState,'over-limit');
 assert.equal(d.lastArchiveIssue,'MARKET_ARCHIVE_CAPACITY');assert.equal(d.lastSuccessAt,at);assert.equal(d.metrics.upLimit.value,1);
 target=next;assert.equal(r.display().lastArchiveCapacityState,null);target=day;
 clock=d.nextRetryAt;reply={ok:false,code:'WORKSPACE_BUSY',archiveCapacityState:'over-limit'};
 await r.tick();d=r.display();assert.equal(d.lastArchiveCapacityState,null);assert.equal(d.lastSuccessAt,at);
 clock=d.nextRetryAt;reply={ok:false,httpStatus:503,code:'MARKET_ARCHIVE_MEMORY_PRESSURE',error:'synthetic private path'};
 await r.tick();d=r.display();assert.equal(d.lastArchiveIssue,'MARKET_ARCHIVE_MEMORY_PRESSURE');
 assert.equal(d.lastArchiveCapacityState,null);assert.equal(d.lastSuccessAt,at);assert.equal(d.metrics.upLimit.value,1);
 assert.ok(!JSON.stringify(d).includes('synthetic private path'));
 clock=d.nextRetryAt;reply={ok:false,httpStatus:503,code:'MARKET_ARCHIVE_WORKER_OUT_OF_MEMORY'};
 await r.tick();d=r.display();assert.equal(d.lastArchiveIssue,'MARKET_ARCHIVE_WORKER_OUT_OF_MEMORY');assert.equal(d.lastSuccessAt,at);
 clock=d.nextRetryAt;reply={ok:true,result:{revision:2,archiveCapacityState:'warning'}};await r.tick();
 assert.equal(r.display().lastArchiveCapacityState,'warning');assert.equal(r.display().lastSuccessAt,clock);assert.equal(r.display().metrics.upLimit.value,2);
});
test('H02 invalid archive success and unrecognized capacity strings do not become capacity evidence',async()=>{
 const r=createMarketRecovery({getDay:()=>day,clock:()=>at,collect:async()=>data(day),save:async()=>({ok:true,result:{revision:0,archiveCapacityState:'critical'}})});
 await r.tick();assert.equal(r.display().lastArchiveCapacityState,null);assert.equal(r.display().lastSuccessAt,null);
 const valid=createMarketRecovery({getDay:()=>day,clock:()=>at,collect:async()=>data(day),save:async()=>({ok:true,result:{revision:1,archiveCapacityState:'synthetic private path'}})});
 await valid.tick();assert.equal(valid.display().lastArchiveCapacityState,null);assert.equal(valid.display().lastSuccessAt,at);assert.ok(!JSON.stringify(valid.display()).includes('synthetic private path'));
});
test('H02 actual archive writer preserves legacy envelope and returns committed capacity on no-op replay',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-capacity-store-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const {saveRecoveredMarket}=await import('../src/research/shortline/store.mjs');
 const rows=[{date:day,knownAt:at,source:'fixture',upLimit:1}];
 const first=await saveRecoveredMarket(root,rows,day);assert.ok(first.revision>0);assert.equal(first.archiveCapacityState,'normal');
 const file=path.join(root,'research.json'),raw=fs.readFileSync(file,'utf8'),packet=JSON.parse(raw);
 assert.equal(packet.digest,crypto.createHash('sha256').update(JSON.stringify(packet.state)).digest('hex'));
 assert.equal(raw,JSON.stringify(packet));assert.equal(packet.state.market.find(x=>x.date===day).upLimit,1);
 const again=await saveRecoveredMarket(root,rows,day);assert.equal(again.revision,first.revision);assert.equal(again.archiveCapacityState,'normal');assert.equal(fs.readFileSync(file,'utf8'),raw);
});

test('H02 memory pressure keeps only measured resource fields and clears on recovery and day change',async()=>{
 const {safeMemoryPressure,receiptMemoryPressure}=require('../src/research/shortline-archive-capacity');
 const bytes=83234527,M=1024*1024;
 const raw={bytes,stage:'read',availableBytes:4*bytes+64*M,heapBytes:3*bytes+64*M-1,privatePath:'/private/no-leak',heapRequiredBytes:0};
 const pressure=safeMemoryPressure(raw);
 assert.equal(pressure.heapRequiredBytes,3*bytes+64*M);assert.equal(pressure.privatePath,undefined);
 for(const v of [null,{},[],{...raw,stage:'unknown'},{...raw,bytes:1},{...raw,heapBytes:'0'},{...raw,availableBytes:-1},{...raw,heapBytes:3*bytes+64*M}])assert.equal(safeMemoryPressure(v),null);
 assert.equal(receiptMemoryPressure({ok:true,archiveMemoryPressure:raw}),null);
 let target=day,clock=at,reply={ok:false,httpStatus:503,code:'MARKET_ARCHIVE_MEMORY_PRESSURE',archiveMemoryPressure:raw,error:'/private/no-leak'};
 const r=createMarketRecovery({getDay:()=>target,clock:()=>clock,collect:async()=>data(target),save:async()=>reply});
 await r.tick();assert.deepEqual(r.display().lastArchiveMemoryPressure,pressure);assert.equal(r.display().lastSuccessAt,null);
 assert.ok(!JSON.stringify(r.display()).includes('/private/'));
 target=next;assert.equal(r.display().lastArchiveMemoryPressure,null);target=day;
 clock+=3600000;reply={ok:true,result:{revision:2}};await r.tick();
 assert.equal(r.display().lastArchiveMemoryPressure,null);assert.equal(r.display().lastSuccessAt,at);
});
