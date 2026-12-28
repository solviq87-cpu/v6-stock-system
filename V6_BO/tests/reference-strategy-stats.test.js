'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildReferenceStrategyStats } = require('../src/ui/reference-strategy-stats');
const { buildScanEvidence } = require('../src/core/candidate-scan-coverage');

// A complete, source-rows-only scan funnel with a closed reconciliation and a
// published count matching the candidate pool. Real same-day evidence for the
// fixtures, not a relaxed gate: buildScanEvidence re-validates the funnel.
function scanEvidenceFor(day, published) {
  const coverage = {
    expectedListed: null,
    uniqueReceived: published,
    positivePrices: published,
    funnel: {
      scored: published,
      exclusions: {
        'ambiguous-source-security': 0, 'price-unavailable': 0,
        'not-prescreened': 0, 'not-scored': 0,
        'outside-dated-listing': 0, 'listed-without-source-row': 0
      },
      stageTotal: published
    }
  };
  return buildScanEvidence({ coverage, prescreened: published, published, day });
}

test('four strategy counts use explicit attribution only and deduplicate stock codes', () => {
  const result = buildReferenceStrategyStats([
    { code:'600000', strategy:'十四条选股' },
    { code:'600000', strategy:'rule14' },
    { code:'000001', strategy:'八字口诀' },
    { code:'300001', strategy:'GPT五策略' },
    { code:'300002', strategy:'Python三轮筛选' },
    { code:'600003' }
  ], 123);
  assert.equal(result.items.rule14.count, 1);
  assert.equal(result.items.rule14.attributedRows, 2);
  assert.equal(result.items.bazi.count, 1);
  assert.equal(result.items.gpt.count, 1);
  assert.equal(result.items.python.count, 1);
  assert.equal(result.items.rule14.status, 'attributed');
});

test('missing strategy attribution remains unavailable rather than inferred from aggregate pool', () => {
  const result = buildReferenceStrategyStats([{ code:'600000' }, { code:'000001', score:95 }]);
  for (const key of ['rule14','bazi','gpt','python']) {
    assert.equal(result.items[key].count, null);
    assert.equal(result.items[key].status, 'unavailable');
  }
});

test('invalid input is safe and response explains count semantics', () => {
  const result = buildReferenceStrategyStats(null, 'bad');
  assert.equal(result.candidatePoolSize, 0);
  assert.ok(Number.isFinite(result.asOf));
  assert.match(result.note, /不是策略绩效或收益统计/);
});

test('mixed strategy identity formats conserve the attributed union and reject ambiguous instruments',()=>{
 const rows=[['SH600000','rule14'],['600000.SH','gpt'],['sh000001','gpt'],['600001/600002','gpt'],['510300','bazi'],['689009','python']];
 const result=buildReferenceStrategyStats(rows.map(([code,strategy])=>({code,strategy})));
 assert.equal(result.explicitUnique,1);assert.equal(result.unresolvedRows,4);
 assert.equal(result.items.rule14.count,1);assert.equal(result.items.gpt.count,1);
 assert.equal(result.items.bazi.count,null);assert.equal(result.items.python.count,null);
});

test('conflicting strategy declarations are unresolved and only a complete scan is dated', () => {
  const rows = [
    {code:'600000', strategy:'rule14', strategyKey:'gpt'},
    {code:'300001', strategyKey:'bazi', strategyName:'八字口诀'}
  ];
  const now = Date.parse('2026-12-18T10:00:00+08:00');
  const scan = {day:'2026-12-18', snapshotVersion:'f'.repeat(64),
    receivedAt:now-2000, finishedAt:now-1000, published:2,
    scanEvidence:scanEvidenceFor('2026-12-18',2)};
  const stats = buildReferenceStrategyStats(rows, now, {scan,sourceRows:2});
  assert.equal(stats.day, scan.day);
  assert.equal(stats.snapshotVersion, scan.snapshotVersion);
  assert.equal(stats.scanFinishedAt, scan.finishedAt);
  assert.equal(stats.unresolvedRows, 1);
  assert.equal(stats.items.rule14.count, null);
  assert.equal(stats.items.gpt.count, null);
  assert.equal(stats.items.bazi.count, 1);
  assert.equal(buildReferenceStrategyStats(rows.slice(0,1), now, {scan,sourceRows:2}).day, undefined);
  assert.equal(buildReferenceStrategyStats(rows, now-1500, {scan,sourceRows:2}).day, undefined);
});

test('publication binds security and attribution together but permits later quote updates',()=>{
 const rows=[{code:'600000',strategy:'rule14',price:10},{code:'000001',strategy:'bazi'}];
 const now=Date.parse('2026-12-18T10:00:00+08:00');
 const scan={published:2,day:'2026-12-18',receivedAt:now-2000,finishedAt:now-1000,
  snapshotVersion:'b'.repeat(64),scanEvidence:scanEvidenceFor('2026-12-18',2),
  strategyAttribution:buildReferenceStrategyStats(rows,now-3000)};
 const read=items=>buildReferenceStrategyStats(items,now,{scan,sourceRows:2});
 assert.equal(read([{...rows[0],price:11},rows[1]]).attributionBinding,'matched');
 for(const change of [{code:'600001'},{strategy:'gpt'},{source:'python'}]){
  const result=read([{...rows[0],...change},rows[1]]);
  assert.equal(result.attributionBinding,'unverified');
  assert.equal(result.day,undefined);
  assert.equal(result.explicitUnique,null);
  assert.equal(result.unresolvedRows,2);
 }
 assert.equal(buildReferenceStrategyStats([{...rows[0],source:'python'}]).explicitUnique,null);
});

test('dated native rule evidence is independent of the pool and rejects inconsistent receipts',async()=>{
 const {readRulePublication}=require('../src/ui/reference-strategy-stats');
 const rules=require('../myrules');
 const date='2026-12-21',at=Date.parse(date+'T10:30:00+08:00');
 const r=rules.evaluateOne({stock:{code:'600000',name:'样本',price:10},rows:[]});
 Object.assign(r,{minHits:rules.DEFAULTS.minHits,tradeDate:date,historyThrough:date,historyReceivedAt:at-2,
   inputSource:'em',historySource:'tx',receivedAt:at-1,evaluatedAt:at,canTrade:false,canNotify:false});
 const p={date,evaluatedAt:at,canTrade:false,canNotify:false,scanned:1,evaluated:1,candidates:2,
   withoutInputs:1,count:0,undecided:1,items:[],all:[r]};
 const read=(myrules,day='20261221')=>readRulePublication({state:{myrules},meta:{snapshotFieldDays:{myrules:day}}},at);
 const receipt=await read(p);
 assert.equal(receipt.undecided,1);
 assert.deepEqual(receipt.passed,[]);
 assert.equal(await read(p,'20261218'),null);
 for(const patch of [{simulated:true},{canNotify:true},{all:[{...r,minHits:1}]},{all:[{...r,canTrade:true}]},
   {all:[{...r,historyReceivedAt:at+1}]},{withoutInputs:2},{count:1,undecided:0}]){
  assert.equal(await read({...p,...patch}),null);
 }
 const changed=structuredClone(r);
 changed.items.forEach((v,i)=>{v.unknown=false;v.ok=i===10;});
 Object.assign(changed,{hitList:[11],missList:changed.items.filter(v=>!v.ok).map(v=>v.i),unknownList:[],
  exclusionPending:false,hits:1,known:14,unknown:0,pass:true,verdict:'pass',excluded:[]});
 assert.equal(await read({...p,undecided:0,count:1,all:[changed],items:[changed]}),null);
});

test('unchanged source hash cannot authenticate altered publication totals',()=>{
 const rows=[{code:'600000',strategy:'rule14'}];
 const now=Date.parse('2026-12-18T10:00:00+08:00');
 const frozen=buildReferenceStrategyStats(rows,now-3000);
 const scan={published:1,day:'2026-12-18',receivedAt:now-2000,finishedAt:now-1000,
  snapshotVersion:'b'.repeat(64),scanEvidence:scanEvidenceFor('2026-12-18',1)};
 for(const patch of [{asOf:now+1},{source:'other'},{explicitUnique:2},{unresolvedRows:1},
  {items:{...frozen.items,rule14:{...frozen.items.rule14,count:2}}}]){
  const result=buildReferenceStrategyStats(rows,now,{sourceRows:1,scan:{...scan,strategyAttribution:{...frozen,...patch}}});
  assert.equal(result.attributionBinding,'unverified');
  assert.equal(result.items.rule14.count,null);
  assert.equal(result.unresolvedRows,1);
 }
});

test('stale, forged or evidence-less scan receipts cannot be shown as verified attribution',()=>{
 const rows=[{code:'600000',strategy:'rule14'}];
 const readAt=Date.parse('2026-12-24T10:00:00+08:00');
 const frozen=buildReferenceStrategyStats(rows,readAt-1000);
 const clean={published:1,day:'2026-12-24',receivedAt:readAt-2000,finishedAt:readAt-1000,
  snapshotVersion:'b'.repeat(64),scanEvidence:scanEvidenceFor('2026-12-24',1),
  strategyAttribution:frozen};
 const read=scan=>buildReferenceStrategyStats(rows,readAt,{scan,sourceRows:1});
 const ok=read(clean);
 assert.equal(ok.attributionBinding,'matched');
 assert.equal(ok.day,'2026-12-24');
 assert.equal(ok.snapshotVersion,clean.snapshotVersion);
 assert.equal(ok.scanFinishedAt,clean.finishedAt);
 for(const [name,patch] of [
  ['future-receivedAt',{receivedAt:readAt+3600000}],
  ['stale-day',{day:'2020-01-01'}],
  ['invalid-finishedAt',{finishedAt:1}],
  ['simulated',{simulated:true}],
  ['sourceConflict',{sourceConflict:true}],
  ['retracted',{retracted:true}],
  ['ok-false',{ok:false}],
  ['pending',{pending:true}],
  ['missing-scanEvidence',{scanEvidence:undefined}],
  ['published-mismatch',{scanEvidence:scanEvidenceFor('2026-12-24',2)}]
 ]){
  const result=read({...clean,...patch});
  assert.notEqual(result.attributionBinding,'matched',name);
  assert.equal(result.day,undefined,name);
  assert.equal(result.snapshotVersion,undefined,name);
  assert.equal(result.scanFinishedAt,undefined,name);
 }
 // A complete six-day-old receipt with matching frozen attribution must still
 // not surface its old day or old snapshotVersion as verified.
 const stale=Date.parse('2026-12-18T10:00:00+08:00');
 const oldReceipt={published:1,day:'2026-12-18',receivedAt:stale-2000,finishedAt:stale-1000,
  snapshotVersion:'a'.repeat(64),scanEvidence:scanEvidenceFor('2026-12-18',1),
  strategyAttribution:buildReferenceStrategyStats(rows,stale-1000)};
 const old=read(oldReceipt);
 assert.notEqual(old.attributionBinding,'matched');
 assert.equal(old.day,undefined);
 assert.equal(old.snapshotVersion,undefined);
 assert.equal(old.scanFinishedAt,undefined);
});

test('the same stock declarations cannot reuse yesterday’s attribution across Shanghai midnight',()=>{
 const day='2026-12-18', midnight=Date.parse(day+'T00:00:00+08:00');
 const rows=['rule14','bazi','gpt','python'].map((strategy,i)=>({code:String(600001+i),strategy}));
 const scan={published:rows.length,day,receivedAt:midnight+1000,finishedAt:midnight+2000,
  snapshotVersion:'c'.repeat(64),scanEvidence:scanEvidenceFor(day,rows.length)};
 const receipt=asOf=>buildReferenceStrategyStats(rows,midnight+3000,{sourceRows:rows.length,
  scan:{...scan,strategyAttribution:buildReferenceStrategyStats(rows,asOf)}});
 const ok=receipt(midnight);
 assert.equal(ok.attributionBinding,'matched');
 assert.deepEqual(Object.values(ok.items).map(x=>x.count),[1,1,1,1]);
 for(const asOf of [midnight-1,midnight-86400000]){
  const result=receipt(asOf);
  assert.equal(result.inputHash,ok.inputHash);
  assert.equal(result.attributionBinding,'unverified');
  assert.equal(result.unresolvedRows,4);
  assert.equal(result.day,undefined);
  assert.equal(result.snapshotVersion,undefined);
  assert.deepEqual(Object.values(result.items).map(x=>x.count),[null,null,null,null]);
 }
});

test('an explicit veto or a post-freeze attribution receipt invalidates the whole comparison without editing the source',()=>{
 const day='2026-12-24',at=Date.parse(day+'T10:05:00+08:00'),readAt=at+15000;
 const rows=['rule14','bazi','gpt','python'].map((strategy,i)=>({code:String(600001+i),strategy}));
 const scan={published:4,day,receivedAt:at-1000,finishedAt:at,
  snapshotVersion:'e'.repeat(64),scanEvidence:scanEvidenceFor(day,4),
  strategyAttribution:buildReferenceStrategyStats(rows,at)};
 const read=(s,r)=>buildReferenceStrategyStats(r,readAt,{scan:s,sourceRows:r.length});
 for(const stage of ['row','frozen','item','scan','funnel']){
  for(const layer of ['','quality','feed','sourceReceipt','feed.quality','sourceReceipt.quality']){
   for(const patch of [{withdrawn:true},{revoked:true},{firstKnownAt:at+1},{publishedAt:at+1},{availableAt:at+1},
    {invalidatedAt:at},{retracted:true},{sourceConflict:true},{evidenceStatus:'expired'}]){
    const [s,r]=structuredClone([scan,rows]);
    let item={row:r[0],frozen:s.strategyAttribution,item:s.strategyAttribution.items.rule14,
     scan:s,funnel:s.scanEvidence}[stage];
    for(const key of layer.split('.').filter(Boolean))item=item[key]??={};
    Object.assign(item,patch);
    const before=structuredClone([s,r]);
    const result=read(s,r);
    assert.equal(result.attributionBinding,'unverified',[stage,layer,Object.keys(patch)].join('/'));
    assert.equal(result.snapshotVersion,undefined);
    assert.equal(result.candidatePoolSize,4);
    assert.equal(result.unresolvedRows,4);
    assert.equal(result.explicitUnique,null);
    assert.deepEqual(Object.values(result.items).map(x=>x.count),[null,null,null,null]);
    assert.deepEqual([s,r],before);
   }
   const restored=read(scan,rows.map(r=>({...r,firstKnownAt:at,price:11,score:91})));
   assert.equal(restored.attributionBinding,'matched');
  }
 }
});
test('an empty tag set cannot be described as a matched four-strategy comparison',()=>{
 const day='2026-12-24',at=Date.parse(day+'T10:05:00+08:00');
 const rows=[{code:'600001',paths:['rule14'],bazi:true}];
 const read=rows=>buildReferenceStrategyStats(rows,at,{sourceRows:1,scan:{
   published:1,day,receivedAt:at-1000,finishedAt:at,snapshotVersion:'f'.repeat(64),
   scanEvidence:scanEvidenceFor(day,1),strategyAttribution:buildReferenceStrategyStats(rows,at)}});
 const result=read(rows);
 assert.equal(result.attributionBinding,'unbound');
 assert.equal(result.unresolvedRows,1);
 assert.equal(result.explicitUnique,null);
 const revoked=read([{...rows[0],strategy:'gpt',revoked:true}]);
 assert.equal(revoked.attributionBinding,'unverified');
 assert.equal(revoked.items.gpt.count,null);
 const restored=read([{...rows[0],strategy:'gpt'}]);
 assert.equal(restored.attributionBinding,'matched');
 assert.equal(restored.items.gpt.count,1);
 assert.equal(restored.items.rule14.count,null);
});
