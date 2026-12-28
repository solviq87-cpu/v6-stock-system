'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {projectDataKindContribution}=require('../src/core/factor-shadow-evolution');
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const known=Date.parse('2026-12-14T16:00:00+08:00'),asOf=known+86400000;
const kinds={funds:['49.b',{unit:'CNY',scope:'stock',net:0}],sector:['49.c',{
  classificationVersion:'v1',members:['600000'],membersKnownAt:known,membersEffectiveAt:known,sectorId:'group',count:1}],
 news:['49.d',{publishedAt:known,eventId:'published',contentHash:digest('text')}],
 fundamental:['49.e',{publishedAt:known,reportPeriod:'2026-09-30',filingId:'report',contentHash:digest('report')}],
 knowledge:['49.g',{recordId:digest('record'),validUntil:asOf,snapshotHash:digest('snapshot')}]};
function make(kind,change=()=>{}){
 const arm={dataKind:kind,scope:'with-vs-without-data-kind',source:'provider',
  cohortFingerprint:digest('cohort'),costFingerprint:digest('event-only'),
  windowFingerprint:digest('day'),horizonDays:1};
 const pair={pairId:'s1',symbol:'600000',signalDate:'2026-12-14',targetDate:'2026-12-15',
  cutoff:known+500,outcomeKnownAt:asOf,withValuePct:96,withoutValuePct:75,
  evidence:{...structuredClone(kinds[kind][1]),source:arm.source,symbol:'600000',tradeDate:'2026-12-14',
   knownAt:known,recordedAt:known,revision:1,sourceHash:digest('receipt')},
  quality:{withPct:80,withoutPct:50,observed:true,targetHash:digest('target'),modelHash:digest('model'),commonInputHash:digest('inputs')}};
 change(pair,arm);
 return {...arm,pairs:[{...pair,receiptHash:digest([arm,pair])}]};
}
function project(arm){return projectDataKindContribution({arms:[arm],asOf}).results[0];}
for(const [kind,[id]] of Object.entries(kinds))test(id+' paired receipt and point-in-time source',()=>{
 const arm=make(kind);
 assert.equal(project(arm).originalCondition,id);
 assert.equal(project(arm).meanPairedDifferencePct,21);
 assert.equal(project(arm).verdict,'unknown');
 for(const patch of [{knownAt:known+501},{recordedAt:known+501},{symbol:'000001'},
   {tradeDate:'2026-12-13'},{source:'other'},{withdrawnAt:known},{revisedAt:known+600},{revision:0}])
  assert.equal(project(make(kind,p=>Object.assign(p.evidence,patch))).status,'unknown');
 for(const mutation of [p=>p.withValuePct=88,p=>p.quality.observed=null,p=>p.evidence=null,
  p=>p.quality.withoutPct=90,p=>p.cutoff=asOf,p=>p.outcomeKnownAt=asOf+1])
  assert.equal(project(make(kind,mutation)).status,'unknown');
 arm.pairs[0].receiptHash=digest('forged');assert.equal(project(arm).status,'unknown');
});
test('kind-specific aliases, stale membership, disclosure time and knowledge snapshots',()=>{
 for(const [kind,patch] of [['funds',{unit:null}],['funds',{net:null}],['funds',{scope:'market'}],
  ['sector',{members:['600001']}],['sector',{members:['600000','600000']}],['sector',{membersKnownAt:asOf}],
  ['sector',{membersEffectiveAt:asOf}],['sector',{classificationVersion:''}],['sector',{count:2}],
  ['news',{publishedAt:asOf}],['news',{withdrawn:true}],['fundamental',{publishedAt:null}],
  ['fundamental',{reportPeriod:'2026-02-30'}],['fundamental',{reportPeriod:'2026-12-31'}],
  ['knowledge',{validUntil:known}],['knowledge',{snapshotHash:null}]])
   assert.equal(project(make(kind,p=>Object.assign(p.evidence,patch))).status,'unknown');
 assert.equal(project(make('sector',p=>p.evidence.withdrawnAt=asOf)).pairedSamples,1);
});
test('inherited properties cannot identify a source kind',()=>{
 for(const kind of ['constructor','__proto__','toString'])
  assert.equal(project({...make('news'),dataKind:kind}).originalCondition,null);
});
test('contradictory original clocks, units or withdrawal cannot be hidden by the packet hash',()=>{
 for(const [kind,patch] of [['funds',{knownAt:known-86400000}],['funds',{netInflowYuan:1}],
  ['funds',{currency:'USD'}],['sector',{membersKnownAt:known+1}],['sector',{code:'600001'}],
  ['news',{status:'withdrawn'}],['news',{receivedAt:asOf}],['news',{firstKnownAt:known+1}],
  ['news',{revisedAt:known-1}],['news',{revision:2,revisedAt:known}],['fundamental',{availableAt:asOf}],
  ['knowledge',{validFrom:asOf}],['knowledge',{expiredAt:known}]])
   assert.equal(project(make(kind,p=>Object.assign(p.evidence,patch))).status,'unknown',JSON.stringify(patch));
});
test('a revised filing needs its preceding version and actual revision timestamp',()=>{
 const valid=make('fundamental',p=>Object.assign(p.evidence,{publishedAt:known-86400000,revision:2,revisedAt:known,
   previousHash:digest('v1')}));
 assert.equal(project(valid).pairedSamples,1);
 const conflict=make('fundamental',p=>Object.assign(p.evidence,{revision:2,revisedAt:known-1,
   previousHash:digest('v1')}));
 assert.equal(project(conflict).pairedSamples,0);
});
test('one declared day cannot hide a different model, horizon, membership or cutoff',()=>{
 function two(change){
  const arm=make('sector',p=>{p.evidence.members.push('600001');p.evidence.count=2;});
  const second=make('sector',p=>{
   p.evidence.members.push('600001');p.evidence.count=2;
   p.symbol=p.evidence.symbol='600001';p.pairId='s2';change(p);
  });
  arm.pairs.push(...second.pairs);return project(arm);
 }
 assert.equal(two(()=>{}).pairedSamples,2);
 for(const patch of [p=>p.quality.modelHash=digest('another'),p=>p.cutoff++,
    p=>p.evidence.members[0]='600002',p=>p.evidence.classificationVersion='v2',
    p=>{p.signalDate=p.evidence.tradeDate='2026-12-13';p.targetDate='2026-12-14';p.cutoff=known-86400000;}])
  assert.equal(two(patch).status,'unknown');
});
test('49.a/f original binary quality packets cannot bypass time and score checks',()=>{
 for(const kind of ['market-quote','technical-pattern']){
  function legacy(change){
   return project(make('sector',(p,a)=>{a.dataKind=kind;delete p.evidence;change(p);}));
  }
  assert.equal(legacy(()=>{}).pairedSamples,1);
  assert.equal(legacy(p=>p.cutoff=asOf).status,'unknown');
  assert.equal(legacy(p=>p.quality.observed=false).status,'unknown');
 }
});

test('49 legitimate receipts cannot relabel the same outcome as another trading horizon',()=>{
 for(const kind of Object.keys(kinds)){
  for(const horizon of [2,5,20]){
   const result=project(make(kind,(_,arm)=>{arm.horizonDays=horizon;}));
   assert.equal(result.invalidPairs,1,kind);
   assert.equal(result.status,'unknown');
  }
  const monday=Date.parse('2026-12-21T16:00:00+08:00');
  const adjusted=make(kind,(p,arm)=>{
   arm.horizonDays=5;
   p.targetDate='2026-12-21';p.outcomeKnownAt=monday;
  });
  const result=projectDataKindContribution({arms:[adjusted],asOf:monday}).results[0];
  assert.equal(result.pairedSamples,1,kind);
 }
});
