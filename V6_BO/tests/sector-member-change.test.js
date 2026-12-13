'use strict';
// DTL 原09.i/19.a/20.a/30.d/47.c/49.c：板块五日成员变化披露。
// 成员变化不再整板 unknown，但正式 frozen-set/stableFive 语义不放宽：
// 变化窗口只能描述并披露 entrant/leaver 与 common/union 分母，
// 不能冒充 five-session-broad-strength、persistent 或 mainlineCandidate。
const test=require('node:test'),assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {bridgeExistingMarketSector,legacySectorProjection,memberListFreeProjection}=
 require('../src/core/sector-breadth-market-bridge');
const {evaluateSectorRotation:evaluate,prepareSectorRotationResearch}=
 require('../src/strategy/sector-rotation-history');
const dates=['2026-11-04','2026-11-05','2026-11-06','2026-11-09','2026-11-10'];
const end=Date.parse('2026-11-10T10:04:00+08:00');
const baseMembers=['600001','600002','600003','600004','600005'];
function make(day,{members=baseMembers,version='stable-membership-v1'}={}){
 const observed=Date.parse(day+'T10:03:00+08:00'),start=observed-60000;
 const stocks=[],sectors=[];
 const groups=[members,['600101','600102','600103','600104','600105'],
  ['600201','600202','600203','600204','600205']];
 const pct=[4,-2,-1];
 groups.forEach((group,j)=>{
  group.forEach((code,i)=>stocks.push({code,pctChange:pct[j]+i*.1,
   vendorQuoteAt:observed-5000}));
  sectors.push({code:'BK'+(j+1),name:['强势板块','基准板块','疲弱板块'][j],
   category:'industry',memberCount:group.length,members:group});
 });
 const snapshot={date:day,source:'eastmoney-clist-unverified-live',
  universeSize:stocks.length,startedAt:new Date(start).toISOString(),
  retrievedAt:new Date(observed).toISOString(),stocks};
 const membership={schemaVersion:1,source:'imported',
  provider:'licensed-industry-versioned',classificationVersion:version,
  tradeDate:day,observedAt:start-60000,sectors};
 const b=bridgeExistingMarketSector(snapshot,membership,{asOf:observed});
 assert.equal(b.status,'imported-unverified',b.reason);
 return {schemaVersion:1,mode:'dated-sector-research-only',status:b.status,
  tradeDate:day,observedAt:b.observedAt,knownAt:b.observedAt+1000,data:b,
  reason:null,canTrade:false,verifiedLive:false,weightsChanged:false};
}
const swapped=['600001','600002','600003','600004','600099'];
const swapRecords=()=>dates.map((d,i)=>make(d,{members:i<2?baseMembers:swapped}));
const bk1=r=>r.sectors.find(x=>x.code==='BK1');

test('bridge seals and discloses the sorted member list; historical forms strip cleanly',()=>{
 const r=make(dates[0]),row=r.data.study.sectors.find(x=>x.code==='BK1');
 assert.deepEqual(row.members,baseMembers);
 assert.equal(row.memberSetHash,crypto.createHash('sha256')
  .update(JSON.stringify(baseMembers)).digest('hex'));
 const hashOnly=memberListFreeProjection(r.data);
 assert.equal(hashOnly.study.sectors[0].members,undefined);
 assert.match(hashOnly.study.sectors[0].memberSetHash,/^[a-f0-9]{64}$/);
 const legacy=legacySectorProjection(r.data);
 assert.equal(legacy.study.sectors[0].members,undefined);
 assert.equal(legacy.study.sectors[0].memberSetHash,undefined);
});

test('five-session member swap is described with entrant/leaver and common/union denominators',()=>{
 const records=swapRecords(),before=JSON.stringify(records);
 const r=evaluate(records,{tradeDates:dates,asOf:end});
 const five=bk1(r).fiveSession;
 assert.equal(r.status,'imported-unverified');
 assert.equal(five.status,'descriptive-unverified');
 assert.equal(five.label,'five-session-membership-changed');
 assert.equal(five.membershipIdentityStatus,'membership-changed-disclosed');
 const change=five.membershipChange;
 assert.equal(change.changed,true);
 assert.equal(change.basis,'disclosed-members');
 assert.equal(change.commonCount,4);
 assert.equal(change.unionCount,6);
 assert.equal(change.commonShareOfUnionPct,66.667);
 assert.deepEqual(change.memberCounts,[5,5,5,5,5]);
 assert.deepEqual(change.entrantsSinceFirst,['600099']);
 assert.deepEqual(change.leaversSinceFirst,['600005']);
 const moved=change.transitions.filter(t=>t.entrants.length||t.leavers.length);
 assert.equal(moved.length,1);
 assert.deepEqual(moved[0],{from:dates[1],to:dates[2],entrants:['600099'],
  leavers:['600005'],commonCount:4,unionCount:6});
 assert.equal(five.observations.length,5);
 assert.ok(five.observations.every(o=>o.memberCount===5&&o.observedCoveragePct===100));
 // Other sectors and the stable three-session tail are unaffected.
 assert.equal(bk1(r).threeSession.membershipIdentityStatus,'matching-frozen-set');
 assert.equal(r.sectors.find(x=>x.code==='BK2').fiveSession.label,'five-session-mixed');
 assert.equal(r.evaluatedFiveSession,3);
 assert.equal(r.evaluatedFiveSessionMembershipChanged,1);
 assert.equal(r.canTrade,false);assert.equal(r.weightsChanged,false);
 // Repeat execution is deterministic and never mutates the archives.
 assert.deepEqual(evaluate(records,{tradeDates:dates,asOf:end}),r);
 assert.equal(JSON.stringify(records),before);
});

test('member growth and classification-version change disclose instead of discarding the sector',()=>{
 const grown=dates.map((d,i)=>make(d,{members:i<4?baseMembers:[...baseMembers,'600099']}));
 const five=bk1(evaluate(grown,{tradeDates:dates,asOf:end})).fiveSession;
 assert.equal(five.status,'descriptive-unverified');
 assert.deepEqual(five.membershipChange.memberCounts,[5,5,5,5,6]);
 assert.equal(five.membershipChange.commonCount,5);
 assert.equal(five.membershipChange.unionCount,6);
 assert.deepEqual(five.membershipChange.entrantsSinceFirst,['600099']);
 assert.deepEqual(five.membershipChange.leaversSinceFirst,[]);

 const versioned=dates.map((d,i)=>make(d,{version:i<4?'v1':'v2'}));
 const vf=bk1(evaluate(versioned,{tradeDates:dates,asOf:end})).fiveSession;
 assert.equal(vf.status,'descriptive-unverified');
 assert.equal(vf.label,'five-session-membership-changed');
 assert.deepEqual(vf.membershipChange.classificationVersions,['v1','v2']);
 assert.deepEqual(vf.membershipChange.entrantsSinceFirst,[]);
 assert.notEqual(vf.membershipIdentityStatus,'matching-frozen-set');
});

test('changed basket never becomes persistent or a mainline candidate',()=>{
 const prepared=prepareSectorRotationResearch(
  {records:swapRecords(),tradeDates:dates},end);
 assert.equal(prepared.status,'descriptive-unverified',prepared.reason);
 const phase=prepared.phases.find(x=>x.code==='BK1');
 assert.ok(phase,'stable three-session tail still yields a phase');
 assert.equal(phase.fiveSessionPersistent,false);
 assert.equal(phase.mainlineCandidate,false);
 assert.notEqual(phase.phase,'persistent');
 assert.equal(phase.fiveSessionMembershipChange.changed,true);
 assert.deepEqual(phase.fiveSessionMembershipChange.entrantsSinceFirst,['600099']);
 const stable=prepareSectorRotationResearch(
  {records:dates.map(d=>make(d)),tradeDates:dates},end);
 assert.equal(stable.phases.find(x=>x.code==='BK1').fiveSessionPersistent,true);
});

test('unnamed membership change stays unknown with partial disclosure, never fabricated names',()=>{
 const hashOnly=swapRecords();
 for(const r of hashOnly)for(const s of r.data.study.sectors)delete s.members;
 const five=bk1(evaluate(hashOnly,{tradeDates:dates,asOf:end})).fiveSession;
 assert.equal(five.status,'unknown');
 assert.equal(five.reason,'membership-identity-changed');
 assert.equal(five.membershipChange.changed,true);
 assert.equal(five.membershipChange.basis,'member-list-unavailable');
 assert.equal(five.membershipChange.commonCount,null);
 assert.equal(five.membershipChange.entrantsSinceFirst,null);
 assert.equal(five.membershipChange.transitions,null);

 const countOnly=dates.map(d=>make(d));
 for(const r of countOnly)for(const s of r.data.study.sectors)delete s.members;
 countOnly[0].data.study.sectors[0].memberCount=6;
 const cf=bk1(evaluate(countOnly,{tradeDates:dates,asOf:end})).fiveSession;
 assert.equal(cf.status,'unknown');
 assert.equal(cf.reason,'membership-version-or-size-changed');
 assert.deepEqual(cf.membershipChange.memberCounts,[6,5,5,5,5]);
});

test('identity conflicts are invalid, not membership changes',()=>{
 const tampered=swapRecords();
 tampered[4].data.study.sectors[0].members=['600001','600002','600003','600004','600777'];
 const tf=bk1(evaluate(tampered,{tradeDates:dates,asOf:end})).fiveSession;
 assert.equal(tf.status,'unknown');
 assert.equal(tf.reason,'invalid-membership-identity');

 const duplicate=dates.map(d=>make(d));
 duplicate[4].data.study.sectors[0].members=
  ['600001','600001','600003','600004','600005'];
 delete duplicate[4].data.study.sectors[0].memberSetHash;
 assert.equal(bk1(evaluate(duplicate,{tradeDates:dates,asOf:end}))
  .fiveSession.reason,'invalid-membership-identity');

 const shortList=dates.map(d=>make(d));
 shortList[4].data.study.sectors[0].members=baseMembers.slice(0,4);
 assert.equal(bk1(evaluate(shortList,{tradeDates:dates,asOf:end}))
  .fiveSession.reason,'invalid-membership-identity');
});

test('unsealed disclosed set is described but never upgraded to frozen-set semantics',()=>{
 const records=dates.map(d=>make(d));
 for(const r of records)for(const s of r.data.study.sectors)delete s.memberSetHash;
 const five=bk1(evaluate(records,{tradeDates:dates,asOf:end})).fiveSession;
 assert.equal(five.status,'descriptive-unverified');
 assert.equal(five.membershipIdentityStatus,'matching-disclosed-set-unsealed');
 assert.equal(five.membershipChange.commonCount,5);
 assert.equal(five.membershipChange.unionCount,5);
 const prepared=prepareSectorRotationResearch({records,tradeDates:dates},end);
 assert.equal(prepared.phases.find(x=>x.code==='BK1'),undefined,
  'phase projection still requires the sealed frozen set');
});

test('partial disclosure with differing disclosed sets fails closed, not changed:false',()=>{
 const records=swapRecords();
 // Undisclose the last two days entirely (no list, no hash): the disclosed
 // subset (base,base,swapped) already proves a change.
 for(const i of [3,4]){const row=records[i].data.study.sectors.find(x=>x.code==='BK1');
  delete row.members;delete row.memberSetHash;}
 const five=bk1(evaluate(records,{tradeDates:dates,asOf:end})).fiveSession;
 assert.equal(five.status,'unknown');
 assert.equal(five.reason,'membership-identity-changed');
 assert.equal(five.membershipChange.changed,true);
 assert.equal(five.membershipChange.basis,'partial-member-list');
 assert.equal(five.membershipChange.disclosedDays,3);
 assert.equal(five.membershipChange.commonCount,null);
 assert.notEqual(five.label,'five-session-broad-strength');
});
test('partial equal disclosure without sealed hash is changed:null, never false',()=>{
 const records=dates.map(d=>make(d));
 for(const i of [3,4]){const row=records[i].data.study.sectors.find(x=>x.code==='BK1');
  delete row.members;delete row.memberSetHash;}
 const five=bk1(evaluate(records,{tradeDates:dates,asOf:end})).fiveSession;
 assert.equal(five.membershipChange.changed,null);
 assert.equal(five.membershipChange.basis,'partial-member-list');
 assert.equal(five.membershipChange.disclosedDays,3);
 assert.equal(five.membershipIdentityStatus,'partial-member-disclosure');
 assert.equal(five.label,'five-session-membership-unverified');
});
