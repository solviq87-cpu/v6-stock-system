'use strict';
// L06 文件损坏与尾部不完整保护：对原 cloud-records-cas-store 做真实
// 损坏反例——尾部截断、字节篡改、未决暂存、目录缺失、锚点回退、陌生
// 文件。全部须失败关闭（拒绝服务），不得静默降级为旧快照。
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createCloudRecordsCasStore,digest}=require('../src/core/cloud-records-cas-store');
function freshStore(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-cas-l06-'));
 const store=createCloudRecordsCasStore(root);
 // content 用规范化字符串，保证 expectedSourceHash 与 store 内部归一化一致
 const rows=[{name:'v6.app.state',content:'{"cash":100000,"orders":[],"positions":[],"revision":0}'},{name:'v6.pool',content:'{"items":["600000"]}'}];
 store.bootstrap({records:rows,expectedSourceHash:digest({records:rows}),operatorApproved:true,requestId:'req-boot-01'});
 store.upsert({expectedRevision:1,requestId:'req-upsert-1',record:{name:'v6.pool',content:'{"items":["600000","000001"]}'}});
 return {root,store};
}
function withStore(fn){
 const {root,store}=freshStore();
 try{return fn(root,store);}finally{fs.rmSync(root,{recursive:true,force:true});}
}
test('L06 健康链路可读；尾部截断、字节篡改、暂存残留均失败关闭',()=>{
 withStore((root,store)=>{
  const ok=store.read();
  assert.equal(ok.status,'ready');assert.equal(ok.revision,2);
  const events=fs.readdirSync(root).filter(n=>/^\d{6}\.json$/.test(n)).sort();
  // 尾部截断最后事件
  const last=path.join(root,events[1]),buf=fs.readFileSync(last);
  fs.writeFileSync(last,buf.subarray(0,buf.length-20));
  assert.throws(()=>store.read(),'truncated tail must fail closed');
 });
 withStore((root,store)=>{
  const first=path.join(root,'000001.json'),buf=fs.readFileSync(first);
  const i=buf.indexOf(0x37);buf[i]=buf[i]^0xFF;fs.writeFileSync(first,buf); // 篡改指纹区
  assert.throws(()=>store.read(),/HASH_MISMATCH|FINGERPRINT|CHAIN|JSON/,'tampered byte detected');
 });
 withStore((root,store)=>{
  fs.writeFileSync(path.join(root,'.stage-abcdef0123456789abcdef01'),'{}');
  assert.throws(()=>store.read(),/UNRESOLVED_STAGING_ARTIFACT/,'staged partial write never served');
 });
});
test('L06 陌生文件、序列缺口、锚点回退与目录缺失分别归因',()=>{
 withStore((root,store)=>{
  fs.writeFileSync(path.join(root,'notes.txt'),'x');
  assert.throws(()=>store.read(),/UNEXPECTED_STORAGE_FILES/);
 });
 withStore((root,store)=>{
  // 无锚时删除链尾等同于"更早的合法状态"，设计上只能由外部锚点识别——
  // 该语义如实验证，不假装无锚也能发现尾部回退。
  fs.rmSync(path.join(root,'000002.json'));
  const shorter=store.read();
  assert.equal(shorter.status,'ready');assert.equal(shorter.revision,1);
  assert.equal(shorter.externalHeadAnchorMatched,null,'unanchored read makes no rollback claim');
 });
 withStore((root,store)=>{
  const proof=store.read().proof;
  const anchored=createCloudRecordsCasStore(root,{trustedReadAnchor:{revision:2,proof}});
  assert.equal(anchored.read().externalHeadAnchorMatched,true,'anchor matches healthy head');
  fs.rmSync(path.join(root,'000002.json'));
  assert.throws(()=>anchored.read(),/ANCHOR_ROLLBACK|EVENT_SEQUENCE_GAP/,'shorter chain under anchor rejected');
 });
 const missing=path.join(os.tmpdir(),'v6-cas-l06-never-'+process.pid);
 assert.throws(()=>createCloudRecordsCasStore(missing,{trustedReadAnchor:{revision:1,proof:'a'.repeat(64)}}).read(),/ANCHORED_LEDGER_MISSING/);
 assert.equal(createCloudRecordsCasStore(missing).read().status,'uninitialized','无锚空目录是合法未初始化而非损坏');
});
