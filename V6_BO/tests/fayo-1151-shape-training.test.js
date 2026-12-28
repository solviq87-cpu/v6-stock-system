'use strict';
// #168 STR08. Drive the production cooperative learner, its real writer and
// restart path against a private store. Mutate only during the actual yield.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createRequire}=require('node:module');
const fixtureFile=require.resolve('./scanner-pool-receipts.test.js'),src=fs.readFileSync(fixtureFile,'utf8');
const end=src.indexOf("\ntest('");assert.ok(end>0);
const {fixture,snapshot,body}=Function('require',src.slice(0,end)+'\nreturn {fixture,snapshot,body}')(createRequire(fixtureFile));
const file=require.resolve('../ztpre.js'),source=fs.readFileSync(file,'utf8');
const code=snapshot.code,at=Date.parse('2026-03-11T17:35:00+08:00');
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shape-receipt-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const data=path.join(dir,'ztpre.json'),{ctx}=fixture();
 let clock=at,onPause=null,onCommit=null,pauses=0;
 const series={...structuredClone(snapshot),name:'样本',src:'tx',receivedAt:at-500};
 ctx.S.klines.set(code,series);ctx.S.stocks=[{code,price:10}];
 const env={series,ctx,expire(){clock=at+60000;}};
 const invoke=id=>{
  if(id==='node:timers/promises')return {setImmediate:async()=>{++pauses;onPause?.(env);}};
  const api=createRequire(file)(id);
  if(!id.endsWith('/market-data-center'))return api;
  return {...api,atomicWrite(target,text,{beforeRename}){
    return api.atomicWrite(target,text,{beforeRename(){onCommit?.(env);beforeRename();}});
  }};
 };
 // Date.now advances 21ms at a time, forcing the original 20ms time slice
 // to yield between ingesting the source and publishing its model.
 class Clock extends Date{static now(){return clock+=21;}}
 const load=()=>vm.runInNewContext('(function(module,require,__dirname){'+source+';return module.exports})',
   {console,Buffer,Date:Clock})({},invoke,dir);
 const model=load();ctx.Date=Clock;ctx.ZTPRE=model;ctx._zpProg={};
 ctx.zpRefresh=()=>model.load({persisted:true});
 const train=vm.runInContext('(async '+body('ingestSettledShapes')+')',ctx);
 const read=()=>load().load({persisted:true});
 return {series,ctx,model,read,train,data,get pauses(){return pauses;},setPause(fn){onPause=fn;},setCommit(fn){onCommit=fn;}};
}
test('a change in the unrelated current stock list cannot change a settled training result',async t=>{
 const h=setup(t);h.setPause(({ctx})=>{ctx.S.stocks=[];ctx.S.stocksAt=at;});
 const r=await h.train();assert.ok(h.pauses);assert.equal(r.ok,true);assert.equal(r.added,9);
 assert.equal(h.read().throughDay[code],'2026-03-11');
 assert.equal((await h.train()).added,0);assert.equal(h.read().n,9);
});
for(const [name,modify] of Object.entries({
 revoked:({series})=>{series.sourceReceipt={quality:{revoked:true}};},
 priorBar:({series})=>{series.rows[4].feed={quality:{withdrawn:true}};},
 price:({series})=>{series.rows.at(-1).close=10.1;},
 replacement:({series,ctx})=>{ctx.S.klines.set(code,{...series,withdrawn:true});},
 expiry:({expire})=>expire(),
 atCommit:({series})=>{series.sourceReceipt.quality.revoked=true;}
}))test('source '+name+' during shape training keeps both the previous model and the cursor',async t=>{
 const h=setup(t);
 const original=structuredClone(h.series);
 // A separate symbol already has valid progress. Never replace it with a
 // partly advanced writer, even if the failed attempt consumed valid samples.
 const old=h.model.ingestAll({'600001':h.series.rows});
 assert.equal(old.added,9);const bytes=fs.readFileSync(h.data);
 h.series.sourceReceipt={quality:{validUntil:at+30000}};
 if(name==='atCommit')h.setCommit(modify);else h.setPause(modify);
 await assert.rejects(h.train());
 assert.ok(h.pauses);assert.equal(h.ctx._zpProg.ingest.status,'unavailable');
 assert.deepEqual(fs.readFileSync(h.data),bytes);
 assert.deepEqual(fs.readdirSync(path.dirname(h.data)),[path.basename(h.data)]);
 for(const current of [h.model.db(),h.read()]){
  assert.equal(current.n,9);assert.equal(current.throughDay[code],undefined);
  assert.equal(current.throughDay['600001'],'2026-03-11');
 }
 h.setCommit(null);h.setPause(null);h.ctx.S.klines.set(code,original);
 assert.equal((await h.train()).added,9);assert.equal(h.read().n,18);
 assert.equal((await h.train()).added,0);assert.equal(h.read().n,18);
});
