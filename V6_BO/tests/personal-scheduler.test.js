'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createDailyRoute}=require('../src/server/personal-daily-route');
const {readCheckpoint}=require('../src/server/personal-daily-scheduler');
const {createInbox}=require('../src/server/personal-inbox');
const {readLocal,archiveBook,CSV}=require('../src/server/personal-daily-store');
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'personal-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return path.join(dir,'personal-daily.json');
}
test('no browser, stable checkpoints, exclusive owner, takeover and corrupt snapshot rejection',async t=>{
 const file=setup(t),published=[];
 const create=()=>createDailyRoute(file,{consume:async p=>{published.push(p);return {status:'blocked'};}});
 const a=create(),b=create();
 t.after(()=>{a.close();b.close();});
 await a.start();
 assert.equal(a.writable(),true);
 assert.equal(a.status().count,12);
 assert.equal(a.status().delivery.status,'blocked');
 const cp=readCheckpoint(file,'archive','2026-12-25');
 assert.deepEqual(published[0].steadyUp,cp.scan.steadyUp);
 assert.equal(cp.review.previous.comparisons.find(s=>s.code==='600007').changePct,1.1429);
 await b.start();assert.equal(b.status().status,'standby');assert.equal(b.writable(),false);
 a.close();b.close();
 const c=create();t.after(()=>c.close());
 await c.start();assert.equal(c.status().restored,true);
 assert.equal(c.status().completedAt,cp.completedAt);c.close();
 const target=path.join(path.dirname(file),'personal-observations','archive-2026-12-25.json');
 fs.appendFileSync(target,'x');
 const d=create();t.after(()=>d.close());
 await d.start();
 assert.equal(d.status().status,'error');
 assert.equal(d.status().count,null);
 assert.ok(fs.readFileSync(target,'utf8').endsWith('x'));
});
test('owner inbox isolates conflicting files, identical bytes, links and revoked devices',t=>{
 const file=setup(t),dir=path.join(path.dirname(file),'personal-inbox');
 const rows=archiveBook(Date.now()).stocks.get('600007'),ok=()=>true;
 let binding='a'.repeat(64);
 const inbox=createInbox(file,()=>binding);
 assert.throws(()=>inbox.configure({enabled:true},'device',ok));
 inbox.configure({enabled:true,confirmed:true},'device',ok);
 function put(name,items){
  const csv=CSV+'\n'+items.map(r=>['600007',r.date,r.open,r.high,r.low,r.close,r.volume].join(',')).join('\n');
  fs.writeFileSync(path.join(dir,name),csv,{mode:0o600});
  return csv;
 }
 put('a.csv',[]);fs.symlinkSync(file,path.join(dir,'b.csv'));
 const input=put('c.csv',rows.slice(0,-1));
 assert.ok(inbox.poll(ok));
 const local=readLocal(file);
 assert.equal(inbox.view().rejected,2);
 assert.equal(fs.readFileSync(path.join(path.dirname(file),'personal-originals',local.receipts[0].sha256),'utf8'),input);
 put('d.csv',[{...rows.at(-2),volume:rows.at(-2).volume+1}]);
 put('e.csv',rows.slice(0,-1));
 assert.equal(inbox.poll(ok),false);assert.equal(readLocal(file).version,local.version);
 put('f.csv',[rows.at(-1)]);
 binding=null;
 assert.equal(inbox.poll(ok),false);assert.equal(inbox.view().enabled,false);assert.equal(inbox.view().needsRenewal,true);
 assert.equal(readLocal(file).version,local.version);
});
test('a changed CSV original or a changed indexed row invalidates cached evidence',t=>{
 const file=setup(t),dir=path.dirname(file),ok=()=>true;
 const inbox=createInbox(file,()=> 'a'.repeat(64));
 inbox.configure({enabled:true,confirmed:true},'device',ok);
 const r=archiveBook(Date.now()).stocks.get('600007').at(-1);
 const bytes=CSV+'\n'+['600007',r.date,r.open,r.high,r.low,r.close,r.volume].join(',');
 fs.writeFileSync(path.join(dir,'personal-inbox','real.csv'),bytes,{mode:0o600});
 assert.equal(inbox.poll(ok),true);
 const original=path.join(dir,'personal-originals',readLocal(file).receipts[0].sha256);
 fs.appendFileSync(original,' ');
 assert.throws(()=>readLocal(file),/凭证/);
 fs.writeFileSync(original,bytes);
 assert.equal(readLocal(file).records['600007'][0][5],r.volume);
 const altered=JSON.parse(fs.readFileSync(file,'utf8'));
 altered.records['600007'][0][5]++;
 fs.writeFileSync(file,JSON.stringify(altered));
 assert.throws(()=>readLocal(file),/不一致/);
});
test('isolated 32-byte TDX format, market prefix, lot units and original replay',t=>{
 const file=setup(t);
 // Protocol fixture only. Do not derive missing amounts for real history.
 const row=Buffer.alloc(32);
 [20261225,1000,1010,990,1000].forEach((n,i)=>row.writeUInt32LE(n,4*i));
 row.writeFloatLE(10000,20);row.writeUInt32LE(1000,24);
 const {mergeBatch}=require('../src/server/personal-daily-store');
 const load=(name,version='empty')=>mergeBatch(file,{version,confirmed:true,
  files:[{name,data:row.toString('base64')}]},Date.now());
 assert.throws(()=>load('sz600007.day'));
 assert.equal(load('sh600007.day').added,1);
 const local=readLocal(file);
 assert.equal(local.receipts[0].format,'tdx');
 assert.equal(load('sh600007.day',local.version).unchanged,1);
 row.writeUInt32LE(10,24);
 assert.throws(()=>load('sh600007.day',local.version),/元和股/);
 assert.equal(readLocal(file).version,local.version);
});
