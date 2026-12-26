#!/usr/bin/env node
'use strict';
/**
 * 绯曜 FAYO 部署权限独立授权模块 v2（管理员自主掌控，未接入现网运行态）
 *
 * 最高管理权根：部署节点系统账户 + 管理员本人经安全渠道掌握的管理员密钥。
 * 不绑定任何 AI、对话、设备或单一云端环境；不再写死 mobile-main / desktop-peer。
 *
 * 安全底线：
 *  - 管理员密钥仅来自 FAYO_ADMIN_KEY 环境变量或交互终端 /dev/tty，禁止写入源码/聊天/GitHub/台账；
 *  - 首次管理员授权与台账写权由所有者独立封印（节点 0600 文件，仅 /dev/tty 交互可创建）控制，
 *    任何 AI/执行者自造密钥或设置环境变量都无法抢注管理员指纹或首次写台账；
 *  - 管理员可自由注册任意设备/AI 身份（operatorId + 独立 taskPrefix）、签发、撤销、重签、全量撤销；
 *  - 台账只保存票据 SHA-256 指纹，票据明文只在签发时返回一次；
 *  - 撤销、过期、身份不符、命名空间不符、冻结窗口被他人占用，一律 fail-closed；
 *  - 与路线 A 唯一写者约束（freeze.owner）联动，不削弱任何既有门禁；
 *  - 所有者独立恢复：原云端执行者全部离线/失效时，管理员可凭节点系统账户重建台账并签发新设备。
 *
 * 注意：本文件为代码层实现，未经路线 A 受控发布不会在生产网关生效。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCHEMA = 'fayo-operator-authority/v2';
const ID_RE = /^[a-z][a-z0-9_-]{2,47}$/;
const PREFIX_RE = /^[a-z][a-z0-9_-]{2,24}$/;
const TASK_ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
const DEFAULT_TTL_HOURS = 72;
const DEFAULT_GRACE_HOURS = 0;
const MAX_TTL_HOURS = 720;

function sha256(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function safeEqual(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function nowIso() { return new Date().toISOString(); }

/** 所有者独立授权封印：仅节点系统账户可读(0600)，首次写台账/重建台账必须由封印匹配。 */
const OWNER_SEAL_SCHEMA = 'fayo-owner-authority-seal/v1';
const DEFAULT_OWNER_SEAL = '/workspace/.fayo-private/owner-authority-seal.json';
function resolveOwnerSealPath(explicit) {
  const raw = explicit || process.env.FAYO_OWNER_SEAL || DEFAULT_OWNER_SEAL;
  return assertStableStorePath(raw);
}
function loadOwnerSeal(sealPath) {
  let p;
  try { p = resolveOwnerSealPath(sealPath); }
  catch (e) { return { ok: false, code: 'OWNER_SEAL_PATH_FORBIDDEN' }; }
  if (!fs.existsSync(p)) return { ok: false, code: 'OWNER_SEAL_REQUIRED' };
  let d;
  try { d = JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch { return { ok: false, code: 'OWNER_SEAL_UNREADABLE' }; }
  if (!d || d.schema !== OWNER_SEAL_SCHEMA || typeof d.adminFingerprint !== 'string' ||
      !/^[0-9a-f]{64}$/.test(d.adminFingerprint)) {
    return { ok: false, code: 'OWNER_SEAL_UNREADABLE' };
  }
  return { ok: true, adminFingerprint: d.adminFingerprint, createdAt: d.createdAt || null, sealPath: p };
}
/** 由所有者本人在节点交互终端一次性创建封印（不进聊天/源码/环境变量），已存在不得覆盖。 */
function createOwnerSeal({ adminKey, envKey = process.env.FAYO_ADMIN_KEY, sealPath, at = nowIso() }) {
  const adm = requireAdmin(adminKey, envKey);
  if (!adm.ok) return adm;
  const p = resolveOwnerSealPath(sealPath);
  if (fs.existsSync(p)) {
    let old;
    try { old = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return { ok: false, code: 'OWNER_SEAL_UNREADABLE' }; }
    if (old && old.adminFingerprint !== adm.adminFingerprint) return { ok: false, code: 'OWNER_SEAL_EXISTS' };
    return { ok: true, alreadyExists: true, adminShort: adm.adminShort, sealPath: p };
  }
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
  const fd = fs.openSync(p, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, JSON.stringify({
      schema: OWNER_SEAL_SCHEMA, createdAt: at, adminFingerprint: adm.adminFingerprint,
      note: '所有者独立管控；仅在节点交互终端创建，禁止复制进聊天/仓库/AI 运行环境',
    }, null, 2) + '\n', 'utf8');
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  syncParent(p);
  return { ok: true, alreadyExists: false, adminShort: adm.adminShort, sealPath: p };
}
/** 独立撤销墓碑（只存票据指纹，0600）：防止旧备份恢复覆盖台账后已撤销票据复活。 */
const TOMBSTONE_SUFFIX = '.revoked.json';
function tombstonePath(storePath) { return String(storePath) + TOMBSTONE_SUFFIX; }
function validTombs(d) {
  return d && d.schema === 'fayo-revocation-tombstone/v1' && d.entries &&
    typeof d.entries === 'object' && !Array.isArray(d.entries) &&
    Object.entries(d.entries).every(([fp, row]) => /^[a-f0-9]{64}$/.test(fp) && row &&
      Number.isFinite(Date.parse(row.revokedAt)) &&
      (row.graceUntil === null || Number.isFinite(Date.parse(row.graceUntil))));
}
function syncParent(file) {
  if (process.platform === 'win32') return;
  const fd = fs.openSync(path.dirname(file), 'r');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
// Linux: lock the stable parent inode across read, tombstones and ledger rename.
// The child and parent share the open file description. SIGKILL closes the last fd.
async function withWriter(tx, operation) {
  if (process.platform !== 'linux') throw Error('UNSUPPORTED_LOCK_ROOT');
  assertStableStorePath(tx);
  if (fs.realpathSync(tx) !== tx) throw Error('LOCK_PATH_INVALID');
  const fd = fs.openSync(tx, fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
  try {
    const lock = require('node:child_process').spawnSync('/usr/bin/flock',['-n','-E','75','3'],
      {stdio:['ignore','ignore','ignore',fd],env:{}});
    if (lock.status !== 0) throw Error(lock.status === 75 ? 'WRITER_BUSY' : 'LOCK_UNAVAILABLE');
    return await operation();
  } finally { fs.closeSync(fd); }
}
function serialized(args, mutate) {
  let file;
  try { file = assertStableStorePath(args.storePath); }
  catch { return { ok:false, code:'GATE_TEMP_PATH_FORBIDDEN' }; }
  if (process.platform !== 'linux') return mutate(args);
  const dir = path.dirname(file);
  if (!fs.existsSync(dir)) {
    const auth = authorizeWrite(file, args.adminKey, args.envKey, args.ownerSealPath);
    if (!auth.ok) return auth;
    fs.mkdirSync(dir, {recursive:true, mode:0o700});
  }
  const fd = fs.openSync(dir, 'r');
  try {
    const lock = require('node:child_process').spawnSync('/usr/bin/flock', ['-x','-w','15','3'],
      {stdio:['ignore','ignore','ignore',fd], env:{}});
    if (lock.status !== 0) return {ok:false,code:'AUTHORITY_LOCK_UNAVAILABLE'};
    if (fs.existsSync(file) && !fs.existsSync(tombstonePath(file))) {
      let data;
      try { data = loadStore(file); } catch {} // sealed recovery handles malformed stores
      if (data?.tombstonesRequired) return {ok:false,code:'TOMBSTONE_MISSING'};
    }
    return mutate(args);
  } finally { fs.closeSync(fd); }
}
function loadTombstones(storePath) {
  const p = tombstonePath(storePath);
  if (!fs.existsSync(p)) return {};
  let d;
  try { d = JSON.parse(fs.readFileSync(p, 'utf8')); }
  catch { throw new Error('TOMBSTONE_UNREADABLE: 撤销墓碑不可解析，fail-closed'); }
  if (!validTombs(d)) {
    throw new Error('TOMBSTONE_UNREADABLE: 撤销墓碑结构非法，fail-closed');
  }
  return d.entries;
}
/**
 * 原子替换时保持既有权限身份：所有者可写、网关只读组可读、普通 AI 不可写，
 * 不得因 tmp+rename 把 0640 owner:readgroup 重置为 0600 或丢失 gid / Windows DACL。
 * 目标不存在（首次写）时沿用既有默认 0o600；已有文件的 mode/uid/gid/ACL 一律原样保留，
 * 既不收紧也不放宽，恢复台账与签发/撤销/重签走同一入口。
 */
function psQuote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }
function readWindowsDacl(target) {
  if (process.platform !== 'win32' || !fs.existsSync(target)) return null;
  const script = '$ErrorActionPreference="Stop";$a=Get-Acl -LiteralPath ' + psQuote(target) +
    ';[Console]::Out.Write($a.GetSecurityDescriptorSddlForm("Access"))';
  return require('child_process').execFileSync('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true }).trim();
}
function applyWindowsDacl(target, sddl) {
  const script = '$ErrorActionPreference="Stop";$a=New-Object System.Security.AccessControl.FileSecurity;' +
    '$a.SetSecurityDescriptorSddlForm(' + psQuote(sddl) + ',"Access");Set-Acl -LiteralPath ' + psQuote(target) + ' -AclObject $a';
  require('child_process').execFileSync('powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true });
}
function atomicReplacePreservingIdentity(tmp, target, defaultMode) {
  const exists = fs.existsSync(target);
  const st = exists ? fs.statSync(target) : null;
  const mode = exists ? (st.mode & 0o7777) : defaultMode;
  const uid = exists ? st.uid : null;
  const gid = exists ? st.gid : null;
  let dacl = null;
  try {
    dacl = readWindowsDacl(target);
    fs.chmodSync(tmp, mode);
    if (dacl) applyWindowsDacl(tmp, dacl);
    if (exists && process.platform !== 'win32' && typeof fs.chownSync === 'function') {
      fs.chownSync(tmp, uid, gid);
    }
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch (_) {}
    throw new Error('PERMISSION_IDENTITY_PRESERVE_FAILED: 原子替换须保持既有权限身份，不允许降级重置');
  }
  fs.renameSync(tmp, target);
  syncParent(target);
  const after = fs.statSync(target);
  if ((after.mode & 0o7777) !== mode) fs.chmodSync(target, mode);
  if (exists && process.platform !== 'win32' && (after.uid !== uid || after.gid !== gid)) {
    throw new Error('PERMISSION_IDENTITY_PRESERVE_FAILED: 原子替换后属主/属组不一致');
  }
  if (dacl && readWindowsDacl(target) !== dacl) {
    throw new Error('PERMISSION_IDENTITY_PRESERVE_FAILED: 原子替换后 Windows DACL 不一致');
  }
  return { mode, uid, gid, aclPreserved: !!dacl };
}
function writeAuthorityFile(target, data) {
  const tmp = target + '.tmp-' + process.pid + '-' + crypto.randomBytes(8).toString('hex');
  const fd = fs.openSync(tmp, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(fd, JSON.stringify(data, null, 2) + '\n', 'utf8');
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    atomicReplacePreservingIdentity(tmp, target, 0o600);
  } finally { fs.rmSync(tmp, {force:true}); }
}
function appendTombstones(storePath, items, at) {
  const p = tombstonePath(storePath);
  let d = { entries: {} };
  if (fs.existsSync(p)) {
    let parsed;
    try { parsed = JSON.parse(fs.readFileSync(p, 'utf8')); }
    catch { throw new Error('TOMBSTONE_UNREADABLE: 撤销墓碑损坏，禁止覆盖丢失旧撤销记录'); }
    if (!validTombs(parsed)) {
      throw new Error('TOMBSTONE_UNREADABLE: 撤销墓碑结构非法，禁止覆盖');
    }
    d = parsed;
  }
  for (const it of items) {
    const fp = typeof it === 'string' ? it : (it && it.fingerprint);
    const graceUntil = typeof it === 'string' ? null : ((it && it.graceUntil) || null);
    // immediate: 立即撤销（含重签宽限期内的旧票据），同步清除已有墓碑的宽限期，
    // 确保旧票据即时失效且不会因旧备份恢复台账而复活。
    const immediate = !!it && typeof it === 'object' && it.immediate === true;
    if (!fp) continue;
    if (!Object.prototype.hasOwnProperty.call(d.entries, fp)) {
      d.entries[fp] = { revokedAt: at, graceUntil: immediate ? null : graceUntil };
    } else if (immediate) {
      const e = d.entries[fp];
      e.graceUntil = null;
      e.revokedAt = at;
      e.immediateRevokedAt = at;
    }
  }
  d.schema = 'fayo-revocation-tombstone/v1';
  d.updatedAt = at;
  writeAuthorityFile(p, d);
}

function requireAdmin(adminKey, envKey = process.env.FAYO_ADMIN_KEY) {
  if (!adminKey) return { ok: false, code: 'ADMIN_KEY_MISSING' };
  if (!envKey || adminKey.length < 16 || !safeEqual(adminKey, envKey)) return { ok: false, code: 'ADMIN_KEY_INVALID' };
  return { ok: true, adminFingerprint: sha256('admin:' + adminKey), adminShort: sha256('admin:' + adminKey).slice(0, 16) };
}

/** 持久根校验：台账与墓碑禁止落在 /tmp、/dev/shm 或旧会话 artifact 目录。 */
function assertStableStorePath(storePath) {
  const p = path.resolve(String(storePath || ''));
  if (!storePath || !path.isAbsolute(storePath) || /^\/(tmp|dev\/shm)\//.test(p) || p.includes('codebuddy/artifact/')) {
    throw new Error('GATE_TEMP_PATH_FORBIDDEN: 授权台账须位于持久化路径');
  }
  return p;
}

/**
 * 管理员独立认证：除了持有管理员密钥，首次登记后台账绑定管理员密钥指纹；
 * 换用其他密钥（即使 ≥16 字符）一律拒绝，防止任意密钥冒充管理员。
 */
function adminAuth(storePath, adminKey, envKey = process.env.FAYO_ADMIN_KEY) {
  const adm = requireAdmin(adminKey, envKey);
  if (!adm.ok) return adm;
  if (storePath && fs.existsSync(storePath)) {
    let data;
    try { data = loadStore(storePath); }
    catch { return { ok: false, code: 'STORE_UNREADABLE' }; }
    if (data.adminFingerprint && !safeEqual(data.adminFingerprint, adm.adminFingerprint)) {
      return { ok: false, code: 'ADMIN_FINGERPRINT_MISMATCH' };
    }
  }
  return adm;
}

/**
 * 台账写权授权：管理员密钥 + 指纹绑定之外，首次创建台账（含台账丢失后重建）必须
 * 额外通过所有者独立封印校验，杜绝执行者/AI 自造密钥抢注管理员权限。
 */
function authorizeWrite(storePath, adminKey, envKey = process.env.FAYO_ADMIN_KEY, ownerSealPath) {
  const adm = adminAuth(storePath, adminKey, envKey);
  if (!adm.ok) return adm;
  try { assertStableStorePath(storePath); }
  catch (e) { return { ok: false, code: 'GATE_TEMP_PATH_FORBIDDEN' }; }
  const seal = loadOwnerSeal(ownerSealPath);
  if (!seal.ok) return seal;
  if (!safeEqual(seal.adminFingerprint, adm.adminFingerprint)) return { ok: false, code: 'OWNER_SEAL_MISMATCH' };
  adm.ownerSealVerified = true;
  return adm;
}

function loadStore(storePath) {
  if (fs.existsSync(storePath)) {
    let data;
    try { data = JSON.parse(fs.readFileSync(storePath, 'utf8')); }
    catch { throw new Error('授权台账不可解析，fail-closed'); }
    if (!data || data.schema !== SCHEMA || !Array.isArray(data.operators) || !Array.isArray(data.records)) {
      throw new Error('授权台账结构非法，fail-closed');
    }
    if (!/^[a-f0-9]{64}$/.test(data.adminFingerprint) ||
        data.operators.some(o => !o || typeof o.enabled !== 'boolean' || !ID_RE.test(o.operatorId) ||
          !PREFIX_RE.test(o.taskPrefix) || !Array.isArray(o.capabilities)) ||
        data.records.some(r => !r || !/^[a-f0-9]{64}$/.test(r.fingerprint) ||
          !(Date.parse(r.issuedAt) < Date.parse(r.expiresAt)) ||
          !['active','revoked','grace'].includes(r.status) ||
          (r.status === 'active' ? r.revokedAt !== null : !Number.isFinite(Date.parse(r.revokedAt)))) ||
        data.operators.some((o,i) => data.operators.slice(i+1).some(b =>
          o.operatorId === b.operatorId || overlap(o.taskPrefix,b.taskPrefix)))) {
      throw new Error('STORE_UNREADABLE');
    }
    return data;
  }
  return { schema: SCHEMA, createdAt: nowIso(), adminFingerprint: null, operators: [], records: [] };
}

function overlap(a,b) {
  return a === b || a.startsWith(b+'-') || b.startsWith(a+'-');
}
function saveStore(storePath, data, boundFingerprint, ownerSealPath) {
  assertStableStorePath(storePath);
  if (!fs.existsSync(storePath) && boundFingerprint) {
    const seal = loadOwnerSeal(ownerSealPath);
    if (!seal.ok) throw new Error(seal.code + ': 首次写台账须经所有者独立封印校验');
    if (!safeEqual(seal.adminFingerprint, boundFingerprint)) throw new Error('OWNER_SEAL_MISMATCH: 管理员密钥与所有者封印不一致');
  }
  if (boundFingerprint) {
    if (data.adminFingerprint && !safeEqual(data.adminFingerprint, boundFingerprint)) {
      throw new Error('ADMIN_FINGERPRINT_MISMATCH');
    }
    data.adminFingerprint = boundFingerprint;
  }
  const dir = path.dirname(storePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(tombstonePath(storePath))) {
    if (data.tombstonesRequired) throw Error('TOMBSTONE_MISSING');
    appendTombstones(storePath, [], nowIso());
  }
  loadTombstones(storePath);
  data.tombstonesRequired = true;
  writeAuthorityFile(storePath, data);
}

/** 管理员注册任意设备/AI 执行者身份，每个身份拥有独立任务命名空间。 */
function registerOperator(args) { return serialized(args, registerOperatorLocked); }
function registerOperatorLocked({ storePath, adminKey, envKey = process.env.FAYO_ADMIN_KEY, operatorId, taskPrefix, description = '', capabilities = ['read', 'deploy', 'rollback'], at = nowIso(), ownerSealPath }) {
  const adm = authorizeWrite(storePath, adminKey, envKey, ownerSealPath);
  if (!adm.ok) return { ok: false, code: adm.code };
  if (!ID_RE.test(String(operatorId || ''))) return { ok: false, code: 'OPERATOR_ID_INVALID' };
  if (!PREFIX_RE.test(String(taskPrefix || ''))) return { ok: false, code: 'TASK_PREFIX_INVALID' };
  let data;
  try { data = loadStore(storePath); } catch { return { ok: false, code: 'STORE_UNREADABLE' }; }
  if (data.operators.some(o => o.operatorId === operatorId)) return { ok: false, code: 'OPERATOR_EXISTS' };
  if (data.operators.some(o => overlap(o.taskPrefix, taskPrefix))) return { ok: false, code: 'TASK_PREFIX_EXISTS' };
  if (!Array.isArray(capabilities) || !capabilities.length || capabilities.some(c => !['read','deploy','rollback'].includes(c))) return {ok:false,code:'CAPABILITIES_INVALID'};
  const row = { operatorId, taskPrefix, description: String(description).slice(0, 120),
    capabilities: Array.isArray(capabilities) ? capabilities.slice(0, 8) : ['read'],
    enabled: true, registeredAt: at, disabledAt: null };
  data.operators.push(row);
  saveStore(storePath, data, adm.adminFingerprint, ownerSealPath);
  return { ok: true, operator: row };
}

/** 停用/启用某个执行者身份；停用后其所有票据立即不可验权。 */
function setOperatorEnabled(args) { return serialized(args, setOperatorEnabledLocked); }
function setOperatorEnabledLocked({ storePath, adminKey, envKey = process.env.FAYO_ADMIN_KEY, operatorId, enabled, at = nowIso(), ownerSealPath }) {
  const adm = authorizeWrite(storePath, adminKey, envKey, ownerSealPath);
  if (!adm.ok) return { ok: false, code: adm.code };
  let data;
  try { data = loadStore(storePath); } catch { return { ok: false, code: 'STORE_UNREADABLE' }; }
  const op = data.operators.find(o => o.operatorId === operatorId);
  if (!op) return { ok: false, code: 'OPERATOR_UNKNOWN' };
  if (typeof enabled !== 'boolean') return {ok:false, code:'ENABLED_INVALID'};
  if (!enabled) {
    const rows = data.records.filter(r => r.operatorId === operatorId);
    appendTombstones(storePath, rows.map(r => ({fingerprint:r.fingerprint, immediate:true})), at);
    for (const r of rows) Object.assign(r,{revokedAt:at,graceUntil:null,status:'revoked'});
  }
  op.enabled = enabled;
  op.disabledAt = op.enabled ? null : at;
  saveStore(storePath, data, adm.adminFingerprint, ownerSealPath);
  return { ok: true, operatorId, enabled: op.enabled };
}

/** 签发/重签设备部署票据；票据明文仅返回一次，台账只存指纹。 */
function issue(args) { return serialized(args, issueLocked); }
function issueLocked({ storePath, adminKey, envKey = process.env.FAYO_ADMIN_KEY, operatorId, deviceLabel, ttlHours = DEFAULT_TTL_HOURS, graceHours = DEFAULT_GRACE_HOURS, at = nowIso(), ownerSealPath }) {
  const adm = authorizeWrite(storePath, adminKey, envKey, ownerSealPath);
  if (!adm.ok) return { ok: false, code: adm.code };
  if (!ID_RE.test(String(operatorId || ''))) return { ok: false, code: 'OPERATOR_ID_INVALID' };
  if (!deviceLabel || typeof deviceLabel !== 'string' || deviceLabel.length > 120) return { ok: false, code: 'DEVICE_LABEL_INVALID' };
  if (!Number.isFinite(ttlHours) || ttlHours <= 0 || ttlHours > MAX_TTL_HOURS) return { ok: false, code: 'TTL_INVALID' };
  if (!Number.isFinite(graceHours) || graceHours < 0 || graceHours > 168) return { ok: false, code: 'GRACE_INVALID' };
  let data;
  try { data = loadStore(storePath); } catch { return { ok: false, code: 'STORE_UNREADABLE' }; }
  const op = data.operators.find(o => o.operatorId === operatorId && o.enabled);
  if (!op) return { ok: false, code: 'OPERATOR_UNKNOWN_OR_DISABLED' };
  const ts = Date.parse(at);
  if (!Number.isFinite(ts)) return { ok: false, code: 'TIME_INVALID' };
  const graceUntil = graceHours > 0 ? new Date(ts + graceHours * 3600 * 1000).toISOString() : null;
  const prior = data.records.filter(r => r.operatorId === operatorId && r.deviceLabel === deviceLabel &&
    (!r.revokedAt || (!graceUntil && r.graceUntil)));
  if (prior.length) {
    // 重签即撤销旧票据；宽限期须同时写入墓碑与台账记录，宽限期后严格 AUTH_REVOKED
    try { appendTombstones(storePath, prior.map(r => ({ fingerprint: r.fingerprint, graceUntil, immediate: !graceUntil })), at); }
    catch (e) { return { ok: false, code: 'TOMBSTONE_UNREADABLE' }; }
    for (const r of prior) {
      r.revokedAt = at;
      r.graceUntil = graceUntil;
      r.status = graceUntil ? 'grace' : 'revoked';
    }
  }
  const ticket = crypto.randomBytes(32).toString('hex');
  const rec = {
    id: 'auth-' + crypto.randomBytes(6).toString('hex'),
    operatorId, deviceLabel, taskPrefix: op.taskPrefix,
    fingerprint: sha256(ticket),
    issuedAt: at,
    expiresAt: new Date(ts + ttlHours * 3600 * 1000).toISOString(),
    revokedAt: null, graceUntil: null, status: 'active',
  };
  data.records.push(rec);
  saveStore(storePath, data, adm.adminFingerprint, ownerSealPath);
  return { ok: true, id: rec.id, operatorId, deviceLabel, taskPrefix: op.taskPrefix,
    expiresAt: rec.expiresAt, ticket,
    note: '票据明文仅返回一次；由管理员经安全渠道交付设备，禁止发到聊天/源码/GitHub' };
}

/**
 * 撤销授权：支持按 id、按 operatorId、按 deviceLabel、或 all 全量撤销；
 * 撤销立即生效（不设宽限，重签时才为旧票据设置短宽限）。
 */
function revoke(args) { return serialized(args, revokeLocked); }
function revokeLocked({ storePath, adminKey, envKey = process.env.FAYO_ADMIN_KEY, id, operatorId, deviceLabel, all = false, at = nowIso(), ownerSealPath }) {
  const adm = authorizeWrite(storePath, adminKey, envKey, ownerSealPath);
  if (!adm.ok) return { ok: false, code: adm.code };
  let data;
  try { data = loadStore(storePath); } catch { return { ok: false, code: 'STORE_UNREADABLE' }; }
  const t = Date.parse(at);
  // 重签宽限期内的旧票据仍可验权，必须能被立即撤销（不会因 revokedAt 已设置而漏选）。
  const stillUsable = r => {
    if (!r.revokedAt) return true;
    return !!(r.graceUntil && Number.isFinite(t) && t <= Date.parse(r.graceUntil));
  };
  const targets = data.records.filter(r => {
    if (all) return stillUsable(r);
    if (id) return r.id === id && stillUsable(r);
    if (operatorId && deviceLabel) return r.operatorId === operatorId && r.deviceLabel === deviceLabel && stillUsable(r);
    if (operatorId) return r.operatorId === operatorId && stillUsable(r);
    if (deviceLabel) return r.deviceLabel === deviceLabel && stillUsable(r);
    return false;
  });
  if (!targets.length) return { ok: false, code: 'AUTH_NOT_FOUND' };
  // 墓碑先落盘，再更新台账：崩溃窗口下必定 fail-closed；立即撤销同步清除墓碑宽限期，
  // 撤销记录与台账一致，旧票据即时失效且不会经旧备份恢复复活。
  try { appendTombstones(storePath, targets.map(r => ({ fingerprint: r.fingerprint, graceUntil: null, immediate: true })), at); }
  catch (e) { return { ok: false, code: 'TOMBSTONE_UNREADABLE' }; }
  for (const r of targets) {
    r.revokedAt = at;
    r.graceUntil = null;
    r.status = 'revoked';
  }
  saveStore(storePath, data, adm.adminFingerprint, ownerSealPath);
  return { ok: true, revokedCount: targets.length, ids: targets.map(r => r.id) };
}

/** 运行态验权：只读台账，无需管理员密钥（管理员凭据绝不进入网关运行内存）。 */
function verifyTicket({ storePath, ticket, operatorId, taskId, at = nowIso(), freeze = { active: false, owner: null }, capability = null }) {
  if (!storePath) return { ok: false, code: 'STORE_NOT_CONFIGURED' };
  if (!ticket) return { ok: false, code: 'TICKET_MISSING' };
  if (!ID_RE.test(String(operatorId || ''))) return { ok: false, code: 'OPERATOR_ID_INVALID' };
  if (!TASK_ID_RE.test(String(taskId || ''))) return { ok: false, code: 'TASK_ID_INVALID' };
  if (!freeze || typeof freeze.active !== 'boolean' || freeze.unreadable === true) return { ok: false, code: 'FREEZE_STATE_UNREADABLE' };
  let data, tombs;
  try {
    assertStableStorePath(storePath);
    data = loadStore(storePath);
    if (data.tombstonesRequired && !fs.existsSync(tombstonePath(storePath))) throw Error('TOMBSTONE_MISSING');
    tombs = loadTombstones(storePath);
  } catch { return { ok: false, code: 'STORE_UNREADABLE' }; }
  const op = data.operators.find(o => o.operatorId === operatorId);
  if (!op || !op.enabled) return { ok: false, code: 'OPERATOR_UNKNOWN_OR_DISABLED' };
  if (capability) {
    const caps = Array.isArray(op.capabilities) ? op.capabilities : [];
    if (!caps.includes(capability) || (capability === 'rollback' && !caps.includes('deploy'))) return { ok: false, code: 'SCOPE_DENIED', required: capability, capabilities: caps };
  }
  if (!taskId.startsWith(op.taskPrefix + '-')) return { ok: false, code: 'TASK_NAMESPACE_MISMATCH', expectedPrefix: op.taskPrefix };
  const fp = sha256(ticket);
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return { ok: false, code: 'TIME_INVALID' };
  const tomb = tombs[fp];
  const rec = data.records.find(r => safeEqual(r.fingerprint, fp));
  if (!rec) {
    if (tomb && !(tomb.graceUntil && t <= Date.parse(tomb.graceUntil))) {
      return { ok: false, code: 'AUTH_REVOKED_BY_TOMBSTONE' };
    }
    return { ok: false, code: 'TICKET_UNKNOWN' };
  }
  if (rec.operatorId !== operatorId) return { ok: false, code: 'OPERATOR_MISMATCH' };
  if (rec.revokedAt && !(rec.graceUntil && t <= Date.parse(rec.graceUntil))) return { ok: false, code: 'AUTH_REVOKED' };
  if (tomb && !(tomb.graceUntil && t <= Date.parse(tomb.graceUntil))) {
    return { ok: false, code: 'AUTH_REVOKED_BY_TOMBSTONE' };
  }
  if (t < Date.parse(rec.issuedAt)) return {ok:false,code:'AUTH_NOT_YET_VALID'};
  if (t >= Date.parse(rec.expiresAt)) return { ok: false, code: 'AUTH_EXPIRED' };
  if (freeze.active === true && freeze.owner !== 'release:' + taskId) {
    return { ok: false, code: 'FREEZE_OWNER_MISMATCH', currentOwner: freeze.owner, expectedOwner: 'release:' + taskId };
  }
  return { ok: true, id: rec.id, operatorId, deviceLabel: rec.deviceLabel, taskPrefix: op.taskPrefix,
    status: rec.revokedAt ? 'grace' : 'active', expectedOwner: 'release:' + taskId };
}

/** 管理员自检式验权（带管理员密钥校验），运行态请用 verifyTicket。 */
function verify({ storePath, adminKey, envKey = process.env.FAYO_ADMIN_KEY, ticket, operatorId, taskId, at = nowIso(), freeze = { active: false, owner: null } }) {
  const adm = adminAuth(storePath, adminKey, envKey);
  if (!adm.ok) return { ok: false, code: adm.code };
  return verifyTicket({ storePath, ticket, operatorId, taskId, at, freeze });
}

/** 脱敏台账摘要：绝不返回票据或指纹明文。 */
function list({ storePath, adminKey, envKey = process.env.FAYO_ADMIN_KEY }) {
  const adm = adminAuth(storePath, adminKey, envKey);
  if (!adm.ok) return { ok: false, code: adm.code };
  let data;
  try { data = loadStore(storePath); } catch { return { ok: false, code: 'STORE_UNREADABLE' }; }
  return { ok: true, adminFingerprint: adm.adminShort, operators: data.operators,
    records: data.records.map(r => ({ id: r.id, operatorId: r.operatorId, deviceLabel: r.deviceLabel,
      taskPrefix: r.taskPrefix, status: r.status, issuedAt: r.issuedAt, expiresAt: r.expiresAt,
      revokedAt: r.revokedAt, graceUntil: r.graceUntil })) };
}

/**
 * 所有者独立恢复：原云端麒麟完全离线或台账丢失/污染时，
 * 管理员凭节点系统账户 + 管理员密钥重建干净台账、撤销历史全部票据并签发新设备票据。
 * 管理员指纹不匹配时拒绝（防止未授权者借「恢复」接管系统）。
 */
function ownerRecovery(args) { return serialized(args, ownerRecoveryLocked); }
function ownerRecoveryLocked({ storePath, adminKey, envKey = process.env.FAYO_ADMIN_KEY, operatorId, taskPrefix, deviceLabel, description = '管理员应急恢复执行者', ttlHours = 24, at = nowIso(), ownerSealPath }) {
  assertStableStorePath(storePath);
  // 台账损坏/不可解析时：只允许持有正确管理员密钥且匹配所有者封印的所有者受控重建，
  // 不允许执行者借恢复绕过，也不允许「损坏即永久不可恢复」。
  let storeCorrupt = false;
  if (fs.existsSync(storePath)) {
    try { loadStore(storePath); } catch { storeCorrupt = true; }
  }
  let adm;
  if (storeCorrupt) {
    const a = requireAdmin(adminKey, envKey);
    if (!a.ok) return { ok: false, code: a.code };
    const seal = loadOwnerSeal(ownerSealPath);
    if (!seal.ok) return { ok: false, code: seal.code };
    if (!safeEqual(seal.adminFingerprint, a.adminFingerprint)) return { ok: false, code: 'OWNER_SEAL_MISMATCH' };
    adm = a;
  } else {
    adm = authorizeWrite(storePath, adminKey, envKey, ownerSealPath);
    if (!adm.ok) return { ok: false, code: adm.code };
  }
  let previous = null;
  if (!storeCorrupt && fs.existsSync(storePath)) {
    try { previous = loadStore(storePath); }
    catch { previous = null; } // 台账损坏时按所有者独立恢复重建，旧票据全部失效
  }
  if (!ID_RE.test(String(operatorId || ''))) return { ok: false, code: 'OPERATOR_ID_INVALID' };
  if (!PREFIX_RE.test(String(taskPrefix || ''))) return { ok: false, code: 'TASK_PREFIX_INVALID' };
  if (!deviceLabel || typeof deviceLabel !== 'string' || deviceLabel.length > 120) return {ok:false,code:'DEVICE_LABEL_INVALID'};
  if (!Number.isFinite(ttlHours) || ttlHours <= 0 || ttlHours > MAX_TTL_HOURS) return {ok:false,code:'TTL_INVALID'};
  if (!Number.isFinite(Date.parse(at))) return {ok:false,code:'TIME_INVALID'};
  const fresh = { schema: SCHEMA, createdAt: at, recoveredFrom: storeCorrupt ? 'corrupt' : (previous ? 'existing' : 'missing'),
    revokedPreviousCount: previous ? previous.records.filter(r => !r.revokedAt).length : 0,
    operators: [{ operatorId, taskPrefix, description: String(description).slice(0, 120),
      capabilities: ['read', 'deploy', 'rollback'], enabled: true, registeredAt: at, disabledAt: null }],
    records: [] };
  // 墓碑先落盘，再重建台账：崩溃窗口下旧票据仍被拒绝
  if (previous && Array.isArray(previous.records)) {
    try { appendTombstones(storePath, previous.records.map(r => ({fingerprint:r.fingerprint, immediate:true})), at); }
    catch (e) { return { ok: false, code: 'TOMBSTONE_UNREADABLE' }; }
  }
  saveStore(storePath, fresh, adm.adminFingerprint, ownerSealPath);
  const issued = issueLocked({ storePath, adminKey, envKey, operatorId, deviceLabel, ttlHours, graceHours: 0, at, ownerSealPath });
  return Object.assign({ ok: issued.ok }, issued.ok ? {
    id: issued.id, operatorId, deviceLabel, taskPrefix, expiresAt: issued.expiresAt, ticket: issued.ticket,
    previousRevoked: fresh.revokedPreviousCount, recoveredFrom: fresh.recoveredFrom,
    note: '旧台账全部票据已失效；请管理员经安全渠道交付新票据，禁止写入聊天/源码/GitHub',
  } : { code: issued.code });
}

/** 交互终端读取管理员密钥：不回显、不进命令行参数/shell 历史。 */
function readAdminKeyFromTty(prompt='管理员密钥（不回显）：') {
  if (!process.stdin.isTTY || !process.stderr.isTTY) return '';
  const raw = process.stdin.isRaw;
  const bytes = Buffer.alloc(801);
  const pause = new Int32Array(new SharedArrayBuffer(4));
  let used = 0;
  process.stdin.setRawMode(true);
  try {
    process.stderr.write(prompt);
    while (used < bytes.length) {
      let count;
      try { count = fs.readSync(0, bytes, used, 1, null); }
      catch (err) {
        if (err.code === 'EINTR') continue;
        if (err.code !== 'EAGAIN') throw err;
        Atomics.wait(pause,0,0,20);
        continue;
      }
      const ch = bytes[used];
      if (!count || ch === 3 || ch === 4) return '';
      if (ch === 13 || ch === 10) {
        const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,used));
        return [...text].length <= 200 ? text : '';
      }
      if (ch === 8 || ch === 127) {
        if (used) { --used; while (used && (bytes[used]&192) === 128) --used; }
      } else if (ch >= 32) ++used;
    }
    return '';
  } finally {
    bytes.fill(0);
    process.stdin.setRawMode(!!raw);
    process.stderr.write('\n');
  }
}

function selftest() {
  const dir = fs.mkdtempSync('/workspace/.fayo-auth-selftest-');
  const storePath = path.join(dir, 'operator-authority.json');
  const sealPath = path.join(dir, 'owner-authority-seal.json');
  const adminKey = 'admin-owner-key-' + crypto.randomBytes(8).toString('hex');
  process.env.FAYO_OWNER_SEAL = sealPath;
  const cases = [];
  const run = (name, fn, expect, code) => {
    let r; try { r = fn(); } catch (e) { r = { ok: false, code: 'EXCEPTION:' + e.message }; }
    const ok = r.ok === expect && (!code || r.code === code);
    cases.push({ name, ok, got: r.code || (r.ok ? 'OK' : 'DENIED') });
    return r;
  };
  // 缺陷4修复反例：首次管理员授权与台账写权必须由所有者独立封印控制
  run('无所有者封印时首次写台账拒绝', () => registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'desktop-a', taskPrefix: 'rel-dska' }), false, 'OWNER_SEAL_REQUIRED');
  const rogueSealKey = 'rogue-owner-key-' + crypto.randomBytes(8).toString('hex');
  run('非所有者封印指纹不符时首次写台账拒绝', () => {
    createOwnerSeal({ adminKey: rogueSealKey, envKey: rogueSealKey, sealPath });
    return registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'desktop-a', taskPrefix: 'rel-dska' });
  }, false, 'OWNER_SEAL_MISMATCH');
  fs.rmSync(sealPath, { force: true });
  run('所有者创建匹配封印', () => createOwnerSeal({ adminKey, envKey: adminKey, sealPath }), true);
  run('错误管理员密钥拒绝注册', () => registerOperator({ storePath, adminKey: 'wrong', envKey: adminKey, operatorId: 'desktop-a', taskPrefix: 'rel-dska' }), false, 'ADMIN_KEY_INVALID');
  run('注册任意电脑端身份', () => registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'desktop-a', taskPrefix: 'rel-dska', description: '家用电脑' }), true);
  run('注册任意新AI身份(非写死)', () => registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'third-ai-x', taskPrefix: 'rel-tai', description: '第三方执行者' }), true);
  run('重复身份拒绝', () => registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'desktop-a', taskPrefix: 'rel-other' }), false, 'OPERATOR_EXISTS');
  run('重复命名空间拒绝', () => registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'other-b', taskPrefix: 'rel-dska' }), false, 'TASK_PREFIX_EXISTS');
  const a1 = run('签发任意电脑端授权', () => issue({ storePath, adminKey, envKey: adminKey, operatorId: 'desktop-a', deviceLabel: 'Kylin-PC', ttlHours: 24 }), true);
  const x1 = run('签发第三方AI授权', () => issue({ storePath, adminKey, envKey: adminKey, operatorId: 'third-ai-x', deviceLabel: 'AI-Box', ttlHours: 24 }), true);
  run('正确票据验权通过', () => verifyTicket({ storePath, ticket: a1.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-abc123' }), true);
  run('跨身份使用拒绝', () => verifyTicket({ storePath, ticket: a1.ticket, operatorId: 'third-ai-x', taskId: 'rel-tai-abc123' }), false, 'OPERATOR_MISMATCH');
  run('命名空间不符拒绝', () => verifyTicket({ storePath, ticket: a1.ticket, operatorId: 'desktop-a', taskId: 'rel-tai-abc123' }), false, 'TASK_NAMESPACE_MISMATCH');
  run('他人持冻结锁拒绝', () => verifyTicket({ storePath, ticket: a1.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-abc123', freeze: { active: true, owner: 'release:rel-tai-xyz789' } }), false, 'FREEZE_OWNER_MISMATCH');
  run('本人持冻结锁通过', () => verifyTicket({ storePath, ticket: a1.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-abc123', freeze: { active: true, owner: 'release:rel-dska-abc123' } }), true);
  run('运行态验权不需要管理员密钥(无密钥仍通过)', () => verifyTicket({ storePath, ticket: a1.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-abc123' }), true);
  run('管理员自检验权需管理员密钥', () => verify({ storePath, adminKey, envKey: adminKey, ticket: a1.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-abc123' }), true);
  run('管理员自检缺环境变量拒绝', () => verify({ storePath, adminKey, envKey: undefined, ticket: a1.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-abc123' }), false, 'ADMIN_KEY_INVALID');
  run('按id撤销', () => revoke({ storePath, adminKey, envKey: adminKey, id: a1.id }), true);
  run('撤销后拒绝', () => verifyTicket({ storePath, ticket: a1.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-abc123' }), false, 'AUTH_REVOKED');
  const a2 = run('重签同设备', () => issue({ storePath, adminKey, envKey: adminKey, operatorId: 'desktop-a', deviceLabel: 'Kylin-PC', ttlHours: 24, graceHours: 4 }), true);
  run('重签后新票据可用', () => verifyTicket({ storePath, ticket: a2.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-def456' }), true);
  run('宽限期内旧撤销票据仍不可用', () => verifyTicket({ storePath, ticket: a1.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-def456' }), false, 'AUTH_REVOKED');
  run('过期拒绝', () => verifyTicket({ storePath, ticket: a2.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-def456', at: new Date(Date.now() + 25 * 3600 * 1000).toISOString() }), false, 'AUTH_EXPIRED');
  run('停用身份', () => setOperatorEnabled({ storePath, adminKey, envKey: adminKey, operatorId: 'third-ai-x', enabled: false }), true);
  run('停用后票据拒绝', () => verifyTicket({ storePath, ticket: x1.ticket, operatorId: 'third-ai-x', taskId: 'rel-tai-abc123' }), false, 'OPERATOR_UNKNOWN_OR_DISABLED');
  const listed = list({ storePath, adminKey, envKey: adminKey });
  const storeText = fs.readFileSync(storePath, 'utf8');
  const noPlaintext = listed.ok && !storeText.includes(a2.ticket) && !JSON.stringify(listed).includes(a2.ticket) &&
    !JSON.stringify(listed).includes(sha256(a2.ticket)) && !JSON.stringify(listed).includes(sha256('admin:' + adminKey));
  cases.push({ name: '台账与列表不含票据明文/指纹', ok: noPlaintext, got: noPlaintext ? 'OK' : 'LEAK' });
  // 缺陷1修复反例：台账已绑定管理员指纹后，另一把≥16字符错误管理员密钥必须被拒
  const rogueKey = 'rogue-admin-key-' + crypto.randomBytes(8).toString('hex');
  run('已绑定指纹后换用另一把≥16字符密钥注册拒绝', () => registerOperator({ storePath, adminKey: rogueKey, envKey: rogueKey, operatorId: 'rogue-op', taskPrefix: 'rel-rg' }), false, 'ADMIN_FINGERPRINT_MISMATCH');
  run('已绑定指纹后换用另一把密钥签发拒绝', () => issue({ storePath, adminKey: rogueKey, envKey: rogueKey, operatorId: 'desktop-a', deviceLabel: 'Rogue-PC' }), false, 'ADMIN_FINGERPRINT_MISMATCH');
  run('已绑定指纹后换用另一把密钥撤销拒绝', () => revoke({ storePath, adminKey: rogueKey, envKey: rogueKey, all: true }), false, 'ADMIN_FINGERPRINT_MISMATCH');
  run('已绑定指纹后换用另一把密钥所有者恢复拒绝', () => ownerRecovery({ storePath, adminKey: rogueKey, envKey: rogueKey, operatorId: 'rogue-rescue', taskPrefix: 'rel-rr', deviceLabel: 'Rogue' }), false, 'ADMIN_FINGERPRINT_MISMATCH');
  // 缺陷2修复反例：墓碑损坏 fail-closed；台账路径落入临时目录 fail-closed
  const tomb = tombstonePath(storePath);
  const tombSaved = fs.readFileSync(tomb, 'utf8');
  fs.writeFileSync(tomb, '{corrupted', { mode: 0o600 });
  run('撤销墓碑损坏时验权 fail-closed', () => verifyTicket({ storePath, ticket: a2.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-def456' }), false, 'STORE_UNREADABLE');
  fs.writeFileSync(tomb, tombSaved, { mode: 0o600 });
  run('台账落在 /tmp 时写操作 fail-closed', () => registerOperator({ storePath: '/tmp/fayo-bad.json', adminKey, envKey: adminKey, operatorId: 'bad-a', taskPrefix: 'rel-bad' }), false, 'GATE_TEMP_PATH_FORBIDDEN');
  // Disabled devices have already been revoked. Exercise bulk revoke with two live tickets.
  run('全量撤销前独立第二设备', () => issue({storePath,adminKey,envKey:adminKey,operatorId:'desktop-a',deviceLabel:'bulk-device'}), true);
  const revAll = run('管理员全量撤销', () => revoke({ storePath, adminKey, envKey: adminKey, all: true }), true);
  run('全量撤销后新票据拒绝', () => verifyTicket({ storePath, ticket: a2.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-def456' }), false, 'AUTH_REVOKED');
  const rec = run('所有者独立恢复(重建议书+签发新设备)', () => ownerRecovery({ storePath, adminKey, envKey: adminKey,
    operatorId: 'rescue-pc', taskPrefix: 'rel-rsc', deviceLabel: 'Owner-Rescue-PC', ttlHours: 24 }), true);
  run('全量撤销次数统计正确', () => ({ ok: revAll.revokedCount >= 2 }), true);
  run('恢复后旧身份拒绝', () => verifyTicket({ storePath, ticket: a2.ticket, operatorId: 'desktop-a', taskId: 'rel-dska-def456' }), false);
  run('恢复票据可用', () => verifyTicket({ storePath, ticket: rec.ticket, operatorId: 'rescue-pc', taskId: 'rel-rsc-owner01' }), true);
  // 台账丢失场景：无所有者封印不得借 owner-recovery 接管；须凭正确封印重建
  fs.rmSync(storePath, { force: true });
  delete process.env.FAYO_OWNER_SEAL;
  run('台账丢失且无所有者封印时恢复拒绝', () => ownerRecovery({ storePath, adminKey: rogueSealKey, envKey: rogueSealKey, operatorId: 'takeover-pc', taskPrefix: 'rel-tko', deviceLabel: 'Rogue' }), false, 'OWNER_SEAL_REQUIRED');
  process.env.FAYO_OWNER_SEAL = sealPath;
  const rebuilt = run('台账丢失后凭正确所有者封印重建并签发', () => ownerRecovery({ storePath, adminKey, envKey: adminKey, operatorId: 'rescue-pc', taskPrefix: 'rel-rsc', deviceLabel: 'Owner-Rescue-PC', ttlHours: 24 }), true);
  run('重建后新票据可用', () => verifyTicket({ storePath, ticket: rebuilt.ticket, operatorId: 'rescue-pc', taskId: 'rel-rsc-rebuilt01' }), true);
  // 收口②：普通 AI 执行者无法自行签发、修改或替换管理员封印与授权台账
  // a. AI 无管理员密钥：签发/撤销/注册/创建封印/所有者恢复 全路径拒绝（密钥只在所有者 TTY/环境变量）
  run('AI无管理员密钥签发拒绝', () => issue({ storePath, adminKey: '', envKey: '', operatorId: 'rescue-pc', deviceLabel: 'AI-Box' }), false, 'ADMIN_KEY_MISSING');
  run('AI无管理员密钥撤销拒绝', () => revoke({ storePath, adminKey: '', envKey: '', all: true }), false, 'ADMIN_KEY_MISSING');
  run('AI无管理员密钥注册拒绝', () => registerOperator({ storePath, adminKey: '', envKey: '', operatorId: 'ai-rogue', taskPrefix: 'rel-ai' }), false, 'ADMIN_KEY_MISSING');
  run('AI无管理员密钥创建封印拒绝', () => createOwnerSeal({ adminKey: '', envKey: '', sealPath }), false, 'ADMIN_KEY_MISSING');
  run('AI无管理员密钥所有者恢复拒绝', () => ownerRecovery({ storePath, adminKey: '', envKey: '', operatorId: 'ai-rogue', taskPrefix: 'rel-ai', deviceLabel: 'AI-Box' }), false, 'ADMIN_KEY_MISSING');
  // b. 封印已存在不得被替换（应用层禁止重签封印）
  const rogueKey2 = 'ai-seal-replace-' + crypto.randomBytes(8).toString('hex');
  run('AI尝试用另一把密钥重签/替换封印拒绝', () => createOwnerSeal({ adminKey: rogueKey2, envKey: rogueKey2, sealPath }), false, 'OWNER_SEAL_EXISTS');
  // c. 台账文件被直接篡改 → 验权与写操作均 fail-closed（台账仅存指纹，不存凭据）
  const storeText2 = fs.readFileSync(storePath, 'utf8');
  fs.writeFileSync(storePath, '{"schema":"tampered"}', { mode: 0o600 });
  run('台账被直接篡改后验权fail-closed', () => verifyTicket({ storePath, ticket: rebuilt.ticket, operatorId: 'rescue-pc', taskId: 'rel-rsc-rebuilt01' }), false, 'STORE_UNREADABLE');
  run('台账被直接篡改后写操作fail-closed', () => registerOperator({ storePath, adminKey, envKey: adminKey, operatorId: 'post-tamper', taskPrefix: 'rel-pt' }), false, 'STORE_UNREADABLE');
  fs.writeFileSync(storePath, storeText2, { mode: 0o600 });
  // d. 台账与封印文件权限 0600（OS 账户即信任边界，AI 须运行于独立低权限账户）
  const storeMode = fs.statSync(storePath).mode & 0o777;
  const sealMode = fs.statSync(sealPath).mode & 0o777;
  cases.push({ name: '台账与封印文件均为0600(仅所有者OS账户可读写)', ok: storeMode === 0o600 && sealMode === 0o600, got: storeMode.toString(8) + '/' + sealMode.toString(8) });
  // ===== 最终收口补充反例：权限范围 / 重签宽限期 / 损坏台账 / 墓碑损坏 =====
  const gdir = fs.mkdtempSync('/workspace/.fayo-auth-final-');
  const gStore = path.join(gdir, 'operator-authority.json');
  const gSeal = path.join(gdir, 'owner-authority-seal.json');
  process.env.FAYO_OWNER_SEAL = gSeal;
  createOwnerSeal({ adminKey, envKey: adminKey, sealPath: gSeal });
  registerOperator({ storePath: gStore, adminKey, envKey: adminKey, operatorId: 'reader-pc', taskPrefix: 'rel-rd', capabilities: ['read'], description: '只读设备' });
  const rt = issue({ storePath: gStore, adminKey, envKey: adminKey, operatorId: 'reader-pc', deviceLabel: 'ReadOnly-PC', ttlHours: 24 });
  run('权限范围: 只读票据读操作放行', () => verifyTicket({ storePath: gStore, ticket: rt.ticket, operatorId: 'reader-pc', taskId: 'rel-rd-task001', capability: 'read' }), true);
  run('权限范围: 只读票据部署写操作被拒(SCOPE_DENIED)', () => verifyTicket({ storePath: gStore, ticket: rt.ticket, operatorId: 'reader-pc', taskId: 'rel-rd-task001', capability: 'deploy' }), false, 'SCOPE_DENIED');
  registerOperator({ storePath: gStore, adminKey, envKey: adminKey, operatorId: 'grace-pc', taskPrefix: 'rel-gr' });
  const g1 = run('首次签发(宽限测试)', () => issue({ storePath: gStore, adminKey, envKey: adminKey, operatorId: 'grace-pc', deviceLabel: 'Grace-PC', ttlHours: 24, at: '2026-01-01T00:00:00.000Z' }), true);
  const g2 = run('重签同设备(graceHours=4)', () => issue({ storePath: gStore, adminKey, envKey: adminKey, operatorId: 'grace-pc', deviceLabel: 'Grace-PC', ttlHours: 24, graceHours: 4, at: '2026-01-01T01:00:00.000Z' }), true);
  run('重签旧票据在宽限期内可用(grace)', () => verifyTicket({ storePath: gStore, ticket: g1.ticket, operatorId: 'grace-pc', taskId: 'rel-gr-task001', at: '2026-01-01T02:00:00.000Z' }), true);
  run('重签旧票据超出宽限期后拒绝(AUTH_REVOKED)', () => verifyTicket({ storePath: gStore, ticket: g1.ticket, operatorId: 'grace-pc', taskId: 'rel-gr-task001', at: '2026-01-01T06:00:00.000Z' }), false, 'AUTH_REVOKED');
  run('重签后新票据正常可用', () => verifyTicket({ storePath: gStore, ticket: g2.ticket, operatorId: 'grace-pc', taskId: 'rel-gr-task001', at: '2026-01-01T02:00:00.000Z' }), true);
  // 损坏台账：非所有者不得借恢复接管；所有者凭匹配封印受控重建
  const cdir = fs.mkdtempSync('/workspace/.fayo-auth-corrupt-');
  const cStore = path.join(cdir, 'operator-authority.json');
  const cSeal = path.join(cdir, 'owner-authority-seal.json');
  process.env.FAYO_OWNER_SEAL = cSeal;
  createOwnerSeal({ adminKey, envKey: adminKey, sealPath: cSeal });
  registerOperator({ storePath: cStore, adminKey, envKey: adminKey, operatorId: 'corp-pc', taskPrefix: 'rel-crp' });
  const ct = issue({ storePath: cStore, adminKey, envKey: adminKey, operatorId: 'corp-pc', deviceLabel: 'Corrupt-PC', ttlHours: 24 });
  fs.writeFileSync(cStore, '{"schema":"fayo-operator-authority/v2","broken":', { mode: 0o600 });
  run('损坏台账验权fail-closed', () => verifyTicket({ storePath: cStore, ticket: ct.ticket, operatorId: 'corp-pc', taskId: 'rel-crp-task001' }), false, 'STORE_UNREADABLE');
  delete process.env.FAYO_OWNER_SEAL;
  run('损坏台账无所有者封印时恢复拒绝', () => ownerRecovery({ storePath: cStore, adminKey, envKey: adminKey, operatorId: 'owner-crp', taskPrefix: 'rel-ocp', deviceLabel: 'Owner-Corrupt-PC' }), false, 'OWNER_SEAL_REQUIRED');
  process.env.FAYO_OWNER_SEAL = cSeal;
  const cRec = run('损坏台账凭所有者封印受控重建', () => ownerRecovery({ storePath: cStore, adminKey, envKey: adminKey, operatorId: 'owner-crp', taskPrefix: 'rel-ocp', deviceLabel: 'Owner-Corrupt-PC', ttlHours: 24 }), true);
  run('损坏台账重建后旧票据失效', () => verifyTicket({ storePath: cStore, ticket: ct.ticket, operatorId: 'corp-pc', taskId: 'rel-crp-task001' }), false);
  run('损坏台账重建后新票据可用', () => verifyTicket({ storePath: cStore, ticket: cRec.ticket, operatorId: 'owner-crp', taskId: 'rel-ocp-task001' }), true);
  // 墓碑损坏时撤销必须 fail-closed，不得静默覆盖丢失旧撤销记录
  const tdir = fs.mkdtempSync('/workspace/.fayo-auth-tomb-');
  const tStore = path.join(tdir, 'operator-authority.json');
  const tSeal = path.join(tdir, 'owner-authority-seal.json');
  process.env.FAYO_OWNER_SEAL = tSeal;
  createOwnerSeal({ adminKey, envKey: adminKey, sealPath: tSeal });
  registerOperator({ storePath: tStore, adminKey, envKey: adminKey, operatorId: 'tomb-pc', taskPrefix: 'rel-tmb' });
  const tt = issue({ storePath: tStore, adminKey, envKey: adminKey, operatorId: 'tomb-pc', deviceLabel: 'Tomb-PC', ttlHours: 24 });
  fs.writeFileSync(tombstonePath(tStore), '{corrupt-tombstone', { mode: 0o600 });
  run('墓碑损坏时撤销拒绝且不覆盖旧记录', () => revoke({ storePath: tStore, adminKey, envKey: adminKey, id: tt.id }), false, 'TOMBSTONE_UNREADABLE');
  run('墓碑损坏时重签拒绝且不覆盖旧记录', () => issue({ storePath: tStore, adminKey, envKey: adminKey, operatorId: 'tomb-pc', deviceLabel: 'Tomb-PC', ttlHours: 24 }), false, 'TOMBSTONE_UNREADABLE');
  fs.rmSync(gdir, { recursive: true, force: true });
  fs.rmSync(cdir, { recursive: true, force: true });
  fs.rmSync(tdir, { recursive: true, force: true });
  fs.rmSync(dir, { recursive: true, force: true });
  const pass = cases.every(c => c.ok);
  console.log(JSON.stringify({ selftest: pass ? 'PASS' : 'FAIL', total: cases.length, passed: cases.filter(c => c.ok).length, cases }, null, 2));
  return pass ? 0 : 1;
}

if (require.main === module) {
  if (process.argv.includes('--selftest')) process.exit(selftest());
  // 所有者本人交互入口：仅在节点交互终端运行，管理员密钥不进参数/历史/日志
  if (process.argv.includes('--init-seal')) {
    if (!process.stdin.isTTY || !process.stderr.isTTY) {
      console.error('OWNER_TTY_REQUIRED: 首次授权封印必须由所有者在节点交互终端 /dev/tty 创建，禁止经环境变量或 AI 会话代劳');
      process.exit(2);
    }
    const adminKey = readAdminKeyFromTty();
    const res = createOwnerSeal({ adminKey, envKey: adminKey, sealPath: process.env.FAYO_OWNER_SEAL });
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.ok ? 0 : 1);
  }
  if (process.argv.includes('--admin')) {
    const rawStore = process.env.FAYO_AUTHORITY_STORE || '';
    const cmd = process.argv[3] || '';
    let storePath = '';
    try { storePath = assertStableStorePath(rawStore); } catch (_) {}
    if (!storePath || !['register', 'issue', 'revoke', 'list', 'disable', 'enable', 'owner-recovery'].includes(cmd)) {
      console.error('用法：FAYO_AUTHORITY_STORE=<0600持久化台账路径，禁止 /tmp 或会话 artifact> node fayo-operator-authority.cjs --admin <register|issue|revoke|list|disable|enable|owner-recovery>');
      process.exit(2);
    }
    // 交互终端输入的管理员密钥同样作为本终端 envKey 绑定校验（台账已绑定指纹时仍须指纹匹配）
    if (['issue','owner-recovery'].includes(cmd) && !process.stdout.isTTY) {
      console.error('一次性票据必须交付到私有终端'); process.exit(2);
    }
    const adminKey = process.stdin.isTTY ? readAdminKeyFromTty() : (process.env.FAYO_ADMIN_KEY || '');
    if (!adminKey) { console.error('需管理员密钥（交互终端或环境变量）'); process.exit(2); }
    const envKey = adminKey;
    const a = Object.fromEntries(process.argv.slice(4).map(s => {
      const m = /^--([a-zA-Z]+)=(.*)$/.exec(s);
      return m ? [m[1], m[2]] : [];
    }).filter(Boolean));
    let res;
    if (cmd === 'register') res = registerOperator({ storePath, adminKey, envKey, operatorId: a.operatorId, taskPrefix: a.taskPrefix, description: a.description, capabilities: a.capabilities === undefined ? ['read'] : a.capabilities.split(',') });
    else if (cmd === 'issue') res = issue({ storePath, adminKey, envKey, operatorId: a.operatorId, deviceLabel: a.deviceLabel, ttlHours: a.ttlHours ? Number(a.ttlHours) : undefined, graceHours: a.graceHours !== undefined ? Number(a.graceHours) : undefined });
    else if (cmd === 'revoke') res = revoke({ storePath, adminKey, envKey, id: a.id, operatorId: a.operatorId, deviceLabel: a.deviceLabel, all: a.all === 'true' });
    else if (cmd === 'disable' || cmd === 'enable') res = setOperatorEnabled({storePath,adminKey,envKey,operatorId:a.operatorId,enabled:cmd==='enable'});
    else if (cmd === 'list') res = list({ storePath, adminKey, envKey });
    else res = ownerRecovery({ storePath, adminKey, envKey, operatorId: a.operatorId, taskPrefix: a.taskPrefix, deviceLabel: a.deviceLabel });
    const safe = Object.assign({}, res);
    if (safe.ticket) { const t = safe.ticket; delete safe.ticket; console.log(JSON.stringify(safe, null, 2)); console.log('一次性票据（仅显示一次，请经安全渠道交付）：' + t); }
    else console.log(JSON.stringify(safe, null, 2));
    process.exit(res.ok ? 0 : 1);
  }
  console.log(JSON.stringify({ ok: false, code: 'USE_AS_MODULE_OR_SELFTEST',
    note: '签发/撤销须由管理员通过节点交互终端调用，禁止在聊天中传入票据或管理员密钥' }, null, 2));
  process.exit(2);
}

module.exports = { withWriter, SCHEMA, OWNER_SEAL_SCHEMA, DEFAULT_OWNER_SEAL, requireAdmin, createOwnerSeal, loadOwnerSeal, resolveOwnerSealPath, registerOperator, setOperatorEnabled, issue, revoke, verifyTicket, verify, list, ownerRecovery, readAdminKeyFromTty, selftest };
