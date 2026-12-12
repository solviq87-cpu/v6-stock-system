'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'dat-restart-'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const receipt=fs.readFileSync(path.join(__dirname,'../../../..','docs/validation/fayo-strategy-comparison-20261128/source-receipt.json'));
const receiptHash=sha(receipt),input=path.join(root,receiptHash+'.json');
const file=(...args)=>path.join(root,...args);
const plan={schemaVersion:1,from:'2026-06-04',to:'2026-11-27',provider:'sina',paused:false,dailyLimit:4,tasks:[{symbol:'600000',receiptHash}]};
fs.writeFileSync(file('plan.json'),JSON.stringify(plan),{mode:0o600});fs.writeFileSync(input,receipt,{mode:0o600});
const at=Date.parse('2026-12-11T18:05:00+08:00');
const src=path.join(__dirname,'../../../..','V6_BO/scripts/history-receipt-backfill.js');
const prelude=`
Date.now=()=>Number(process.env.DAT_AT);
if(process.env.DAT_CRASH==='yes'){
 const fs=require('node:fs'),path=require('node:path');
 const original=fs.fsyncSync;
 fs.fsyncSync=function (fd){
  const value=original.call(fs,fd);
  const target=fs.readlinkSync('/proc/self/fd/'+fd);
  if(target===path.join(process.argv[2],'receipts')&&fs.existsSync(path.join(target,'000001.json'))){
   process.kill(process.pid,'SIGKILL');
  }
  return value;
 };
}`;
fs.writeFileSync(file('preload.cjs'),prelude,{mode:0o600});
const runs=[];
function step(offset,mode='run'){
 const r=spawnSync(process.execPath,['--require',file('preload.cjs'),src,root,...(mode==='check'?['--status']:[])],
 {encoding:'utf8',env:{PATH:process.env.PATH,DAT_AT:String(at+offset),DAT_CRASH:mode==='crash'?'yes':'no'},timeout:15000});
 const state=JSON.parse(fs.readFileSync(file('offline-budget.json')));
 const x={offset,mode,exit:r.status,signal:r.signal,attempted:state.attempted,failures:state.items['600000']?.failures??null,
  reservations:state.items['600000']?.reservations??null};
 if(mode==='crash'){assert.equal(r.signal,'SIGKILL');runs.push(x);return x;}
 assert.equal(r.status,0,r.stderr);
 const out=JSON.parse(r.stdout);
 Object.assign(x,{status:mode==='check'?out.rows[0].status:out.status,canTrade:out.canTrade,canNotify:out.canNotify});
 runs.push(x);return x;
}
try{
 assert.equal(step(0).status,'cold-start-or-batch-cooldown');
 assert.equal(step(900000,'crash').reservations,1);
 const evidence=file('receipts','000001.json');
 const archive=sha(fs.readFileSync(evidence));
 assert.equal(JSON.parse(fs.readFileSync(evidence)).data.receiptHash,receiptHash);
 assert.equal(fs.existsSync(file('projections','000001.json')),false);
 fs.unlinkSync(input);
 assert.equal(step(901000,'check').status,'pending');
 assert.equal(step(961000).status,'code-cooldown-or-empty');
 const recovered=step(1800000);assert.equal(recovered.status,'archived');assert.equal(recovered.attempted,2);
 assert.equal(step(1860000).status,'idle');
 assert.equal(step(1861000,'check').status,'projected');
 assert.equal(sha(fs.readFileSync(evidence)),archive);
 const projected=JSON.parse(fs.readFileSync(file('projections','000001.json')));
 assert.equal(projected.data.seriesHead,JSON.parse(fs.readFileSync(evidence)).hash);
 assert.equal(projected.data.continuousThrough,'2026-11-27');
 const count=dir=>fs.readdirSync(file(dir)).filter(n=>/^\d{6}\.json$/.test(n)).length;
 assert.equal(fs.statSync(evidence).nlink,2);assert.equal(count('receipts'),1);assert.equal(count('projections'),1);
 const programs=Object.fromEntries(['scripts/history-receipt-backfill.js','src/strategy/history-receipt-backfill.js',
  'src/core/history-receipt-projection.js','src/core/data-archive-append.js','src/core/research-workspace-store.js']
  .map(file=>[file,sha(fs.readFileSync(path.join(path.dirname(src),'..',file)))]));
 console.log(JSON.stringify({programs,leftoverStaging:fs.readdirSync(file('receipts')).filter(n=>n.startsWith('.stage-')).length,nlink:fs.statSync(evidence).nlink,scope:'isolated-process-clock-and-post-fsync-crash-injection',
  receiptHash,archive,at,runs,counts:{originals:count('receipts'),projections:count('projections')},continuousThrough:projected.data.continuousThrough},null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}
