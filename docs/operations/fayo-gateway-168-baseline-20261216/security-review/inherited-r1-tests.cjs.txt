'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),cp=require('node:child_process'),http=require('node:http');
const {create,sha,BEFORE,AFTER}=require('./maintenance.cjs');
const releaseFile=path.join(__dirname,'release.json');
const originalAudit=require('./reference/audit');
function fixture(t,options={}){
 const top=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-168-')),root=path.join(top,'production'),gw=path.join(root,'deploy-gateway'),evidence=path.join(top,'evidence');
 fs.mkdirSync(path.join(gw,'tx'),{recursive:true});fs.mkdirSync(path.join(gw,'logs'));fs.mkdirSync(path.join(gw,'tx','su-auth'));fs.mkdirSync(path.join(root,'data'));
 fs.copyFileSync(path.join(__dirname,'reference','self-upgrade.js'),path.join(gw,'self-upgrade.js'));
 fs.writeFileSync(path.join(gw,'tx','self-upgrade-state.json'),JSON.stringify({version:'1.6.8',applied:[]}));
 fs.writeFileSync(path.join(root,'config.json'),'private-fixture-config');fs.writeFileSync(path.join(root,'data','private-facts.json'),'later-private-facts');
 const keys=crypto.generateKeyPairSync('ed25519'),publicKeyPem=keys.publicKey.export({type:'spki',format:'pem'}),privateKeyPem=keys.privateKey.export({type:'pkcs8',format:'pem'});
 const auditKey=crypto.randomBytes(32).toString('hex'),audit=originalAudit.createAudit({logFile:path.join(gw,'logs','audit.jsonl'),keyHex:auditKey});
 const api=create({root,evidence,releaseFile,publicKeyPem,privateKeyPem,audit,...options});
 t.after(()=>fs.rmSync(top,{recursive:true,force:true}));
 return {top,root,gw,evidence,api,audit,publicKeyPem,privateKeyPem,auditKey,program:()=>fs.readFileSync(path.join(gw,'self-upgrade.js')),registry:()=>fs.readFileSync(path.join(gw,'tx','self-upgrade-state.json')),privateFacts:()=>[fs.readFileSync(path.join(root,'config.json'),'utf8'),fs.readFileSync(path.join(root,'data','private-facts.json'),'utf8')]};
}
test('prepare signs with the original key and restores the actual original program outside production',t=>{
 const f=fixture(t),registry=sha(f.registry());const p=f.api.prepare(f.api.releaseSha256);
 assert.equal(p.signatureVerified,true);assert.equal(p.isolatedProgramRestore,true);assert.equal(p.productionProgramChanged,false);assert.equal(p.wholeBusinessBackupCertified,false);
 assert.equal(sha(f.program()),BEFORE);assert.equal(sha(f.registry()),registry);assert.equal(f.audit.verifyChain().ok,true);
});
test('apply changes exactly one engine file; rollback restores its bytes and preserves later private facts and version state',t=>{
 const f=fixture(t),registry=sha(f.registry()),facts=f.privateFacts();const p=f.api.prepare(f.api.releaseSha256),a=f.api.apply(p.id,f.api.releaseSha256);
 assert.equal(a.ok,true);assert.equal(sha(f.program()),AFTER);assert.equal(a.registeredVersion,'1.6.8');assert.equal(a.businessModuleReloadRequested,false);
 assert.deepEqual(f.privateFacts(),facts);assert.equal(sha(f.registry()),registry);
 fs.appendFileSync(path.join(f.root,'data','private-facts.json'),'|new-during-window');
 const r=f.api.rollback(p.id,f.api.releaseSha256);assert.equal(r.ok,true);assert.equal(sha(f.program()),BEFORE);assert.equal(sha(f.registry()),registry);
 assert.match(f.privateFacts()[1],/new-during-window$/);assert.equal(f.audit.verifyChain().ok,true);
});
test('wrong approval, forged signature and modified backup are refused without a production change',t=>{
 const f=fixture(t);assert.throws(()=>f.api.prepare('0'.repeat(64)),/EXACT_PRODUCTION_AUTHORIZATION_REQUIRED/);
 const p=f.api.prepare(f.api.releaseSha256),sig=path.join(f.evidence,p.id,'authorization.sig');const original=fs.readFileSync(sig);fs.writeFileSync(sig,Buffer.alloc(64));
 assert.throws(()=>f.api.apply(p.id,f.api.releaseSha256),/SIGNATURE_INVALID/);assert.equal(sha(f.program()),BEFORE);
 fs.writeFileSync(sig,original);fs.appendFileSync(path.join(f.evidence,p.id,'original-self-upgrade.js'),'tamper');
 assert.throws(()=>f.api.apply(p.id,f.api.releaseSha256),/BACKUP_INTEGRITY_FAILED/);assert.equal(sha(f.program()),BEFORE);
});
test('expiration and replay remain blocked while an explicitly authorized later rollback can use its signed backup',t=>{
 let clock=Date.now();const f=fixture(t,{now:()=>clock});const p=f.api.prepare(f.api.releaseSha256);
 clock+=1800001;assert.throws(()=>f.api.apply(p.id,f.api.releaseSha256),/AUTHORIZATION_EXPIRED/);assert.equal(sha(f.program()),BEFORE);
 clock-=1800001;assert.equal(f.api.apply(p.id,f.api.releaseSha256).ok,true);clock+=3600000;
 assert.equal(f.api.rollback(p.id,f.api.releaseSha256).ok,true);clock-=3600000;
 assert.throws(()=>f.api.apply(p.id,f.api.releaseSha256),/AUTHORIZATION_ALREADY_CONSUMED/);
});
test('registry drift and unknown source changes block application or rollback rather than overwriting newer state',t=>{
 const f=fixture(t),p=f.api.prepare(f.api.releaseSha256);fs.appendFileSync(path.join(f.gw,'tx','self-upgrade-state.json'),' ');
 assert.throws(()=>f.api.apply(p.id,f.api.releaseSha256),/REGISTRY_CHANGED/);assert.equal(sha(f.program()),BEFORE);
});
test('a source replacement after a successful install is not overwritten by rollback',t=>{
 const f=fixture(t),p=f.api.prepare(f.api.releaseSha256);assert.equal(f.api.apply(p.id,f.api.releaseSha256).ok,true);
 fs.appendFileSync(path.join(f.gw,'self-upgrade.js'),'\n// later operator change\n');
 assert.throws(()=>f.api.rollback(p.id,f.api.releaseSha256),/ROLLBACK_STATE_OR_SOURCE_CHANGED/);assert.match(f.program().toString(),/later operator change/);
});
test('a post-rename failure restores the program and keeps the authorization consumed',t=>{
 let once=true;const f=fixture(t,{fault:stage=>{if(stage==='afterRename'&&once){once=false;throw Object.assign(Error('injected'),{code:'INJECTED_FAILURE'});}}});
 const p=f.api.prepare(f.api.releaseSha256),r=f.api.apply(p.id,f.api.releaseSha256);
 assert.equal(r.ok,false);assert.equal(r.originalProgramRestored,true);assert.equal(sha(f.program()),BEFORE);
 assert.throws(()=>f.api.apply(p.id,f.api.releaseSha256),/AUTHORIZATION_ALREADY_CONSUMED/);
});
test('an existing maintenance lock blocks a second writer',t=>{
 const f=fixture(t);fs.mkdirSync(f.evidence,{mode:0o700});fs.writeFileSync(path.join(f.evidence,'.baseline.lock'),'foreign-existing-lock');
 assert.throws(()=>f.api.prepare(f.api.releaseSha256));assert.equal(sha(f.program()),BEFORE);
});
async function startGuardian(t,f){
 const gw=f.gw,priv=path.join(f.top,'private-parent','deploy-gateway-poc','private');fs.mkdirSync(priv,{recursive:true});
 const token=crypto.randomBytes(24).toString('hex');fs.writeFileSync(path.join(priv,'guardian_token.txt'),token);fs.writeFileSync(path.join(priv,'prod_audit.key'),f.auditKey);
 fs.writeFileSync(path.join(gw,'deploy_public.pem'),f.publicKeyPem);fs.copyFileSync(path.join(__dirname,'reference','audit.js'),path.join(gw,'audit.js'));
 let source=fs.readFileSync(path.join(__dirname,'reference','guardian.js'),'utf8');
 source=source.replace(/const A = '[^'\n]+';/,"const A = "+JSON.stringify(path.join(f.top,'private-parent'))+';');fs.writeFileSync(path.join(gw,'guardian.js'),source);
 const wrapper=path.join(f.top,'guardian-child.cjs');fs.writeFileSync(wrapper,`require(${JSON.stringify(path.join(gw,'guardian.js'))});setTimeout(()=>{const s=process._getActiveHandles().find(x=>x.constructor.name==='Server');process.send({port:s.address().port});},20);`);
 const child=cp.fork(wrapper,[],{env:{...process.env,FAYO_GUARDIAN_PORT:'0',FAYO_GUARDIAN_HOST:'127.0.0.1',FAYO_GUARDIAN_WATCHDOG:'0'},stdio:['ignore','ignore','pipe','ipc']});let errors='';child.stderr.on('data',b=>errors+=b);
 t.after(async()=>{if(child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await exited;}});
 const {port}=await new Promise((resolve,reject)=>{child.once('message',resolve);child.once('exit',c=>reject(Error('fixture Guardian exited '+c+' '+errors)));});
 return async(name,args)=>new Promise((resolve,reject)=>{
  const body=Buffer.from(JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}}));
  const req=http.request({host:'127.0.0.1',port,path:'/mcp',method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':body.length}},res=>{
   let data='';res.on('data',b=>data+=b);res.on('end',()=>{try{const x=JSON.parse(data);if(x.error)return resolve({ok:false,rpcError:x.error.code});resolve(x.result.structuredContent||JSON.parse(x.result.content[0].text));}catch(e){reject(e);}});
  });req.on('error',reject);req.end(body);
 });
}
test('real original Guardian accepts a task prepared by the repaired engine and independently restores its prior program',async t=>{
 const f=fixture(t),rpc=await startGuardian(t,f);
 const initial=await rpc('gateway_upgrade_version',{});assert.equal(initial.currentVersion,'1.6.8');assert.equal(initial.supportedFrom.includes('1.6.8'),false);
 const p=f.api.prepare(f.api.releaseSha256);assert.equal(f.api.apply(p.id,f.api.releaseSha256).ok,true);
 const freshEngine=require(path.join(f.gw,'self-upgrade.js')).create(f.gw,{privateKeyPem:f.privateKeyPem,publicKeyPem:f.publicKeyPem,audit:f.audit});
 const oldBytes=Buffer.from('module.exports={oldFixture:true};\n'),newBytes=Buffer.from('module.exports={newFixture:true};\n');
 fs.writeFileSync(path.join(f.gw,'guardian-proxy.js'),oldBytes);
 const b=freshEngine.begin({targetVersion:'1.6.9',files:[{path:'guardian-proxy.js',size:newBytes.length,sha256:sha(newBytes)}]});assert.equal(b.ok,true);
 assert.equal(freshEngine.chunk({sessionId:b.sessionId,path:'guardian-proxy.js',offset:0,base64:newBytes.toString('base64'),chunkSha256:sha(newBytes)}).ok,true);
 assert.equal(freshEngine.preview({sessionId:b.sessionId}).ok,true);
 const refusal=await rpc('gateway_upgrade_commit',{sessionId:b.sessionId});assert.equal(refusal.ok,false);assert.deepEqual(fs.readFileSync(path.join(f.gw,'guardian-proxy.js')),oldBytes);
 const commit=await rpc('gateway_upgrade_commit',{sessionId:b.sessionId,confirm:true});assert.equal(commit.ok,true);assert.deepEqual(fs.readFileSync(path.join(f.gw,'guardian-proxy.js')),newBytes);
 assert.deepEqual(f.privateFacts(),['private-fixture-config','later-private-facts']);
 const rollback=await rpc('gateway_upgrade_rollback',{backup:commit.backup,confirm:true});assert.equal(rollback.ok,true);assert.deepEqual(fs.readFileSync(path.join(f.gw,'guardian-proxy.js')),oldBytes);
 // Native rollback rewrites registry metadata. Do not pretend its bytes still
 // match the baseline capsule or silently authorize a stale baseline rollback.
 assert.throws(()=>f.api.rollback(p.id,f.api.releaseSha256),/REGISTRY_CHANGED/);
 assert.equal(f.audit.verifyChain().ok,true);
});

test('an interrupted operator can be recovered from its signed capsule only after that exact operator has exited',async t=>{
 const f=fixture(t),p=f.api.prepare(f.api.releaseSha256),contextFile=path.join(f.top,'crash-context.json');
 fs.writeFileSync(contextFile,JSON.stringify({root:f.root,evidence:f.evidence,releaseFile,publicKeyPem:f.publicKeyPem,auditKey:f.auditKey,id:p.id,approval:f.api.releaseSha256}),{mode:0o600});
 const script=path.join(f.top,'crash.cjs');fs.writeFileSync(script,`const fs=require('node:fs'),path=require('node:path');const c=JSON.parse(fs.readFileSync(${JSON.stringify(contextFile)}));const a=require(${JSON.stringify(path.join(__dirname,'reference','audit.js'))}).createAudit({logFile:path.join(c.root,'deploy-gateway/logs/audit.jsonl'),keyHex:c.auditKey});const api=require(${JSON.stringify(path.join(__dirname,'maintenance.cjs'))}).create({...c,audit:a,fault:s=>{if(s==='afterRename')process.exit(93);}});api.apply(c.id,c.approval);`);
 const child=cp.spawn(process.execPath,[script],{stdio:'ignore'});const code=await new Promise(r=>child.once('exit',r));assert.equal(code,93);assert.equal(sha(f.program()),AFTER);
 const recovered=f.api.recover(p.id,f.api.releaseSha256);assert.equal(recovered.ok,true);assert.equal(sha(f.program()),BEFORE);
 assert.throws(()=>f.api.apply(p.id,f.api.releaseSha256),/AUTHORIZATION_ALREADY_CONSUMED/);
});
test('recovery refuses to remove a lock belonging to the still active operator',t=>{
 let api,id,approval,observed;
 const f=fixture(t,{fault:stage=>{if(stage==='beforeRename'){try{api.recover(id,approval);}catch(e){observed=e.code;}}}});
 api=f.api;approval=api.releaseSha256;id=api.prepare(approval).id;
 assert.equal(api.apply(id,approval).ok,true);assert.equal(observed,'ORIGINAL_OPERATOR_STILL_ACTIVE');assert.equal(sha(f.program()),AFTER);
});
test('installation preserves all other production files and the original program ownership and permissions',t=>{
 const f=fixture(t),target=path.join(f.gw,'self-upgrade.js'),before=fs.statSync(target);
 function inventory(dir,prefix=''){const out={};for(const ent of fs.readdirSync(dir,{withFileTypes:true})){const rel=prefix?prefix+'/'+ent.name:ent.name;if(rel==='deploy-gateway/logs/audit.jsonl'||rel==='deploy-gateway/self-upgrade.js')continue;const file=path.join(dir,ent.name);if(ent.isDirectory())Object.assign(out,inventory(file,rel));else out[rel]=sha(fs.readFileSync(file));}return out;}
 const untouched=inventory(f.root),p=f.api.prepare(f.api.releaseSha256);assert.equal(f.api.apply(p.id,f.api.releaseSha256).ok,true);
 assert.deepEqual(inventory(f.root),untouched);const after=fs.statSync(target);
 assert.equal(after.mode,before.mode);assert.equal(after.uid,before.uid);assert.equal(after.gid,before.gid);
});
test('an unexpected registered version or a symlink cannot be used as the repair baseline',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.gw,'tx','self-upgrade-state.json'),JSON.stringify({version:'1.6.7',applied:[]}));
 assert.throws(()=>f.api.prepare(f.api.releaseSha256),/REAL_168_REGISTRY_REQUIRED/);assert.equal(sha(f.program()),BEFORE);
 fs.writeFileSync(path.join(f.gw,'tx','self-upgrade-state.json'),JSON.stringify({version:'1.6.8',applied:[]}));
 const original=path.join(f.gw,'self-upgrade.js'),other=path.join(f.top,'foreign-engine.js');fs.renameSync(original,other);fs.symlinkSync(other,original);
 assert.throws(()=>f.api.prepare(f.api.releaseSha256));assert.equal(sha(fs.readFileSync(other)),BEFORE);
});
