'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {publishObservation}=require('../src/core/observation-publication');
const queue=require('../src/core/stock-observation-queue');
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'private-publication-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 return {root,file:path.join(root,'000001.json'),input:{symbol:'600001',trigger:'push-attempt',decisionAt:Date.now()-1000}};
}
test('a stage name collision cannot remove a concurrent writer or become a successful replay',t=>{
 const {file}=setup(t),other=file+'.0000000000000000.tmp';
 fs.writeFileSync(other,'pending',{mode:0o600});
 t.mock.method(crypto,'randomBytes',n=>Buffer.alloc(n));
 assert.throws(()=>publishObservation(file,'{}'),{code:'EEXIST'});
 assert.equal(fs.readFileSync(other,'utf8'),'pending');
 assert.equal(fs.existsSync(file),false);
});
test('short write is rejected before publication',t=>{
 const {file,root}=setup(t),write=fs.writeFileSync;
 t.mock.method(fs,'writeFileSync',(fd,data)=>write(fd,data.subarray(0,1)));
 assert.throws(()=>publishObservation(file,'{}'),/回读/);
 assert.deepEqual(fs.readdirSync(root),[]);
});
test('queue retry must confirm the directory after an ambiguous commit',t=>{
 const {root,input}=setup(t),sync=fs.fsyncSync;
 const fault=t.mock.method(fs,'fsyncSync',fd=>{
  if(fs.fstatSync(fd).isDirectory())throw Error('flush failed');
  sync(fd);
 });
 for(let i=0;i<2;i++)assert.throws(()=>queue.enqueueStockObservation(root,input),/采集队列/);
 fault.mock.restore();
 assert.equal(queue.enqueueStockObservation(root,input).reused,true);
 assert.equal(queue.readStockObservationQueue(root).counts.total,1);
});
test('revocation while flushing an attempt prevents publication and leaves it pending',async t=>{
 const {root,input}=setup(t),sync=fs.fsyncSync;
 queue.enqueueStockObservation(root,input);
 let active=true;
 t.mock.method(fs,'fsyncSync',fd=>{sync(fd);if(fs.fstatSync(fd).isFile())active=false;});
 const r=await queue.processStockObservationQueue(root,{capture:async()=>({status:'unavailable'}),authorize:()=>active});
 assert.equal(r.status,'paused-authorization');
 assert.equal(queue.readStockObservationQueue(root).counts.attempts,0);
});
