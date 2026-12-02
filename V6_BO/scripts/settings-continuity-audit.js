#!/usr/bin/env node
'use strict';
// Read-only operator preflight. Never import old config, initialize a store,
// send a notification, or print private paths, contents, hashes or env values.
const fs=require('node:fs'),path=require('node:path');
const {userSettingsFile,MAX_AUTHORITY_SETTINGS_BYTES}=require('../src/server/settings-paths');
const {readBoundedJson}=require('../src/core/bounded-evidence-json');
const {routeDiagnostics}=require('../src/server/feishu-settings');
function probe(file,kind='file'){
 try{
  const s=fs.lstatSync(file);
  const regular=kind==='dir'?s.isDirectory():s.isFile();
  return {status:regular?'present':'invalid-type',privateMode:regular&&(s.mode&0o077)===0};
 }catch(e){return {status:e.code==='ENOENT'?'missing':'unreadable',privateMode:null};}
}
function readAuthority(file,kind){
 const p=probe(file);
 if(p.status!=='present')return {status:p.status,data:null,privateMode:p.privateMode};
 try{
  const data=readBoundedJson(file,{maxBytes:MAX_AUTHORITY_SETTINGS_BYTES,rejectPublic:true});
  if(!data||typeof data!=='object'||Array.isArray(data)||['__proto__','constructor','prototype'].some(k=>Object.hasOwn(data,k)))throw Error();
  if(kind==='config'&&Object.hasOwn(data,'userSettingsRevision')&&(!Number.isSafeInteger(data.userSettingsRevision)||data.userSettingsRevision<0||data.userSettingsRevision>=Number.MAX_SAFE_INTEGER))throw Error();
  return {status:'readable',data,privateMode:p.privateMode};
 }catch{return {status:'invalid-or-unreadable',data:null,privateMode:p.privateMode};}
}
function audit({appDir=path.resolve(__dirname,'..'),env=process.env}={}){
 const warnings=[],requireExisting=env.V6_REQUIRE_EXISTING_USER_SETTINGS==='1';
 let configPath,accessPath;
 try{
  // The read-only probe may inspect a failed continuity gate; it may never bypass
  // that gate for a real service start or create a new authority.
  const diagnosticEnv={V6_USER_SETTINGS_DIR:env.V6_USER_SETTINGS_DIR};
  configPath=userSettingsFile(appDir,'config.json',diagnosticEnv);
  accessPath=userSettingsFile(appDir,'access.json',diagnosticEnv);
 }catch{
  return {schemaVersion:1,status:'blocked',reason:'settings-path-unavailable',durability:'not-proven',writesPerformed:false,notificationsSent:false};
 }
 const root=path.dirname(configPath),config=readAuthority(configPath,'config'),access=readAuthority(accessPath,'access');
 const configGuard=probe(configPath+'.guard'),accessGuard=probe(accessPath+'.guard');
 if(config.status!=='readable')warnings.push('config-'+config.status);
 if(access.status!=='readable')warnings.push('access-'+access.status);
 if(configGuard.status!=='present')warnings.push('config-guard-'+configGuard.status);
 if(accessGuard.status!=='present')warnings.push('access-guard-'+accessGuard.status);
 if(config.privateMode===false||access.privateMode===false||configGuard.privateMode===false||accessGuard.privateMode===false)warnings.push('authority-permission-review');
 if(env.QD_CLOUD==='1'&&env.V6_USER_SETTINGS_DIR===undefined)warnings.push('cloud-settings-in-app-directory');
 if(env.V6_REQUIRE_EXISTING_USER_SETTINGS!==undefined&&!['0','1'].includes(env.V6_REQUIRE_EXISTING_USER_SETTINGS))warnings.push('continuity-flag-invalid');
 let strictPreflight=false,sameFilesystem=null;
 try{userSettingsFile(appDir,'config.json',{V6_USER_SETTINGS_DIR:env.V6_USER_SETTINGS_DIR,V6_REQUIRE_EXISTING_USER_SETTINGS:'1'});strictPreflight=true;}catch{}
 try{sameFilesystem=fs.statSync(root).dev===fs.statSync(appDir).dev;}catch{}
 const data=config.data||{};
 const routes=Object.fromEntries(['public','private'].map(k=>[k,routeDiagnostics(data,env,k)]));
 for(const [k,v]of Object.entries(routes))if(v.reason!=='configured-unverified')warnings.push(k+'-route-'+v.reason);
 // These are original storage locations, not a replacement data directory.
 // Presence is inventory only; absence can be legitimate for an unused feature.
 const loc=(key,fallback)=>typeof env[key]==='string'&&path.isAbsolute(env[key])?env[key]:path.join(appDir,fallback);
 const research=loc('V6_RESEARCH_WORKSPACE_DIR','data/research-workspace');
 const inventory=[
  ['holdings',path.join(appDir,'holdings.json'),'file'],['holdings-audit',path.join(appDir,'.holdings_ops.json'),'file'],
  ['holdings-backup',path.join(appDir,'.holdings_bak'),'dir'],['holdings-notice',path.join(appDir,'.holdings_push.json'),'file'],
  ['paper-compat',path.join(appDir,'paper.json'),'file'],['order-accounts',loc('V6_ORDER_ACCOUNTS_DIR','data/order-accounts'),'dir'],
  ['push-history',path.join(appDir,'pushlog.json'),'file'],['push-governance',path.join(appDir,'pushgov.json'),'file'],
  ['watchlist',path.join(appDir,'data/fast-stock-watch.json'),'file'],['research-watch',loc('V6_STOCK_RESEARCH_WATCH_DIR','data/stock-research-watchlist'),'dir'],
  ['research',research,'dir'],['forecasts',research+'-forecasts','dir'],['risk-evidence',loc('V6_RISK_EVIDENCE_DIR','data/risk-evidence'),'dir'],
  ['data-root',path.join(appDir,'data'),'dir'],['durable-root',path.join(appDir,'durable'),'dir']
 ].map(([id,file,kind])=>({id,...probe(file,kind)}));
 return {schemaVersion:1,status:requireExisting&&!strictPreflight?'blocked':warnings.length?'attention':'observed',
  config:{status:config.status,guard:configGuard.status,revision:config.data?(config.data.userSettingsRevision??0):null,privateMode:config.privateMode},
  access:{status:access.status,guard:accessGuard.status,privateMode:access.privateMode,
   storedDeviceRecords:access.data?.devices&&typeof access.data.devices==='object'&&!Array.isArray(access.data.devices)?Object.keys(access.data.devices).length:null},
  storage:{explicitDirectory:env.V6_USER_SETTINGS_DIR!==undefined,strictRequired:requireExisting,strictPreflight,sameFilesystem,legacyConfig:configPath!==path.join(appDir,'config.json')?probe(path.join(appDir,'config.json')).status:'same-location',durability:'not-proven'},
  instance:['primary','replica'].includes(data.pushRole)?data.pushRole:'unknown',
  routeBasis:config.status==='readable'?'disk-and-current-process-environment':'environment-and-unverified-config',
  routes,inventory,warnings,connectionVerified:false,deviceReceiptVerified:false,durability:'not-proven',writesPerformed:false,notificationsSent:false};
}
if(require.main===module){
 try{const result=audit();process.stdout.write(JSON.stringify(result,null,2)+'\n');if(result.status==='blocked')process.exitCode=2;else if(result.status==='attention')process.exitCode=1;}
 catch{process.stderr.write('私有设置自检失败；请在原节点核对权限与挂载。\n');process.exitCode=2;}
}
module.exports={audit};
