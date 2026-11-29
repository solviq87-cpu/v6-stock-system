'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { writePrivateSettings } = require('./settings-paths');

const lifetime = 30 * 60 * 1000;
const purposes = new Set(['reset-password','change-feishu']);
const hash = (...values) => crypto.createHash('sha256').update(JSON.stringify(values)).digest('hex');

function privateDirectory(accessFile, create) {
  const base = path.dirname(accessFile);
  const uid = process.geteuid?.();
  if (!Number.isInteger(uid) || fs.realpathSync(base) !== path.resolve(base)) throw Error('请选择服务账户的私有设置目录。');
  const owner = fs.lstatSync(accessFile), directory = fs.lstatSync(base);
  if (!owner.isFile() || owner.uid !== uid || directory.uid !== uid || ((owner.mode | directory.mode) & 0o022)) {
    throw Error('请使用该设置文件所属系统账户，核对设置目录与文件的写权限。');
  }
  const recovery = path.join(base,'.fayo-owner-recovery');
  if (create) {
    try { fs.mkdirSync(recovery,{mode:0o700}); }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  const st = fs.lstatSync(recovery);
  if (!st.isDirectory() || st.uid !== uid || (st.mode & 0o077)) throw Error('应急目录必须由当前服务账户独占。');
  return recovery;
}
function accountBinding(access) {
  if (!access || typeof access.hash !== 'string' || !access.hash || !access.salt) throw Error('已有开发者凭据缺失。');
  return hash(access.hash,access.salt,access.gen || 0,access.phone?.hash || '',access.machineKey || '');
}

function enroll(accessFile, purpose, now = Date.now()) {
  if (!purposes.has(purpose)) throw Error('请选择 reset-password 或 change-feishu。');
  const directory = privateDirectory(accessFile,true);
  const bytes = fs.readFileSync(accessFile,'utf8');
  const account = accountBinding(JSON.parse(bytes));
  const code = 'FYR1-' + crypto.randomBytes(32).toString('base64url');
  const id = crypto.randomBytes(16).toString('hex');
  const envelope = { version:1, purpose, account, id, created:now, exp:now+lifetime, digest:hash(id,account,purpose,code) };
  writePrivateSettings(path.join(directory,purpose+'.json'),JSON.stringify(envelope));
  // Replaced keys are no longer selectable. Spent markers are kept past the
  // maximum validity window so concurrent consumers cannot revive a credential.
  for (const name of fs.readdirSync(directory)) {
    if (!/^[a-f0-9]{32}\.spent$/.test(name)) continue;
    const file = path.join(directory,name);
    try { if (fs.lstatSync(file).mtimeMs < now - 2*lifetime) fs.unlinkSync(file); } catch {}
  }
  return { code, expiresAt:envelope.exp };
}

function reserve(accessFile, access, purpose, code, now = Date.now()) {
  if (!purposes.has(purpose) || typeof code !== 'string' || !/^FYR1-[A-Za-z0-9_-]{43}$/.test(code)) return false;
  try {
    const directory = privateDirectory(accessFile,false);
    const file = path.join(directory,purpose+'.json');
    const read = () => {
      const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try {
        const st = fs.fstatSync(fd);
        if (!st.isFile() || st.size > 2048 || (st.mode & 0o077) || st.uid !== process.geteuid()) throw Error();
        return fs.readFileSync(fd,'utf8');
      } finally { fs.closeSync(fd); }
    };
    const text = read(), record = JSON.parse(text);
    const account = accountBinding(access);
    if (record.version !== 1 || record.account !== account || record.purpose !== purpose ||
        !/^[a-f0-9]{32}$/.test(record.id) || !/^[a-f0-9]{64}$/.test(record.digest) ||
        !Number.isSafeInteger(record.created) || record.created > now ||
        record.exp !== record.created + lifetime || now >= record.exp) return false;
    const expected = hash(record.id,account,purpose,code);
    if (!crypto.timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(record.digest,'hex'))) return false;
    // Exclusive creation elects one consumer, including across server processes.
    const markerPath = path.join(directory,record.id+'.spent');
    const marker = fs.openSync(markerPath,'wx',0o600);
    try { fs.fsyncSync(marker); } finally { fs.closeSync(marker); }
    const dirFd = fs.openSync(directory,'r');
    try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
    if (read() !== text) return false;
    // The caller releases only after a known rollback. A crash keeps the
    // reservation spent, so an uncertain write cannot reuse this authority.
    const reserved = fs.statSync(markerPath);
    return { release() {
      const current = fs.lstatSync(markerPath);
      if (current.ino !== reserved.ino || current.dev !== reserved.dev) return;
      fs.unlinkSync(markerPath);
      const fd = fs.openSync(directory,'r');
      try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    } };
  } catch { return false; }
}

function consume(accessFile, access, purpose, code, now) {
  return !!reserve(accessFile, access, purpose, code, now);
}
module.exports = { enroll, consume, reserve };
