'use strict';
/*
 * Service-worker cache-name automation (batch40 #14).
 *
 * public/sw.js is served as-is (no bundler generates it), so the cache name
 * used to be a hand-appended suffix string that every batch had to remember
 * to extend. Instead the suffix is now a content hash:
 *
 *   CACHE_NAME = CACHE_PREFIX + APP_VER + '-h-<12 hex>'
 *
 * The hash covers APP_VER, the ordered PRECACHE list, the bytes of every
 * precached public asset, and the sw.js source itself (with the hash
 * normalised out). Changing any precached asset, the precache list, or the
 * worker logic therefore changes the cache name; an unchanged tree is
 * deterministic.
 *
 * Usage (from V6_BO/):
 *   node scripts/sw-cache-version.js --check   # fail if sw.js hash is stale
 *   node scripts/sw-cache-version.js --write   # rewrite the hash in sw.js
 *
 * --check is the gate: run it after touching public/ assets. It never
 * writes. --write only rewrites the '-h-...' suffix in public/sw.js.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const HASH_RE = /-h-([0-9a-f]{12})/;
const CACHE_LINE_RE = /const CACHE_NAME = CACHE_PREFIX \+ APP_VER \+ '-h-[0-9a-f]{12}';/;

function parsePrecache(source) {
  const match = /const PRECACHE = (\[[\s\S]*?\]);/.exec(source);
  if (!match) throw new Error('sw.js: PRECACHE list not found');
  const urls = JSON.parse(match[1]);
  if (!Array.isArray(urls) || urls.some(u => typeof u !== 'string' || !u.startsWith('/'))) {
    throw new Error('sw.js: PRECACHE must be an array of absolute paths');
  }
  return urls;
}

function parseAppVer(source) {
  const match = /\bconst APP_VER = '([A-Za-z0-9._-]+)';/.exec(source);
  if (!match) throw new Error('sw.js: APP_VER not found');
  return match[1];
}

// Map a precache URL to the public/ file the server actually serves for it.
// '/' and '/m' are entry aliases for the nova shell (see server.js
// fayoEntries); query strings are cache-busting labels, not file identity.
function assetPathFor(url) {
  const pathname = url.split('?')[0];
  if (pathname === '/' || pathname === '/m' || pathname === '/index.html' || pathname === '/mobile.html') {
    return 'nova/tianshu.html';
  }
  return pathname.replace(/^\//, '');
}

function computeCacheHash({ publicDir, swSource }) {
  const hash = crypto.createHash('sha256');
  hash.update('app-ver\0' + parseAppVer(swSource) + '\0');
  // Worker logic participates, with the generated hash normalised away so
  // the value is stable across --write.
  hash.update('sw-source\0' + swSource.replace(HASH_RE, '-h-<hash>') + '\0');
  const missing = [];
  for (const url of parsePrecache(swSource)) {
    const rel = assetPathFor(url);
    const file = path.join(publicDir, rel);
    // Fail closed: a precache entry with no backing file would break the
    // install step in the browser; surface it here instead of hashing air.
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { missing.push(url + ' -> ' + rel); continue; }
    hash.update('asset\0' + url + '\0' + rel + '\0');
    hash.update(fs.readFileSync(file));
    hash.update('\0');
  }
  if (missing.length) throw new Error('sw.js: precache assets missing on disk: ' + missing.join(', '));
  return hash.digest('hex').slice(0, 12);
}

function embeddedHash(swSource) {
  const match = CACHE_LINE_RE.exec(swSource);
  if (!match) return null;
  return HASH_RE.exec(match[0])[1];
}

function renderSwSource(swSource, hash) {
  if (!/^[0-9a-f]{12}$/.test(hash)) throw new Error('invalid cache hash: ' + hash);
  if (!CACHE_LINE_RE.test(swSource)) {
    throw new Error("sw.js: CACHE_NAME line must be CACHE_PREFIX + APP_VER + '-h-<12 hex>'");
  }
  return swSource.replace(CACHE_LINE_RE,
    "const CACHE_NAME = CACHE_PREFIX + APP_VER + '-h-" + hash + "';");
}

function check({ publicDir }) {
  const swPath = path.join(publicDir, 'sw.js');
  const source = fs.readFileSync(swPath, 'utf8');
  const expected = computeCacheHash({ publicDir, swSource: source });
  const actual = embeddedHash(source);
  return { ok: actual === expected, actual, expected, swPath };
}

function main(argv) {
  const publicDir = path.resolve(__dirname, '..', 'public');
  const mode = argv.includes('--write') ? 'write' : 'check';
  if (mode === 'write') {
    const swPath = path.join(publicDir, 'sw.js');
    const source = fs.readFileSync(swPath, 'utf8');
    const hash = computeCacheHash({ publicDir, swSource: source });
    const rendered = renderSwSource(source, hash);
    if (rendered !== source) fs.writeFileSync(swPath, rendered);
    console.log('sw cache hash: ' + hash + (rendered !== source ? ' (updated public/sw.js)' : ' (already current)'));
    return 0;
  }
  const result = check({ publicDir });
  if (!result.ok) {
    console.error('sw cache hash stale: sw.js has ' + (result.actual || '(none)') +
      ', precache content hashes to ' + result.expected +
      '. Run: node scripts/sw-cache-version.js --write');
    return 1;
  }
  console.log('sw cache hash current: ' + result.expected);
  return 0;
}

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)); }
  catch (error) { console.error(String(error && error.message || error)); process.exitCode = 1; }
}

module.exports = { parsePrecache, parseAppVer, assetPathFor, computeCacheHash, embeddedHash, renderSwSource, check };
