'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createMarketRecovery}=require('../src/research/market-recovery');
const day='2026-12-04',start=Date.parse(day+'T16:00:00+08:00');
function fixture(t,{replica=false}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-market-detail-commit-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'market-recovery-public.json'),seed=JSON.stringify({format:1,state:{
  history:[],sources:[],referenceDay:day,phase:'partial',lastAttemptIssue:'no-current-measurements',
  lastAttemptAt:start-1000,nextRetryAt:start+600000,
  closeWatch:{day,knownAt:start-1000,complete:true,items:[{code:'600000'}]}}});
 fs.writeFileSync(file,seed,{mode:0o600});
 let now=start,calls=0,flagCalls=0,notices=0;
 const forbid=()=>{throw Error('unexpected full collection or archive');};
 const service=createMarketRecovery({file,clock:()=>now,getDay:()=>day,isReplica:()=>replica,
  replicaPublicReads:true,collect:forbid,save:forbid,
  readFlow:async(code,day)=>{calls++;return {code,day,mainInflow:0,flowSource:'declared-flow',flowKnownAt:now};},
  readFlags:async(code,day)=>{flagCalls++;return {code,day,aboveMa5:false,breakHigh:false,barSource:'declared-bars',barKnownAt:now};},
  onCollected:()=>notices++});
 return {root,file,seed,service,advance:ms=>now+=ms,counts:()=>({calls,flagCalls,notices}),
  row:()=>service.display().closeWatch.items[0],
  tick:async()=>{await service.tick();await new Promise(resolve=>setImmediate(resolve));}};
}
test('failed detail publication preserves prior in-memory evidence and retries after writer recovery',async t=>{
 const f=fixture(t),backup=f.file+'.fixture-original';
 fs.renameSync(f.file,backup);fs.mkdirSync(f.file);
 await f.tick();
 assert.deepEqual(f.row(),{code:'600000'});
 assert.equal(f.service.display().closeWatch.knownAt,start-1000);
 assert.deepEqual(f.counts(),{calls:1,flagCalls:1,notices:0});
 assert.equal(fs.readFileSync(backup,'utf8'),f.seed);
 fs.rmdirSync(f.file);fs.renameSync(backup,f.file);
 f.advance(29000);await f.tick();assert.deepEqual(f.counts(),{calls:1,flagCalls:1,notices:0});
 f.advance(2000);await f.tick();
 const row=f.row(),persisted=JSON.parse(fs.readFileSync(f.file,'utf8')).state.closeWatch;
 assert.equal(row.mainInflow,0);assert.equal(row.aboveMa5,false);assert.equal(row.breakHigh,false);
 assert.equal(row.flowKnownAt,start+31000);assert.equal(row.barKnownAt,start+31000);
 assert.equal(persisted.knownAt,start+31000);assert.deepEqual(persisted.items[0],row);
 assert.deepEqual(f.counts(),{calls:2,flagCalls:2,notices:1});
 f.advance(120000);await f.tick();assert.deepEqual(f.counts(),{calls:2,flagCalls:2,notices:1});
});
test('successful primary detail capture publishes only the persisted zero and false values',async t=>{
 const f=fixture(t);await f.tick();const r=f.row();
 assert.equal(r.mainInflow,0);assert.equal(r.aboveMa5,false);assert.equal(r.breakHigh,false);
 assert.deepEqual(JSON.parse(fs.readFileSync(f.file,'utf8')).state.closeWatch.items[0],r);
 assert.deepEqual(f.counts(),{calls:1,flagCalls:1,notices:1});
});
test('authorized replica detail capture keeps original non-writing display behavior',async t=>{
 const f=fixture(t,{replica:true});await f.tick();
 assert.equal(f.row().mainInflow,0);assert.equal(f.row().aboveMa5,false);
 assert.equal(fs.readFileSync(f.file,'utf8'),f.seed);
 assert.deepEqual(f.counts(),{calls:1,flagCalls:1,notices:1});
});

test('restored closing-price conflict removes flow only and a later matching read can repair it',async t=>{
 const f=fixture(t);
 const disk=JSON.parse(f.seed);
 Object.assign(disk.state.closeWatch.items[0],{price:9.84,flowClose:9.85,mainInflow:100,flowSource:'sina',
  flowKnownAt:start-1000,aboveMa5:false,breakHigh:true,barSource:'prior',barKnownAt:start-1000});
 fs.writeFileSync(f.file,JSON.stringify(disk));
 let expected;
 const service=createMarketRecovery({file:f.file,clock:()=>start,getDay:()=>day,
  readFlow:async(code,day,options)=>{
   expected=options.expectedClose;
   return {code,day,mainInflow:0,flowClose:9.84,flowSource:'matched',flowKnownAt:start};
  }});
 const row=()=>service.display().closeWatch.items[0];
 assert.equal(row().mainInflow,undefined);
 assert.equal(row().flowSource,undefined);
 assert.equal(row().breakHigh,true);
 await service.tick();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(expected,9.84);
 assert.equal(row().mainInflow,0);
 assert.equal(row().flowClose,9.84);
 assert.equal(row().breakHigh,true);
 assert.equal(JSON.parse(fs.readFileSync(f.file)).state.closeWatch.items[0].flowClose,9.84);
});
