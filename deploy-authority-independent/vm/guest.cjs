'use strict';
const fs=require('node:fs');
const cp=require('node:child_process');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {once}=require('node:events');
const A=require('./fayo-operator-authority.cjs');
const random=()=>crypto.randomBytes(32).toString('hex');
const sum=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const storePath='/workspace/ledger';
const sealPath='/workspace/seal';
const first=process.argv[2]==='first';
const file='/workspace/ephemeral';
const operatorId='reboot-admin';
const identity={operatorId,taskPrefix:'reboot',deviceLabel:'isolated-guest'};
const boot=fs.readFileSync('/proc/sys/kernel/random/boot_id','utf8').trim();
const verify=ticket=>A.verifyTicket({storePath,operatorId,taskId:'reboot-check',ticket,capability:'deploy'}).ok;
function fullDisk(args){
  const cfg={...args,storePath:'/full/ledger'};
  assert(A.registerOperator(cfg).ok);
  const t=A.issue(cfg);
  assert(t.ok);
  const prior=sum(cfg.storePath);
  let noSpace=false;
  const fd=fs.openSync('/full/filler','wx');
  try {for(let i=0;i<200;i++)fs.writeSync(fd,Buffer.alloc(4096))}
  catch(e){assert.equal(e.code,'ENOSPC');noSpace=true}
  finally {fs.closeSync(fd)}
  assert(noSpace);
  assert.throws(()=>A.issue({...cfg,deviceLabel:'pending'}),e=>e.code==='ENOSPC');
  assert.equal(sum(cfg.storePath),prior);
  assert(!fs.readdirSync("/full").some(f=>f.includes(".tmp-")));
  fs.unlinkSync('/full/filler');
  assert(A.issue({...cfg,deviceLabel:'retry'}).ok);
  console.log('FULL_VOLUME ENOSPC prior-ledger-intact retry-ok');
}
async function api(route,body){
  const res=await fetch('http://127.0.0.1:3099/api/'+route,body?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  assert.equal(res.status,200);
  return await res.json();
}
async function run(){
  process.umask(0o077);
  const state=first?{key:random(),password:random(),boot}:JSON.parse(fs.readFileSync(file));
  const admin={...identity,adminKey:state.key,envKey:state.key,storePath,ownerSealPath:sealPath};
  if(first){
    assert(A.createOwnerSeal({...admin,sealPath}).ok);
    assert(A.registerOperator(admin).ok);
    state.old=A.issue(admin).ticket;
    assert(verify(state.old));
    state.active=A.issue(admin).ticket;
    fullDisk(admin);
  }else assert.notEqual(state.boot,boot);
  assert.equal(verify(state.old),false);
  assert.equal(verify(state.active),true);
  const attempt=cp.spawnSync(process.execPath,['-e',`
    const fs=require('fs');if(process.getuid()!==65533)process.exit(2);
    for(const p of ['/workspace/ledger','/workspace/seal','/workspace/ledger.revoked.json']){
      for(const mode of ['r','r+']){
        try{fs.openSync(p,mode);process.exit(3)}catch(e){if(e.code!=='EACCES')process.exit(4)}
      }
    }`],{uid:65533,gid:65533});
  assert.equal(attempt.status,0);
  const src='/V6_BO/server.js';
  assert.equal(sum(src),'f6f8540ec638461bf2cc4011f520420b2159fb98cbd8915285ef2f2e1f322d96');
  const setupToken=random();
  const child=cp.spawn(process.execPath,['server.js'],{cwd:'/V6_BO',env:{HOME:'/workspace',PATH:'/usr/bin:/bin',
    HOST:'127.0.0.1',PORT:'3099',V6_ISOLATED_BOOT_SMOKE:'1',V6_AUTO_STOCK_OBSERVATIONS:'0',
    QD_REQUIRE_SETUP_TOKEN:'1',QD_SETUP_TOKEN:setupToken},stdio:'ignore'});
  try{
    let status;
    for(let i=0;i<300 && !status;i++){
      assert.equal(child.exitCode,null);
      try{status=await api('lock/status')}catch{await new Promise(r=>setTimeout(r,200))}
    }
    assert.equal(status.appVer,'20261212am');
    assert.equal(status.hasPassword,!first);
    if(first){
      const ok=await api('lock/setup',{password:state.password,setupToken});
      assert(ok.ok);
      assert((await api('config',{expectedRevision:0,favoriteWorkspaces:['ops'],token:ok.token})).ok);
    }
    const login=await api('lock/unlock',{password:state.password});
    assert(login.ok && login.role==='edit');
    const cfg=await api('config'), view=await api('state');
    assert.deepEqual(cfg.favoriteWorkspaces,['ops']);
    const evidence={revision:cfg.revision,config:sum('/V6_BO/config.json'),history:sum('/V6_BO/changes_state.json'),
      pool:sum('/V6_BO/data/order-accounts/pool.json'),strategy:crypto.createHash('sha256')
        .update(JSON.stringify([view.cfgSet,view.cfgRange,view.winRule,view.doneRule])).digest('hex')};
    if(first){
      state.evidence=evidence;
      fs.writeFileSync(file,JSON.stringify(state),{flag:'wx',mode:0o600});
    }else{
      assert.deepEqual(evidence,state.evidence);
      fs.unlinkSync(file);
    }
    console.log('NATIVE_APP',first?'first':'second',status.appVer,'role=edit rev='+cfg.revision,
      'old=denied new=accepted AI-uid65533=denied',JSON.stringify(evidence));
  }finally{
    if(child.exitCode===null){const done=once(child,'exit');child.kill('SIGKILL');await done}
  }
}
run().catch(e=>{console.error('FAIL',e.code||e.name,e.stack?.split('\n').filter(l=>l.includes('guest.cjs')).join(' '));process.exitCode=1});
