'use strict';
// A separate operator-verified allowance for free HiThink requests only.
// Reserve before dispatch. Interrupted/failed calls never replenish the grant.
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {withAccountLock} = require('./account-process-lock');
const {readBoundedJsonEvidence} = require('./bounded-evidence-json');
const {writePrivateSettings} = require('../server/settings-paths');

const fields = ['schemaVersion','zeroCostOnly','validFrom','validUntil','maxRequests','remainingRequests','scopes','codes','last'];
const options = {maxBytes:16384, rejectPublic:true, localOnly:true, requireMode600:true};
const isCode = code => typeof code === 'string' && /^\d{6}$/.test(code);
const clock = t => Number.isSafeInteger(t) && t > 0 && t < 8e15;
const unique = (list, max, predicate) => Array.isArray(list) && list.length > 0 &&
  list.length <= max && new Set(list).size === list.length && list.every(predicate);
const day = t => Math.floor((t + 28800000) / 86400000);

function permits(data, now, scope, codes) {
  if (data?.schemaVersion !== 1 || data.zeroCostOnly !== true ||
      Object.keys(data).some(k => !fields.includes(k)) ||
      !clock(data.validFrom) || !clock(data.validUntil) || now < data.validFrom || now >= data.validUntil ||
      !Number.isSafeInteger(data.maxRequests) || !Number.isSafeInteger(data.remainingRequests) ||
      data.remainingRequests < 1 || data.remainingRequests > data.maxRequests ||
      !unique(data.scopes, 3, s => ['prices','auction','history'].includes(s)) || !data.scopes.includes(scope) ||
      !unique(data.codes, 100, isCode) || !codes.every(code => data.codes.includes(code)) ||
      !data.last || typeof data.last !== 'object' || Array.isArray(data.last)) return false;

  const entries = Object.entries(data.last);
  const spent = data.maxRequests - data.remainingRequests;
  if ((spent === 0) !== (entries.length === 0) || entries.length > spent * 2) return false;
  for (const [key, stamp] of entries) {
    const [kind, code] = key.split(':');
    if (key !== kind + ':' + code || !data.scopes.includes(kind) || !data.codes.includes(code) ||
        !clock(stamp) || stamp < data.validFrom || stamp > now) return false;
    if (scope === kind && codes.includes(code) &&
        (now - stamp < 60000 || (scope === 'auction' && day(now) === day(stamp)))) return false;
  }
  return true;
}

function stopped(file) {
  try { fs.lstatSync(file+'.stopped');return true; }
  catch(e) { return e.code!=='ENOENT'; }
}
// Only called after a successful reservation. A denied grant may not resume on restart.
function stopHithink(file) {
  try {
    fs.writeFileSync(file+'.stopped','provider-stopped\n',{mode:0o600,flag:'wx',flush:true});
    return true;
  } catch(e) { return e.code==='EEXIST'; }
}
function reserveHithink(file, now, scope, codes) {
  return Boolean(reserveHithinkDispatch(file, now, scope, codes));
}
// Re-check the actual committed grant after fsync, with a fresh clock. A
// cancelled dispatch never refunds the debit, even on the final allowance.
function reserveHithinkDispatch(file, now, scope, codes) {
  try {
    if (!clock(now) || !unique(codes, 2, isCode) || typeof file !== 'string' ||
        !path.isAbsolute(file) || path.resolve(file) !== file ||
        ['access.json','config.json'].includes(path.basename(file))) return false;
    const read = () => {
      const dir = fs.lstatSync(path.dirname(file));
      if (!dir.isDirectory() || dir.uid !== process.getuid() || (dir.mode & 0o777) !== 0o700)
        throw Error('private budget directory required');
      const input = readBoundedJsonEvidence(file, options);
      if (input.stat.uid !== BigInt(dir.uid)) throw Error('private budget required');
      return input;
    };
    // Do not create a guard for a missing, invalid or inaccessible grant.
    if(stopped(file))return false;
    const first = read();
    if (first.stat.nlink !== 1n || !permits(first.data, now, scope, codes)) return false;
    return withAccountLock(file, () => {
      if(stopped(file))return false;
      const {stat, raw, data} = read();
      if (stat.nlink !== 1n || !permits(data, now, scope, codes)) return false;
      data.remainingRequests--;
      for (const code of codes) data.last[scope + ':' + code] = now;
      const bytes = Buffer.from(JSON.stringify(data) + '\n');
      const temporary = path.join(path.dirname(file), '.' + path.basename(file) + '.' + randomUUID() + '.tmp');
      let staged;
      writePrivateSettings(file, bytes, {temporary, beforeRename() {
        staged = fs.lstatSync(temporary, {bigint:true});
        // The private writer has just hard-linked one backup to this inode.
        const current = read();
        if (current.stat.dev !== stat.dev || current.stat.ino !== stat.ino ||
            current.stat.nlink !== 2n || !current.raw.equals(raw)) throw Error('budget changed');
      }});
      return readClock => {
        if (!staged) return false;
        const original = staged;
        staged = null;
        try {
          const current = read();
          if (current.stat.dev !== original.dev || current.stat.ino !== original.ino ||
              current.stat.nlink !== 1n || !current.raw.equals(bytes) || stopped(file)) return false;
          const dispatch = readClock();
          return clock(dispatch) && dispatch >= now && dispatch < data.validUntil ? dispatch : false;
        } catch { return false; }
      };
    }, {oldLockRecovery:false});
  } catch { return false; }
}
// Preserve the provider's existing authentication, entitlement and quota
// distinctions on both the historical and the snapshot transports.
function hithinkRefusal(code) {
  if (!Number.isSafeInteger(code)) return null;
  if (code === 4001) return 'limited';
  if (code >= 2000 && code < 3000) return 'denied';
  if ((code >= 1000 && code < 2000) || code === 3001 || code === 3004) return 'invalid';
  return null;
}
module.exports = {reserveHithink,reserveHithinkDispatch,stopHithink,hithinkRefusal};
