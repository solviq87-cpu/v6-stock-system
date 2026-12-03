'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
test('original full backend vetoes four/five completed boards before formal queue, archive and learning, preserving three-board and both read-only views',{timeout:25000},t=>{
 const root=path.resolve(__dirname,'../..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-board-http-'));t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
 const driver=path.join(root,'docs/validation/fayo-deep-audit-20261203/board-risk-replay.cjs');
 const run=execFileSync(process.execPath,[driver,root,out,'--assert-veto'],{timeout:23000,encoding:'utf8',maxBuffer:1024*1024});
 const r=JSON.parse(run);assert.equal(r.synthetic,true);assert.deepEqual(r.records.map(x=>x.observedStreak),[3,4,5]);
});
