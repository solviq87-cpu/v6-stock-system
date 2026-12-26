'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const assert = require('node:assert/strict');
const A = require('./fayo-operator-authority.cjs');
const gate = require('./fayo-dual-write-gate.cjs');
const root = fs.mkdtempSync(path.resolve(process.env.DR_WORK || '/workspace', '.third-auth-'));
const storePath = path.join(root,'ledger.json');
const sealPath = path.join(root,'seal.json');
const key = crypto.randomBytes(32).toString('hex');
const admin = {storePath,adminKey:key,envKey:key,ownerSealPath:sealPath};
const actor = {operatorId:'dr-alpha',taskPrefix:'ops',deviceLabel:'device-1'};
const args = {...admin,...actor};
const taskId = 'ops-device-123';
const check = (token,extra={})=> A.verifyTicket({storePath,operatorId:actor.operatorId,taskId,ticket:token.ticket,capability:'deploy',...extra});
const yes = r=>{assert.equal(r.ok,true,r.code);return r};
const cases = {};
function test(name,run) {
  try { run(); cases[name]=true; }
  catch(e) { cases[name]=false; console.error(name, e.code || e.name); }
}
function rejected(r){assert.equal(r.ok,false)}
function corrupt(file,transform,body){
  const original=fs.readFileSync(file);
  try {fs.writeFileSync(file,JSON.stringify(transform(JSON.parse(original))));body()}
  finally {fs.writeFileSync(file,original)}
}
async function main(){
  yes(A.createOwnerSeal({...admin,sealPath}));
  test('explicit seal path on first registration',()=>yes(A.registerOperator(args)));
  process.env.FAYO_OWNER_SEAL=sealPath;
  if(!fs.existsSync(storePath))yes(A.registerOperator(args));
  test('nested task namespace denied',()=>rejected(A.registerOperator({...args,operatorId:'dr-beta',taskPrefix:'ops-device'})));
  const first=yes(A.issue(args));
  const next=yes(A.issue(args));
  test('default reissue revokes immediately',()=>rejected(check(first)));
  test('reject invalid expiry',()=>corrupt(storePath,d=>{d.records.at(-1).expiresAt='broken';return d},()=>rejected(check(next))));
  test('reject future issuance',()=>rejected(check(next,{at:'2001-01-01T00:00:00Z'})));
  test('expiry exclusive',()=>rejected(check(next,{at:next.expiresAt})));
  test('deny malformed enabled flag',()=>corrupt(storePath,d=>{d.operators[0].enabled='false';return d},()=>rejected(check(next))));
  test('deny malformed tombstones',()=>corrupt(storePath+'.revoked.json',()=>({entries:[]}),()=>rejected(check(next))));
  test('missing revocation file blocks verification',()=>{
    const p=storePath+'.revoked.json';fs.renameSync(p,p+'.old');
    try{rejected(check(next))}finally{fs.renameSync(p+'.old',p)}
  });
  test('reject unbound ledger',()=>corrupt(storePath,d=>{delete d.adminFingerprint;return d},()=>rejected(check(next))));
  test('restart persists validity without admin',()=>{
    const code="const a=require('./fayo-operator-authority.cjs');process.exit(a.verifyTicket(JSON.parse(require('fs').readFileSync(0))).ok?0:1)";
    cp.execFileSync(process.execPath,['-e',code],{cwd:__dirname,env:{},input:JSON.stringify({storePath,operatorId:args.operatorId,taskId,ticket:next.ticket})});
  });
  test('independent AI read scope',()=>{
    const ai={...args,operatorId:'reader-ai',taskPrefix:'read',capabilities:['read']};
    yes(A.registerOperator(ai));const t=yes(A.issue(ai));
    const ident={operatorId:ai.operatorId,taskId:'read-123'};
    yes(check(t,{...ident,capability:'read'}));rejected(check(t,ident));rejected(check(t));rejected(check(next,ident));
  });
  test('no resurrection after disable and enable',()=>{
    yes(A.setOperatorEnabled({...args,enabled:false}));rejected(check(next));
    yes(A.setOperatorEnabled({...args,enabled:true}));rejected(check(next));
  });
  const fresh=yes(A.issue({...args,graceHours:0}));
  const tx=path.join(root,'deploy-gateway','tx');fs.mkdirSync(tx,{recursive:true});
  const request={root,store:storePath,operator:args.operatorId,taskId,ticket:fresh.ticket};
  test('deployment owner isolation and corrupt freeze',()=>{
    const f=path.join(tx,'freeze.flag');
    for(const [raw,allowed] of [['{',false],[JSON.stringify({active:true,owner:'release:other'}),false],[JSON.stringify({active:true,owner:'release:'+taskId}),true]]){
      fs.writeFileSync(f,raw);assert.equal(gate.check(request).ok,allowed);
    }
  });
  test('revoke during freeze survives ledger rollback',()=>{
    const saved=fs.readFileSync(storePath);
    yes(A.revoke({...args,id:fresh.id}));rejected(gate.check(request));
    fs.writeFileSync(storePath,saved);rejected(gate.check(request));
  });
  test('owner recovery ends even grace after ledger rollback',()=>{
    const old=yes(A.issue(args));yes(A.issue({...args,graceHours:2}));yes(check(old));
    const before=fs.readFileSync(storePath);
    const recovered=yes(A.ownerRecovery(args));yes(check(recovered));
    const after=fs.readFileSync(storePath);fs.writeFileSync(storePath,before);
    try{rejected(check(old))}finally{fs.writeFileSync(storePath,after)}
  });
  test('false owner denied',()=>rejected(A.ownerRecovery({...args,adminKey:key+'x',envKey:key+'x'})));
  test('invalid recovery preserves current authority',()=>{
    const t=yes(A.issue(args));rejected(A.ownerRecovery({...args,deviceLabel:''}));yes(check(t));
  });
  test('no plaintext in ledger',()=>assert(![key,first.ticket,next.ticket,fresh.ticket].some(x=>fs.readFileSync(storePath,'utf8').includes(x))));
  const workers=Array.from({length:20},(_,i)=>new Promise(resolve=>{
    const script="const a=require('./fayo-operator-authority.cjs');const x=JSON.parse(require('fs').readFileSync(0));const r=a.issue(x);process.exit(r.ok?0:1)";
    const child=cp.spawn(process.execPath,['-e',script],{cwd:__dirname,stdio:['pipe','ignore','ignore']});
    child.on('exit',status=>resolve(status));child.stdin.end(JSON.stringify({...args,deviceLabel:'parallel-'+i}));
  }));
  const status=await Promise.all(workers);
  test('20 parallel acknowledged writes retained',()=>{
    assert(status.every(s=>s===0));
    assert.equal(new Set(JSON.parse(fs.readFileSync(storePath)).records.filter(r=>r.deviceLabel.startsWith('parallel-')).map(r=>r.deviceLabel)).size,workers.length);
  });
  console.log(JSON.stringify({node:process.version,cases},null,2));
  if(Object.values(cases).includes(false))process.exitCode=1;
}
main().finally(()=>fs.rmSync(root,{force:true,recursive:true}));
