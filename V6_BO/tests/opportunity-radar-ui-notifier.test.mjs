import test from 'node:test';import assert from 'node:assert/strict';
import {createRadarNotifier} from '../public/nova/opportunity-radar.js';
const row=(version,extra={})=>({rootSignalId:'a'.repeat(64),readVersion:String(version),unread:true,focused:false,code:'600001',name:'合成观察',currentValid:true,currentQuoteAt:Date.now()-100,kind:'observed',...extra});
const day=at=>new Date(at+28800000).toISOString().slice(0,10);
const data=items=>({schemaVersion:1,scope:'original-journal-observed-candidates',status:items.length?'observed':'valid-empty',
 day:day(Date.now()),asOf:Date.now(),items,total:items.length,canTrade:false,categories:[],system:{unreadCount:items.length},
 receiver:{status:'available',revision:1,focus:[],preferences:{popup:true,sound:false,desktop:false,minimumPriority:3}}});
test('new material observations and withdrawals alert once, initial history and repeated states never replay',()=>{const seen=[],n=createRadarNotifier(x=>seen.push(x));n.update(data([row(1)]));assert.equal(seen.length,0);n.update(data([row(2)]));n.update(data([row(2)]));assert.equal(seen.length,1);n.update(data([row(3,{kind:'invalid',currentValid:false,invalidAt:Date.now()})]));assert.equal(seen.length,2);n.stop();});
test('expired, malformed and unavailable data cannot produce a new opportunity alert',()=>{const seen=[],n=createRadarNotifier(x=>seen.push(x));n.update(data([]));n.update(data([row(1,{currentQuoteAt:Date.now()-16000})]));n.update(data([null,row(2,{readVersion:null})]));assert.equal(seen.length,0);n.stop();});
test('a batch is bounded and ordinary state reads never request audio or notification permission',()=>{const oldN=globalThis.Notification,oldA=globalThis.AudioContext;let requests=0,audio=0;try{globalThis.Notification={permission:'default',requestPermission(){requests++;}};globalThis.AudioContext=class{constructor(){audio++;}};const seen=[],n=createRadarNotifier(x=>seen.push(x));n.update(data([]));const batch=data(Array.from({length:10},(_,i)=>row(1,{rootSignalId:String(i).repeat(64),code:String(600000+i)})));batch.receiver.preferences.sound=true;batch.receiver.preferences.desktop=true;n.update(batch);n.update(batch);assert.equal(seen.length,3);assert.equal(requests,0);assert.equal(audio,0);n.stop();}finally{globalThis.Notification=oldN;globalThis.AudioContext=oldA;}});
test('cross-day, future, late and partial responses never change the accepted version',t=>{
 const now=Date.parse('2026-12-21T09:55:00+08:00');
 t.mock.method(Date,'now',()=>now);
 const seen=[],n=createRadarNotifier(x=>seen.push(x));
 n.update(data([row(1)]));
 for(const bad of [{day:'2026-12-18'},{asOf:now+1},{asOf:now-1},{status:'partial'},{simulated:true}])
  n.update({...data([row(2)]),...bad});
 assert.deepEqual(seen,[]);
 n.update(data([row(2)]));
 n.update(data([row(3,{kind:'invalid',currentValid:false,invalidAt:now-15001})]));
 n.update(data([row(4,{kind:'waiting'})]));
 assert.equal(seen.length,1);
 n.stop();
});
test('watch entries use the original quote clock, risk withdrawals need no current quote',t=>{
 const now=Date.parse('2026-12-21T09:55:00+08:00');
 t.mock.method(Date,'now',()=>now);
 const seen=[],n=createRadarNotifier(x=>seen.push(x));
 function update(sequence,quoteAt,kind='entered'){
  n.update({...data([]),studyPreferences:{watches:[{name:'条件',id:'a',sequence,end:now+30000,
   log:[{code:'600000',kind,at:now,sequence,quoteAt}]}]}});
 }
 update(1,now);
 update(2,now-15001);
 update(3,now+1);
 update(4,null);
 assert.equal(seen.length,0);
 update(5,now-15000);
 update(6,null,'blocked');
 update(6,null,'blocked');
 assert.equal(seen.length,2);
 n.stop();
});
test('server journal revisions reach only an isolated page callback, including a withdrawal',async t=>{
 const {createOpportunityRadar}=await import('../src/server/opportunity-radar.js');
 const fs=await import('node:fs'),os=await import('node:os'),path=await import('node:path');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'radar-notifier-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 let now=Date.parse('2026-12-02T10:30:00+08:00');
 t.mock.method(Date,'now',()=>now);
 const radar=createOpportunityRadar({root,clock:()=>now,canWrite:()=>true}),seen=[];
 const n=createRadarNotifier(s=>seen.push(s));
 const q=()=>({code:'600001',name:'测试股',price:10,quoteAt:now-500,receivedAt:now,quoteSource:'tencent',
  quoteMode:'public-live-unverified',pct:0,canNotify:true,canTrade:true,volume:100});
 const signal={...q(),ts:now,type:'趋势票',publicMarketDiscovery:true,signalId:'a'.repeat(64),
  evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原策略条件',invalidWhen:'原条件不成立'};
 function read(){
  const frame=radar.view({actor:'edit',day:day(now),quotes:[q()]});
  frame.receiver.preferences.popup=true;
  n.update(frame);
 }
 read();
 now+=1000;
 radar.observe({signals:[signal],quotes:[q()]});
 read();read();
 assert.equal(seen.length,1);
 now+=1000;
 radar.observe({signals:[signal],quotes:[q()],newsReview:()=>({status:'blocked'})});
 read();read();
 assert.equal(seen.length,2);
 assert.match(seen[1],/失效/);
 n.stop();
});
test('even a quote less than fifteen seconds old cannot cross the Shanghai day boundary',t=>{
 const now=Date.parse('2026-12-22T00:00:02+08:00');
 t.mock.method(Date,'now',()=>now);
 const seen=[],n=createRadarNotifier(s=>seen.push(s));
 n.update(data([]));
 n.update(data([row(1,{currentQuoteAt:now-3000})]));
 assert.deepEqual(seen,[]);
 n.update(data([row(2,{currentQuoteAt:now-1000})]));
 assert.equal(seen.length,1);
 n.stop();
});
