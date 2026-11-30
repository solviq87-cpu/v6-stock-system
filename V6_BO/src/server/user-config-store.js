'use strict';

const fs = require('node:fs');
const {isDeepStrictEqual} = require('node:util');
const {withAccountLock} = require('../core/account-process-lock');
const {writePrivateSettings} = require('./settings-paths');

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
  const revision = config?.userSettingsRevision ?? 0;
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER) throw unavailable();
  return revision;
}
function read(file) {
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw unavailable();
  }
  try {
    if (!fs.fstatSync(fd).isFile()) throw unavailable();
    const config = JSON.parse(fs.readFileSync(fd, 'utf8'));
    if (!config || typeof config !== 'object' || Array.isArray(config) ||
        ['__proto__', 'constructor', 'prototype'].some(key => Object.hasOwn(config, key))) throw unavailable();
    revisionOf(config);
    return config;
  } catch { throw unavailable(); }
  finally { fs.closeSync(fd); }
}

// The existing config.json remains the only live configuration for HTTP writes and background tuning.
function openUserConfigStore(file, legacyFile) {
  let saved = read(file);
  if (!saved) {
    if (fs.existsSync(file + '.guard')) throw unavailable();
    const legacy = file !== legacyFile ? read(legacyFile) : null;
    if (legacy) {
      saved = withAccountLock(file, () => {
        const existing = read(file);
        if (existing) return existing;
        writePrivateSettings(file, JSON.stringify(legacy, null, 2));
        return read(file);
      });
    }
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
    if (!isDeepStrictEqual(read(file), saved)) throw unavailable();
    return revisionOf(saved);
  }
  function persist(candidate, expectedRevision) {
    try {
      return withAccountLock(file, () => {
        const current = verify();
        if (!writable()) throw configError('CONFIG_READ_ONLY', 403, '设置存储只读，请在可写的主实例保存');
        if (expectedRevision !== undefined && expectedRevision !== current)
          throw configError('CONFIG_CONFLICT', 409, '设置已更新，请重新读取后再保存');
        const next = {...candidate, userSettingsRevision:current + 1};
        writePrivateSettings(file, JSON.stringify(next, null, 2));
        saved = structuredClone(next);
        return next.userSettingsRevision;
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
