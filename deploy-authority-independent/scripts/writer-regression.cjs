'use strict';
const fs=require('node:fs');
const path=require('node:path');
const cp=require('node:child_process');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const A=require('./fayo-operator-authority.cjs');
const {withDeploymentLock}=require('./fayo-dual-write-gate.cjs');
const {patchGuardianSource}=require('./fayo-gateway-authority-patch.cjs');

if (process.send) {
  process.once('message',args=>withDeploymentLock(args,async ({owner})=>{
    process.send(owner);
    await once(process,'message');
  }).catch(()=>process.exit(1)));
} else {
  run().catch(e=>{console.error(e.message);process.exitCode=1});
}
async function run(){
  const root=fs.mkdtempSync(path.resolve(process.env.DR_WORK||'/workspace','.writer-'));
  const tx=path.join(root,'deploy-gateway','tx');
  const storePath=path.join(root,'store');
  const sealPath=path.join(root,'seal');
  const adminKey=require('node:crypto').randomBytes(32).toString('hex');
  const admin={adminKey,envKey:adminKey,storePath,ownerSealPath:sealPath};
  const freeze=path.join(tx,'freeze.flag');
  let child;
  try {
    fs.mkdirSync(tx,{recursive:true});
    fs.writeFileSync(freeze,'{"active":false}');
    assert(A.createOwnerSeal({...admin,sealPath}).ok);
    function device(operatorId,capabilities) {
      const cfg={...admin,operatorId,taskPrefix:operatorId,deviceLabel:operatorId,capabilities};
      assert(A.registerOperator(cfg).ok);
      const {ticket}=A.issue(cfg);
      return {root,store:storePath,operator:operatorId,taskId:operatorId+'-drtest',ticket};
    }
    const a=device('device1',['deploy']),b=device('device2',['deploy','rollback']);
    const src=fs.readFileSync(path.join(__dirname,'../../docs/operations/fayo-gateway-168-baseline-20261216/reference/guardian.js'),'utf8');
    const patched=patchGuardianSource(src);
    new (require('node:vm').Script)(patched);
    for (const x of [a,b]){
      const r=A.verifyTicket({storePath,operatorId:x.operator,taskId:x.taskId,ticket:x.ticket,capability:'rollback'});
      assert.equal(r.ok,x===b);
    }
    child=cp.fork(__filename,[],{env:{},stdio:['ignore','ignore','ignore','ipc']});
    const message=once(child,'message',{signal:AbortSignal.timeout(10000)});
    child.send(a);
    const [owner]=await message;
    assert.equal(owner,'release:'+a.taskId);
    await assert.rejects(withDeploymentLock(b,assert.fail),/WRITER_BUSY/);
    await assert.rejects(withDeploymentLock(a,assert.fail),/WRITER_BUSY/);
    fs.writeFileSync(freeze,JSON.stringify({active:true,owner}));
    const exited=once(child,'exit');child.kill('SIGKILL');assert.equal((await exited)[1],'SIGKILL');
    await assert.rejects(withDeploymentLock(b,assert.fail),/FREEZE_OWNER_MISMATCH/);
    await withDeploymentLock(a,async ({validate})=>{
      assert.equal(validate(),owner);
      assert(A.revoke({...admin,operatorId:a.operator}).ok);
      assert.throws(validate,/AUTH_REVOKED/);
    });
    await assert.rejects(withDeploymentLock(a,assert.fail),/AUTH_REVOKED/);
    fs.writeFileSync(freeze,'{"active":false}'); // isolated owner reconciliation
    await withDeploymentLock(b,async ({validate})=>assert.equal(validate(),'release:'+b.taskId));
    fs.unlinkSync(freeze);
    await assert.rejects(withDeploymentLock(b,assert.fail),/FREEZE_MISSING/);
    console.log(JSON.stringify({guardianReferenceCompiles:true,rollbackScope:true,
      blockedConcurrentWriters:2,killedHolder:'SIGKILL',durableFreeze:true,
      revokedBeforeNextWrite:true,reconciledTakeover:true,missingFreezeBlocked:true},null,2));
  } finally {if(child?.connected)child.kill('SIGKILL');fs.rmSync(root,{recursive:true,force:true})}
}
