'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
test('original full backend vetoes four/five completed boards before formal queue, archive and learning, preserving three-board across owner sessions and denying retired access',{timeout:25000},t=>{
 const root=path.resolve(__dirname,'../..'),out=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-board-http-'));t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
 const driver=path.join(root,'docs/validation/fayo-deep-audit-20261203/board-risk-replay.cjs');
 // The archived oracle predates withdrawal of the viewer grant. Keep its
 // market assertions intact, including comparison against a second session.
 const original=fs.readFileSync(driver,'utf8');
 const anchor="const viewer=(await f.request('/api/state','GET',null,f.viewerToken)).body;";
 assert.equal(original.split(anchor).length,2);
 const adapted=path.join(out,'owner-replay.cjs');
 fs.writeFileSync(adapted,original.replace(anchor,`
   const retired=(await f.request('/api/state','GET',null,f.viewerToken)).body;
   assert.equal(retired.locked,true);
   assert.equal(retired.opportunityRadar,undefined);
   const second=await f.relogin();
   assert.ok(second.body.ok && second.body.token && second.body.token!==f.token);
   const secondState=await f.request('/api/state','GET',null,second.body.token);
   assert.equal(secondState.status,200);
 `).replaceAll('viewerRadar','secondOwnerRadar').replaceAll('viewer.opportunityRadar','secondState.body.opportunityRadar'));
 const run=execFileSync(process.execPath,[adapted,root,out,'--assert-veto'],{timeout:23000,encoding:'utf8',maxBuffer:1024*1024});
 const r=JSON.parse(run);assert.equal(r.synthetic,true);assert.deepEqual(r.records.map(x=>x.observedStreak),[3,4,5]);
});
