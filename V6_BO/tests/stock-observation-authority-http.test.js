'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {setTimeout:pause}=require('node:timers/promises');
const {createFixture}=require('./helpers/v6-studio-fixture');

function archivedFiles(root){
 const hashes={};
 function walk(folder){
  for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
   const file=path.join(folder,entry.name);
   if(entry.isDirectory())walk(file);
   else if(entry.isFile())hashes[path.relative(root,file)]=createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  }
 }
 walk(root);
 return hashes;
}

test('an editor revoked through HTTP while the real observation worker awaits its supplier cannot commit',{timeout:45000},async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-stock-authority-http-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const archive=path.join(root,'private');fs.mkdirSync(archive,{mode:0o700});
 const roots={
  V6_STOCK_OBSERVATIONS_DIR:'observations',V6_STOCK_INTELLIGENCE_DIR:'memory',V6_RESEARCH_WORKSPACE_DIR:'workspace',
  V6_STOCK_RESEARCH_EVIDENCE_DIR:'evidence',V6_PRICE_EVENT_RESEARCH_DIR:'price-events',V6_STOCK_RESEARCH_FOLLOWUPS_DIR:'followups',
  V6_STOCK_RESEARCH_WATCH_DIR:'watchlist',V6_PUBLIC_SECTOR_RESEARCH_DIR:'sectors',V6_RESEARCH_SECTOR_CAPTURE_DIR:'sector-captures'
 };
 const previous=new Map();
 let f;
 try{
  for(const [key,folder] of Object.entries(roots)){previous.set(key,process.env[key]);process.env[key]=path.join(archive,folder);}
  f=await createFixture({count:1});
 }finally{
  for(const [key,old] of previous){if(old===undefined)delete process.env[key];else process.env[key]=old;}
 }
 t.after(()=>f.close());
 const origin='http://127.0.0.1:'+f.port,wire=path.join(root,'transport');
 // The isolated server's existing --require network guard also runs in its
 // worker threads. Load the fixture supplier bytes against that server's own
 // module cache. The route, authorization, worker and every writer stay real.
 const helperDir=path.join(f.tmp,'tests','helpers');fs.mkdirSync(helperDir,{recursive:true});
 const helper=path.join(helperDir,'stock-observation-authority-wire.cjs');
 fs.copyFileSync(require.resolve('./helpers/stock-observation-authority-wire.cjs'),helper);
 fs.appendFileSync(path.join(f.tmp,'deny-external.cjs'),
  '\nif(!require("node:worker_threads").isMainThread){process.env.FAYO_TEST_STOCK_WIRE='+JSON.stringify(wire)+';require('+JSON.stringify(helper)+');}\n');
 const endpoint=origin+'/api/research/observe-stock',payload={symbol:'600000',provider:'tencent',historyDays:120,includeContext:false};
 const observe=token=>fetch(endpoint,{method:'POST',headers:{authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
 const devices=await f.request('/api/lock/devices');
 const owner=devices.body.items.find(row=>row.role==='edit');assert.ok(owner);
 const second=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'observation-authority-control',name:'观察测试控制器'},'');
 assert.equal(second.body.ok,true);const secondToken=second.body.token;

 // First create a genuine earlier observation. A later rejection must preserve
 // its files and their bytes, including the original diagnostic and journal.
 fs.writeFileSync(wire+'.reply','1');
 const priorResponse=await observe(f.token);
 assert.equal(priorResponse.status,200);const prior=await priorResponse.json();
 assert.equal(prior.result.workspace.status,'saved');
 const before=archivedFiles(archive);
 assert.ok(Object.keys(before).some(file=>file.startsWith('workspace/')));
 assert.ok(Object.keys(before).some(file=>file.startsWith('observations/')));
 fs.unlinkSync(wire+'.reply');fs.unlinkSync(wire+'.started');

 // Close the real HTTP connection while the supplier has yet to reply.
 // No diagnostic or partial observation should be created after disconnect.
 const controller=new AbortController();
 const detached=fetch(endpoint,{method:'POST',headers:{authorization:'Bearer '+f.token,'Content-Type':'application/json'},
  body:JSON.stringify(payload),signal:controller.signal});
 try{
  const deadline=Date.now()+8000;
  while(!fs.existsSync(wire+'.started')&&Date.now()<deadline)await pause(10);
  assert.ok(fs.existsSync(wire+'.started'));
  controller.abort();
  await assert.rejects(detached,{name:'AbortError'});
  await pause(100);
 }finally{fs.writeFileSync(wire+'.reply','1');}
 await pause(500);
 assert.deepEqual(archivedFiles(archive),before,'disconnected capture published after the response closed');
 fs.unlinkSync(wire+'.reply');fs.unlinkSync(wire+'.started');

 const pending=observe(f.token);
 let denied;
 try{
  const deadline=Date.now()+8000;
  while(!fs.existsSync(wire+'.started')&&Date.now()<deadline)await pause(10);
  assert.ok(fs.existsSync(wire+'.started'),'worker reached the suspended isolated Tencent reply');
  const revoke=await f.request('/api/lock/revoke','POST',{id:owner.id},secondToken);
  assert.equal(revoke.body.ok,true);assert.equal(revoke.body.revoked,1);
 }finally{fs.writeFileSync(wire+'.reply','1');denied=await pending;}
 const refusal=await denied.json();
 assert.equal(denied.status,403);assert.equal(refusal.ok,false);assert.equal(refusal.result,undefined);
 assert.deepEqual(archivedFiles(archive),before,'revoked request must not append evidence, diagnostics, observations or memory');

 const another=await observe(secondToken),accepted=await another.json();
 assert.equal(another.status,200);assert.equal(accepted.result.workspace.status,'saved');
 assert.notEqual(accepted.result.workspace.runId,prior.result.workspace.runId);
 const restored=await f.request('/api/research/stock-observations?symbol=600000&provider=tencent','GET',null,secondToken);
 assert.equal(restored.status,200);
 assert.equal(restored.body.result.stock.symbol,'600000');assert.equal(restored.body.result.stock.provider,'tencent');
 t.diagnostic(JSON.stringify({initialHttp:priorResponse.status,revokedHttp:denied.status,immutableExistingFiles:Object.keys(before).length,
  subsequentHttp:another.status,readbackHttp:restored.status,transport:'isolated-supplier-bytes'}));
});
