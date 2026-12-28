'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createSegmentedAuditStore}=require('../src/core/segmented-audit-store');
const {createPaperApplicationService}=require('../src/core/paper-application-service');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-receipt-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'ledger.json');
 return {file,store:createSegmentedAuditStore(file)};
}
test('扫描写入锁覆盖核对与提交，回调不能改写历史或重用已释放的提交权限',t=>{
 const {file,store}=fixture(t);
 const original=store.append({detail:{value:1}});
 let save;
 store.scanAndAppend({visit:e=>{e.detail.value=7;}},(r,commit)=>{
  save=commit;
  assert.equal(r.total,1);
  assert.throws(()=>createSegmentedAuditStore(file).append({detail:2}),e=>e.lockCode==='ACCOUNT_BUSY');
  assert.equal(commit({detail:3}).sequence,2);
  assert.equal(commit({detail:4}).sequence,3);
 });
 assert.throws(()=>save({detail:5}),/事务已结束/);
 const {total,events}=createSegmentedAuditStore(file).read();
 assert.equal(total,3);assert.deepEqual(events[0],original);
 assert.deepEqual(events.map(e=>e.detail),[{value:1},3,4]);
});
for(const kind of ['index','archive','absent'])test('核对后替换 '+kind+' 立即拒绝追加',t=>{
 const {store,file}=fixture(t);
 if(kind!=='absent')store.append({a:1});
 if(kind==='archive')store.rotate();
 const target=kind==='archive'?store.storageFiles().files[1]:file;
 const before=kind==='absent'?Buffer.from('untrusted'):fs.readFileSync(target);
 let retry;
 assert.throws(()=>store.scanAndAppend({},(_,commit)=>{
  retry=commit;
  fs.writeFileSync(target+'.other',before);fs.renameSync(target+'.other',target);
  commit({a:2});
 }),/扫描后/);
 assert.throws(()=>retry({a:3}),/事务已结束/);
 assert.deepEqual(fs.readFileSync(target),before);
});
test('模拟账户存储异常只保留安全分类，路径、凭据和原始信息均不透传',t=>{
 const {file}=fixture(t),app=createPaperApplicationService({file});
 const rename=fs.renameSync;
 t.mock.method(fs,'renameSync',function(a,b){
  if(b===file)throw Object.assign(Error('final snapshot fsync failure\n'+file+' private-fixture=ignore'),{code:'EIO',path:file});
  return rename.apply(this,arguments);
 });
 assert.throws(()=>app.initialize(5000),e=>{
  assert.equal(e.code,'PAPER_WRITE_FAILED');assert.deepEqual(e.reasonCodes,[e.code]);
  assert.match(String(e),/disk failure/);
  for(const v of [String(e),e.message,e.stack,JSON.stringify(e)])assert.doesNotMatch(v,/private-fixture|ledger\.json|final snapshot/);
  return true;
 });
 assert.equal(fs.existsSync(file),false);
});
const {createPushLogArchive}=require('../src/server/pushlog-original-archive');
const {createFeishuArchiveAdmission,readArchivedFeishuAdmission}=require('../src/server/feishu-archive-admission');
for(const competing of ['log','queued'])test('SYS23 仅原预留的回执可先于满缓冲区的 '+competing+' 写入，失败原件留待处理',t=>{
 const {file}=fixture(t);
 const archive=createPushLogArchive(file,{maxScanRecords:3,maxPendingRecords:1});
 let at=Date.parse('2026-12-15T09:30:00+08:00'),received;
 const event=id=>createFeishuArchiveAdmission({clock:()=>++at,id:id.repeat(32),text:'研究归档回执隔离验收',
  binding:{capturedAt:at,recipientClass:'private',channelRevision:1,authorityRevision:1,authorityEpoch:2},
  capture:rows=>{
   if(rows[0].extra.deliveryReservation.phase==='receipt'){received=structuredClone(rows[0]);return true;}
   return archive.capture(rows);
  }});
 const a=event('a'),hooks=a.wrapOptions();
 assert.equal(hooks.onQueued(),true);assert.equal(hooks.beforeSend(),true);assert.equal(a.transportStarting(),true);
 if(competing==='queued')assert.equal(event('b').wrapOptions().onQueued(),false);
 else assert.throws(()=>archive.capture([{ts:++at,title:'unrelated'}]),/RECEIPT_CAPACITY/);
 assert.equal(archive.status().pendingRecords,1);
 const pending=archive.status().pendingBytes;
 a.attemptResult(true,'ok');
 const before=fs.readFileSync(file);
 for(const change of [{eventId:'b'.repeat(32)},{attemptNo:2},{authorityRevision:2},{sequence:7},{receiverConfirmed:true},
   {eligibilityCheckedAt:null},{at:1},{channelRevision:3},{gatewayStatus:null},{recipientClass:'public'}]){
  const wrong=structuredClone(received);Object.assign(wrong.extra.deliveryReservation,change);
  assert.throws(()=>archive.capture([wrong]),/RECEIPT_CAPACITY/);
  assert.deepEqual(fs.readFileSync(file),before);
 }
 assert.equal(archive.capture([received]),true);
 assert.equal(archive.capture([received]),true);
 assert.equal(archive.status().pendingRecords,1);assert.equal(archive.status().pendingBytes,pending);
 const rows=[];createPushLogArchive(file).scanRecords(r=>rows.push(r));
 assert.equal(rows.length,3);
 const read=readArchivedFeishuAdmission(rows,a.eventId);
 assert.equal(read.status,'accepted');assert.equal(read.incomplete,false);
 for(const k of ['receiverConfirmed','canSend','canRetry'])assert.equal(read[k],false);
});
