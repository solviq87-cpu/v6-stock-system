'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const fn=name=>{const m=source.match(new RegExp('function '+name+'\\([^\\n]*\\) \\{[\\s\\S]*?\\n\\}'));assert.ok(m,name);return m[0];};
const quiet={log(){},error(){},warn(){}},at=Date.parse('2026-12-11T14:00:00Z');
const row=i=>({ts:at-i,time:'isolated',title:'isolated original '+i,status:'not sent'});
function blocked(rows){const a=structuredClone(rows);Object.defineProperty(a,'archiveOriginal',{value:()=>false});return a;}

test('failed original preservation declines a new log before unshift, trimming or timer registration',()=>{
 const log=blocked([row(1)]),before=JSON.stringify(log);let writes=0,timers=0;
 const push=new Function('PUSH_LOG','pushTitle','dataCapOf','pushLogFlush','_pushLogTimer','setTimeout','clearTimeout','Date','console',fn('pushLog')+';return pushLog')
  (log,x=>x,()=>1,()=>{writes++;},null,()=>{timers++;return 1;},()=>{},Date,quiet);
 for(let i=0;i<50;i++)assert.equal(push('local denied','new isolated '+i),false);
 assert.equal(JSON.stringify(log),before);assert.equal(writes,0);assert.equal(timers,0);
});

test('failed preservation refuses snapshot truncation, but the independent market mirror still runs',()=>{
 const log=blocked([row(1),row(2)]),writes=[];
 const mirror=new Function('fs','path','DURABLE_DIR','atomicWrite','PUSH_LOG','S','console',fn('mirrorDurable')+';return mirrorDurable')
  ({existsSync:()=>true},path,'/isolated/durable',(name)=>{writes.push(name);return true;},log,{marketBeta:{date:'isolated'}},quiet);
 mirror();assert.equal(writes.some(x=>x.endsWith('pushlog.json')),false);assert.equal(writes.some(x=>x.endsWith('marketBeta.json')),true);
 const flush=new Function('PUSH_LOG','PUSH_LOG_FILE','atomicWrite','dataCapOf','mirrorDurable','console',fn('pushLogFlush')+';return pushLogFlush')
  (log,'/isolated/pushlog.json',name=>{writes.push(name);return true;},()=>1,mirror,quiet);
 assert.equal(flush(),false);assert.equal(writes.includes('/isolated/pushlog.json'),false);
});

test('failed original preservation prevents compaction mutations and age-based removal',()=>{
 const originals=[{...row(1),title:'same'},{...row(2),title:'same'},{...row(3),ts:at-20*86400000}],log=blocked(originals),before=JSON.stringify(log);
 const compact=new Function('PUSH_LOG','pushIsOutStatus','dayKeyOf','dataCapOf','console',fn('compactPushLog')+';return compactPushLog')
  (log,()=>false,()=> '2026-12-11',()=>1,quiet);
 compact();assert.equal(JSON.stringify(log),before);
 const purge=new Function('PUSH_LOG','Date','console',fn('purgePushLogOlderThan')+';return purgePushLogOlderThan')(log,{now:()=>at},quiet);
 purge(14);assert.equal(JSON.stringify(log),before);
});

test('an already durable assistant index is not rolled back or misreported when its optional log projection is refused',()=>{
 const log=blocked([row(1)]),before=JSON.stringify(log);let durable=0,writes=0;
 const append=new Function('PUSH_LOG','isReplica','appendAssistantDispatchRecord','dataCapOf','atomicWrite','PUSH_LOG_FILE','mirrorDurable','fs','Date',fn('appendInvestmentAssistantLog')+';return appendInvestmentAssistantLog')
  (log,()=>false,()=>{durable++;return true;},()=>1,()=>{writes++;return true;},'/isolated/pushlog.json',()=>{},
   {openSync:()=>1,fsyncSync(){},closeSync(){},readFileSync:()=>JSON.stringify(log)},Date);
 assert.equal(append({at,eventId:'a'.repeat(64),reportKey:'isolated',sequence:1,status:'queued'}),true);
 assert.equal(durable,1);assert.equal(JSON.stringify(log),before);assert.equal(writes,0);
});

test('cloud restoration does not discard live originals while their archive admission is unavailable',async()=>{
 const start=source.indexOf("await initStep('云端推送流水恢复'"),end=source.indexOf('  extData.initExternalData',start);
 assert.ok(start>=0&&end>start);const log=blocked([row(1)]),before=JSON.stringify(log);let refused=false;
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 const run=new AsyncFunction('initStep','CLOUD','PUSH_LOG','mergePushLogs','dataCapOf','console',source.slice(start,end));
 await run(async(_label,work)=>{try{await work();}catch{refused=true;}},{loadPushLogFromCloud:async()=>[row(2)]},log,
  require('../_pushlog_durable').mergePushLogs,()=>1,quiet);
 assert.equal(JSON.stringify(log),before);assert.equal(refused,true);
});


test('successful original preservation survives actual projection compaction, age purge and restart',t=>{
 const os=require('node:os'),{createPushLogArchive,recordHash}=require('../src/server/pushlog-original-archive');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-original-caller-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'originals.json'),archive=createPushLogArchive(file);
 const originals=[{...row(1),title:'same'},{...row(2),title:'same'},{...row(3),ts:at-20*86400000}];
 const log=structuredClone(originals);Object.defineProperty(log,'archiveOriginal',{value:records=>archive.capture(records)});
 const compact=new Function('PUSH_LOG','pushIsOutStatus','dayKeyOf','dataCapOf','console',fn('compactPushLog')+';return compactPushLog')
  (log,()=>false,()=> '2026-12-11',()=>20,quiet);
 compact();assert.equal(log.length,2);assert.equal(log.find(x=>x.title==='same').n,2);
 const purge=new Function('PUSH_LOG','Date','console',fn('purgePushLogOlderThan')+';return purgePushLogOlderThan')(log,{now:()=>at},quiet);
 purge(14);assert.equal(log.length,1);
 const restored=createPushLogArchive(file),stored=restored.read({limit:500}).events.flatMap(e=>e.records);
 for(const item of originals)assert.ok(stored.some(x=>x.recordHash===recordHash(item)&&x.occurrence===1));
 assert.ok(stored.some(x=>x.record.n===2),'the subsequent computed projection version is separately retained');
});
test('actual capped insertion preserves both displaced records and the newly admitted record before mutation',t=>{
 const os=require('node:os'),{createPushLogArchive,recordHash}=require('../src/server/pushlog-original-archive');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-original-cap-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const archive=createPushLogArchive(path.join(dir,'originals.json')),original=row(1),log=[structuredClone(original)];let scheduled=0;
 Object.defineProperty(log,'archiveOriginal',{value:records=>archive.capture(records)});
 const push=new Function('PUSH_LOG','pushTitle','dataCapOf','pushLogFlush','_pushLogTimer','setTimeout','clearTimeout','Date','console',fn('pushLog')+';return pushLog')
  (log,x=>x,()=>1,()=>{},null,()=>{scheduled++;return 1;},()=>{},Date,quiet);
 push('isolated local status','isolated new original');assert.equal(log.length,1);assert.equal(scheduled,1);
 const stored=archive.read({limit:500}).events.flatMap(e=>e.records);
 assert.ok(stored.some(x=>x.recordHash===recordHash(original)));
 assert.ok(stored.some(x=>x.recordHash===recordHash(log[0])));
});

test('repeated compaction preserves the last occurrence and note of the same day',()=>{
 const log=[{...row(10),title:'same',note:'older'},
  {...row(40),title:'same',lastTs:at-1,last:'last',note:'latest',n:4}];
 const compact=new Function('PUSH_LOG','pushIsOutStatus','dayKeyOf','dataCapOf','console',fn('compactPushLog')+';return compactPushLog')
  (log,()=>false,()=> '2026-12-11',()=>500,quiet);
 compact();
 assert.equal(log.length,1);
 assert.deepEqual([log[0].ts,log[0].lastTs,log[0].last,log[0].note,log[0].n],[at-40,at-1,'last','latest',5]);
 log.unshift({...row(0),title:'same',note:'new'});
 compact();
 assert.deepEqual([log[0].lastTs,log[0].note,log[0].n],[at,'new',6]);
});

test('only a fresh non-delivery history may initialize governance for recovery',()=>{
 const temp=()=>new Function('_pushLogArchiveHealth','PUSH_LOG','_pushGovPersistence','isReplica','pushIsOutStatus',
   'PUSH_LOG_FILE','path','DURABLE_DIR','fs','_pushLogOriginalArchive','savePushGov',
   fn('preservePushLogOriginals')+';return preservePushLogOriginals');
 for(const mode of ['fresh','error','existing','replica','sent','prior','mirror','archive','failed']){
  let saves=0;
  const existing={prior:'main',mirror:'pushlog.json',archive:'pushlog-original-audit.json'}[mode];
  const capture=temp()({retryAfter:0},[],{text:mode==='existing'?'{}':null,error:mode==='error'},()=>mode==='replica',
    ()=>mode==='sent','main',path,'durable',{lstatSync:file=>path.basename(file)===existing?{}:undefined},
    {capture:()=>mode!=='failed'},()=>{saves++;return true;});
  assert.equal(capture([row(0)]),mode!=='failed',mode);
  assert.equal(saves,mode==='fresh'?1:0,mode);
 }
});
