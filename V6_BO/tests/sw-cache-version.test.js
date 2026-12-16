'use strict';
// Batch40 #14: the SW cache name is a generated content hash, not a
// hand-appended suffix. Changing a precached asset must change the name.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const sw = require('../scripts/sw-cache-version');
const root = path.resolve(__dirname, '..');
const publicDir = path.join(root, 'public');

test('committed sw.js hash matches precache content (stale-hash gate)', () => {
  const result = sw.check({ publicDir });
  assert.equal(result.ok, true,
    'sw.js hash ' + result.actual + ' != content hash ' + result.expected +
    '; run node scripts/sw-cache-version.js --write');
  const source = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
  assert.match(source, /const CACHE_NAME = CACHE_PREFIX \+ APP_VER \+ '-h-[0-9a-f]{12}';/);
  const line = source.split('\n').find(l => l.startsWith('const CACHE_NAME'));
  assert.ok(line && line.length < 80, 'cache name must not regress to a manual long suffix: ' + line);
});

test('CLI --check passes on the committed tree and writes nothing', () => {
  const before = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
  const out = execFileSync(process.execPath,
    [path.join(root, 'scripts/sw-cache-version.js'), '--check'], { encoding: 'utf8' });
  assert.match(out, /sw cache hash current: [0-9a-f]{12}/);
  assert.equal(fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8'), before);
});

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-cache-'));
  fs.mkdirSync(path.join(dir, 'nova'));
  fs.writeFileSync(path.join(dir, 'nova/tianshu.html'), '<html>shell v1</html>');
  fs.writeFileSync(path.join(dir, 'nova/app.js'), 'console.log(1);');
  fs.writeFileSync(path.join(dir, 'manifest.json'), '{}');
  const source = [
    "const APP_VER = '20261217ao';",
    "const CACHE_PREFIX = 'quant-dashboard-m-';",
    "const CACHE_NAME = CACHE_PREFIX + APP_VER + '-h-000000000000';",
    'const PRECACHE = ["/","/m","/manifest.json","/nova/app.js?v=1"];',
    "self.addEventListener('install', () => {});",
  ].join('\n');
  return { dir, source };
}

test('changing a precached asset changes the cache hash; unchanged tree is deterministic', () => {
  const { dir, source } = fixture();
  try {
    const first = sw.computeCacheHash({ publicDir: dir, swSource: source });
    assert.equal(sw.computeCacheHash({ publicDir: dir, swSource: source }), first);
    fs.writeFileSync(path.join(dir, 'nova/app.js'), 'console.log(2);');
    const afterAsset = sw.computeCacheHash({ publicDir: dir, swSource: source });
    assert.notEqual(afterAsset, first, 'asset change must change cache name');
    fs.writeFileSync(path.join(dir, 'nova/tianshu.html'), '<html>shell v2</html>');
    assert.notEqual(sw.computeCacheHash({ publicDir: dir, swSource: source }), afterAsset,
      'entry shell (/, /m) change must change cache name');
    const logicChanged = source.replace("addEventListener('install'", "addEventListener('activate'");
    assert.notEqual(sw.computeCacheHash({ publicDir: dir, swSource: logicChanged }),
      sw.computeCacheHash({ publicDir: dir, swSource: source }),
      'worker logic change must change cache name');
    // Rendering the new hash does not itself change the hash (normalised out).
    const rendered = sw.renderSwSource(source, afterAsset);
    assert.equal(sw.embeddedHash(rendered), afterAsset);
    assert.equal(sw.computeCacheHash({ publicDir: dir, swSource: rendered }),
      sw.computeCacheHash({ publicDir: dir, swSource: source }));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('missing precache asset fails closed instead of hashing air', () => {
  const { dir, source } = fixture();
  try {
    fs.rmSync(path.join(dir, 'manifest.json'));
    assert.throws(() => sw.computeCacheHash({ publicDir: dir, swSource: source }),
      /precache assets missing.*manifest\.json/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('assetPathFor maps entry aliases and strips cache-busting queries', () => {
  assert.equal(sw.assetPathFor('/'), 'nova/tianshu.html');
  assert.equal(sw.assetPathFor('/m'), 'nova/tianshu.html');
  assert.equal(sw.assetPathFor('/nova/app.js?v=20261217ao-x'), 'nova/app.js');
  assert.equal(sw.assetPathFor('/manifest.json'), 'manifest.json');
});
