import test from 'node:test';
import assert from 'node:assert/strict';
import {closedPoolArchiveState as state,verifiedEmptyPool,emptyPoolOutcome} from '../public/nova/market.js';
const friday='20261211';
test('old archives are historical even when their original scope declared complete and empty',()=>{
 assert.deepEqual(state({snapshotDay:'20261207',completeForScope:true,count:0},friday),{state:'historical',day:'2026-12-07'});
 assert.equal(state({snapshotDay:'2026-12-07',items:[{code:'600000'}]},friday).state,'historical');
});
test('current close, live results, and unverifiable dates remain separate',()=>{
 assert.equal(state({snapshotDay:'2026-12-11',count:0},friday).state,'same-session');
 assert.equal(state({items:[{code:'600000'}]},null).state,'live');
 assert.equal(state({isSnapshot:true,snapshotDay:'20261207'},null).state,'undated');
 assert.equal(state({count:0},friday).state,'undated');
 assert.equal(state({snapshotDay:friday,freezeUnavailable:true},friday).state,'unavailable');
 assert.equal(state({snapshotDay:'20261214'},friday).state,'date-conflict');
});
test('noncanonical or nonexistent archive dates can never validate a complete zero or masquerade as history',()=>{
 for(const bad of ['2026-02-30','20260230','20261211-unknown','2026/12/11',20261211,'2026-00-10','2026-13-11']){
  const data={snapshotDay:bad,completeForScope:true,count:0};
  assert.equal(state(data,friday).state,'date-conflict',String(bad));
  assert.equal(state(data,null).state,'date-conflict',String(bad));
 }
 assert.equal(state({snapshotDay:friday,completeForScope:true,count:0},'2026-02-30').state,'date-conflict');
});

test('Nova and Muse need explicit dated evidence before describing an empty scope',()=>{
 const receipt={snapshotDay:friday,count:0,items:[],completeForScope:true,snapshotRetained:true};
 const empty=(patch,key='auction',target=friday)=>{
  const data={...receipt,...patch};
  return verifiedEmptyPool(data,key,state(data,target));
 };
 assert.equal(empty({}),false);
 assert.equal(empty({ran:true,judged:true}),true);
 for(const patch of [{completeForScope:undefined},{count:undefined},{items:undefined},{items:[{}]},
  {hasMore:true},{boardFallback:true},{completeForBoard:false},{snapshotDay:'20261210'},
  {snapshotDay:null},{status:'partial'},{ok:false},{totalScanned:0},{freezeUnavailable:true},
  {scanCoverage:{zeroHitsVerified:false}},{scanCoverage:{reportedHits:1}}]){
  assert.equal(empty({ran:true,judged:true,...patch}),false,JSON.stringify(patch));
 }
 assert.equal(empty({},'quant'),false);
 assert.equal(empty({scanCoverage:{zeroHitsVerified:true}},'quant'),false);
 assert.equal(empty({scanCoverage:{zeroHitsVerified:true,completeForScope:false}},'quant'),false);
});

test('a missing pool, an incomplete scan and an explicitly evaluated zero remain distinct',()=>{
 const classify=patch=>{
  const data={snapshotDay:friday,items:[],...patch};
  return emptyPoolOutcome(data,'auction',state(data,friday)).state;
 };
 assert.equal(classify({}),'unjudged');
 assert.equal(classify({ran:false}),'not-run');
 assert.equal(classify({status:'not-run',ran:true}),'unjudged');
 assert.equal(classify({status:'not-ready'}),'unjudged');
 const zero={count:0,ran:true,judged:true,completeForScope:true,totalScanned:36};
 assert.equal(classify(zero),'zero-hit');
 for(const change of [{ran:false},{judged:false},{stale:true},{rows:[{}]},{nextCursor:'later'},
  {undecided:1},{missingInputs:null},{withoutInputs:4},{pending:true},{evaluated:0},{status:'error'}]){
  assert.equal(classify({...zero,...change}),'unjudged');
  assert.equal(classify({...zero,scanCoverage:change}),'unjudged');
 }
});

test('pool-specific unresolved counts override generic empty or idle summaries',()=>{
 const classify=(key,patch)=>{
  const data={snapshotDay:friday,items:[],count:0,...patch};
  return emptyPoolOutcome(data,key,state(data,friday)).state;
 };
 const done={ran:true,judged:true,completeForScope:true};
 for(const [key,detail] of [
  ['intraday',{momentumScope:{undetermined:164,qualified:0,zeroHitsVerified:false}}],
  ['wash',{washCoverage:{unjudged:2,matched:0,judged:3}}],
  ['auction',{undetermined:1}]
 ]){
  assert.equal(classify(key,{...done,...detail}),'unjudged');
  assert.equal(classify(key,{ran:false,...detail}),'unjudged');
 }
 assert.equal(classify('wash',{...done,washCoverage:{unjudged:0,matched:0,judged:3}}),'zero-hit');
});

test('retained shortline feedback stays on the original day and fails closed on inconsistent metrics',async()=>{
 const {retainedShortline}=await import('../public/nova/market.js');
 const at=Date.parse('2026-12-11T10:30:00+08:00');
 const original={marketFrozen:true,snapshotRetained:true,freezeUnavailable:false,canTrade:false,canNotify:false,
  liveCertified:false,snapshotDay:friday,generatedAt:at,snapshotCapturedAt:at+300,
  screening:{bound:false},cycle:{stage:'修复期'},timing:{note:'未知'},strongPositiveRate:0,
  evidence:{source:'s',scope:'a',priorDay:'2026-12-10',day:'2026-12-11',receivedAt:at-5,priorKnownAt:at-20,
   priorCount:3,currentCount:1,continued:[]}};
 const valid=x=>retainedShortline(x,state(x,'20261214'),at+400);
 assert.ok(valid(original));
 for(const patch of [{snapshotDay:'20261212'},{generatedAt:at+301},{strongPositiveRate:null},{freezeUnavailable:true},
    {canTrade:true},{evidence:{...original.evidence,priorCount:0}},{evidence:{...original.evidence,continued:['600000']}}])
  assert.equal(valid({...original,...patch}),false);
});
