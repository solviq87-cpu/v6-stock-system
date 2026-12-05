'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {initializeHistory,appendHistory,readHistory,MAX_PART}=require('../src/research/shortline-history-journal');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function fixture(t){const scratch=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-journal-'));t.after(()=>fs.rmSync(scratch,{recursive:true,force:true}));const root=path.join(scratch,'history'),source=path.join(scratch,'research.json'),raw='{"legacy":"保留"}';fs.writeFileSync(source,raw,{mode:0o600});return {root,source,raw,head:initializeHistory({root,sourceSha256:sha(raw)})};}
const append=(f,expected,rows)=>appendHistory({root:f.root,expected,rows});
const read=(f,expected,options={})=>readHistory({root:f.root,expected,...options});
const objects=f=>fs.readdirSync(path.join(f.root,'objects')).filter(x=>x.endsWith('.json')).sort();
const rows=n=>Array.from({length:n},(_,i)=>({date:'2026-12-04',revision:i,text:'原始历史'}));
test('incremental commits keep old data byte-identical, preserve order and original source',t=>{
 const f=fixture(t),a=append(f,f.head,rows(3)),files=objects(f),before=files.map(n=>fs.readFileSync(path.join(f.root,'objects',n)));
 const b=append(f,a,rows(2)),actual=[];assert.equal(read(f,b,{visit:r=>actual.push(r)}).count,5);assert.deepEqual(actual,[...rows(3),...rows(2)]);
 files.forEach((n,i)=>assert.deepEqual(fs.readFileSync(path.join(f.root,'objects',n)),before[i]));assert.equal(fs.readFileSync(f.source,'utf8'),f.raw);assert.equal(b.generation,2);
});
test('identical immutable parts are reused without losing repeated source rows',t=>{
 const f=fixture(t),a=append(f,f.head,rows(2)),files=objects(f),b=append(f,a,rows(2));assert.equal(b.newObjects,0);assert.deepEqual(objects(f),files);const actual=[];read(f,b,{visit:r=>actual.push(r)});assert.deepEqual(actual,[...rows(2),...rows(2)]);
});
test('stale CAS receipt and fabricated original anchor cannot publish a generation',t=>{
 const f=fixture(t),a=append(f,f.head,rows(1));assert.throws(()=>append(f,f.head,rows(2)),/CONFLICT/);assert.throws(()=>append(f,{...a,sourceSha256:'0'.repeat(64)},rows(1)));assert.equal(read(f,a).count,1);assert.equal(fs.existsSync(path.join(f.root,'gen-000002.json')),false);
});
test('historical checkout is explicitly read-only and does not rewind latest generation',t=>{
 const f=fixture(t),a=append(f,f.head,rows(1)),b=append(f,a,rows(2)),actual=[];assert.throws(()=>read(f,a),/CONFLICT/);assert.equal(read(f,a,{historical:true,visit:r=>actual.push(r)}).readOnly,true);assert.deepEqual(actual,rows(1));assert.equal(read(f,b).count,3);
});
test('missing or tampered old object blocks subsequent append and current reads',t=>{
 for(const change of [p=>fs.unlinkSync(p),p=>fs.writeFileSync(p,'[]')]){const f=fixture(t),a=append(f,f.head,rows(2)),file=path.join(f.root,'objects',objects(f)[0]);change(file);assert.throws(()=>read(f,a));assert.throws(()=>append(f,a,rows(1)));assert.equal(fs.existsSync(path.join(f.root,'gen-000002.json')),false);}
});
test('orphan chunks and interrupted pending manifests do not advance committed history',t=>{
 const f=fixture(t),a=append(f,f.head,rows(1));fs.writeFileSync(path.join(f.root,'objects','f'.repeat(64)+'.json'),'[{}]',{mode:0o600});fs.writeFileSync(path.join(f.root,'.pending-'+'a'.repeat(32)),'partial',{mode:0o600});assert.equal(read(f,a).count,1);const b=append(f,a,rows(1));assert.equal(read(f,b).count,2);
});
test('oversized records, invalid JSON data and public or symlinked objects fail closed',t=>{
 const f=fixture(t);for(const row of [{text:'x'.repeat(MAX_PART)},{x:NaN},{x:undefined},null])assert.throws(()=>append(f,f.head,[row]));assert.equal(read(f,f.head).count,0);
 const a=append(f,f.head,rows(1)),file=path.join(f.root,'objects',objects(f)[0]);fs.chmodSync(file,0o644);assert.throws(()=>read(f,a));fs.unlinkSync(file);fs.symlinkSync(f.source,file);assert.throws(()=>read(f,a));
});
test('generation gaps and modified manifests cannot replace the externally anchored latest receipt',t=>{
 const f=fixture(t),a=append(f,f.head,rows(1)),b=append(f,a,rows(1)),file=path.join(f.root,'gen-000002.json'),raw=fs.readFileSync(file,'utf8');fs.unlinkSync(file);assert.throws(()=>read(f,b));fs.writeFileSync(file,raw,{mode:0o600});const m=JSON.parse(raw);m.parentSha256='f'.repeat(64);fs.writeFileSync(file,JSON.stringify(m));assert.throws(()=>read(f,b));
});
test('history can grow beyond the old 64 MiB ceiling through bounded incremental transactions',t=>{
 const f=fixture(t),text='x'.repeat(MAX_PART-256);let h=f.head;for(let i=0;i<10;i++)h=append(f,h,Array.from({length:7},(_,j)=>({batch:i,index:j,text})));assert.ok(h.bytes>64*1024*1024);assert.equal(h.count,70);let count=0;read(f,h,{visit:()=>count++});assert.equal(count,70);assert.equal(fs.readFileSync(f.source,'utf8'),f.raw);
});
test('independent Node processes competing for one expected generation cannot both commit',async t=>{
 const f=fixture(t),{spawn}=require('node:child_process'),mod=require.resolve('../src/research/shortline-history-journal');
 const code=`const {appendHistory}=require(process.argv[1]);const x=JSON.parse(process.argv[2]);try{console.log(JSON.stringify({ok:true,receipt:appendHistory(x)}));}catch(e){console.log(JSON.stringify({ok:false,error:e.message}));}`;
 const run=i=>new Promise((resolve,reject)=>{const cp=spawn(process.execPath,['-e',code,mod,JSON.stringify({root:f.root,expected:f.head,rows:[{writer:i}]})]);let out='';cp.stdout.on('data',b=>out+=b);cp.on('error',reject);cp.on('exit',status=>{try{assert.equal(status,0);resolve(JSON.parse(out));}catch(e){reject(e);}});});
 const results=await Promise.all([run(1),run(2)]),wins=results.filter(r=>r.ok);assert.equal(wins.length,1);assert.match(results.find(r=>!r.ok).error,/CONFLICT/);
 assert.equal(read(f,wins[0].receipt).count,1);assert.equal(fs.existsSync(path.join(f.root,'gen-000002.json')),false);
});
