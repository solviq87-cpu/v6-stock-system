'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createDecisionCenterBackground}=require('../src/server/decision-center-background');
const {revokeNoticeAuthority,noticeAuthorityVersion}=require('../src/research/shortline-notice-scheduler');
const next=()=>new Promise(setImmediate);
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const receipt=(capturedAt,reused=false)=>({ok:true,result:{ok:true,status:reused?'already-collected':'admitted',
 code:'600000',day:'2026-11-30',capturedAt,admittedGroups:1,fingerprint:'0'.repeat(64),reused}});
function fixture(options={}){
 const s={now:Date.parse('2026-11-30T16:00:00+08:00'),day:'20261130',primary:true,enabled:true,calls:[]};
 const worker=createDecisionCenterBackground({clock:()=>s.now,enabled:()=>s.enabled,isPrimary:()=>s.primary,
  getAuthorityVersion:noticeAuthorityVersion,
  session:()=>({openDay:true,trading:false,minute:960,day:s.day}),candidates:()=>['600000'],
  collectHistory:async(...args)=>{s.calls.push(args);return {ok:true,result:{status:'admitted'}};},
  collectFinancials:async()=>({ok:false}),...options});
 return {s,worker};
}
test('cloud background archive read cannot resurrect its original role after demotion and promotion',async()=>{
 const held=deferred();let reads=0;
 const {s,worker}=fixture({historyCandidates:()=>++reads===1?held.promise:Promise.resolve([])});
 const running=worker.tick();await next();
 s.primary=false;revokeNoticeAuthority();s.primary=true;
 held.resolve({ok:true,codes:['600001'],coverage:{nextCursor:99}});await running;
 assert.equal(s.calls.length,0,'the old lookup must not launch collection after the role returns');
 assert.equal(worker.status().lastAttempt,null);
 s.now+=60000;await worker.tick();
 assert.equal(s.calls.length,1,'a newly authorized tick still works');
 assert.equal(s.calls[0][0].code,'600000','the rejected lookup did not advance pending history');
});
test('cloud background delayed collector receipt keeps superseded status across a role ABA',async()=>{
 const held=deferred();let calls=0;
 const {s,worker}=fixture({collectHistory:({now})=>++calls===1?held.promise:receipt(now)});
 const running=worker.tick();await next();await worker.tick();assert.equal(calls,1);
 s.primary=false;revokeNoticeAuthority();s.primary=true;
 held.resolve({ok:true,result:{status:'admitted'}});await running;
 assert.equal(worker.status().lastResult.status,'superseded');
 assert.equal(worker.status().lastSuccessAt,null);assert.equal(worker.status().running,false);
 s.now+=15*60000;await worker.tick();assert.equal(calls,2,'revoked success did not poison the success cache');
 assert.equal(worker.status().lastResult.status,'collected');
});
test('cloud background supplies a live original-attempt permission to the actual collector boundary',async()=>{
 const held=deferred();let authorize;
 const {s,worker}=fixture({collectHistory:(payload,options)=>{authorize=options?.authorize;return held.promise;}});
 const running=worker.tick();await next();
 assert.equal(typeof authorize,'function');assert.equal(authorize(),true);
 s.primary=false;revokeNoticeAuthority();s.primary=true;
 assert.equal(authorize(),false,'the original worker commit guard remains revoked after promotion');
 held.resolve({ok:true,result:{status:'admitted'}});await running;
 assert.equal(authorize(),false);assert.equal(worker.status().lastResult.status,'superseded');
});
test('cloud background original-attempt permission expires on session, enablement and wall-clock changes',async()=>{
 for(const change of ['day','disabled','clock']){
  const held=deferred();let authorize;
  const {s,worker}=fixture({collectHistory:(payload,options)=>{authorize=options?.authorize;return held.promise;}});
  const running=worker.tick();await next();assert.equal(typeof authorize,'function');
  if(change==='day'){s.day='20261201';s.now+=86400000;}
  if(change==='disabled')s.enabled=false;
  if(change==='clock')s.now--;
  assert.equal(authorize(),false,change);
  held.resolve({ok:true,result:{status:'admitted'}});await running;
  assert.equal(worker.status().lastResult.status,'superseded');assert.equal(worker.status().lastSuccessAt,null);
 }
});
test('cloud background refuses unknown authority without allocating retries or work',async()=>{
 for(const value of [NaN,-1,null,'0']){
  const {s,worker}=fixture({getAuthorityVersion:()=>value});
  await worker.tick();assert.equal(s.calls.length,0);assert.equal(worker.status().lastAttempt,null);
 }
 const {s,worker}=fixture({getAuthorityVersion:()=>{throw Error('private authority store');}});
 await worker.tick();assert.equal(s.calls.length,0);assert.equal(worker.status().lastAttempt,null);
});
test('cloud background same-role repeated ticks preserve one attempt and useful result',async()=>{
 const held=deferred();let calls=0,authorize;
 const {s,worker}=fixture({collectHistory:(_payload,options)=>{calls++;authorize=options?.authorize;return held.promise;}});
 const running=worker.tick();await next();await Promise.all(Array.from({length:50},()=>worker.tick()));
 assert.equal(calls,1);assert.equal(authorize(),true);held.resolve(receipt(s.now));await running;
 assert.equal(authorize(),false,'completed attempts cannot keep a live permission closure');
 s.now+=60000;await worker.tick();assert.equal(calls,1);assert.equal(worker.status().lastSuccessAt,s.now-60000);
});

function serverFixture({historyCandidates=async()=>[],collectHistory=async()=>({ok:true,result:{status:'admitted'}}),collectFinancials=async()=>({ok:false}),intraday=false}={}){
 const fs=require('node:fs'),vm=require('node:vm'),src=fs.readFileSync(require.resolve('../server'),'utf8');
 const start=src.indexOf('function decisionBackground(){'),end=src.indexOf('\n}\n',start)+2;
 assert.ok(start>=0&&end>start,'load the actual production decisionBackground function');
 const s={now:Date.parse('2026-11-30T16:00:00+08:00'),primary:true,enabled:true,historyCalls:0,financialCalls:0,invalidates:0};
 const ctx={_decisionBackground:null,decisionCenterEnabled:()=>s.enabled,isReplica:()=>!s.primary,researchPrimary:()=>s.primary,
  marketDisplaySession:()=>({openDay:true,trading:intraday,minute:intraday?600:960,day:'20261130'}),S:{candidatePool:['600000'],trendPool:[]},
  shortlineResearchDir:()=>'/synthetic/research',centerHistoryDir:()=>'/synthetic/history',stockObservationOptions:()=>({}),
  decisionFinancialReader:()=>({
   readReady(codes,{now}){
    return {byCode:{},validationByCode:Object.fromEntries(codes.map(code=>[code,
      {status:'ready',asOf:now,completedAt:now,expiresAt:now+60000}])),
     missingByCode:Object.fromEntries(codes.map(code=>[code,'尚无已封存的原始财报回执']))};
   },
   invalidate:()=>s.invalidates++
  }),
  require:id=>{
   if(id==='./src/server/decision-center-background')return {createDecisionCenterBackground:options=>createDecisionCenterBackground({...options,clock:()=>s.now})};
   if(id==='./src/research/shortline-notice-scheduler')return {noticeAuthorityVersion};
   if(id==='./src/server/research-workspace-job')return {runWorkspaceJob:(payload,options)=>{
    if(payload.action==='intelligence-history-pending')return historyCandidates(payload,options);
    s.historyCalls++;return collectHistory(payload,options);
   }};
   if(id==='./src/server/stock-observation-job')return {runStockObservationJob:(payload,options)=>{s.financialCalls++;return collectFinancials(payload,options);}};
   throw Error('unplanned dependency '+id);
  }};
 vm.createContext(ctx);vm.runInContext(src.slice(start,end),ctx);
 const worker=ctx.decisionBackground();assert.equal(worker,ctx.decisionBackground(),'one server-owned background instance');
 return {s,worker};
}
test('cloud actual server wiring rejects pre-demotion archive work after promotion',async()=>{
 const held=deferred();let reads=0;
 const {s,worker}=serverFixture({historyCandidates:()=>++reads===1?held.promise:Promise.resolve([])});
 const running=worker.tick();await next();s.primary=false;revokeNoticeAuthority();s.primary=true;
 held.resolve({ok:true,codes:['600001'],coverage:{nextCursor:77}});await running;
 assert.equal(s.historyCalls,0);assert.equal(worker.status().lastAttempt,null);
 s.now+=60000;await worker.tick();assert.equal(s.historyCalls,1);
});
test('cloud actual server wiring passes the original attempt to the workspace commit guard',async()=>{
 const held=deferred();let authorize;
 const {s,worker}=serverFixture({collectHistory:(payload,options)=>{authorize=options?.authorize;return held.promise;}});
 const running=worker.tick();await next();assert.equal(typeof authorize,'function');assert.equal(authorize(),true);
 s.primary=false;revokeNoticeAuthority();s.primary=true;assert.equal(authorize(),false);
 held.resolve({ok:true,result:{status:'admitted'}});await running;
 assert.equal(authorize(),false);assert.equal(worker.status().lastResult.status,'superseded');
});
test('cloud actual server wiring does not invalidate current financial evidence on a revoked old receipt',async()=>{
 const held=deferred();
 const {s,worker}=serverFixture({intraday:true,collectFinancials:()=>held.promise});
 const running=worker.tick();await next();assert.equal(s.financialCalls,1);
 s.primary=false;revokeNoticeAuthority();s.primary=true;
 held.resolve({ok:false});await running;
 assert.equal(s.invalidates,0);assert.equal(worker.status().lastResult.status,'superseded');
});
