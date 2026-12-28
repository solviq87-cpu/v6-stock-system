'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {readHithinkKey} = require('../src/core/hithink-credential');
const name = 'HITHINK_FINANCE_API_KEY';

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-key-'));
  const previous = [name,'HOME','XDG_CONFIG_HOME'].map(key => [key,process.env[key]]);
  t.after(() => {
    for (const [key,value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(home, {recursive:true, force:true});
  });
  delete process.env[name];
  process.env.HOME = home;
  delete process.env.XDG_CONFIG_HOME;
  const dir = path.join(home,'.config','hithink-finance');
  return {home, dir, file:path.join(dir,'credentials.env')};
}

test('environment takes precedence, malformed or cleared binding cannot resurrect a disk key', t => {
  const {dir,file} = fixture(t);
  assert.equal(readHithinkKey(), '');
  fs.mkdirSync(dir, {recursive:true,mode:0o700});
  fs.writeFileSync(file, name + '=local-fixture\r\n', {mode:0o600});
  assert.equal(readHithinkKey(), 'local-fixture');
  process.env[name] = 'injected-fixture';
  assert.equal(readHithinkKey(), 'injected-fixture');
  for (const bad of ['', 'bad\nvalue', 'a'.repeat(1025), 'bad value']) {
    process.env[name] = bad;
    assert.equal(readHithinkKey(), '');
  }
});

test('XDG user file rejects ambiguous, oversize, non-private or linked credentials', t => {
  const {home,dir,file} = fixture(t);
  process.env.XDG_CONFIG_HOME = path.dirname(dir);
  fs.mkdirSync(dir, {recursive:true,mode:0o700});
  const line = name+'=fixture';
  for (const text of [line+'\n'+line, line+'\nexport BAD=1', line+'ü', line+'\r', line+' '.repeat(4096)]) {
    fs.writeFileSync(file,text,{mode:0o600});
    assert.equal(readHithinkKey(),'');
  }
  fs.writeFileSync(file,line);
  assert.equal(readHithinkKey(),'fixture');
  fs.chmodSync(dir,0o755);
  assert.equal(readHithinkKey(),'');
  fs.chmodSync(dir,0o700);
  fs.chmodSync(file,0o640);
  assert.equal(readHithinkKey(),'');
  fs.chmodSync(file,0o600);
  const alias = path.join(home,'other');
  fs.linkSync(file,alias);
  assert.equal(readHithinkKey(),'');
  fs.unlinkSync(file);
  fs.symlinkSync(alias,file);
  assert.equal(readHithinkKey(),'');
  fs.unlinkSync(file);
  fs.renameSync(alias,file);
  fs.symlinkSync(path.dirname(dir),alias);
  process.env.XDG_CONFIG_HOME = alias;
  assert.equal(readHithinkKey(),'');
});

test('Linux/WSL configurator refuses pipes, arguments and symlinks; hidden terminal writes once', t => {
  const {home,dir,file} = fixture(t);
  const script = path.resolve(__dirname,'../scripts/configure-hithink-key.py');
  const invoke = args => spawnSync('python3',['-I',...args],{
    env:{HOME:home,PATH:process.env.PATH,LANG:'C.UTF-8'},input:'offline-fixture\n',timeout:8000,encoding:'utf8'
  });
  for (const extra of [[],['--invalid']]) {
    const piped = invoke([script,...extra]);
    assert.notEqual(piped.status,0);
    assert.ok(!piped.stderr.includes('offline-fixture'));
    assert.ok(!fs.existsSync(file));
  }
  const interactive = () => invoke(['-c',String.raw`
import os,pty,sys
pid,fd=pty.fork()
if not pid:
    os.execl(sys.executable,sys.executable,'-I',sys.argv[1])
out=b''
sent=False
while True:
    try: chunk=os.read(fd,1024)
    except OSError: break
    if not chunk: break
    out+=chunk
    if '不回显）：'.encode() in out and not sent:
        sent=True
        os.write(fd,b'offline-fixture\n')
assert b'offline-fixture' not in out
sys.exit(os.waitstatus_to_exitcode(os.waitpid(pid,0)[1]))
`,script]);
  fs.symlinkSync(home,path.dirname(dir));
  assert.equal(interactive().status,1);
  assert.ok(!fs.existsSync(path.join(home,'hithink-finance')));
  fs.unlinkSync(path.dirname(dir));
  assert.equal(interactive().status,0);
  assert.equal(fs.statSync(dir).mode & 0o777,0o700);
  assert.equal(fs.statSync(file).mode & 0o777,0o600);
  assert.equal(readHithinkKey(),'offline-fixture');
  fs.writeFileSync(file, name+'=existing');
  assert.equal(interactive().status,1);
  assert.equal(readHithinkKey(),'existing');
});
