'use strict';
// Startup metadata is only an optional hint. These controls use tiny synthetic
// files and an oversized stat, never a large allocation or a market replay.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const modulePath=require.resolve('../src/core/continuous-research-ops');
function setup(t,raw){
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-status-input-'));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const outputRoot=path.join(folder,'runs');fs.mkdirSync(outputRoot);
 const statusFile=path.join(outputRoot,'operations-status.json');
 fs.writeFileSync(statusFile,raw,{mode:0o600});
 return {statusFile,options:{historyPath:path.join(folder,'not-yet-imported.json'),outputRoot}};
}
test('oversized startup hint is rejected before an unbounded read or allocation',t=>{
 const f=setup(t,'{}'),lstat=fs.lstatSync,readFile=fs.readFileSync;
 let unboundedReads=0;
 fs.lstatSync=function(filename,options){
  const value=lstat.apply(this,arguments);
  if(path.resolve(String(filename))!==f.statusFile)return value;
  return Object.assign(Object.create(Object.getPrototypeOf(value)),value,
   {size:options?.bigint?64n*1024n*1024n+1n:64*1024*1024+1});
 };
 fs.readFileSync=function(filename){
  if(typeof filename==='string'&&path.resolve(filename)===f.statusFile)unboundedReads++;
  return readFile.apply(this,arguments);
 };
 try{
  delete require.cache[modulePath];
  const ops=require(modulePath).makeOperations(f.options);
  assert.equal(unboundedReads,0,'oversized hint must be discarded without readFileSync');
  assert.equal(ops.status().state,'not-run');assert.equal(ops.status().lastSummary,null);
  assert.equal(ops.status().successfulRuns,0);
 }finally{fs.lstatSync=lstat;fs.readFileSync=readFile;delete require.cache[modulePath];}
});
test('invalid UTF-8 startup metadata cannot trigger archive replay through replacement decoding',t=>{
 const raw=Buffer.concat([Buffer.from('{"schemaVersion":1,"mode":"offline-continuous-research","canTrade":false,"lastSummary":{"runId":"'+'1'.repeat(24)+'"},"lastSuccess":"'),Buffer.from([0x80]),Buffer.from('"}')]);
 const f=setup(t,raw),bundle=require('../src/core/integrated-run-bundle'),verify=bundle.verifyBundle;
 let replays=0;bundle.verifyBundle=()=>{replays++;throw Error('untrusted hint reached archive replay');};
 try{
  delete require.cache[modulePath];const ops=require(modulePath).makeOperations(f.options);
  assert.equal(replays,0,'invalid byte encoding must be rejected before interpreting the hint');
  assert.equal(ops.status().lastSummary,null);assert.equal(ops.status().successfulRuns,0);
  assert.deepEqual(fs.readFileSync(f.statusFile),raw,'discarding a hint preserves its original evidence');
 }finally{bundle.verifyBundle=verify;delete require.cache[modulePath];}
});
