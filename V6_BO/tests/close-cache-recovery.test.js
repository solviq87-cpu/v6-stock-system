'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {harness}=require('../scripts/verify-close-cache-recovery.cjs');
const at=new Date(2026,10,16,17).getTime(),today='2026-11-16',prior='2026-11-13';
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'settlement-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=id=>path.join(root,id+'.json');
 function seed(id,patch={}){
  const content=JSON.stringify({code:id,receivedAt:at-1000,rows:[{date:prior}],...patch});
  fs.writeFileSync(file(id),content);return content;
 }
 const em={appendDayRow(id,k){k.rows.push({date:today});k.dayRowAppended={date:today};},guardDayRow(){}};
 return {root,file,em,seed};
}
test('write failure only retries affected files and never counts earlier markers again',async t=>{
 const {root,file,em,seed}=setup(t),io=Object.create(fs);
 const original=seed('000001');
 seed('000002');seed('000003',{rows:[{date:today}],dayRowRebuilt:{date:today}});
 io.renameSync=(a,b)=>{if(b===file('000001'))throw Error('injected');fs.renameSync(a,b);};
 const job=harness(root,at,em,io),first=await job.run();
 assert.deepEqual([first.ok,first.locked,first.failures,first.appended,first.fixed],[false,false,1,1,0]);
 assert.equal(fs.readFileSync(file('000001'),'utf8'),original);
 assert.deepEqual([...job.state.klines.keys()],['000002']);
 job.visited.length=0;delete io.renameSync;
 const retry=await job.run();
 assert.deepEqual(job.visited,['000001']);
 assert.deepEqual([retry.ok,retry.appended,retry.locked],[true,1,true]);
 assert.equal((await job.run()).skipped,'done');
});
test('failure after replacement restores disk, keeps memory, and stops after three attempts',async t=>{
 const {root,file,em,seed}=setup(t),io=Object.create(fs);
 const original=seed('000001');
 io.fsyncSync=fd=>{if(fs.fstatSync(fd).isDirectory())throw Error('directory sync interrupted');fs.fsyncSync(fd);};
 const job=harness(root,at,em,io);
 for(let i=0;i<3;i++){
  const result=await job.run();
  assert.equal(result.ok,false);assert.equal(result.appended,0);
  assert.equal(result.locked,i===2);
  assert.equal(fs.readFileSync(file('000001'),'utf8'),original);
  assert.equal(job.state.klines.size,0);
 }
 assert.equal((await job.run()).skipped,'retry-exhausted');
 assert.equal(job.visited.length,3);
});
test('a changed file, fresher memory or a different security cannot be overwritten',async t=>{
 const {root,file,em,seed}=setup(t);
 seed('000001');seed('000002',{code:'000003'});seed('000004');
 const append=em.appendDayRow;
 em.appendDayRow=(id,k)=>{append(id,k);if(id==='000001')seed(id,{receivedAt:at});};
 const job=harness(root,at,em);
 job.state.klines.set('000004',{receivedAt:at});
 const result=await job.run();
 assert.equal(result.failures,3);assert.equal(result.appended,0);
 assert.equal(JSON.parse(fs.readFileSync(file('000001'))).receivedAt,at);
 assert.equal(job.state.klines.get('000004').receivedAt,at);
 assert.ok(!job.visited.includes('000002'));
});
test('old append and rebuild markers cannot turn an unchanged source into a correction',async t=>{
 const {root,seed,em}=setup(t);
 seed('000001',{dayRowAppended:{date:prior}});
 seed('000002',{rows:[{date:today}],dayRowDropped:{date:prior}});
 em.appendDayRow=()=>{};
 const job=harness(root,at,em),r=await job.run();
 assert.equal(r.fixed+r.dropped+r.appended,0);
 assert.equal(job.state.klines.size,0);
});
