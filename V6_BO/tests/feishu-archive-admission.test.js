'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createFeishuArchiveAdmission,readArchivedFeishuAdmission}=require('../src/server/feishu-archive-admission');
const {createPushLogArchive}=require('../src/server/pushlog-original-archive');
const START=Date.parse('2026-12-11T14:00:00Z'),ID='a'.repeat(32);
function fixture(){const rows=[];let at=START;const state={rows,at:()=>at,advance:n=>{at+=n;}};
 state.capture=items=>{rows.push(...structuredClone(items));return true;};
 state.new=extra=>createFeishuArchiveAdmission({capture:items=>state.capture(items),text:'isolated ordinary notice',id:ID,clock:()=>at,
  binding:{recipientClass:'private',capturedAt:START,channelRevision:0,authorityRevision:0,authorityEpoch:0,secret:'fixture-secret',webhook:'fixture-hook'},...extra});return state;}
test('a real private archive preserves queue, reservation and receipt; recovery does not claim receiver delivery',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-admission-originals-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const archive=createPushLogArchive(path.join(dir,'originals.json')),f=fixture();f.capture=items=>archive.capture(items);
 const a=f.new(),hooks=a.wrapOptions();assert.equal(hooks.onQueued({queuedAt:START}),true);
 assert.equal(hooks.beforeSend(),true);assert.equal(a.transportStarting(),true);assert.deepEqual(a.attemptResult(true,'ok'),{ok:true,msg:'ok'});
 assert.deepEqual(a.settle(true,'ok'),{ok:true,msg:'ok'});
 const rows=archive.read({limit:500}).events.flatMap(e=>e.records.map(x=>x.record)),summary=readArchivedFeishuAdmission(rows,ID);
 assert.equal(summary.status,'accepted');assert.equal(summary.receiverConfirmed,false);assert.equal(summary.canRetry,false);
 assert.equal(rows.some(r=>r.extra.deliveryReservation.channelRevision!==0),false);
 assert.doesNotMatch(JSON.stringify(rows),/fixture-secret|fixture-hook/);
});
test('unsettled queue and dispatch reservations remain unknown across a recovery read',()=>{
 const f=fixture(),a=f.new(),hooks=a.wrapOptions();hooks.onQueued({queuedAt:START});
 assert.equal(readArchivedFeishuAdmission(f.rows,ID).status,'unknown');hooks.beforeSend();
 const result=readArchivedFeishuAdmission(f.rows,ID);assert.equal(result.status,'unknown');assert.equal(result.canSend,false);assert.equal(result.canRetry,false);
});
test('new dispatches cannot retry, while historical interrupted retries stay unconfirmed',()=>{
 const f=fixture(),a=f.new(),hooks=a.wrapOptions();hooks.onQueued({queuedAt:START});hooks.beforeSend();a.transportStarting();
 a.attemptResult(false,'HTTP 429 too many requests');f.advance(1500);
 assert.equal(hooks.beforeSend().ok,false);assert.equal(a.transportStarting(),false);
 const original=readArchivedFeishuAdmission(f.rows,ID);
 assert.equal(original.status,'rejected');assert.equal(original.attemptCount,1);assert.equal(original.canRetry,false);
 const legacy=structuredClone(f.rows[1]);
 Object.assign(legacy.extra.deliveryReservation,{sequence:4,attemptNo:2,at:f.at()});
 const history=readArchivedFeishuAdmission([...f.rows,legacy],ID);
 assert.equal(history.ok,true);assert.equal(history.status,'unknown');assert.equal(history.canRetry,false);
 for(const recipientClass of ['public','email']){
  assert.throws(()=>f.new({binding:{capturedAt:START,recipientClass}}),/invalid notification archive admission/);
  const previous=structuredClone(f.rows);
  for(const r of previous)r.extra.deliveryReservation.recipientClass=recipientClass;
  assert.equal(readArchivedFeishuAdmission(previous,ID).status,'rejected');
 }
});
test('a callback claiming acceptance without an actual persisted transport receipt cannot manufacture success',()=>{
 const f=fixture(),a=f.new(),hooks=a.wrapOptions();hooks.onQueued({queuedAt:START});
 const result=a.settle(true,'ok');assert.equal(result.ok,false);assert.match(result.msg,/送达结果未知/);
 assert.notEqual(readArchivedFeishuAdmission(f.rows,ID).status,'accepted');
});
test('an unsaved actual receipt keeps its durable reservation and never reports safe retry or acceptance',()=>{
 const f=fixture(),a=f.new(),hooks=a.wrapOptions();hooks.onQueued({queuedAt:START});hooks.beforeSend();a.transportStarting();
 f.capture=()=>{throw Error('isolated write refusal');};const result=a.attemptResult(true,'ok');
 assert.equal(result.ok,false);assert.match(result.msg,/送达结果未知/);
 assert.match(a.settle(result.ok,result.msg).msg,/送达结果未知/);assert.equal(readArchivedFeishuAdmission(f.rows,ID).status,'unknown');
 assert.equal(hooks.beforeSend().ok,false);
});
test('the original authority check runs once after persistence, so archival delay cannot freeze an old approval',()=>{
 const f=fixture(),a=f.new();let checks=0;
 const hooks=a.wrapOptions({beforeSend(){checks++;return {ok:false,why:'isolated current authority revoked'};}});
 hooks.onQueued({queuedAt:START});f.capture=items=>{f.advance(16000);f.rows.push(...structuredClone(items));return true;};
 assert.equal(hooks.beforeSend().ok,false);assert.equal(checks,1);
});
test('recovery rejects absent reservation, changed authority, and a fabricated receipt stage',()=>{
 const f=fixture(),a=f.new(),hooks=a.wrapOptions();hooks.onQueued({queuedAt:START});
 const forged=structuredClone(f.rows[0]);Object.assign(forged.extra.deliveryReservation,{sequence:2,phase:'receipt',attemptNo:3,gatewayStatus:'accepted'});
 assert.equal(readArchivedFeishuAdmission([...f.rows,forged],ID).ok,false);
 hooks.beforeSend();const changed=structuredClone(f.rows);changed[1].extra.deliveryReservation.authorityEpoch=9;
 assert.equal(readArchivedFeishuAdmission(changed,ID).ok,false);
});
test('an uncertain or accepted attempt cannot obtain an additional durable dispatch reservation',()=>{
 for(const [ok,msg]of [[false,'送达结果未知：isolated timeout'],[true,'ok']]){
  const f=fixture(),a=f.new(),hooks=a.wrapOptions();hooks.onQueued({queuedAt:START});hooks.beforeSend();a.transportStarting();a.attemptResult(ok,msg);
  assert.equal(hooks.beforeSend().ok,false);
 }
});

test('missing, ambiguous and server-error responses cannot become definite rejection or retry authority',()=>{
 for(const msg of ['',undefined,'HTTP 500 service unavailable','未确认：isolated','回执内容矛盾']){
  const f=fixture(),a=f.new(),hooks=a.wrapOptions();hooks.onQueued({queuedAt:START});hooks.beforeSend();a.transportStarting();a.attemptResult(false,msg);
  assert.equal(readArchivedFeishuAdmission(f.rows,ID).status,'unknown');assert.equal(hooks.beforeSend().ok,false);
 }
});
test('a refused current authority cannot start transport and a transport attempt cannot start twice',()=>{
 const f=fixture(),a=f.new(),hooks=a.wrapOptions({beforeSend:()=>({ok:false,why:'revoked'})});hooks.onQueued({queuedAt:START});hooks.beforeSend();
 assert.equal(a.transportStarting(),false);
 const g=fixture(),b=g.new(),allowed=b.wrapOptions();allowed.onQueued({queuedAt:START});allowed.beforeSend();assert.equal(b.transportStarting(),true);assert.equal(b.transportStarting(),false);
});
test('daily-report recovery consumes the durable original reservation after projection failure without inventing delivery',t=>{
 const {archivedDailyReportHold}=require('../src/server/feishu-archive-admission');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-daily-reservation-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'originals.json'),archive=createPushLogArchive(file),f=fixture();f.capture=items=>archive.capture(items);
 const a=f.new(),hooks=a.wrapOptions();hooks.onQueued();hooks.beforeSend();a.transportStarting();f.capture=()=>false;
 assert.match(a.attemptResult(true,'ok').msg,/送达结果未知/);
 const restarted=createPushLogArchive(file),dayOf=at=>new Date(at+28800000).toISOString().slice(0,10);
 const result=archivedDailyReportHold(restarted,{matches:title=>title==='isolated ordinary notice',day:dayOf(START),dayOf,isOutRecord:()=>false});
 assert.equal(result,true);assert.equal(archivedDailyReportHold(restarted,{matches:()=>true,day:'2026-12-12',dayOf,isOutRecord:()=>false}),false);
 const source=fs.readFileSync(require.resolve('../server'),'utf8'),start=source.indexOf('function pushedToday('),end=source.indexOf('\n}\n',start)+2;
 const log=Object.defineProperty([],'archivedToday',{value:(re,day)=>archivedDailyReportHold(restarted,{matches:title=>re.test(title),day,dayOf,isOutRecord:()=>false})});
 const check=new Function('PUSH_LOG','todayStr','pushLogCoversToday','_pushLogCapWarnDate','dataCapOf','pushIsOutStatus','dayKeyOf','console',source.slice(start,end)+';return pushedToday')
  (log,()=>dayOf(START),()=>true,'',()=>500,()=>false,dayOf,{error(){},warn(){}});
 assert.equal(check(/isolated ordinary notice/),true);assert.equal(check(/other daily module/),false);assert.equal(log.length,0);
});
test('only a dispatched daily report consumes the attempt, including explicit gateway refusal',t=>{
 const {archivedDailyReportHold}=require('../src/server/feishu-archive-admission');
 for(const rejected of [false,true]){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-daily-known-state-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const archive=createPushLogArchive(path.join(dir,'originals.json')),f=fixture();f.capture=items=>archive.capture(items);const a=f.new(),hooks=a.wrapOptions();hooks.onQueued();
  if(rejected){hooks.beforeSend();a.transportStarting();a.attemptResult(false,'HTTP 400 invalid request');a.settle(false,'HTTP 400 invalid request');}
  assert.equal(archivedDailyReportHold(archive,{matches:()=>true,day:'2026-12-11',dayOf:()=> '2026-12-11',isOutRecord:()=>false}),rejected);
 }
});
