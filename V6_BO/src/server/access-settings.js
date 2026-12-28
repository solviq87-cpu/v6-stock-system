'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {isDeepStrictEqual} = require('node:util');
const {withAccountLock} = require('../core/account-process-lock');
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
// Bind writes to the owner snapshot loaded by this server. A reset, device
// touch or login must never replace a newer revocation from another writer.
function openAccessStore(file, appDir) {
  const directory = path.dirname(file);
  function identity(name, isDir = false) {
    const stat = fs.lstatSync(name, {bigint:true});
    if (!(isDir ? stat.isDirectory() : stat.isFile())) throw Error('认证存储身份无效');
    return stat.dev + ':' + stat.ino;
  }
  const root = identity(directory,true);
  let saved = loadAccessSettings(file, appDir);
  let guard = saved ? identity(file+'.guard') : null;
  function rejectLegacyWriter() {
    if (fs.lstatSync(file+'.lock',{throwIfNoEntry:false})) throw Error('认证写入存在旧锁，需离线核验');
  }
  function verifyStorage() {
    rejectLegacyWriter();
    if (identity(directory,true) !== root || identity(file+'.guard') !== guard)
      throw Error('认证存储已更换，请重新核验私有卷');
  }
  function verify() {
    verifyStorage();
    const current = readAccess(file);
    if (current) current.devices ||= {};
    if (!isDeepStrictEqual(current,saved)) throw Error('认证记录已更新，请重读本人账户');
    verifyStorage();
  }
  function persist(target, text) {
    if (target !== file) throw Error('认证保存路径不一致');
    if (typeof text !== 'string' || Buffer.byteLength(text)>MAX_AUTHORITY_SETTINGS_BYTES)
      throw Error('认证设置字节超限或编码无效');
    const next = JSON.parse(text);
    next.devices ||= {};
    function publish() {
      verify();
      writePrivateSettings(file,text,{beforeRename:verify});
      saved = next;
    }
    if (guard) return withAccountLock(file,publish,{expectedGuardIdentity:guard,oldLockRecovery:false});

    // An orphaned access.json.guard means a missing authority on restart.
    // Lock a private inode first, then elect one owner with an exclusive link.
    // The held lock covers the final guard through the complete first write.
    rejectLegacyWriter();
    if (identity(directory,true) !== root || readAccess(file)) throw Error('该目录已初始化');
    const stage = file+'.init-'+require('node:crypto').randomUUID();
    markAccessSettingsInitialized(stage,true);
    const staged = identity(stage+'.guard');
    let stagedName = true;
    function discardStageName() {
      if (!stagedName) return;
      try {
        if (identity(directory,true) !== root || identity(stage+'.guard') !== staged) return;
        fs.unlinkSync(stage+'.guard');
        stagedName = false;
      } catch {} // Retry in finally if cleanup was temporarily unavailable.
    }
    try {
      return withAccountLock(stage,()=>{
        rejectLegacyWriter();
        if (identity(directory,true) !== root || readAccess(file)) throw Error('该目录已初始化');
        fs.linkSync(stage+'.guard',file+'.guard');
        guard = staged;
        // The open flock and permanent guard still refer to this inode. Remove
        // our temporary alias before publishing an account so a crash cannot
        // strand a second link that the backup safety check must reject.
        verifyStorage();
        discardStageName();
        publish();
      },{expectedGuardIdentity:staged,oldLockRecovery:false});
    } finally {
      // Never remove the authority marker, even after an interrupted write.
      discardStageName();
    }
  }
  return {initial:structuredClone(saved),writePrivateSettings:persist};
}

module.exports = { loadAccessSettings, readPersistedPrincipalIdentity, openAccessStore };
