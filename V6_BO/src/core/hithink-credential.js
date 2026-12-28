'use strict';
// Linux / WSL user-level Financial-API credential. No shell evaluation,
// directory scans, caching, diagnostics containing the value, or network I/O.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {readBoundedEvidenceBytes} = require('./bounded-evidence-json');

function valid(key) {
  return typeof key === 'string' && /^[!-~]{1,1024}$/.test(key) ? key : '';
}

function readHithinkKey() {
  const injected = process.env.HITHINK_FINANCE_API_KEY;
  if (injected !== undefined) return valid(injected);
  if (process.platform !== 'linux') return '';
  try {
    const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
    if (!path.isAbsolute(base) || base.split('/').includes('..')) return '';
    const dir = path.join(base, 'hithink-finance');
    const file = path.join(dir, 'credentials.env');
    const uid = process.geteuid();
    const parent = fs.lstatSync(dir);
    if (!parent.isDirectory() || parent.uid !== uid || (parent.mode & 0o7777) !== 0o700) return '';
    const entry = fs.lstatSync(file, {bigint:true});
    if (!entry.isFile() || entry.uid !== BigInt(uid) || entry.nlink !== 1n || (entry.mode & 0o7777n) !== 0o600n) return '';
    const {raw, stat} = readBoundedEvidenceBytes(file, {
      maxBytes: 4096, localOnly: true, rejectPublic: true, requireMode600: true
    });
    try {
      if (stat.uid !== BigInt(uid) || stat.nlink !== 1n || stat.ino !== entry.ino ||
          stat.dev !== entry.dev) return '';
      const match = /^HITHINK_FINANCE_API_KEY=([!-~]{1,1024})(?:\r?\n)?$/.exec(raw.toString('latin1'));
      return match ? match[1] : '';
    } finally {
      raw.fill(0);
    }
  } catch {
    return '';
  }
}

module.exports = {readHithinkKey};
