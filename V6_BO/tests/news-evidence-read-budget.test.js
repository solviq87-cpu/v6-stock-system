'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const J=require('../src/core/news-evidence-journal');
function root(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'news-read-bound-'));fs.chmodSync(dir,0o700);t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
const input=now=>({schemaVersion:1,source:'explicit-synthetic-fixture',eventId:'bounded-news',sourceRevisionId:'edition-1',kind:'original',supersedes:null,
 url:'https://example.test/synthetic',title:'明确合成原件，仅隔离测试',body:'原文保留，不以读取失败填补',securities:['600000'],publishedAt:now-1000,receivedAt:now,revisedAt:null});
test('a nonregular news archive entry cannot block its synchronous original reader',{skip:process.platform==='win32'},t=>{
 const dir=root(t),file=path.join(dir,'000001.json');assert.equal(spawnSync('mkfifo',['-m','600',file]).status,0);
 const child=spawnSync(process.execPath,['-e',`try{require(process.argv[1]).readJournal(process.argv[2]);process.exitCode=2;}catch(e){if(e.message!=='INVALID_PRIVATE_EVIDENCE_FILE')throw e;}`,require.resolve('../src/core/news-evidence-journal'),dir],
  {encoding:'utf8',timeout:4000,killSignal:'SIGKILL'});
 assert.equal(child.status,0,child.error?.code||child.stderr||'original reader did not reject FIFO');
 assert.equal(fs.lstatSync(file).isFIFO(),true,'damaged original evidence remains available for diagnosis');
});
test('a news file growing after stat cannot cause an unbounded descriptor read',t=>{
 const dir=root(t),now=Date.now();J.appendBatch(dir,[input(now)],{now});
 const file=path.join(dir,'000001.json'),before=fs.readFileSync(file),ino=fs.statSync(file).ino,fstat=fs.fstatSync,read=fs.readSync,readAll=fs.readFileSync;let injected=false,readBytes=0;
 t.mock.method(fs,'fstatSync',(fd,...args)=>{const st=fstat(fd,...args);if(!injected&&st.ino===ino){injected=true;fs.appendFileSync(file,' '.repeat(500000));}return st;});
 t.mock.method(fs,'readSync',(fd,...args)=>{const count=read(fd,...args);if(fstat(fd).ino===ino)readBytes+=count;return count;});
 t.mock.method(fs,'readFileSync',(fd,...args)=>{const value=readAll(fd,...args);if(typeof fd==='number'&&fstat(fd).ino===ino)readBytes+=Buffer.byteLength(value);return value;});
 assert.throws(()=>J.readJournal(dir,{now}),/EVIDENCE_CHANGED_DURING_READ/);assert.equal(injected,true);
 assert.ok(readBytes>0,'the actual descriptor read was observed, never an empty counter');
 assert.ok(readBytes<=before.length+1,`actual descriptor read ${readBytes} exceeded inspected size+1 ${before.length+1}`);
 t.mock.restoreAll();assert.equal(fs.statSync(file).size,before.length+500000,'no read-side repair or truncation');
});
test('original news HTTP rejects an abnormal retained file and the full backend remains responsive',{skip:process.platform==='win32',timeout:20000},async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture'),f=await createFixture({count:0});t.after(()=>f.close());
 const dir=path.join(f.tmp,'data/news-evidence');fs.mkdirSync(dir,{recursive:true,mode:0o700});fs.chmodSync(dir,0o700);
 const file=path.join(dir,'000001.json');assert.equal(spawnSync('mkfifo',['-m','600',file]).status,0);
 const denied=await f.request('/api/research/news-evidence','GET',null,'');assert.notEqual(denied.body?.ok,true);assert.equal(denied.raw.includes(dir),false);
 const rejected=await f.request('/api/research/news-evidence');assert.equal(rejected.status,422,rejected.raw);assert.equal(rejected.body.ok,false);
 assert.equal(rejected.body.status,'unknown');assert.equal(rejected.headers['cache-control'],'no-store');assert.equal(rejected.raw.includes(dir),false);
 const alive=await f.request('/api/research/workspace');assert.equal(alive.status,200,alive.raw);assert.equal(alive.body.ok,true);
 assert.equal(fs.lstatSync(file).isFIFO(),true);
});
