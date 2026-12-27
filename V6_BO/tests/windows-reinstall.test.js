'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const windows = path.join(__dirname, '../deploy/windows-host');
const wizard = fs.readFileSync(path.join(windows, 'TianShu-FirstRun.ps1'), 'utf8');

test('WSL account discovery distinguishes a clean home from a stranded update or broken link', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wsl user '));
  t.after(() => fs.rmSync(home, {recursive:true, force:true}));
  const root = path.join(home, '.tian-shu-local');
  const match = wizard.match(/\$found=.*--exec bash -c '([^']+)'/);
  assert.ok(match, 'test must run the actual discovery command');
  function probe(dir) {
    const result = spawnSync('bash', ['-c', match[1]], {env:{HOME:dir}, encoding:'utf8'});
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  assert.equal(probe(home), 'NONE');
  assert.equal(probe(home + '/missing'), 'UNSAFE');
  fs.mkdirSync(root + '.updater');
  const file = path.join(root + '.updater', 'transaction.json');
  fs.writeFileSync(file, 'pending');
  assert.equal(probe(home), 'RECOVERY');
  fs.mkdirSync(root);
  assert.equal(probe(home), 'EXISTING');
  assert.equal(fs.readFileSync(file, 'utf8'), 'pending');
  fs.renameSync(root + '.updater', root + '.saved');
  assert.equal(probe(home), 'EXISTING');
  fs.symlinkSync('missing',root + '.updater');
  assert.equal(probe(home), 'UNSAFE');
  fs.renameSync(root + '.updater', root + '.link');
  fs.rmdirSync(root);
  fs.symlinkSync('missing',root);
  assert.equal(probe(home), 'UNSAFE');
  assert.ok(wizard.includes("$found -eq 'RECOVERY'"));
  assert.ok(wizard.includes("$found -ne 'NONE'"));
});

test('wizard refuses to install over a missing saved distro or start a mismatched backend', () => {
  const selection = wizard.indexOf('$available -notcontains $preferred');
  const prompt = wizard.indexOf('if($available.Count -eq 0)');
  assert.ok(selection >= 0 && selection < prompt);
  const version = wizard.indexOf('$status.sourceSha -cne $installed');
  assert.ok(version > wizard.indexOf("$status=Run-Control 'Status'"));
  for (const action of ['Stop','Start','Smoke','Initialize']) {
    assert.ok(version < wizard.indexOf("Run-Control '" + action + "'"), action);
  }
  assert.ok(wizard.includes('$ready.sourceSha -cne $installed'));
});

test('all payload writes finish syncing before publication, including partial batch failure', async t => {
  const crypto = require('node:crypto');
  const host = require('../deploy/windows-host/host-runtime');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'wsl-copy-'));
  t.after(() => fs.rmSync(home, {recursive:true, force:true}));
  const bundle = path.join(home,'bundle');
  const payload = path.join(bundle,'payload');
  fs.mkdirSync(payload,{recursive:true});
  const files = Array.from({length:19},(_,i)=>{
    const name = i ? 'part-' + i + '.js' : 'server.js';
    fs.writeFileSync(path.join(payload,name),name);
    return {path:name,sha256:crypto.createHash('sha256').update(name).digest('hex')};
  });
  fs.writeFileSync(path.join(bundle,'manifest.json'),JSON.stringify({schemaVersion:1,sourceSha:'a'.repeat(40),files}));
  let active=0, peak=0, completed=0, fail=true;
  const sync = fs.fsync;
  t.mock.method(fs,'fsync',(fd,callback)=>{
    peak=Math.max(++active,peak);
    sync(fd,error=>{
      active--;
      completed++;
      callback(fail && completed===1 ? Object.assign(Error('not durable'),{code:'EIO'}) : error);
    });
  });
  const root = path.join(home,'failed');
  await assert.rejects(host.initialize({root,bundle}),{code:'EIO'});
  assert.equal(active,0);
  assert.ok(completed>0 && completed<files.length);
  assert.ok(!fs.existsSync(path.join(root,'installation.json')));
  assert.ok(!fs.existsSync(path.join(root,'app/config.json')));
  await assert.rejects(host.initialize({root,bundle}),{code:'installation-already-exists'});
  const clean=path.join(home,'clean');
  fail=false; completed=0;
  assert.equal((await host.initialize({root:clean,bundle})).code,'initialized');
  assert.equal(active,0);
  assert.equal(completed,files.length);
  assert.ok(peak>1 && peak<=8);
  for (const file of files) {
    const target=path.join(clean,'app',file.path);
    assert.equal(fs.statSync(target).mode&0o777,0o600);
    assert.equal(fs.readFileSync(target,'utf8'),file.path);
  }
});
