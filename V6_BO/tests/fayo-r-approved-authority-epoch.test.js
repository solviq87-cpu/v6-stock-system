'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createApprovedFactorCache,SCHEMA}=require('../src/server/approved-factor-cache');
const signalDay='2026-11-20',targetDay='2026-11-23';
const time=(day,t)=>Date.parse(day+'T'+t+'+08:00'),now=time(targetDay,'10:00:00');
const deferred=()=>{let resolve;return {promise:new Promise(r=>resolve=r),resolve};};
// Declared synthetic component inputs, never real approval or market evidence.
function report(){
 const modelFingerprint='a'.repeat(64),approvedAt=time(signalDay,'10:00:00');
 return {authority:'fayo-intelligence-research',day:signalDay,factors:{approvedScoring:{status:'ready',factorSchema:SCHEMA,
  day:signalDay,asOf:now,modelVersion:2,modelFingerprint,approvedAt,trainCutoff:time('2026-11-19','23:00:00'),
  trainingLabelKnownAtMax:time('2026-11-19','21:00:00'),canTrade:false,changesOriginalGates:false,
  rows:['600000','600001'].map((code,i)=>({code,day:signalDay,signalDay,targetDay,targetOpenAt:time(targetDay,'09:30:00'),
   calendarKnownAt:time('2026-01-01','00:00:00'),calendarSource:'isolated-calendar',observationAt:time(signalDay,'15:10:00'),
   scoredAt:now,score:(i+1)/100,threshold:0,modelVersion:2,modelFingerprint,sourceCheckId:'isolated-check-'+code,
   factorCount:8,eligibleForNextSession:true,missing:[],canTrade:false}))}}};
}
const calendar={isOpen:day=>[signalDay,targetDay].includes(day)};
const session=()=>({day:'20261123',minute:600});
test('approved factor read started before authority ABA cannot become a current ranking cache',async()=>{
 const entered=deferred(),release=deferred();let authority=0,primary=true;
 const cache=createApprovedFactorCache({clock:()=>now,isPrimary:()=>primary,enabled:()=>true,session,calendar,
  getAuthorityVersion:()=>authority,inputRevision:()=> 'unchanged-research-and-center-config',
  readResearch:async()=>{entered.resolve();await release.promise;return {ok:true,result:report()};}});
 const pending=cache.tick();await entered.promise;primary=false;authority++;primary=true;release.resolve();await pending;
 assert.equal(cache.read({day:targetDay}).rows.length,0);
 assert.equal(cache.read({day:targetDay}).status,'waiting-background-evidence');
});
test('a completed cache cannot survive an unobserved role transition; a fresh read may recover it',async()=>{
 const {rankDecisionCandidates}=await import('../src/core/decision-model.mjs');
 const rows=[{code:'600000',score:90,resonanceScore:1},{code:'600001',score:80,resonanceScore:1}];
 const rank=cache=>rankDecisionCandidates(rows,cache.read({day:targetDay}),{day:targetDay,now});
 let authority=0,reads=0;
 const cache=createApprovedFactorCache({clock:()=>now,isPrimary:()=>true,enabled:()=>true,session,calendar,
  getAuthorityVersion:()=>authority,inputRevision:()=> 'unchanged-research-and-center-config',
  readResearch:async()=>{reads++;return {ok:true,result:report()};}});
 await cache.tick();assert.equal(cache.read({day:targetDay}).rows.length,2);
 assert.deepEqual(rank(cache).map(r=>r.code),['600001','600000']);authority++;
 assert.equal(cache.read({day:targetDay}).rows.length,0);assert.equal(reads,1,'foreground stays memory-only');
 assert.deepEqual(rank(cache).map(r=>r.code),['600000','600001']);
 await cache.tick();assert.equal(cache.read({day:targetDay}).rows.length,2);assert.equal(reads,2);
 assert.deepEqual(rank(cache).map(r=>r.code),['600001','600000']);assert.equal(rows[0].score,90);
});
test('actual approvedFactorCache factory and saveCfg share the existing revocation version',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),os=require('node:os');
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),scheduler=require('../src/research/shortline-notice-scheduler');
 const cfg=source.match(/const saveCfg = \(\) => \{[\s\S]*?\n\};/)[0];
 const factory=source.match(/function approvedFactorCache\(\)\{[\s\S]*?\n\}/)[0];
 const entered=deferred(),release=deferred();let reads=0;
 const context={S:{config:{pushRole:'primary'}},CFG_FILE:'isolated-config',atomicWrite:()=>true,userConfigStore:{persist:()=>1},_diskFail:()=>false,
  _approvedFactorCache:null,centerEvidenceEnabled:()=>true,marketDisplaySession:session,paperAuthorityCalendar:calendar,path,__dirname:os.tmpdir(),
  shortlineResearchDir:()=> 'isolated-unread-path',centerHistoryDir:()=> 'isolated-unread-history',
  isReplica:()=>context.S.config.pushRole==='replica',researchPrimary:()=>context.S.config.pushRole==='primary',
  require:name=>{
   if(name.includes('shortline-notice-scheduler'))return scheduler;
   if(name.includes('approved-factor-cache'))return {approvedFactorInputRevision:()=> 'same-private-input-token',
    createApprovedFactorCache:o=>createApprovedFactorCache({...o,clock:()=>now})};
   if(name.includes('research-workspace-job'))return {runWorkspaceJob:()=>{reads++;entered.resolve();return release.promise;}};
   throw Error('unexpected isolated dependency');
  }};
 vm.createContext(context);vm.runInContext(cfg+'\n'+factory+'\nthis.save=saveCfg;',context);
 const cache=context.approvedFactorCache(),pending=cache.tick();await entered.promise;
 context.S.config.pushRole='replica';context.save();context.S.config.pushRole='primary';context.save();
 release.resolve({ok:true,result:report()});await pending;
 assert.equal(cache.read({day:targetDay}).rows.length,0);assert.equal(reads,1);
 await cache.tick();assert.equal(cache.read({day:targetDay}).rows.length,2);assert.equal(reads,2);
});
