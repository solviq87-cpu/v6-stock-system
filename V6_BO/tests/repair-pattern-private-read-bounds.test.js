'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const moduleFile=require.resolve('../src/server/repair-pattern-observation-reader');
const native={...fs};
// The original privateRoot and shared readers remain actual dependencies.
function loadPrivateRead(file){
 const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
 const source=fs.readFileSync(file,'utf8'),holder={exports:{}};
 new Function('module','exports','require','__filename','__dirname',source+'\nmodule.exports.__auditReadPrivateFile=readPrivateFile;')(
  holder,holder.exports,createRequire(file),file,path.dirname(file));
 return holder.exports.__auditReadPrivateFile;
}
function fixture(t){
 const root=native.mkdtempSync(path.join(os.tmpdir(),'fayo-repair-boundary-'));native.chmodSync(root,0o700);
 t.after(()=>native.rmSync(root,{recursive:true,force:true}));
 return path.join(root,'input.json');
}
function race(t,file,kind,maximum){
 const original=Buffer.from('{"sample":"A"}');native.writeFileSync(file,original,{mode:0o600});
 const descriptors=new Set();let changed=false,readFileBytes=0,readSyncBytes=0;
 const mutate=()=>{
  if(changed)return;changed=true;
  if(kind==='replace'){native.renameSync(file,file+'.old');native.writeFileSync(file,Buffer.from('{"sample":"B"}'),{mode:0o600});}
  else native.writeFileSync(file,Buffer.alloc(maximum+1,32));
 };
 t.mock.method(fs,'openSync',(name,...args)=>{const fd=native.openSync(name,...args);if(name===file)descriptors.add(fd);return fd;});
 t.mock.method(fs,'fstatSync',(fd,...args)=>{const stat=native.fstatSync(fd,...args);
  if(descriptors.has(fd)&&kind!=='during-read')mutate();return stat;
 });
 t.mock.method(fs,'readFileSync',(name,...args)=>{
  if(descriptors.has(name)&&kind==='during-read')mutate();
  const raw=native.readFileSync(name,...args);if(descriptors.has(name))readFileBytes+=raw.length;return raw;
 });
 t.mock.method(fs,'readSync',(fd,...args)=>{
  if(descriptors.has(fd)&&kind==='during-read')mutate();
  const bytes=native.readSync(fd,...args);if(descriptors.has(fd))readSyncBytes+=bytes;return bytes;
 });
 return {original,observed:()=>({changed,readFileBytes,readSyncBytes})};
}
for(const maximum of [512*1024,2*1024*1024]){
 test('repair private reader rejects post-stat growth before reading a body at '+maximum,t=>{
  const file=fixture(t),r=race(t,file,'after-stat',maximum),read=loadPrivateRead(moduleFile);
  assert.throws(()=>read(file,maximum));assert.equal(r.observed().changed,true);
  assert.equal(r.observed().readFileBytes,0);assert.equal(r.observed().readSyncBytes,0);
 });
 test('repair private reader bounds growth during a body read at '+maximum,t=>{
  const file=fixture(t),r=race(t,file,'during-read',maximum),read=loadPrivateRead(moduleFile);
  assert.throws(()=>read(file,maximum));assert.equal(r.observed().changed,true);
  assert.ok(r.observed().readFileBytes<=r.original.length+1);
  assert.ok(r.observed().readSyncBytes<=r.original.length+1);
 });
 test('repair private reader rejects a replaced path instead of accepting its old inode at '+maximum,t=>{
  const file=fixture(t),r=race(t,file,'replace',maximum),read=loadPrivateRead(moduleFile);
  assert.throws(()=>read(file,maximum));assert.equal(r.observed().changed,true);
 });
}
for(const mode of [0o400,0o600,0o644])test('repair private reader preserves original permission policy '+mode.toString(8),t=>{
 const file=fixture(t);native.writeFileSync(file,'{}',{mode});native.chmodSync(file,mode);
 const read=loadPrivateRead(moduleFile);
 if(mode===0o644)assert.throws(()=>read(file,512*1024));else assert.equal(read(file,512*1024).toString(),'{}');
});
test('repair private reader rejects an initial FIFO without waiting for a writer',{timeout:10000},t=>{
 const file=fixture(t);execFileSync('mkfifo',['-m','600',file]);
 const code='const read=('+loadPrivateRead.toString()+')(process.argv[1]);console.log("ready");'+
  'try{read(process.argv[2],524288);console.log("accepted");}catch{console.log("rejected");}';
 const child=spawnSync(process.execPath,['-e',code,moduleFile,file],{encoding:'utf8',timeout:5000});
 assert.equal(child.error?.code,undefined,'the original synchronous open must not block');
 assert.equal(child.status,0,child.stderr);assert.match(child.stdout,/ready\nrejected/);
});

// Reuse the original real collector/archive fixture without registering its tests.
function publicRawFifoScenario(fixtureFile){
 const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module');
 const {execFileSync}=require('node:child_process'),{mock}=require('node:test');
 const source=fs.readFileSync(fixtureFile,'utf8'),boundary=source.indexOf("\ntest('original public unadjusted archive enters");
 if(boundary<0)throw Error('unknown original observation fixture boundary');
 const holder={exports:{}};
 new Function('module','exports','require','__filename','__dirname',source.slice(0,boundary)+'\nmodule.exports={fixture};')(
  holder,holder.exports,createRequire(fixtureFile),fixtureFile,path.dirname(fixtureFile));
 return (async()=>{
  const cleanup=[],t={mock,after:fn=>cleanup.push(fn)},x=holder.exports.fixture(t);
  const open=fs.openSync,lstat=fs.lstatSync;let sourcePathExamined=0;
  try{
   const archived=await x.persist(),file=path.join(x.root,'source-responses',archived.context.rawEvidence.sha256+'.json');
   fs.unlinkSync(file);execFileSync('mkfifo',['-m','600',file]);
   console.log(JSON.stringify({phase:'fifo-ready',fixtureRoot:x.root}));
   const original=createRequire(fixtureFile)('../src/core/stock-observation-store').readObservedStock(x.root,'600000',
    {provider:'eastmoney',priceBasis:'unadjusted',asOf:x.state.now});
   if(!original.stock||original.observations.length!==1)throw Error('original chain unavailable');
   console.log(JSON.stringify({phase:'original-chain-verified',observations:original.observations.length}));
   fs.openSync=(name,...args)=>{
    if(name===file){sourcePathExamined++;console.log(JSON.stringify({phase:'original-source-open'}));}
    return open(name,...args);
   };
   fs.lstatSync=(name,...args)=>{if(name===file)sourcePathExamined++;return lstat(name,...args);};
   const result=x.reader.read('600000');
   console.log(JSON.stringify({phase:'public-reader-result',unavailable:result===null,sourcePathExamined}));
  }finally{
   fs.openSync=open;fs.lstatSync=lstat;mock.restoreAll();for(const fn of cleanup.reverse())fn();
  }
 })();
}
test('actual retained raw-source FIFO reaches the public repair reader and stays unavailable',{timeout:10000},t=>{
 const fixtureFile=require.resolve('./repair-pattern-observation-reader.test');
 const code='('+publicRawFifoScenario.toString()+')(process.argv[1]).catch(()=>process.exitCode=1);';
 const child=spawnSync(process.execPath,['-e',code,fixtureFile],{encoding:'utf8',timeout:5000});
 const receipts=child.stdout.split('\n').map(line=>{try{return JSON.parse(line);}catch{return null;}}).filter(Boolean);
 const root=receipts.find(row=>row.phase==='fifo-ready')?.fixtureRoot;
 if(typeof root==='string'&&path.dirname(root)===os.tmpdir()&&path.basename(root).startsWith('fayo-repair-original-'))
  t.after(()=>native.rmSync(root,{recursive:true,force:true}));
 const chainVerified=receipts.some(row=>row.phase==='original-chain-verified'&&row.observations===1);
 const result=receipts.find(row=>row.phase==='public-reader-result');
 const sourceOpenReached=receipts.some(row=>row.phase==='original-source-open');
 t.diagnostic(JSON.stringify({originalChainVerified:chainVerified,sourceOpenReached,
  sourcePathExamined:result?.sourcePathExamined??null,publicResultUnavailable:result?.unavailable??null,
  childTimedOut:child.error?.code==='ETIMEDOUT'}));
 assert.equal(chainVerified,true);assert.equal(sourceOpenReached||result?.sourcePathExamined>0,true);
 assert.equal(child.error?.code,undefined,'the original validated chain must not hide a blocking raw-source read');
 assert.equal(child.status,0,child.stderr);
 assert.equal(result?.unavailable,true);assert.ok(result.sourcePathExamined>0);
});
