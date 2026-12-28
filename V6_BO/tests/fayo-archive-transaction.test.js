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
