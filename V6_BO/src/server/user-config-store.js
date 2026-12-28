'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {isDeepStrictEqual} = require('node:util');
const {withAccountLock} = require('../core/account-process-lock');
const {writePrivateSettings, markAccessSettingsInitialized, MAX_AUTHORITY_SETTINGS_BYTES} = require('./settings-paths');
const {readBoundedJson} = require('../core/bounded-evidence-json');

function configError(code, statusCode, message) {
  return Object.assign(Error(message), {code, statusCode});
}
function unavailable() {
  return configError('CONFIG_UNAVAILABLE', 503, '设置存储无法核验，请检查私有卷和备份后重试');
}
const workspaceKeys = new Set(['home','market','events','etf','sector','picks','stock','strategy','research',
  'backtest','portfolio','paper','risk','notice','evolution','data','ops']);
function favoriteWorkspaces(value) {
  if (!Array.isArray(value) || value.length > workspaceKeys.size || new Set(value).size !== value.length ||
      value.some(key => !workspaceKeys.has(key)))
    throw configError('CONFIG_INVALID', 400, '收藏包含未知或重复的工作区');
  return value.slice();
}
// The UI owns its catalogue and required cards. The backend stores only
// bounded presentation metadata, never rendering instructions or data.
function workbenchLayout(value) {
  const invalid=()=>{throw configError('CONFIG_INVALID',400,'工作台布局格式或卡片尺寸无效');};
  const exact=(v,keys)=>v && typeof v==='object' && !Array.isArray(v) &&
    Object.keys(v).length===keys.length && keys.every(k=>Object.hasOwn(v,k));
  if(!exact(value,['version','cards'])||value.version!==1||!Array.isArray(value.cards)||
      !value.cards.length||value.cards.length>64)invalid();
  const seen=new Set(),cards=[];
  for(const card of value.cards){
    if(!exact(card,['id','w','h'])||typeof card.id!=='string'||!/^[a-z][a-z0-9-]{0,63}$/.test(card.id)||
       ['constructor','prototype'].includes(card.id)||seen.has(card.id)||
       ![4,6,8,12].includes(card.w)||![1,2].includes(card.h))invalid();
    seen.add(card.id);
    cards.push({id:card.id,w:card.w,h:card.h});
  }
  const layout={version:1,cards};
  if(Buffer.byteLength(JSON.stringify(layout))>16*1024)invalid();
  return layout;
}
function revisionOf(config) {
  const revision = config && Object.hasOwn(config,'userSettingsRevision') ? config.userSettingsRevision : 0;
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER) throw unavailable();
  return revision;
}
function validateShape(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
      ['__proto__', 'constructor', 'prototype'].some(key => Object.hasOwn(config, key))) throw unavailable();
  revisionOf(config);
  return config;
}
function read(file) {
  try { fs.lstatSync(file); }
  catch(error) { if(error.code==='ENOENT')return null;throw unavailable(); }
  try {return validateShape(readBoundedJson(file,{maxBytes:MAX_AUTHORITY_SETTINGS_BYTES,rejectPublic:true}));}
  catch {throw unavailable();}
}
function guardIdentity(file) {
  try {
    const stat=fs.lstatSync(file+'.guard',{bigint:true});
    if(!stat.isFile())throw unavailable();
    return stat.dev+':'+stat.ino;
  } catch(error) {if(error.code==='ENOENT')return null;throw unavailable();}
}
function hasInitializationMarker(file) {return guardIdentity(file)!==null;}
function directoryIdentity(dir) {
  try {
    const stat=fs.lstatSync(dir,{bigint:true});
    if(!stat.isDirectory())throw unavailable();
    return stat.dev+':'+stat.ino;
  } catch {throw unavailable();}
}

// The existing config.json remains the only live configuration for HTTP writes and background tuning.
function openUserConfigStore(file, legacyFile) {
  const dir=path.dirname(file), originalDirectory=directoryIdentity(dir);
  function verifyDirectory(){if(directoryIdentity(dir)!==originalDirectory)throw unavailable();}
  let saved = read(file);
  const initialized = hasInitializationMarker(file);
  if (!saved) {
    if (initialized) throw unavailable();
    const legacy = file !== legacyFile ? read(legacyFile) : null;
    if (legacy) {
      // Elect the first migration before acquiring the permanent guard. A
      // competing/failed initializer must never authorize another legacy import.
      try {markAccessSettingsInitialized(file,true);}
      catch(error) {
        if(error.code==='EEXIST') {
          saved=read(file);
          if(!saved||!hasInitializationMarker(file))throw unavailable();
        } else throw error;
      }
      if(!saved){
        verifyDirectory();
        const migrationGuard=guardIdentity(file);
        if(!migrationGuard)throw unavailable();
        const verifyMigration=()=>{
          verifyDirectory();
          if(guardIdentity(file)!==migrationGuard)throw unavailable();
        };
        saved = withAccountLock(file, () => {
          verifyMigration();
          const existing = read(file);
          if (existing) return existing;
          writePrivateSettings(file, JSON.stringify(legacy, null, 2),{beforeRename:verifyMigration});
          verifyMigration();
          return read(file);
        },{expectedGuardIdentity:migrationGuard});
      }
    }
  }
  // Old installations may already have valid config.json but no permanent
  // initialization marker. Seal that authority before allowing a future
  // restart to mistake a missing file for a new installation or stale import.
  if (saved && !hasInitializationMarker(file)) {
    try {
      try {markAccessSettingsInitialized(file,true);}
      catch(error) {if(error.code!=='EEXIST'||!hasInitializationMarker(file))throw error;}
      if (!isDeepStrictEqual(read(file),saved))throw unavailable();
    } catch {throw unavailable();}
  }
  // Bind the live process to the observed storage and guard identity, not
  // only to JSON equality. An identical copied volume is not the same authority.
  let expectedGuard=guardIdentity(file);
  verifyDirectory();
  if(Boolean(saved)!==Boolean(expectedGuard))throw unavailable();
  function verifyStorage(){
    verifyDirectory();
    if(guardIdentity(file)!==expectedGuard)throw unavailable();
  }
  function writable() {
    try {
      verifyStorage();
      fs.accessSync(dir, fs.constants.W_OK);
      if (saved) fs.accessSync(file, fs.constants.W_OK);
      return Boolean(fs.statSync(dir).mode & 0o222) && (!saved || Boolean(fs.statSync(file).mode & 0o222));
    } catch { return false; }
  }
  function verify() {
    verifyStorage();
    if (!isDeepStrictEqual(read(file), saved)) throw unavailable();
    verifyStorage();
    return revisionOf(saved);
  }
  function persist(candidate, expectedRevision) {
    try {
      // A new, uninitialized store may elect its first guard exactly once.
      // An existing store never recreates its guard, even if it disappears
      // between the precheck and flock.
      const before=verify();
      if(!expectedGuard){
        if(!writable())throw configError('CONFIG_READ_ONLY',403,'设置存储只读，请在可写的主实例保存');
        if(expectedRevision!==undefined&&expectedRevision!==before)
          throw configError('CONFIG_CONFLICT',409,'设置已更新，请重新读取后再保存');
        validateShape(candidate);
        markAccessSettingsInitialized(file,true);
        expectedGuard=guardIdentity(file);
        if(!expectedGuard)throw unavailable();
        verifyStorage();
      }
      return withAccountLock(file, () => {
        const current = verify();
        if (!writable()) throw configError('CONFIG_READ_ONLY', 403, '设置存储只读，请在可写的主实例保存');
        if (expectedRevision !== undefined && expectedRevision !== current)
          throw configError('CONFIG_CONFLICT', 409, '设置已更新，请重新读取后再保存');
        if (current >= Number.MAX_SAFE_INTEGER - 1)
          throw configError('CONFIG_REVISION_EXHAUSTED', 409, '设置版本达到上限，请从受控备份独立迁移');
        validateShape(candidate);
        const next = {...candidate, userSettingsRevision:current + 1};
        const serialized = JSON.stringify(next, null, 2);
        const persisted = validateShape(JSON.parse(serialized));
        if (persisted.userSettingsRevision !== current + 1) throw unavailable();
        // Recheck the bound authority after staging and immediately before
        // publishing. The original writer still owns rollback and readback.
        writePrivateSettings(file, serialized,{beforeRename:verify});
        verifyStorage();
        // The durable canonical JSON is the authority, not an object carrying
        // optional undefined properties that were never written to disk.
        saved = persisted;
        return persisted.userSettingsRevision;
      },{expectedGuardIdentity:expectedGuard});
    } catch (error) {
      if (error.statusCode) throw error;
      throw unavailable();
    }
  }
  // Read only the selected original durable field, never the mutable merged
  // runtime configuration. This is a server-only read, not a public view.
  function readVerifiedField(key) {
    if(typeof key!=='string'||!key||['__proto__','constructor','prototype'].includes(key))throw unavailable();
    const revision=verify();
    return {revision,value:saved&&Object.hasOwn(saved,key)?structuredClone(saved[key]):undefined};
  }
  // Read the binding and deployment fields from one verified revision.
  function readPrivateRoute() {
    const revision=verify();
    const value={};
    for(const key of ['pushRole','feishuPrivateOwnerBinding','feishuPrivateRevision','feishuPrivateOverride',
      'feishuSecWebhook','feishuSecSecret','feishuWebhook']) {
      if(saved && Object.hasOwn(saved,key)) value[key]=structuredClone(saved[key]);
    }
    return {revision,value};
  }
  return {initial:saved ? structuredClone(saved) : {}, verify, writable, persist, readVerifiedField, readPrivateRoute};
}

module.exports = {openUserConfigStore, configError, favoriteWorkspaces, workbenchLayout};
