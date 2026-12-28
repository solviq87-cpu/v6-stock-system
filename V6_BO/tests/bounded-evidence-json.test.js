'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {readInput}=require('../scripts/audit-product-quality');
const {privateFile}=require('../scripts/audit-data-source-readiness');
function temp(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-bounded-json-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('quality and source audit reject invalid UTF-8 rather than replace evidence bytes',t=>{
 const file=path.join(temp(t),'bad.json');fs.writeFileSync(file,Buffer.concat([Buffer.from('{"x":"'),Buffer.from([0xff]),Buffer.from('"}')]));
 for(const read of [readInput,privateFile])assert.throws(()=>read(file),/UTF-8/);
});
test('quality and source audit reject same-size mutation during descriptor read',t=>{
 const file=path.join(temp(t),'changing.json');fs.writeFileSync(file,'{"x":1}');const original=fs.readSync;
 for(const read of [readInput,privateFile]){
  fs.writeFileSync(file,'{"x":1}');let changed=false;
  fs.readSync=function(...args){const n=original.apply(this,args);if(n>0&&!changed){changed=true;fs.writeFileSync(file,'{"x":2}');fs.utimesSync(file,1,1);}return n;};
  try{assert.throws(()=>read(file),/变化|修改/);assert.equal(changed,true);}finally{fs.readSync=original;}
 }
});
test('quality and source audit reject file identity replacement during read',t=>{
 const dir=temp(t),file=path.join(dir,'current.json'),old=path.join(dir,'old.json'),original=fs.readSync;
 for(const read of [readInput,privateFile]){
  fs.writeFileSync(file,'{"x":1}');let changed=false;
  fs.readSync=function(...args){const n=original.apply(this,args);if(n>0&&!changed){changed=true;fs.renameSync(file,old);fs.writeFileSync(file,'{"x":1}');}return n;};
  try{assert.throws(()=>read(file),/身份|变化|修改/);}finally{fs.readSync=original;fs.rmSync(old,{force:true});}
 }
});
test('source privacy policy stays stricter than quality input and limits remain distinct',t=>{
 const dir=temp(t),publicDir=path.join(dir,'public');fs.mkdirSync(publicDir);const file=path.join(publicDir,'fixture.json');fs.writeFileSync(file,'{"x":0}');
 assert.deepEqual(readInput(file),{x:0});assert.throws(()=>privateFile(file),/公开目录/);
 const large=path.join(dir,'large.json');fs.writeFileSync(large,JSON.stringify({x:'a'.repeat(140*1024)}));
 assert.equal(readInput(large).x.length,140*1024);assert.throws(()=>privateFile(large),/有界|128KiB/);
});
test('audit readers reject ancestor symlinks and never include malformed JSON content in error',t=>{
 const dir=temp(t),real=path.join(dir,'real'),link=path.join(dir,'link');fs.mkdirSync(real);fs.symlinkSync(real,link,'dir');fs.writeFileSync(path.join(real,'file.json'),'{"x":1}');
 for(const read of [readInput,privateFile])assert.throws(()=>read(path.join(link,'file.json')),/符号链接/);
 const bad=path.join(dir,'bad.json');fs.writeFileSync(bad,'{"private":"fixture-not-for-log"');
 assert.throws(()=>readInput(bad),e=>e.message==='评价输入不是合法JSON');
});

test('exact bytes and parsed data share one verified descriptor receipt',t=>{
 const file=path.join(temp(t),'bytes.json'),raw=Buffer.from('{\n "x": 1\n}\n');
 fs.writeFileSync(file,raw);
 const {readBoundedJsonEvidence,readBoundedEvidenceBytes,readBoundedJson}=require('../src/core/bounded-evidence-json');
 const evidence=readBoundedJsonEvidence(file,{maxBytes:64});
 assert.deepEqual(evidence.raw,raw);assert.deepEqual(evidence.data,{x:1});
 assert.equal(evidence.stat.size,BigInt(raw.length));
 assert.deepEqual(readBoundedEvidenceBytes(file,{maxBytes:64}).raw,raw);
 assert.deepEqual(readBoundedJson(file,{maxBytes:64}),{x:1});
});

test('local-only evidence accepts a real local path and still rejects URI schemes',t=>{
 const file=path.resolve(path.join(temp(t),'local.json'));fs.writeFileSync(file,'{"x":1}');
 const {readBoundedJsonEvidence}=require('../src/core/bounded-evidence-json');
 assert.deepEqual(readBoundedJsonEvidence(file,{maxBytes:64,localOnly:true}).data,{x:1});
 for(const input of ['https://example.invalid/a.json','file:///tmp/a.json','data:application/json,{}'])
  assert.throws(()=>readBoundedJsonEvidence(input,{maxBytes:64,localOnly:true}),/本地私有JSON/);
});

test('large legacy evidence needs an explicit allocation budget; all existing callers keep the 64MiB ceiling',t=>{
 const file=path.join(temp(t),'small.json');fs.writeFileSync(file,'{"x":1}');
 const {readBoundedJsonEvidence}=require('../src/core/bounded-evidence-json');
 const MiB=1024*1024;
 assert.throws(()=>readBoundedJsonEvidence(file,{maxBytes:65*MiB}),/限额/);
 assert.deepEqual(readBoundedJsonEvidence(file,{maxBytes:256*MiB,allocationBudgetBytes:256*MiB}).data,{x:1});
 for(const allocationBudgetBytes of [0,-1,1.5,NaN,Infinity,257*MiB,'268435456',null])
  assert.throws(()=>readBoundedJsonEvidence(file,{maxBytes:16,allocationBudgetBytes}),/限额/);
 assert.throws(()=>readBoundedJsonEvidence(file,{maxBytes:65*MiB,allocationBudgetBytes:64*MiB}),/限额/);
 assert.throws(()=>readBoundedJsonEvidence(file,{maxBytes:256*MiB+1,allocationBudgetBytes:256*MiB}),/限额/);
});
