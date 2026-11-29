'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createMarketRecovery}=require('../src/research/market-recovery');
const day='2026-11-20',at=Date.parse(day+'T16:00:00+08:00');
const deferred=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
const data=()=>({rows:[{date:day,knownAt:at,upLimit:1,source:'isolated-test',structurePools:[{
 date:day,knownAt:at,source:'isolated-test',scope:'isolated-test',complete:true,totalCount:1,sealed:[{code:'600001',level:1}]
}]}]});
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};

test('R authority revoked and restored during collection never revives the original job',async()=>{
 let generation=0,saves=0;const d=deferred();
 const r=createMarketRecovery({getDay:()=>day,clock:()=>at,getAuthorityVersion:()=>generation,
  collect:()=>d.promise,save:async()=>{saves++;return true;}});
 const p=r.tick();generation++;d.resolve(data());
 assert.deepEqual(await p,[]);assert.equal(saves,0);assert.equal(r.display().lastSuccessAt,null);
});
test('R revoked archive acknowledgement cannot publish after authority is restored',async()=>{
 let generation=0;const started=deferred(),done=deferred();
 const r=createMarketRecovery({getDay:()=>day,clock:()=>at,getAuthorityVersion:()=>generation,
  collect:async()=>data(),save:()=>{started.resolve();return done.promise;}});
 const p=r.tick();await started.promise;generation++;done.resolve(true);
 assert.deepEqual(await p,[]);assert.equal(r.display().lastSuccessAt,null);assert.deepEqual(r.rows(day),[]);
});
test('R revoked detail work cannot publish after authority is restored',async()=>{
 let generation=0,received=0;const detail=deferred(),started=deferred();
 const r=createMarketRecovery({getDay:()=>day,clock:()=>at,getAuthorityVersion:()=>generation,
  collect:async()=>data(),save:async()=>true,onCollected:()=>received++,
  readFlags:()=>{started.resolve();return detail.promise;}});
 await r.tick();await started.promise;const before=received;generation++;
 detail.resolve({day,code:'600001',aboveMa5:true,breakHigh:false,barSource:'isolated-test',barKnownAt:at});await flush();
 assert.equal(r.display().closeWatch.items[0].aboveMa5,undefined);assert.equal(received,before);
});

async function replicaRace(t,{flowAt=at+1000,barAt=at+1000}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-r-recovery-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'public.json');let clock=at;const flow=deferred(),flags=deferred(),started=deferred();
 const r=createMarketRecovery({getDay:()=>day,clock:()=>clock,isReplica:()=>true,replicaPublicReads:true,file,
  collect:async()=>data(),save:async()=>{throw Error('replica must remain read-only');},
  readFlow:()=>{started.resolve();return flow.promise;},readFlags:()=>flags.promise});
 await r.tick();await started.promise;const before=r.display();
 const state={...before,history:[],closeWatch:{...before.closeWatch,knownAt:at+2000,items:[{
  ...before.closeWatch.items[0],mainInflow:99,flowSource:'newer-disk',flowKnownAt:flowAt,
  aboveMa5:false,breakHigh:true,barSource:'newer-disk',barKnownAt:barAt
 }]}};
 fs.writeFileSync(file,JSON.stringify({format:1,state}));const raw=fs.readFileSync(file);
 clock=at+120000;await r.tick();
 flow.resolve({day,code:'600001',mainInflow:1,flowSource:'older-request',flowKnownAt:at});
 flags.resolve({day,code:'600001',aboveMa5:true,breakHigh:false,barSource:'older-request',barKnownAt:at});await flush();
 assert.deepEqual(fs.readFileSync(file),raw,'replica must not persist detail projections');
 return r.display().closeWatch.items[0];
}
test('R late flow cannot overwrite newer replica snapshot evidence',async t=>{
 const row=await replicaRace(t);assert.equal(row.mainInflow,99);assert.equal(row.flowSource,'newer-disk');
});
test('R late flags cannot overwrite newer replica snapshot evidence',async t=>{
 const row=await replicaRace(t);assert.equal(row.aboveMa5,false);assert.equal(row.breakHigh,true);assert.equal(row.barSource,'newer-disk');
});
test('R equal-clock conflicting detail does not replace the frozen snapshot',async t=>{
 const row=await replicaRace(t,{flowAt:at,barAt:at});assert.equal(row.mainInflow,99);assert.equal(row.aboveMa5,false);
});
test('R detail groups arbitrate independently and retain a genuinely newer flag result',async t=>{
 const row=await replicaRace(t,{flowAt:at+1000,barAt:at-1000});assert.equal(row.mainInflow,99);assert.equal(row.aboveMa5,true);
});
test('R unchanged authority still coalesces and publishes one archived collection',async()=>{
 let calls=0,saves=0;const r=createMarketRecovery({getDay:()=>day,clock:()=>at,getAuthorityVersion:()=>3,
  collect:async()=>{calls++;return data();},save:async()=>{saves++;return true;}});
 await Promise.all([r.tick(),r.tick()]);assert.equal(calls,1);assert.equal(saves,1);assert.equal(r.display().lastSuccessAt,at);
});
test('R actual configuration revocation entry also fences recovery across re-promotion',async()=>{
 const vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 const scheduler=require('../src/research/shortline-notice-scheduler');
 const cfg=source.match(/const saveCfg = \(\) => \{[\s\S]*?\n\};/)[0];
 const factory=source.match(/function marketRecovery\(\)\{[\s\S]*?\n\}/)[0];
 let rowCalls=0;const d=deferred();
 const context={S:{config:{pushRole:'primary'}},CFG_FILE:'isolated-config',atomicWrite:()=>true,userConfigStore:{persist:()=>1},
  _diskFail:()=>false,latestResearchClose:()=>day,researchPrimary:()=>context.S.config.pushRole==='primary',
  publicMarketRecovery:null,process:{env:{}},path,__dirname:os.tmpdir(),sseSend:()=>{},
  shortlineReader:()=>({readMarket:()=>{rowCalls++;return d.promise;}}),shortlineResearchDir:()=>'',
  require:name=>{
   if(name.includes('shortline-notice-scheduler'))return scheduler;
   if(name.includes('market-recovery'))return {createMarketRecovery:o=>createMarketRecovery({...o,file:undefined,clock:()=>at})};
   if(name.includes('close-stock-details'))return {};
   if(name.includes('research-workspace-job'))return {runWorkspaceJob:async()=>({ok:true})};
   throw Error('unexpected fixture dependency');
  }};
 vm.createContext(context);vm.runInContext(cfg+'\n'+factory+'\nthis.save=saveCfg;',context);
 const r=context.marketRecovery(),p=r.tick();context.S.config.pushRole='replica';context.save();
 context.S.config.pushRole='primary';context.save();d.resolve(data());
 assert.deepEqual(await p,[]);assert.equal(rowCalls,1);assert.equal(r.display().lastSuccessAt,null);
});
for(const state of [
 {history:[null],sources:[]},
 {history:[{date:day,metrics:null}],sources:[]},
 {history:[],sources:[],closeWatch:{day,items:[null]}}
])test('R damaged public projection is ignored without breaking the shared display',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-r-corrupt-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'public.json');fs.writeFileSync(file,JSON.stringify({format:1,state}));const original=fs.readFileSync(file);
 const r=createMarketRecovery({file,getDay:()=>day,clock:()=>at,isReplica:()=>true,collect:async()=>data(),save:async()=>true});
 assert.deepEqual(r.display().metrics,{});assert.equal(r.display().closeWatch,null);assert.deepEqual(fs.readFileSync(file),original);
});
