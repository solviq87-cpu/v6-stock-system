'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fork, spawnSync } = require('node:child_process');
const { enroll, consume, reserve } = require('../src/server/owner-recovery');
const supported = Number.isInteger(process.geteuid?.());
const timeout = 30 * 60 * 1000;
function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-owner-'));
  t.after(() => fs.rmSync(base,{force:true,recursive:true}));
  const file = path.join(base,'access.json');
  const account = {hash:'editor-hash',salt:'editor-salt',gen:4,phone:{hash:'phone-hash'},devices:{kept:true}};
  fs.writeFileSync(file,JSON.stringify(account),{mode:0o600});
  return {base,file,account};
}
test('OS owner enrollment stores only a private purpose-bound digest and preserves existing account', {skip:!supported}, t => {
  const {base,file,account}=fixture(t), before=fs.readFileSync(file);
  const {code}=enroll(file,'reset-password',1000);
  const directory=path.join(base,'.fayo-owner-recovery');
  const envelope=fs.readFileSync(path.join(directory,'reset-password.json'),'utf8');
  assert.match(code,/^FYR1-[A-Za-z0-9_-]{43}$/); assert.equal(envelope.includes(code),false);
  assert.equal(fs.statSync(directory).mode & 0o777,0o700);
  assert.deepEqual(fs.readFileSync(file),before);
  assert.equal(consume(file,account,'change-feishu',code,1000),false);
  assert.equal(consume(file,{...account,gen:5},'reset-password',code,1000),false);
  assert.equal(consume(file,account,'reset-password',code,1000),true);
  assert.equal(consume(file,account,'reset-password',code,1000),false);
});
test('replacement and expiration retire old codes; only account recovery can be enrolled', {skip:!supported}, t => {
  const {file,account}=fixture(t);
  const a=enroll(file,'reset-password',100), b=enroll(file,'reset-password',100);
  for(const purpose of ['change-feishu','sensitive-settings'])assert.throws(()=>enroll(file,purpose,100),/reset-password/);
  assert.equal(consume(file,account,'reset-password',a.code,101),false);
  assert.equal(consume(file,account,'reset-password',b.code,100+timeout),false);
  assert.equal(consume(file,account,'reset-password',b.code,99),false);
  assert.equal(consume(file,account,'change-feishu',b.code,101),false);
});
test('enrollment rejects writable or linked authority paths and automatic non-TTY issuance', {skip:!supported}, t => {
  const {base,file}=fixture(t);
  fs.chmodSync(file,0o666);
  assert.throws(()=>enroll(file,'reset-password'));
  fs.chmodSync(file,0o600);const link=path.join(base,'linked.json');fs.symlinkSync(file,link);
  assert.throws(()=>enroll(link,'reset-password'));
  const cli=spawnSync(process.execPath,[path.join(__dirname,'../scripts/issue-owner-recovery.js'),'reset-password'],{encoding:'utf8'});
  assert.equal(cli.status,1);assert.equal(cli.stdout,'');assert.ok(!cli.stderr.includes('FYR1-'));
});
test('concurrent workers can consume a recovery credential only once across restarts', {skip:!supported}, async t => {
  const {file,account}=fixture(t),{code}=enroll(file,'reset-password');
  // Send the fixture credential via IPC. No secrets in command arguments or logs.
  const worker = `const {consume}=require(${JSON.stringify(require.resolve('../src/server/owner-recovery'))});process.once('message',m=>{process.send(consume(m.file,m.account,'reset-password',m.code));process.disconnect();});`;
  const use = () => new Promise((resolve,reject) => {
    const child = fork('-e',[worker],{silent:true});
    child.on('error',reject);child.once('message',resolve);
    child.once('exit',c=>{if(c)reject(Error('worker failed'));});child.send({file,account,code});
  });
  const results=await Promise.all([use(),use(),use()]);
  assert.deepEqual(results.sort(),[false,false,true]);
});
test('actual reset route accepts an enrolled owner key without Feishu and keeps authorized devices across restart', {skip:!supported}, async t => {
  const { createFixture } = require('./helpers/v6-studio-fixture');
  const volume = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-owner-http-'));
  let server;
  t.after(async () => { if(server)await server.close();fs.rmSync(volume,{recursive:true,force:true}); });
  server=await createFixture({count:0,privateSettingsDir:volume});
  const authority=path.join(volume,'access.json');
  const owner=enroll(authority,'reset-password');
  const replacement=require('node:crypto').randomBytes(24).toString('hex');
  const post=async(recoveryCode,pwd)=> (await server.request('/api/lock/reset-pwd','POST',{recoveryCode,newPassword:pwd,fp:'owner-fixture',name:'recovery'},'')).body;
  const before=JSON.parse(fs.readFileSync(authority));
  assert.equal((await post('invalid',replacement)).ok,false);
  const result=await post(owner.code,replacement);
  assert.equal(result.ok,true);assert.equal(result.role,'edit');assert.ok(result.deviceToken);
  const after=JSON.parse(fs.readFileSync(authority));
  for(const [key,value] of Object.entries(before.devices)) assert.deepEqual(after.devices[key],value);
  assert.deepEqual(after.view,before.view);
  assert.equal((await post(owner.code,replacement)).ok,false);
  await server.close(); server=null;
  server=await createFixture({count:0,privateSettingsDir:volume,loginPassword:replacement});
  assert.equal((await server.request('/api/lock/status','GET',null,result.deviceToken)).body.role,'edit');
  assert.equal((await post(owner.code,replacement)).ok,false);
});

test('known rolled-back writes release the reservation while concurrent use stays blocked', {skip:!supported}, t => {
  const {file,account}=fixture(t);
  const {code}=enroll(file,'reset-password');
  const held=reserve(file,account,'reset-password',code);
  assert.ok(held);
  assert.equal(consume(file,account,'reset-password',code),false);
  held.release();
  assert.equal(consume(file,account,'reset-password',code),true);
  assert.equal(consume(file,account,'reset-password',code),false);
});
test('actual failed password save preserves the same owner recovery key for a safe retry', {skip:!supported}, async t => {
  const {createFixture}=require('./helpers/v6-studio-fixture');
  const volume=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-owner-retry-'));
  let server;
  t.after(async()=>{if(server)await server.close();fs.rmSync(volume,{recursive:true,force:true});});
  const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
  const start=source.indexOf("if (p === '/api/lock/reset-pwd'");
  const injected=source.slice(0,start)+source.slice(start).replace('if (!saveAccess()) {\n      accessSecret = previousAccessSecret;',
    'if (fs.existsSync(path.join(path.dirname(ACCESS_FILE),"test-deny-save")) || !saveAccess()) {\n      accessSecret = previousAccessSecret;');
  assert.notEqual(injected,source);
  server=await createFixture({count:0,privateSettingsDir:volume,serverSource:injected});
  const authority=path.join(volume,'access.json'), before=fs.readFileSync(authority);
  const owner=enroll(authority,'reset-password');
  const password=require('node:crypto').randomBytes(24).toString('hex');
  const post=()=>server.request('/api/lock/reset-pwd','POST',{recoveryCode:owner.code,newPassword:password},'');
  const fault=path.join(volume,'test-deny-save');
  fs.writeFileSync(fault,'deny');
  assert.equal((await post()).body.ok,false);
  assert.deepEqual(fs.readFileSync(authority),before);
  fs.unlinkSync(fault);
  assert.equal((await post()).body.ok,true);
  assert.equal((await post()).body.ok,false);
});

test('nonfinite or fractional recovery clocks cannot issue or redeem a key', {skip:!supported}, t=>{
 const {base,file,account}=fixture(t);
 for(const now of [NaN,Infinity,-Infinity,0,-1,1000.5,'1000'])assert.throws(()=>enroll(file,'reset-password',now),/时钟/);
 assert.equal(fs.existsSync(path.join(base,'.fayo-owner-recovery')),false);
 const {code}=enroll(file,'reset-password',1000);
 for(const now of [NaN,Infinity,-Infinity,0,-1,1000.5,'1000'])assert.equal(consume(file,account,'reset-password',code,now),false);
 assert.equal(consume(file,account,'reset-password',code,1000),true);
});
test('a rollback handle cannot release a later reservation or be used twice', {skip:!supported}, t=>{
 const {file,account}=fixture(t),{code}=enroll(file,'reset-password',1000);
 const old=reserve(file,account,'reset-password',code,1000);assert.ok(old);
 assert.equal(old.release(),true);
 const newer=reserve(file,account,'reset-password',code,1001);assert.ok(newer);
 assert.equal(old.release(),false);assert.equal(consume(file,account,'reset-password',code,1001),false);
 assert.equal(newer.release(),true);assert.equal(newer.release(),false);
 assert.equal(consume(file,account,'reset-password',code,1002),true);
});

test('an emergency reset cannot overwrite a newer device revocation on the private volume', {skip:!supported}, async t=>{
  const {createFixture}=require('./helpers/v6-studio-fixture');
  const volume=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-owner-volume-'));
  let server;
  t.after(async()=>{if(server)await server.close();fs.rmSync(volume,{recursive:true,force:true});});
  server=await createFixture({count:0,privateSettingsDir:volume});
  const file=path.join(volume,'access.json');
  const key=enroll(file,'reset-password');
  const persisted=JSON.parse(fs.readFileSync(file));
  const [device]=Object.keys(persisted.devices);
  assert.ok(device);
  // A second commit to the disposable volume occurred after this reader loaded it.
  delete persisted.devices[device];
  persisted.revoked={...persisted.revoked,[device]:Date.now()};
  const updated=JSON.stringify(persisted);
  require('../src/server/settings-paths').writePrivateSettings(file,updated);
  const result=await server.request('/api/lock/reset-pwd','POST',{
    recoveryCode:key.code,newPassword:require('node:crypto').randomBytes(24).toString('hex')
  },'');
  assert.equal(result.body.ok,false);
  assert.equal(Object.hasOwn(result.body,'token'),false);
  assert.ok(fs.readFileSync(file,'utf8')===updated);
  assert.equal(consume(file,persisted,'reset-password',key.code),true);
});
