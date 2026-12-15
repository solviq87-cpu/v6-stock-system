'use strict';
// Batch40 #16: timer enablement preflight is read-only. It validates the
// templates and explicitly supplied paths; it must never install, enable,
// start or remove a scheduler unit, and never run the research agent.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const preflight = require('../scripts/dtl-timer-preflight');
const root = path.resolve(__dirname, '..');

test('committed templates pass structural preflight with only expected warnings', () => {
  const result = preflight.runPreflight({});
  assert.equal(result.ok, true, JSON.stringify(result.checks.filter(c => c.level === 'fail')));
  assert.equal(result.deployed, false);
  const ids = result.checks.map(c => c.id);
  assert.ok(ids.includes('choose-one-scheduler'));
  assert.ok(ids.includes('once-preview-first'));
  assert.ok(ids.includes('rollback-plan'));
  assert.ok(result.checks.some(c => c.id.startsWith('placeholders:')),
    'templates must keep visible placeholders, not pretend to be installable');
});

test('structural regressions fail: auto-restart, lost marker, heartbeat --apply', () => {
  const deployDir = path.join(root, 'deploy/dtl-research');
  const mutated = (name, fn) => preflight.inspectTemplates({
    deployDir,
    readFile: file => {
      const text = fs.readFileSync(file, 'utf8');
      return path.basename(file) === name ? fn(text) : text;
    },
  }).filter(c => c.level === 'fail').map(c => c.id);
  assert.ok(mutated('fayo-dtl-research.service.example',
    t => t + '\nRestart=on-failure\n').includes('research-no-restart'));
  assert.ok(mutated('fayo-dtl-research.timer.example',
    t => t.replace('TEMPLATE ONLY — NOT DEPLOYED', 'READY')).some(id => id.startsWith('not-deployed-marker:')));
  assert.ok(mutated('fayo-dtl-heartbeat.service.example',
    t => t.replace(' status ', ' status --apply ')).includes('heartbeat-readonly'));
  assert.ok(mutated('fayo-dtl-research.service.example',
    t => t.replace('UMask=0077', 'UMask=0022')).some(id => id.startsWith('umask:')));
});

test('supplied config/journal paths: permissions and overlap are checked by stat only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtl-preflight-'));
  try {
    const journal = path.join(dir, 'journal'); fs.mkdirSync(journal); fs.chmodSync(journal, 0o700);
    const config = path.join(dir, 'agent.json'); fs.writeFileSync(config, '{"private":true}');
    fs.chmodSync(config, 0o600);
    let checks = preflight.inspectPaths({ configPath: config, journalDir: journal });
    assert.deepEqual(checks.filter(c => c.level === 'fail'), []);
    assert.ok(!JSON.stringify(checks).includes(dir), 'private paths must not be echoed');

    fs.chmodSync(config, 0o644);
    checks = preflight.inspectPaths({ configPath: config, journalDir: journal });
    assert.ok(checks.some(c => c.id === 'config-permissions' && c.level === 'fail'));
    fs.chmodSync(config, 0o600); fs.chmodSync(journal, 0o755);
    checks = preflight.inspectPaths({ configPath: config, journalDir: journal });
    assert.ok(checks.some(c => c.id === 'journal-permissions' && c.level === 'fail'));

    const inside = path.join(journal, 'agent.json');
    fs.writeFileSync(inside, '{}'); fs.chmodSync(inside, 0o600); fs.chmodSync(journal, 0o700);
    checks = preflight.inspectPaths({ configPath: inside, journalDir: journal });
    assert.ok(checks.some(c => c.id === 'config-outside-output' && c.level === 'fail'));

    checks = preflight.inspectPaths({ configPath: path.join(dir, 'missing.json') });
    assert.ok(checks.some(c => c.id === 'config-present' && c.level === 'fail'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('preflight script is read-only: no process spawning, no writes, no scheduler commands', () => {
  const source = fs.readFileSync(path.join(root, 'scripts/dtl-timer-preflight.js'), 'utf8');
  assert.doesNotMatch(source, /child_process|execSync|spawn|writeFile|appendFile|mkdir|rmSync|chmod/);
  assert.doesNotMatch(source, /systemctl|crontab\s+-|launchctl/);
  const checklist = fs.readFileSync(path.join(root, 'deploy/dtl-research/PREFLIGHT.md'), 'utf8');
  for (const needle of ['once', '不带 `--apply`', 'journal', '0600', '0700', '回滚', 'NOT DEPLOYED']) {
    assert.ok(checklist.includes(needle), 'checklist must cover: ' + needle);
  }
});

test('CLI --json reports ok and deployed:false without touching the tree', () => {
  const out = execFileSync(process.execPath,
    [path.join(root, 'scripts/dtl-timer-preflight.js'), '--json'], { encoding: 'utf8' });
  const result = JSON.parse(out);
  assert.equal(result.ok, true);
  assert.equal(result.deployed, false);
});

// A successful template check must not silently ignore a malformed operator
// request or accept a symlink that the actual research entry rejects.
test('CLI rejects missing, duplicate and unknown options rather than reporting success',()=>{
 const {spawnSync}=require('node:child_process');
 for(const args of [['--config'],['--journal-dir'],['--config','--json'],['--unknown'],['--json','--json']]){
  const r=spawnSync(process.execPath,[path.join(root,'scripts/dtl-timer-preflight.js'),...args],{encoding:'utf8'});
  assert.equal(r.status,2,JSON.stringify(args));
 }
});
test('preflight rejects symlinked config and symlinked ancestry without reading private content',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-preflight-link-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const real=path.join(dir,'real');fs.mkdirSync(real,{mode:0o700});
 const file=path.join(real,'private.json');fs.writeFileSync(file,'{}',{mode:0o600});
 const link=path.join(dir,'link');fs.symlinkSync(real,link);
 const fileLink=path.join(dir,'private-link.json');fs.symlinkSync(file,fileLink);
 for(const configPath of [path.join(link,'private.json'),fileLink]){
  const checks=preflight.inspectPaths({configPath});
  assert.ok(checks.some(c=>c.level==='fail'),'symlink must fail');
  assert.equal(JSON.stringify(checks).includes(dir),false);
 }
});
