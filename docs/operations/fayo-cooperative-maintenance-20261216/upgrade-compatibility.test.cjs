'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const engine=require(process.env.FAYO_COMPATIBILITY_CANDIDATE),original=require(process.env.FAYO_ORIGINAL_UPGRADER);
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-gateway-compat-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const keys=crypto.generateKeyPairSync('ed25519');const api=engine.create(dir,{privateKeyPem:keys.privateKey.export({type:'pkcs8',format:'pem'}),publicKeyPem:keys.publicKey.export({type:'spki',format:'pem'})});
 fs.writeFileSync(path.join(dir,'tx','self-upgrade-state.json'),JSON.stringify({version:'1.6.8',applied:[]}));
 const bytes=Buffer.from('module.exports={fixture:true};\n'),files=[{path:'guardian.js',sha256:digest(bytes),size:bytes.length}];return {dir,api,bytes,files,pub:keys.publicKey.export({type:'spki',format:'pem'})};
}
test('the compatibility change recognizes real 1.6.8 without altering registered identity',t=>{
 const f=fixture(t);assert.equal(f.api.version().currentVersion,'1.6.8');assert.equal(f.api.begin({targetVersion:'1.6.9',files:f.files}).ok,true);assert.equal(f.api.version().currentVersion,'1.6.8');
});
test('same-version and downgrade targets remain rejected',t=>{
 const f=fixture(t);for(const targetVersion of ['1.6.8','1.6.7'])assert.equal(f.api.begin({targetVersion,files:f.files}).ok,false);
});
test('whitelist and credential hard protections remain unchanged',t=>{
 const f=fixture(t);for(const p of ['self-upgrade.js','../guardian.js','config.json','deploy_private.pem','prod_token.txt'])assert.equal(f.api.begin({targetVersion:'1.6.9',files:[{...f.files[0],path:p}]}).ok,false);
});
test('wrong chunk hash and missing signature authorization cannot pass',t=>{
 const f=fixture(t);const b=f.api.begin({targetVersion:'1.6.9',files:f.files});assert.equal(f.api.chunk({sessionId:b.sessionId,path:'guardian.js',offset:0,base64:f.bytes.toString('base64'),chunkSha256:'0'.repeat(64)}).ok,false);
 assert.equal(f.api.verifyAuth('nonexistent').ok,false);
});
test('original signature preview and original Guardian-side verifier remain usable in an isolated directory',t=>{
 const f=fixture(t);const b=f.api.begin({targetVersion:'1.6.9',files:f.files});assert.equal(b.ok,true);
 assert.equal(f.api.chunk({sessionId:b.sessionId,path:'guardian.js',offset:0,base64:f.bytes.toString('base64'),chunkSha256:digest(f.bytes)}).ok,true);
 const p=f.api.preview({sessionId:b.sessionId});assert.equal(p.ok,true);assert.equal(p.authorized,true);
 assert.equal(f.api.verifyAuth(b.sessionId).ok,true);const originalVerifier=original.create(f.dir,{publicKeyPem:f.pub});assert.equal(originalVerifier.verifyAuth(b.sessionId).ok,true);assert.equal(originalVerifier.verifyAuth.toString(),f.api.verifyAuth.toString());assert.equal(fs.existsSync(path.join(f.dir,'guardian.js')),false);
});
