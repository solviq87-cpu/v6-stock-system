'use strict';
const fs=require('fs'), c=require('crypto'), assert=require('assert/strict'), path=require('path');
let dir=fs.mkdtempSync(path.resolve('./isolated-'));
const key=c.generateKeyPairSync('ed25519'), deps={privateKeyPem:key.privateKey.export({format:'pem',type:'pkcs8'}),publicKeyPem:key.publicKey.export({format:'pem',type:'spki'})};
const hash=b=>c.createHash('sha256').update(b).digest('hex');
const names=['release-gates.js','release-tx.js'];
(async()=>{
const a=require('./original.cjs').create(dir,deps), b=require('./revised.cjs').create(dir,deps);
fs.writeFileSync(path.join(dir,'tx/self-upgrade-state.json'),JSON.stringify({version:'1.6.8',applied:[]}));
const files=names.map(name=>{fs.copyFileSync('../orig/'+name,path.join(dir,name));let buf=fs.readFileSync('../candidate/'+name);return {path:name,sha256:hash(buf),size:buf.length}});
const opts={targetVersion:'1.6.9',files};
const original=a.begin(opts);assert.equal(original.ok,false);assert.match(original.error,/不在可升级基线/);
assert.equal(b.begin({...opts,targetVersion:'1.6.8'}).ok,false);
assert.deepEqual(a.ALLOW_FILES,b.ALLOW_FILES);
const op=b.begin(opts);assert.ok(op.ok,op.error);
const sessionId=op.sessionId;
for(const f of files){
 const r=b.chunk({sessionId,path:f.path,offset:0,base64:fs.readFileSync('../candidate/'+f.path).toString('base64'),chunkSha256:f.sha256});assert.ok(r.ok,r.error)
}
let p=b.preview({sessionId});assert.ok(p.ok,p.error);
assert.ok(a.verifyAuth(sessionId).ok);
const r=await a.commit({sessionId,confirm:true});assert.ok(r.ok,r.error);assert.equal(a.version().currentVersion,'1.6.9');
for (const f of files)assert.equal(hash(fs.readFileSync(path.join(dir,f.path))),f.sha256);
const reverted=await a.rollback({backup:r.backup,confirm:true});assert.ok(reverted.ok,reverted.error);
for(const name of names)assert.deepEqual(fs.readFileSync(path.join(dir,name)),fs.readFileSync('../orig/'+name));
assert.equal(a.version().currentVersion,'1.6.8');
console.log(JSON.stringify({scope:'isolated same-version compatibility fixture, ephemeral keys. No Guardian or production action',node:process.version,originalError:original.error,unchangedAllowlist:true,equalVersionRejected:true,signedByExistingR2InIsolation:true,verifiedByOriginalEngine:true,applied:r.applied,readBack:files,restoredVersion:a.version().currentVersion,restoredExact:true},null,2))
})().finally(()=>fs.rmSync(dir,{recursive:true,force:true})).catch(e=>{console.error(e.message);process.exitCode=1})
