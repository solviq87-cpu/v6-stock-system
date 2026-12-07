#!/usr/bin/env node
'use strict';
// Isolated scheduling reproduction. This does not edit repository sources or
// relax the original reader. It is not a browser execution or a remote-CI trace.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {Worker} = require('node:worker_threads');
const {execFileSync} = require('node:child_process');

const repository = path.resolve(process.argv[2] || '/workspace/scratch/3fc666621fa1/fayo-next');
const output = path.resolve(process.argv[3] || __dirname);
const baseline = '7674f259c76dbce4bcfded7afa191fdddf56cf36';
const sourceFiles = [
  'V6_BO/scripts/fayo-deep-research-browser-check.js',
  'V6_BO/src/core/bounded-evidence-json.js',
  'V6_BO/src/core/research-workspace-store.js',
  'V6_BO/src/core/account-process-lock.js',
  'V6_BO/src/core/deep-research-workspace.js',
  'V6_BO/src/core/deep-decision-research.js',
  'V6_BO/src/server/deep-research-http.js',
  'V6_BO/src/server/research-workspace-job.js',
  'V6_BO/public/nova/deep-research.js',
  'scripts/ci/browser-suites.json'
];
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, {cwd:repository});
function pin(file) {
  const bytes = fs.readFileSync(path.join(repository, file));
  const previous = git('show', baseline + ':' + file);
  return {path:file, bytes:bytes.length, sha256:hash(bytes), baselineBytes:previous.length,
    baselineSha256:hash(previous), sameAsBaseline:bytes.equals(previous)};
}
function save(name, value) {
  const bytes = Buffer.from(JSON.stringify(value, null, 2) + '\n');
  fs.writeFileSync(path.join(output, name), bytes, {flag:'wx'});
  return {file:name, bytes:bytes.length, sha256:hash(bytes)};
}
const identity = stat => ({dev:String(stat.dev), ino:String(stat.ino), nlink:String(stat.nlink),
  size:String(stat.size), mtimeNs:String(stat.mtimeNs), ctimeNs:String(stat.ctimeNs)});

async function run() {
  fs.mkdirSync(output, {recursive:true});
  const startedAtUTC = new Date().toISOString();
  const sourceBefore = sourceFiles.map(pin);
  const storePath = path.join(repository, 'V6_BO/src/core/research-workspace-store.js');
  const store = require(storePath);
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-independent-stage-race-'));
  const root = path.join(fixture, 'private');
  const flags = new Int32Array(new SharedArrayBuffer(12));
  const waitFlag = index => {
    while (Atomics.load(flags, index) !== 1) {
      if (Atomics.wait(flags, index, 0, 5000) === 'timed-out') throw Error('isolated barrier timed out: ' + index);
    }
  };
  let worker;
  try {
    store.appendEvent(root, 'diagnostic', {source:'isolated-existing-record'}, {requestId:'original_existing_record'});
    const originalFile = path.join(root, '000001.json');
    const originalBytes = fs.readFileSync(originalFile);
    const target = path.join(root, '000002.json');
    const workerCode = `
      const fs=require('node:fs'),path=require('node:path');
      const {workerData,parentPort}=require('node:worker_threads');
      const flags=new Int32Array(workerData.shared),originalUnlink=fs.unlinkSync;
      fs.unlinkSync=function(file,...args){
        if(path.dirname(String(file))===workerData.root&&path.basename(String(file)).startsWith('.stage-')){
          Atomics.store(flags,0,1);Atomics.notify(flags,0);
          if(Atomics.load(flags,1)!==1&&Atomics.wait(flags,1,0,5000)==='timed-out')throw Error('isolated writer release timeout');
          const result=originalUnlink.call(this,file,...args);
          Atomics.store(flags,2,1);Atomics.notify(flags,2);return result;
        }
        return originalUnlink.call(this,file,...args);
      };
      try{
        const event=require(workerData.storePath).appendEvent(workerData.root,'diagnostic',
          {source:'isolated-next-record'},{requestId:'original_next_record'});
        parentPort.postMessage({ok:true,sequence:event.sequence,hash:event.hash});
      }catch(error){parentPort.postMessage({ok:false,error:error.message});}
    `;
    worker = new Worker(workerCode, {eval:true, workerData:{root, storePath, shared:flags.buffer}});
    const completion = new Promise((resolve, reject) => {
      worker.once('message', resolve);
      worker.once('error', reject);
    });
    waitFlag(0);
    const initial = fs.lstatSync(target, {bigint:true});
    const originalLstat = fs.lstatSync;
    let calls = 0, readError;
    // Return the original stat for expected identity and descriptor fstat;
    // let the real worker unlink its stage immediately before checkPath.
    fs.lstatSync = function(file, ...args) {
      if (String(file) === target && ++calls === 2) {
        Atomics.store(flags, 1, 1); Atomics.notify(flags, 1); waitFlag(2);
      }
      return originalLstat.call(this, file, ...args);
    };
    try { store.readEvents(root); }
    catch (error) { readError = error; }
    finally { fs.lstatSync = originalLstat; }
    const workerResult = await completion;
    assert.equal(workerResult.ok, true, JSON.stringify(workerResult));
    assert.ok(readError);
    assert.equal(readError.message, '证据文件身份在读取期间变化');
    assert.match(readError.stack, /bounded-evidence-json\.js:26:/);
    const final = fs.lstatSync(target, {bigint:true});
    const events = store.readEvents(root);
    assert.equal(initial.nlink, 2n); assert.equal(final.nlink, 1n);
    assert.equal(initial.ino, final.ino); assert.equal(initial.size, final.size);
    assert.equal(initial.mtimeNs, final.mtimeNs); assert.notEqual(initial.ctimeNs, final.ctimeNs);
    assert.equal(events.length, 2);
    assert.equal(events.at(-1).hash, workerResult.hash);
    assert.deepEqual(fs.readFileSync(originalFile), originalBytes);
    const sourceAfter = sourceFiles.map(pin);
    assert.deepEqual(sourceAfter, sourceBefore, 'Reviewed source bytes must not change during the reproduction');
    const before = save('independent-before.json', {
      phase:'strict read overlaps the original writer stage cleanup',
      expectedReproduction:'failure', observedFailure:true,
      initialTargetIdentity:identity(initial), error:readError.message,
      stack:readError.stack.split('\n'),
      schedulingOnly:true, sourceReaderModified:false,
      meaning:'Actual original appendEvent and readEvents in an isolated temporary journal, with a deterministic scheduling barrier. This is not an observed inode trace from remote CI.'
    });
    const after = save('independent-after.json', {
      phase:'strict read occurs only after original appendEvent has returned and its writer guard has closed',
      workerResult, finalTargetIdentity:identity(final),
      strictReadEventCount:events.length, strictLastHash:events.at(-1).hash,
      originalPrefixSha256:hash(originalBytes), originalPrefixBytesUnchanged:true,
      sameInode:true, sameSize:true, sameMtime:true, nlinkChanged:'2 -> 1', ctimeChanged:true,
      readerValidationUnchanged:true, journalFixtureOnly:true, productionMutation:false,
      browserExecution:false,
      meaning:'Awaiting completion removes this publication-cleanup overlap without catching identity errors or changing any production guard. Actual repaired browser execution is a separate root-owned check.'
    });
    const catalog = JSON.parse(fs.readFileSync(path.join(repository, 'scripts/ci/browser-suites.json')));
    const diff = git('diff', baseline, '--', 'V6_BO/scripts/fayo-deep-research-browser-check.js');
    fs.writeFileSync(path.join(output, 'independent-browser-repair.diff'), diff, {flag:'wx'});
    const sourceReceipt = save('independent-source-identities.json', {
      startedAtUTC, completedAtUTC:new Date().toISOString(), repository, baseline,
      repositoryHeadAtExecution:git('rev-parse', 'HEAD').toString().trim(),
      node:process.version, sourceBefore, sourceAfter, sourceStableDuringReproduction:true,
      productionSourceAndCatalogUnchanged:sourceBefore.slice(1).every(item => item.sameAsBaseline),
      browserCatalogEntries:catalog.length,
      browserCatalogUniqueCommands:new Set(catalog.map(row => JSON.stringify(row))).size,
      diff:{file:'independent-browser-repair.diff', bytes:diff.length, sha256:hash(diff)},
      reproducer:{file:path.basename(__filename), sha256:hash(fs.readFileSync(__filename))},
      receipts:[before, after]
    });
    console.log(JSON.stringify({passed:true, before, after, sourceReceipt,
      sourceUnchanged:true, originalWriterReadRaceReproduced:true,
      strictReadAfterWriterCompletionSucceeded:true, browserExecution:false}, null, 2));
  } finally {
    Atomics.store(flags, 1, 1); Atomics.notify(flags, 1);
    if (worker) await worker.terminate();
    fs.rmSync(fixture, {recursive:true, force:true});
  }
}
run().catch(error => { console.error(error.stack); process.exitCode = 1; });
