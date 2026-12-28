'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
test('offline privacy gate enforces current fail-closed private-notification policy',()=>{
 const audit=path.join(__dirname,'..','_test_priv_no_leak.js');
 const result=spawnSync(process.execPath,[audit],{encoding:'utf8',timeout:10000});
 assert.equal(result.error,undefined,String(result.error));
 assert.equal(result.status,0,`${result.stdout}\n${result.stderr}`);
 assert.match(result.stdout,/私密不外泄静态审计：22通过 \/ 0失败/);
});

test('each timeout handler must preserve the private receipt and stop before quota rollback',t=>{
 const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-private-audit-'));
 t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const name='_test_priv_no_leak.js',src=fs.readFileSync(path.join(root,'server.js'),'utf8');
 fs.copyFileSync(path.join(root,name),path.join(temp,name));
 for(const [anchor,terminator,before,after] of [
  ['if (sendResultUnknown(r && r.msg)) {','\n    }',"pushLog('⚠️ 送达结果未知(私密)'","pushLog('未核验'"],
  ['}).catch(() => {','\n  });',"detail:'unknown'","detail:'unknown',release:_release('unconfirmed')"],
  ['if (sendResultUnknown(r && r.msg)) {','\n    }','return;', '/* missing early return */']
 ]){
  const start=src.indexOf(anchor,src.indexOf('feishuSendPrivate(text, {...opts'));
  const end=src.indexOf(terminator,start);
  assert.ok(start>=0&&end>start);
  const body=src.slice(start,end),mutation=body.replace(before,after);
  assert.notEqual(body,mutation);
  fs.writeFileSync(path.join(temp,'server.js'),src.slice(0,start)+mutation+src.slice(end));
  const result=spawnSync(process.execPath,[path.join(temp,name)],{encoding:'utf8',timeout:10000});
  assert.equal(result.status,1);
  assert.match(result.stdout,/❌ 送达结果未知保护防重复/);
 }
});


test('audit metadata adaptation still detects wrong private routing, missing rollback and public fallback',t=>{
 const root=path.resolve(__dirname,'..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-private-routing-mutation-'));
 t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
 const name='_test_priv_no_leak.js',src=fs.readFileSync(path.join(root,'server.js'),'utf8');fs.copyFileSync(path.join(root,name),path.join(temp,name));
 for(const [before,after,check]of [
  ['feishuProbeSend(job.id,job.secret,job.text)','feishuProbeSend(feishuId(),job.secret,job.text)','私密分支只向私密机器人发送'],
  ['if(live)pending=feishuProbeSend(job.id,job.secret,job.text,undefined,beforeRequest)','if(live)pending=feishuProbeSend(job.id,job.secret,job.text)','私密分支只向私密机器人发送'],
  ['revision!==job.channelRevision||!usable(Date.now())','revision!==job.channelRevision','私密分支只向私密机器人发送'],
  ["if (deliveryAudit?.attemptCount===0)",'if (true)','仅未派发的本地拒绝回滚额度'],
  ["note:'私密发送失败，未重发'","note:_release('私密通道拒收')",'仅未派发的本地拒绝回滚额度'],
  ["note:'私密发送失败，未重发'","note:feishuSend(text)",'私密分支没有公共飞书发送']
 ]){
  assert.ok(src.includes(before),'original producer mutation anchor');const mutation=src.replace(before,after);assert.notEqual(mutation,src);
  fs.writeFileSync(path.join(temp,'server.js'),mutation);const result=spawnSync(process.execPath,[path.join(temp,name)],{encoding:'utf8',timeout:10000});
  assert.equal(result.error,undefined);assert.equal(result.status,1);assert.ok(result.stdout.includes('❌ '+check),result.stdout);
 }
});
