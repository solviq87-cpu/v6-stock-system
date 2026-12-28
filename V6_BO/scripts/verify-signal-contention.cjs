'use strict';
// Replay the same immutable public originals through two independent writers.
// The only destination is an empty, private directory owned by the parent.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const {execFile}=require('node:child_process');
const journal=require('../src/core/production-signal-journal');
const day='2026-12-22';
function read(root){
  const codes=fs.readdirSync(path.join(root,day)).sort();
  return codes.flatMap(code=>journal.readEvidence(root,{date:day,code,limit:200}).records);
}
function write(source,root){
  assert.equal(path.dirname(root),os.tmpdir());
  assert.match(path.basename(root),/^fayo-signals-[A-Za-z0-9]{6}$/);
  assert.ok(!fs.lstatSync(root).isSymbolicLink()&&fs.realpathSync(source)!==root);
  let reused=0,added=0;
  for(const r of read(source)){
    const item=journal.appendEvidence(root,r.evidence,{clock:()=>r.recordedAt});
    assert.equal(item.signalId,r.evidence.signalId);
    if(item.reused)reused++;else added++;
  }
  return {reused,added};
}
async function replay(source){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-signals-'));
  try {
    const rows=read(source);
    assert.equal(rows.length,694);
    const jobs=[0,1].map(()=>new Promise((resolve,reject)=>{
      execFile(process.execPath,[__filename,source,root],{timeout:90000},(e,o)=>e?reject(e):resolve(o));
    }));
    const totals=(await Promise.allSettled(jobs)).map(x=>{
      if(x.status==='rejected')throw x.reason;
      return JSON.parse(x.value);
    });
    assert.deepEqual(read(root),rows);
    assert.ok(totals.every(r=>r.added+r.reused===rows.length));
    assert.equal(totals[0].reused+totals[1].reused,rows.length);
    assert.equal(totals[0].added+totals[1].added,rows.length);
    console.log(JSON.stringify({day,live:false,total:rows.length,totals,originalsEqual:true},null,2));
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
const source=path.resolve(process.argv[2]);
if(process.argv[3])console.log(JSON.stringify(write(source,process.argv[3])));
else replay(source).catch(e=>{console.error(e);process.exitCode=1;});
