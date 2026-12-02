'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {userSettingsFile}=require('../src/server/settings-paths');
const {openUserConfigStore}=require('../src/server/user-config-store');
const {writePrivateSettings}=require('../src/server/settings-paths');
const {audit}=require('../scripts/settings-continuity-audit');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-continuity-')),appDir=path.join(dir,'app'),volume=path.join(dir,'volume');
 fs.mkdirSync(appDir,{mode:0o700});fs.mkdirSync(volume,{mode:0o700});
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return {appDir,volume,env:{QD_CLOUD:'1',V6_USER_SETTINGS_DIR:volume,V6_REQUIRE_EXISTING_USER_SETTINGS:'1'}};
}
function initialize(f){
 const config=path.join(f.volume,'config.json'),access=path.join(f.volume,'access.json');
 openUserConfigStore(config,config).persist({pushRole:'primary',feishuSecWebhook:'https://open.feishu.cn/open-apis/bot/v2/hook/synthetic-audit-private',feishuSecSecret:'synthetic-secret-no-output',favoriteWorkspaces:['research']},0);
 writePrivateSettings(access,JSON.stringify({salt:'synthetic-salt',hash:'synthetic-hash',devices:{syntheticDevice:1}}));
}
test('known existing deployment cannot start from a new empty directory after total volume loss',t=>{
 const f=fixture(t);assert.throws(()=>userSettingsFile(f.appDir,'config.json',f.env),/停止初始化/);
 assert.deepEqual(fs.readdirSync(f.volume),[]);initialize(f);
 assert.equal(userSettingsFile(f.appDir,'access.json',f.env),path.join(f.volume,'access.json'));
 const previous=f.volume+'-old';fs.renameSync(f.volume,previous);fs.mkdirSync(f.volume,{mode:0o700});
 assert.throws(()=>userSettingsFile(f.appDir,'access.json',f.env),/停止初始化/);
 const result=audit(f);assert.equal(result.status,'blocked');assert.equal(result.storage.strictPreflight,false);assert.deepEqual(fs.readdirSync(f.volume),[]);
 assert.equal(fs.existsSync(path.join(previous,'config.json')),true);
 fs.rmdirSync(f.volume);fs.renameSync(previous,f.volume);
 assert.equal(userSettingsFile(f.appDir,'config.json',f.env),path.join(f.volume,'config.json'));
 assert.equal(openUserConfigStore(path.join(f.volume,'config.json'),path.join(f.appDir,'config.json')).initial.favoriteWorkspaces[0],'research');
});
test('continuity audit never imports stale config, modifies files or exposes credentials',t=>{
 const f=fixture(t);initialize(f);
 const names=fs.readdirSync(f.volume),before=names.map(name=>fs.readFileSync(path.join(f.volume,name)));
 const result=audit(f),serialized=JSON.stringify(result);
 assert.equal(result.config.status,'readable');assert.equal(result.config.revision,1);
 assert.equal(result.storage.strictPreflight,true);assert.equal(result.routes.private.reason,'configured-unverified');
 assert.equal(result.connectionVerified,false);assert.equal(result.deviceReceiptVerified,false);
 assert.equal(result.durability,'not-proven');assert.equal(result.access.storedDeviceRecords,1);
 assert.doesNotMatch(serialized,/synthetic-|syntheticDevice|https:|\/tmp\//);
 assert.deepEqual(fs.readdirSync(f.volume),names);
 assert.deepEqual(names.map(name=>fs.readFileSync(path.join(f.volume,name))),before);
 fs.unlinkSync(path.join(f.volume,'config.json'));
 fs.writeFileSync(path.join(f.appDir,'config.json'),'{"favoriteWorkspaces":["home"]}',{mode:0o600});
 const missing=audit(f);assert.equal(missing.status,'blocked');assert.equal(missing.config.status,'missing');assert.equal(missing.storage.legacyConfig,'present');
 assert.equal(fs.existsSync(path.join(f.volume,'config.json')),false);
});
test('strict mode rejects missing explicit root, invalid flags, unsafe permissions and symlink guards',t=>{
 const f=fixture(t);
 assert.throws(()=>userSettingsFile(f.appDir,'config.json',{V6_REQUIRE_EXISTING_USER_SETTINGS:'1'}),/显式/);
 assert.throws(()=>userSettingsFile(f.appDir,'config.json',{V6_REQUIRE_EXISTING_USER_SETTINGS:'yes'}),/开关/);
 initialize(f);const file=path.join(f.volume,'config.json');
 fs.chmodSync(file,0o644);assert.throws(()=>userSettingsFile(f.appDir,'config.json',f.env),/权限异常/);fs.chmodSync(file,0o600);
 fs.unlinkSync(file+'.guard');fs.symlinkSync(file,file+'.guard');assert.throws(()=>userSettingsFile(f.appDir,'config.json',f.env),/权限异常/);
});
