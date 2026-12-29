import test from 'node:test';
import assert from 'node:assert/strict';
import {missingLocalMarket} from '../public/nova/market-evidence.js';
const day='2026-12-29',now=Date.parse(day+'T11:23:30+08:00');
const state={authenticated:true,sessionRole:'edit',snapshotSchemaVersion:1,stocksAt:0,now,trading:true,
 localMarket:{syncEnabled:false,reviewConfigured:false},marketClock:{day,trading:true,openDay:true}};
const byBoard={'沪市主板':4,'深市主板':5,'创业板':3,'科创板':2,'北交所':1};
const listing={day,byBoard,changes:{status:'no-prior-archive'},receivedAt:now-45000,listed:15,sha256:'b'.repeat(64),
 identity:{verifiedMembership:true,archiveCount:5}};
const read=(patch={},listingPatch={})=>missingLocalMarket({...state,...patch,exchangeListing:{...listing,...listingPatch}},patch.now??now);
test('MD02 MD13 a verified same-day roster on an empty device is not a quote or measured scan denominator',()=>{
 for(const c of ['no-prior-archive','reconciled']){
  const gap=read({},{changes:{status:c}});
  assert.match(gap.detail,/沪深北名册 15 只/);
  assert.match(gap.detail,/报价覆盖待核/);
  assert.match(gap.detail,/无法判定选股命中数/);
  assert.equal(gap.from,listing.receivedAt);assert.equal(gap.target,day);
  for(const k of ['expectedListed','quoteAt','count','canTrade','price','quotes','currentQuote','coverage'])assert.equal(gap[k],undefined);
  assert.equal(gap.detail.includes(listing.sha256),false);
 }
 const lunch=read({trading:false,now:Date.parse(day+'T11:30:00+08:00'),
   marketClock:{day,trading:false,openDay:true,nextOpenAt:Date.parse(day+'T13:00:00+08:00')}});
 assert.equal(lunch.session,'午休');assert.match(lunch.detail,/沪深北名册 15 只/);
 assert.equal(lunch.from,Date.parse(day+'T11:30:00+08:00'));
});
test('MD02 no current roster claim with incomplete, inconsistent, future or pending identity',()=>{
 for(const patch of [{day:'2026-12-28'},{listed:16},{listed:0},{byBoard:null},{byBoard:{...byBoard,other:2}},
  {byBoard:{...byBoard,'北交所':0,'深市主板':6}},{byBoard:{...byBoard,'创业板':'3'}},
  {receivedAt:now+1},{receivedAt:now-86400000},{sha256:'missing'},{changes:{status:'differences-pending'}},
  {changes:{status:'prior-unverified'}},{changes:null},{identity:{verifiedMembership:true,archiveCount:4}},
  {identity:{verifiedMembership:false,archiveCount:5}},{quotes:{}},{reportedListed:20}]){
  const gap=read({},patch);
  assert.doesNotMatch(gap.detail,/沪深北名册/);assert.match(gap.detail,/暂无行情/);
 }
 for(const patch of [{authenticated:false},{sessionRole:'view'},{stocksAt:now}])assert.equal(read(patch),null);
});
