'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {candidateCurrent}=require('../src/core/candidate-entry-receipt');
const {reviewQuoteSnapshotFields}=require('../src/core/recommendation-evidence-review');
const day='2026-11-06',now=Date.parse(day+'T10:00:00+08:00');
const version='9'.repeat(64);
const quote={code:'600000',name:'隔离标的',quoteAt:now-1000,receivedAt:now-500,
 quoteSource:'tencent',tradeDate:day,price:10,canTrade:true,canNotify:true};
const state={stocksVersion:version,stocksAt:now-100,candidateScanReceipt:{day,receivedAt:now-100,
 finishedAt:now-20,snapshotVersion:version}};
const project=q=>({code:q.code,name:q.name,price:q.price,...reviewQuoteSnapshotFields(q,now)});
test('preselection and fill independently enforce the original scan and the first expiring nested receipt',async()=>{
 const c=project({...quote,validUntil:now+1000,quality:{validUntil:now},feed:{expiresAt:now+100}});
 assert.equal(c.validUntil,now);
 assert.ok(candidateCurrent(c,now,state));
 assert.equal(candidateCurrent(c,now+1,state),false);
 for(const patch of [{scanVersion:'a'.repeat(64)},{scanFinishedAt:now-1},{quoteAvailableAt:now-99},
   {canOpen:false},{symbol:'000001'},{riskBlocked:true},{cap:'空仓'},{quality:{canNotify:false}}]){
  assert.equal(candidateCurrent({...c,...patch},now,state),false,JSON.stringify(patch));
 }
 for(const patch of [{day:'2026-11-05'},{receivedAt:now-1},{finishedAt:now+1},{snapshotVersion:'2'.repeat(64)}])
  assert.equal(candidateCurrent(c,now,{...state,candidateScanReceipt:{...state.candidateScanReceipt,...patch}}),false);
 for(const path of ['../src/core/system-pick-rules.mjs','../public/nova/system-picks.mjs']){
  const picker=await import(path);
  assert.equal(picker.systemPickDay(c,day,now),day);
  assert.equal(picker.systemPickDay(c,day,now+1),null);
  assert.equal(picker.systemPickDay({...c,feed:{symbol:quote.code}},day,now),day);
  assert.equal(picker.systemPickDay({...c,feed:{canNotify:false}},day,now),null);
  assert.equal(picker.eligiblePick(project({...quote,delayed:true})),false);
 }
});
test('instant timeout keeps an explicit base observation without restoring instant authority',()=>{
 const stale={...quote,quoteAt:now-18000,quoteFreshness:'stale',quoteMissingReason:'stale',
   canNotify:false,canTrade:false,baseAnalysisAllowed:true};
 const c=project(stale);
 assert.equal(c.canTrade,false);assert.equal(c.canNotify,false);
 assert.ok(candidateCurrent(c,now,state));
 assert.equal(candidateCurrent(c,now+600000,state),false);
 for(const bad of [{feed:{revoked:true}},{feed:{canNotify:false}},{withdrawn:true},{firstKnownAt:now+1},
    {quality:{validUntil:now-1}},{baseAnalysisAllowed:false}]){
  assert.equal(candidateCurrent(project({...stale,...bad}),now,state),false,JSON.stringify(bad));
 }
});

test('an upstream holding or risk veto is counted before ranking, without projecting private details',()=>{
 const {prescreenCandidates}=require('../src/core/candidate-scan-coverage');
 for(const patch of [{heldRecord:{cost:9,shares:100}},{canOpen:false},{tradeStatus:'halted'},
  {quoteScreeningVeto:true},{currentSourceConfirmed:false},{riskBlocked:true},{isST:true},
  {decisionReview:{action:'sell'}},{blacklisted:true},{bad:true},{cap:'空仓'}]){
  const source={...quote,...patch,turnover:1},c=project(source);
  assert.equal(c.quoteScreeningVeto,true,JSON.stringify(patch));
  for(const key of ['heldRecord','blacklisted','decisionReview','shares','cost'])assert.ok(!Object.hasOwn(c,key));
  assert.equal(candidateCurrent(c,now,state),false);
  const screen=prescreenCandidates([source],{baseAt:now,sourceAt:state.stocksAt,tradeDay:day,
   isJunkName:()=>false,listedDaysAgo:()=>100,capTooSmall:()=>false});
  assert.equal(screen.exclusions['source-risk-exclusion'],1);
  assert.equal(screen.set.size,0);
 }
});
