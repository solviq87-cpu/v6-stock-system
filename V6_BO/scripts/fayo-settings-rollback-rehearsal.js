#!/usr/bin/env node
'use strict';
// Cross-version configuration rehearsal on a fresh disposable directory only.
// Usage: node scripts/fayo-settings-rollback-rehearsal.js OLD_V6_BO NEW_V6_BO
// Pass trusted, immutable code checkouts, NOT private data directories.
// No server, authentication, trading, model, notification or deployment starts.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const {readBoundedEvidenceBytes}=require('../src/core/bounded-evidence-json');
const paths=['src/server/user-config-store.js','src/server/settings-paths.js','src/core/account-process-lock.js','src/core/bounded-evidence-json.js'];
function inspectRoot(root){
 const directory=fs.realpathSync(root);
 const hashes=Object.fromEntries(paths.map(file=>[file,digest(readBoundedEvidenceBytes(path.join(directory,file),{maxBytes:4*1024*1024,localOnly:true}).raw)]));
 return {directory,hashes};
}
function load(source){
 assert.deepEqual(inspectRoot(source.directory).hashes,source.hashes,'rehearsal source changed before loading');
 return {...source,...require(path.join(source.directory,paths[0])),...require(path.join(source.directory,paths[1]))};
}
function rehearsal(oldRoot,newRoot){
 const before=inspectRoot(oldRoot),after=inspectRoot(newRoot);
 assert.notEqual(before.directory,after.directory,'two separate source versions are required');
 assert.notDeepEqual(before.hashes,after.hashes,'the two settings implementations must be distinct');
 const old=load(before),next=load(after);
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-rollback-isolated-'));
 try{
  const app=path.join(root,'app'),volume=path.join(root,'volume');
  fs.mkdirSync(app,{mode:0o700});fs.mkdirSync(volume,{mode:0o700});
  const config=path.join(volume,'config.json'),access=path.join(volume,'access.json'),legacy=path.join(app,'config.json');
  const initial={userSettingsRevision:7,feishuWebhook:'https://open.feishu.cn/open-apis/bot/v2/hook/fixture-public-only',
   feishuSecret:'fixture-public-signature',feishuSecWebhook:'https://open.feishu.cn/open-apis/bot/v2/hook/fixture-private-only',
   feishuSecSecret:'fixture-private-signature',feishuPublicOverride:true,feishuPrivateOverride:true,
   favoriteWorkspaces:['home'],pushMaxPerDay:11,watchlist:['600000'],futureExtension:{fixture:true}};
  const auth={salt:'fixture-salt',hash:'fixture-old-hash',gen:1,devices:{old:{role:'edit'}},revoked:{}};
  fs.writeFileSync(legacy,JSON.stringify(initial),{mode:0o600});
  fs.writeFileSync(path.join(app,'access.json'),JSON.stringify(auth),{mode:0o600});
  const oldStore=old.openUserConfigStore(config,legacy);
  assert.deepEqual(oldStore.initial,initial);assert.equal(oldStore.verify(),7);
  old.writePrivateSettings(access,JSON.stringify(auth));
  const preserved=['account.json','watchlist.json','history.json','learning.json'].map((name,i)=>{
   const file=path.join(volume,name),bytes=Buffer.from(JSON.stringify({fixture:i,revision:3}));
   fs.writeFileSync(file,bytes,{mode:0o600});return {file,bytes};
  });
  const env={V6_USER_SETTINGS_DIR:volume,V6_REQUIRE_EXISTING_USER_SETTINGS:'1'};
  assert.equal(next.userSettingsFile(app,'config.json',env),config);
  assert.equal(next.userSettingsFile(app,'access.json',env),access);
  const upgraded=next.openUserConfigStore(config,legacy);
  assert.deepEqual(upgraded.initial,initial);assert.equal(upgraded.verify(),7);
  const changed={...initial,feishuWebhook:'',feishuSecret:'',feishuPublicOverride:true,
   favoriteWorkspaces:['home','research'],pushMaxPerDay:13,watchlist:['600000','000001'],newVersionPreference:{fixture:true}};
  assert.equal(upgraded.persist(changed,7),8);
  const newAuth={...auth,hash:'fixture-new-hash',gen:2,devices:{fresh:{role:'edit'}},revoked:{old:1}};
  next.writePrivateSettings(access,JSON.stringify(newAuth));
  const beforeRollback=fs.readFileSync(config),accessBytes=fs.readFileSync(access);
  assert.throws(()=>oldStore.verify(),{code:'CONFIG_UNAVAILABLE'});
  // The newer strict check MUST remain external to old binaries during rollback.
  assert.equal(next.userSettingsFile(app,'config.json',env),old.userSettingsFile(app,'config.json',env));
  const rolled=old.openUserConfigStore(config,legacy);
  assert.deepEqual(rolled.initial,{...changed,userSettingsRevision:8});
  assert.equal(rolled.verify(),8);
  assert.deepEqual(fs.readFileSync(config),beforeRollback);
  assert.deepEqual(fs.readFileSync(access),accessBytes);assert.deepEqual(JSON.parse(accessBytes),newAuth);
  assert.throws(()=>rolled.persist(initial,7),{code:'CONFIG_CONFLICT'});
  assert.deepEqual(fs.readFileSync(config),beforeRollback);
  // A valid post-rollback write also carries all newer/unknown settings fields.
  assert.equal(rolled.persist({...rolled.initial,pushMaxPerDay:14},8),9);
  const upgradedAgain=next.openUserConfigStore(config,legacy);
  assert.deepEqual(upgradedAgain.initial,{...changed,pushMaxPerDay:14,userSettingsRevision:9});
  assert.deepEqual(fs.readFileSync(access),accessBytes);
  for(const item of preserved)assert.deepEqual(fs.readFileSync(item.file),item.bytes);
  for(const file of [config,access,config+'.guard',access+'.guard'])assert.equal(fs.statSync(file).mode&0o077,0);
  assert.deepEqual(JSON.parse(fs.readFileSync(legacy)),initial);
  // An old binary may not implement the newer strict switch. Simulate total
  // volume loss; the newer preflight must block before launching either version.
  const savedVolume=volume+'-saved';fs.renameSync(volume,savedVolume);fs.mkdirSync(volume,{mode:0o700});
  assert.throws(()=>next.userSettingsFile(app,'config.json',env),/停止初始化/);
  assert.throws(()=>next.userSettingsFile(app,'access.json',env),/停止初始化/);
  assert.deepEqual(fs.readdirSync(volume),[]);
  fs.rmdirSync(volume);fs.renameSync(savedVolume,volume);
  assert.equal(next.openUserConfigStore(config,legacy).verify(),9);
  assert.deepEqual(inspectRoot(old.directory).hashes,old.hashes,'old rehearsal source changed');
  assert.deepEqual(inspectRoot(next.directory).hashes,next.hashes,'new rehearsal source changed');
  return {status:'passed',scope:'configuration store and private access-file bytes only; synthetic offline fixture',sourceBytesUnchanged:true,
   oldSourceSha256:old.hashes,newSourceSha256:next.hashes,
   checks:['old migration and new strict read','new write survives rollback','stale revision denied','new fields survive old write','access-file bytes and revoked-device records preserved','unrelated fixture bytes unchanged','private mode and guard retained','empty replacement volume blocked by newer preflight','same original volume reopened'],
   fullAccountSchemaVerified:false,actualDeviceAuthorizationVerified:false,actualContainerLifecycleVerified:false,productionVerified:false,rollbackRequiresNewerPreflight:true};
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
if(require.main===module){
 if(process.argv.length!==4){console.error('Usage: node fayo-settings-rollback-rehearsal.js OLD_V6_BO NEW_V6_BO');process.exitCode=2;}
 else try{console.log(JSON.stringify(rehearsal(process.argv[2],process.argv[3]),null,2));}
 catch(e){console.error('isolated rehearsal failed:',e.code||e.name);process.exitCode=1;}
}
module.exports={rehearsal};
