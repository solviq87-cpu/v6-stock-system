'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const M=require('../src/core/manual-decision-loop');
const S=require('../src/core/research-workspace-store');
const D=require('../src/core/research-workspace-decision');
const {fixture:researchFixture}=require('./helpers/research-workspace-fixtures');
const {acquireAccountGuard}=require('../src/core/account-process-lock');
function fixture(t){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-manual-lock-'));
  const root=path.join(directory,'loop'),workspaceRoot=path.join(directory,'research');
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const now=Date.parse('2026-08-17T10:01:00+08:00');
  // 合成旧式研究计划用于隔离存储验证，不产生正式账户成交。
  const data=D.buildWorkspaceDecision(researchFixture());
  const source=S.appendEvent(workspaceRoot,'analysis',data,{requestId:'lock_fixture_source',now:data.asOf});
  const frozen=M.execute(root,{action:'freeze',requestId:'lock_fixture_freeze',expectedRevision:0,
    runId:source.hash,limitPrice:'10',shares:100}, {now,workspaceRoot});
  const input={action:'fill',requestId:'lock_fixture_fill',expectedRevision:1,planId:frozen.recordId,
    fill:{reference:'lock_fixture_reference',side:'buy',quantity:100,price:'10',fee:'5',executedAt:'2026-08-17T10:00:00+08:00'}};
  return {root,now,input};
}
test('a held original process guard returns a version conflict without writing or losing the retry',t=>{
  const f=fixture(t),before=M.view(f.root,{asOf:f.now});
  const guard=acquireAccountGuard(path.join(f.root,'workspace'));
  try{assert.throws(()=>M.execute(f.root,f.input,{now:f.now}),error=>error.code==='LOOP_CONFLICT');}
  finally{fs.closeSync(guard);}
  assert.deepEqual(M.view(f.root,{asOf:f.now}),before);
  M.execute(f.root,f.input,{now:f.now});
  const restored=M.view(f.root,{asOf:f.now});
  assert.equal(restored.revision,2);assert.equal(restored.activePositions[0].quantity,100);
});
test('a real storage error keeps its code and cannot become a concurrency acknowledgement',t=>{
  const f=fixture(t),before=M.view(f.root,{asOf:f.now});
  const failing=t.mock.method(fs,'linkSync',()=>{throw Object.assign(Error('synthetic disk full'),{code:'ENOSPC'});});
  assert.throws(()=>M.execute(f.root,f.input,{now:f.now}),error=>error.code==='ENOSPC');
  failing.mock.restore();assert.deepEqual(M.view(f.root,{asOf:f.now}),before);
  M.execute(f.root,f.input,{now:f.now});
  assert.equal(M.view(f.root,{asOf:f.now}).revision,2);
});
test('a linked manual fill is acknowledged only after durable readback, including retries',t=>{
  const f=fixture(t),file=path.join(f.root,'000002.json'),sync=fs.fsyncSync;
  const broken=t.mock.method(fs,'fsyncSync',fd=>{
    if(fs.fstatSync(fd).isDirectory()&&fs.existsSync(file))throw Object.assign(Error('isolated manual directory sync failure'),{code:'EIO'});
    return sync(fd);
  });
  assert.throws(()=>M.execute(f.root,f.input,{now:f.now}),{code:'EIO'});
  assert.equal(S.readEvents(f.root).length,2);
  assert.throws(()=>M.execute(f.root,f.input,{now:f.now}),{code:'EIO'});
  broken.mock.restore();
  assert.equal(M.execute(f.root,f.input,{now:f.now}).reused,true);
  assert.equal(S.readEvents(f.root).length,2);
  assert.equal(M.view(f.root,{asOf:f.now}).activePositions[0].quantity,100);
});
