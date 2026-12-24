'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const source=require.resolve('../ztpre.js');
function isolated(t,fail=false){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ztpre-cursor-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const local=require('node:module').createRequire(source);
 const make=()=>vm.runInNewContext('(function(module,require,__dirname){'+fs.readFileSync(source,'utf8')+';return module.exports})',{console,Buffer})({},id=>{
  if(fail&&id.endsWith('/market-data-center'))return {atomicWrite(){throw Error('disk full')}};
  return local(id);
 },dir);
 return {make,file:path.join(dir,'ztpre.json')};
}
const days=Array.from({length:55},(_,i)=>({date:new Date(Date.UTC(2026,1,1+i)).toISOString().slice(0,10),open:10,high:11,low:9,close:10,pct:0,volume:100,turnover:1}));
const code='600000';
test('same-length window advances once across restart, earlier history does not replay',t=>{
 const {make}=isolated(t);const z=make();
 const before=z.ingest(days.slice(0,-1),code);assert.equal(before.added,23);z.save();
 const next=make();assert.equal(next.ingest(days.slice(1),code).added,1);next.save();
 assert.equal(make().ingest(days,code).added,0);
 assert.equal(next.ingest(days.slice(0,-2),code).added,0);
 assert.equal(next.db().n,24);
});
test('missing next high or percent cannot count as failure, verified zero percent remains valid',t=>{
 const z=isolated(t).make();
 for(const patch of [{high:null},{pct:null},{pct:false},{pct:' '},{high:-1},{complete:false}]){
  assert.equal(z.labelOf([days[0],{...days[1],...patch}],0,{code}),null);
 }
 assert.equal(z.labelOf(days,0,{code}).zt,false);
 const bad=days.slice();bad[45]={...bad[45],high:null};
 const part=z.ingest(bad,code);assert.equal(part.added,14);
 assert.equal(z.ingest(days,code).added,10);assert.equal(z.db().n,24);
});
test('legacy cursor, reversed dates and unbridged windows cannot silently advance',t=>{
 const z=isolated(t).make();
 z.db().prog[code]=43;
 assert.equal(z.ingest(days,code).pending,'legacy-index');
 assert.equal(z.ingest(days.slice().reverse(),'600001').pending,'invalid-day-order');
 z.db().throughDay={[code]:'2025-12-31'};
 assert.equal(z.ingest(days,code).pending,'window-gap');
 assert.equal(z.db().n,0);
});
test('corrupt and incompatible archives survive reload and cannot become an empty store',t=>{
 const {file,make}=isolated(t);
 for(const bytes of ['{"n":','{"ver":2,"stat":{}}','{"ver":1,"stat":[]}']){
  fs.writeFileSync(file,bytes);const z=make();
  assert.throws(()=>z.load());assert.throws(()=>z.save());assert.equal(fs.readFileSync(file,'utf8'),bytes);
 }
});
test('write failure cannot publish progress or leak into next read',t=>{
 const {make}=isolated(t,true);const z=make();
 assert.throws(()=>z.ingestAll({[code]:days}),/disk full/);assert.equal(z.db().n,0);
});
test('partial legacy batch retains original counters and isolates new symbols',t=>{
 const {make,file}=isolated(t);const z=make();
 z.db().prog[code]=49;z.save();const old=fs.readFileSync(file);
 const result=z.ingestAll({[code]:days});
 assert.equal(result.ok,false);assert.equal(result.pending[code],'legacy-index');
 assert.deepEqual(fs.readFileSync(file),old);
 const partial=z.ingestAll({[code]:days,'600001':days});
 assert.equal(partial.codes,1);assert.equal(partial.added,24);assert.equal(partial.ok,false);
 const read=make().load();assert.equal(read.prog[code],49);assert.equal(read.throughDay[code],undefined);
 assert.equal(read.throughDay['600001'],days.at(-1).date);
});
test('cooperative and synchronous training commit identical labels, counts, rules and cursors',async t=>{
 const sync=isolated(t).make(),asyncModel=isolated(t).make();
 const data=Object.fromEntries(Array.from({length:24},(_,i)=>[String(600000+i),days]));
 const a=sync.ingestAll(data);
 const b=await asyncModel.ingestCooperatively(data);
 assert.equal(JSON.stringify(a),JSON.stringify(b));
 const snapshot=m=>JSON.stringify({...m.load(),updatedAt:null});
 assert.equal(snapshot(sync),snapshot(asyncModel));
 assert.equal((await asyncModel.ingestCooperatively(data)).added,0);
});
test('incremental KDJ features never read the following label or reuse another security',t=>{
 const z=isolated(t).make(),series=[];
 const bars=days.map((r,i)=>({...r,close:i%5===0?9.5:10.25}));
 for(let i=30;i<bars.length;i++){
  const prefix=bars.slice(0,i+1);
  const reference=z.extract(prefix,i);
  const incremental=z.extract(bars,i,{},series);
  assert.equal(JSON.stringify(incremental),JSON.stringify(reference));
  assert.equal(series.length,i+1);
 }
});
