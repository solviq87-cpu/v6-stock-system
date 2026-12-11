'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const {createPushLogArchive,recordHash}=require('../src/server/pushlog-original-archive');
const {createSegmentedAuditStore}=require('../src/core/segmented-audit-store');
const row=(id,extra={})=>({ts:1796980000000+id,title:'synthetic bounded original '+id,status:'not sent; isolated control',...extra});
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-archive-bounds-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'original.json');}
function originals(a){let afterSequence=0,out=[];for(;;){const p=a.read({afterSequence,limit:500});for(const e of p.events)out.push(...e.records.map(x=>x.record));if(!p.events.length||p.events.at(-1).sequence===p.total)return out;afterSequence=p.events.at(-1).sequence;}}

test('persistent storage failure cannot grow pending without bound or overwrite retained original versions',t=>{
 const file=fixture(t);fs.symlinkSync('absent-original',file);
 const a=createPushLogArchive(file,{maxPendingRecords:2}),first=row(1);
 assert.throws(()=>a.capture([first]));first.title='later caller mutation';
 assert.throws(()=>a.capture([row(2)]));
 for(let i=3;i<30;i++)assert.throws(()=>a.capture([row(i)]),e=>e.code==='PUSHLOG_ORIGINAL_PENDING_LIMIT'&&e.pushLogInputBuffered===false);
 assert.equal(a.status().pendingRecords,2);assert.ok(a.status().pendingBytes<=a.status().limits.maxPendingBytes);
 assert.equal(fs.readlinkSync(file),'absent-original');fs.unlinkSync(file);assert.equal(a.capture([]),true);
 assert.deepEqual(originals(a),[row(1),row(2)]);assert.equal(a.status().pendingRecords,0);
});

test('only bounded requested identities are cached; restart and mirror replay preserve original multiplicity',t=>{
 const file=fixture(t),a=createPushLogArchive(file,{maxPendingRecords:4});
 for(let i=0;i<24;i++){a.capture([row(i)]);assert.ok(a.status().verifiedKeys<=1);assert.equal(a.status().pendingRecords,0);}
 const repeated=row(100);a.capture([repeated,repeated]);
 const b=createPushLogArchive(file,{maxPendingRecords:4});b.capture([repeated,repeated]);b.capture([repeated]);
 assert.equal(originals(b).length,26);b.capture([repeated,repeated,repeated]);
 const records=originals(b);assert.equal(records.length,27);assert.equal(records.filter(x=>recordHash(x)===recordHash(repeated)).length,3);
});

test('input, record, structure and pending-byte budgets fail before accepting a partial new input',t=>{
 const file=fixture(t),a=createPushLogArchive(file,{maxInputRecords:2,maxInputBytes:300,maxRecordBytes:200,maxPendingBytes:300});
 assert.throws(()=>a.capture([row(1),row(2),row(3)]),/INPUT_LIMIT/);
 assert.throws(()=>a.capture([row(1,{body:'x'.repeat(201)})]),/RECORD_LIMIT/);
 assert.throws(()=>a.capture([row(1),row(2)]),/INPUT_LIMIT|PENDING_LIMIT/);
 let reads=0;const getter={...row(1),get value(){reads++;return 1;}};
 assert.throws(()=>a.capture([getter]),/JSON_REQUIRED/);assert.equal(reads,0);
 for(const value of [undefined,NaN,Infinity,()=>1])assert.throws(()=>a.capture([row(1,{value})]),/JSON_REQUIRED/);
 assert.equal(a.status().pendingRecords,0);assert.equal(fs.existsSync(file),false);
});

test('capacity rejection preserves existing archive and bounds the unresolved input instead of claiming success',t=>{
 const file=fixture(t),a=createPushLogArchive(file,{maxBytes:1024,maxRecordBytes:2048,maxPendingRecords:2});a.capture([row(0)]);
 const before=fs.readFileSync(file),large=row(1,{body:'x'.repeat(1200)});
 assert.throws(()=>a.capture([large]),e=>e.code==='PUSHLOG_ORIGINAL_EVENT_LIMIT'&&e.pushLogInputBuffered===true);
 assert.deepEqual(fs.readFileSync(file),before);assert.equal(a.status().pendingRecords,1);
 assert.throws(()=>a.capture([row(2),row(3)]),/PENDING_LIMIT/);assert.equal(a.status().pendingRecords,1);
 assert.deepEqual(fs.readFileSync(file),before);
});

test('bounded scan refusal and duplicated original identity never erase or certify the stored history',t=>{
 const file=fixture(t),store=createSegmentedAuditStore(file),original=row(1),item={record:original,recordHash:recordHash(original),occurrence:1};
 store.append({kind:'pushlog-original-records',records:[item]});store.append({kind:'pushlog-original-records',records:[item]});
 const before=fs.readFileSync(file),a=createPushLogArchive(file);
 assert.throws(()=>a.capture([original]),/IDENTITY_DUPLICATED/);assert.deepEqual(fs.readFileSync(file),before);
 const limited=createPushLogArchive(file,{maxScanEvents:1});assert.throws(()=>limited.capture([]),/SCAN_LIMIT/);assert.deepEqual(fs.readFileSync(file),before);
});

test('small bounded events rotate using the unchanged store without losing full originals',t=>{
 const file=fixture(t),a=createPushLogArchive(file,{maxBytes:1024}),records=Array.from({length:6},(_,i)=>row(i,{body:'x'.repeat(220)}));
 assert.equal(a.capture(records),true);assert.deepEqual(originals(a),records);assert.ok(a.storageFiles().files.length>1);
 const b=createPushLogArchive(file,{maxBytes:1024});assert.equal(b.capture(records),true);assert.deepEqual(originals(b),records);
});

test('concurrent adapter writers serialize identity discovery and append; bounded retries do not add mirror attempts',{timeout:20000},async t=>{
 const file=fixture(t),modulePath=require.resolve('../src/server/pushlog-original-archive');
 const source=`const {createPushLogArchive}=require(${JSON.stringify(modulePath)});const a=createPushLogArchive(process.argv[1]);const r=${JSON.stringify(row(1))};process.send('ready');process.once('message',()=>{let ok=false;for(let i=0;i<12;i++){try{a.capture([r,r]);ok=true;break;}catch(e){if(e.lockCode!=='ACCOUNT_BUSY')throw e;Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,15);}}if(!ok)process.exitCode=2;process.disconnect();});`;
 const children=Array.from({length:2},()=>spawn(process.execPath,['-e',source,file],{stdio:['ignore','pipe','pipe','ipc']}));
 t.after(()=>children.forEach(c=>{if(c.exitCode===null)c.kill('SIGKILL');}));
 const completions=children.map(c=>new Promise((resolve,reject)=>{let stderr='';c.stderr.on('data',x=>{stderr+=x;});c.once('error',reject);c.once('exit',(code,signal)=>{if(code===0&&signal===null)resolve();else reject(Error('isolated child failed '+code+' '+signal+' '+stderr));});}));
 await Promise.all(children.map(c=>new Promise(resolve=>c.once('message',resolve))));children.forEach(c=>c.send('go'));await Promise.all(completions);
 const a=createPushLogArchive(file);a.capture([]);assert.deepEqual(originals(a),[row(1),row(1)]);
});
