'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { writePrivateSettings, markAccessSettingsInitialized, MAX_AUTHORITY_SETTINGS_BYTES } = require('./settings-paths');
const {readBoundedEvidenceBytes}=require('../core/bounded-evidence-json');
const { readPrincipalIdentity } = require('./assistant-principal-identity');

function readAccess(file) {
  let source;
  // Only initial absence is a missing authority. A disappearance during a
  // verified read is an error, not permission to import another credential.
  try { fs.lstatSync(file); }
  catch(error) { if(error.code==='ENOENT')return null;throw Error('无法读取私有认证配置，请核对持久卷和文件权限'); }
  try {
    const {raw}=readBoundedEvidenceBytes(file,{maxBytes:MAX_AUTHORITY_SETTINGS_BYTES,rejectPublic:true});
    source=raw.toString('utf8');
    if(!Buffer.from(source,'utf8').equals(raw))throw Error('invalid UTF-8');
  } catch { throw Error('无法读取私有认证配置，请核对持久卷和文件权限'); }
  try {
    const data = JSON.parse(source);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error();
    // Never import retired credentials, approval requests or devices into
    // the active owner record. Historical backups are left untouched.
    delete data.view;
    if (Object.hasOwn(data,'role') && data.role !== 'edit') throw Error();
    if (data.devices != null) {
      if (typeof data.devices !== 'object' || Array.isArray(data.devices)) throw Error();
      // An obsolete or untyped record must not participate in same-fingerprint
      // deduplication, supersede the real owner, or become a grace grant.
      for (const [key, device] of Object.entries(data.devices))
        if (device?.role !== 'edit') delete data.devices[key];
    }
    if (data.revoked != null && (typeof data.revoked !== 'object' || Array.isArray(data.revoked))) throw Error();
    for (const entry of [data, data.phone]) {
      if (entry == null) continue;
      if (typeof entry !== 'object' || Array.isArray(entry) || Boolean(entry.salt) !== Boolean(entry.hash)) throw Error();
    }
    // Legacy accounts remain unbound; startup must never manufacture identity.
    // An existing corrupt identity cannot be regenerated as a different owner.
    readPrincipalIdentity(data);
    return data;
  } catch {
    throw new Error('私有认证配置无效，请从受控备份恢复后启动');
  }
}

function loadAccessSettings(file, appDir) {
  let data = readAccess(file);
  const legacy = path.join(appDir, 'access.json');
  let initialized = false;
  try {
    const guard = fs.lstatSync(file + '.guard');
    if (!guard.isFile()) throw Error('私有认证配置标记无效，请核验受控备份');
    initialized = true;
  } catch (error) { if (error.code !== 'ENOENT') throw Error('私有认证配置标记无法核验，请从受控备份恢复'); }
  if (!data) {
    // lstat also detects a dangling symlink or damaged marker. Neither is a
    // fresh installation. An absent authority requires controlled recovery.
    if (initialized) throw Error('私有认证配置缺失，请核验持久卷并从受控备份恢复');
    if (file !== legacy) data = readAccess(legacy);
    if (data) {
      // Elect a single first import. A failed or interrupted import leaves the
      // marker behind so a later restart cannot choose a different old file.
      markAccessSettingsInitialized(file, true);
      initialized = true;
      const current = readAccess(file);
      if (current) data = current;
      else writePrivateSettings(file, JSON.stringify(data));
    }
  }
  if (data) {
    // Existing markers are readable on a read-only replica. Only the first
    // upgrade and the authority writer must create and sync the marker.
    if (!initialized) markAccessSettingsInitialized(file);
    data.devices ||= {};
  }
  return data;
}

// Same guarded file reader as startup, but no migration, initialization,
// writes or credential projection. A live recipient must still match disk.
function readPersistedPrincipalIdentity(file,{now}={}) {
  return readPrincipalIdentity(readAccess(file),{now});
}
module.exports = { loadAccessSettings, readPersistedPrincipalIdentity };
