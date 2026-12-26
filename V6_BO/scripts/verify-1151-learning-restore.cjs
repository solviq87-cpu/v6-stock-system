'use strict';
// Cold restore of the existing taskbook diagnostic ledger. No live profile,
// account, real trial registry or notifications are opened by this drill.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {backup,restore} = require('./disaster-recovery');
const proof = require('../src/core/learning-restore-proof.cjs');

function exercise(root,learning) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-daily-recovery-'));
  const before = proof.sources(root), files = proof.snapshot(root,learning);
  const runs = [];
  try {
    const daily = learning.dailyLearning;
    for (const day of [daily.recoveryDrill.restoredTo,daily.lastDay]) {
      const state = proof.withActive(files,day);
      const stage = path.join(scratch,'original-'+day);
      const archive = path.join(scratch,'backup-'+day);
      const destination = path.join(scratch,'reopened-'+day);
      fs.mkdirSync(stage,{mode:0o700});
      const originals = Object.entries(state).map(([name,data])=>{
        const file = path.join(stage,name);
        fs.writeFileSync(file,data,{mode:0o600,flag:'wx'});
        return file;
      });
      const manifest = backup(originals,archive,{expectedFiles:proof.inventory(state)});
      fs.rmSync(stage,{recursive:true});
      const {verified,restored} = restore(archive,destination,{apply:true});
      // Open the restored bytes in a fresh process. No in-memory ledger,
      // report index, version, budget or success flag is passed across.
      const child = spawnSync(process.execPath,['-e',`
        const fs=require('node:fs');
        const {assess}=require(process.argv[1]);
        const files=Object.fromEntries(JSON.parse(process.argv[2]).map(name=>[name,fs.readFileSync(name)]));
        process.stdout.write(JSON.stringify(assess(files)));
      `,require.resolve('../src/core/learning-restore-proof.cjs'),JSON.stringify(Object.keys(state))],
      {cwd:destination,timeout:60000,encoding:'utf8',env:{TZ:'Asia/Shanghai'}});
      assert.equal(child.status,0,child.stderr||child.error?.message);
      runs.push({archive:manifest,verified,restored,process:child.pid,exitCode:child.status,readback:JSON.parse(child.stdout)});
    }
    const damaged=path.join(scratch,'backup-'+daily.lastDay),dest=path.join(scratch,'rejected');
    fs.appendFileSync(path.join(damaged,'trials.json'),' ');
    assert.throws(()=>restore(damaged,dest,{apply:true}),/integrity|checksum|mismatch|corrupt|size/);
    assert.equal(fs.existsSync(dest),false);
    const result={scope:'isolated-offline-learning-restore-v1',parent:process.pid,before,after:proof.sources(root),
      runs,damagedCopyRejected:true,ids:['S3-K2','S6-K3','SYS20','SYS39','REPORT09'],
      limitation:'Historical diagnostics only. Not a live trial, promotion, withdrawal, weight change or signoff.'};
    assert.ok(proof.verifiedRestore(root,learning,result));
    return result;
  } finally {
    fs.rmSync(scratch,{recursive:true,force:true});
  }
}
if (require.main === module) {
  const task=require('../src/core/total-taskbook-closure-runtime.cjs');
  const root=path.resolve(__dirname,'../..');
  const learning=task.learningLoop(root,task.marketFoundation(root),task.businessLoop(root));
  process.stdout.write(JSON.stringify(exercise(root,learning),null,2)+'\n');
}
module.exports={exercise};
