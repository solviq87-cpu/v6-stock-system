'use strict';

const fs = require('node:fs');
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
function hasInitializationMarker(file) {
  try {if(!fs.lstatSync(file+'.guard').isFile())throw unavailable();return true;}
  catch(error) {if(error.code==='ENOENT')return false;throw unavailable();}
}

// The existing config.json remains the only live configuration for HTTP writes and background tuning.
function openUserConfigStore(file, legacyFile) {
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
      if(!saved)saved = withAccountLock(file, () => {
        const existing = read(file);
        if (existing) return existing;
        writePrivateSettings(file, JSON.stringify(legacy, null, 2));
        return read(file);
      });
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
  function writable() {
    try {
      const dir = require('node:path').dirname(file);
      fs.accessSync(dir, fs.constants.W_OK);
      if (saved) fs.accessSync(file, fs.constants.W_OK);
      return Boolean(fs.statSync(dir).mode & 0o222) && (!saved || Boolean(fs.statSync(file).mode & 0o222));
    } catch { return false; }
  }
  function verify() {
    if (saved && !hasInitializationMarker(file)) throw unavailable();
    if (!isDeepStrictEqual(read(file), saved)) throw unavailable();
    return revisionOf(saved);
  }
  function persist(candidate, expectedRevision) {
    try {
      // Check before the lock: its O_CREAT must not conceal loss of an established guard.
      verify();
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
        // The flock sidecar exists at this point; synchronize its directory
        // entry before committing settings, including the very first save.
        markAccessSettingsInitialized(file);
        writePrivateSettings(file, serialized);
        // The durable canonical JSON is the authority, not an object carrying
        // optional undefined properties that were never written to disk.
        saved = persisted;
        return persisted.userSettingsRevision;
      });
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
  return {initial:saved ? structuredClone(saved) : {}, verify, writable, persist, readVerifiedField};
}

module.exports = {openUserConfigStore, configError, favoriteWorkspaces};
