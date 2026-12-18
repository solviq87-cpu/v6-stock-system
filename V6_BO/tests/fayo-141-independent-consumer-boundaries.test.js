'use strict';
// Original 141 only. Isolated samples are not production observations.
const test=require('node:test'),assert=require('node:assert/strict');
const day='2026-12-08',now=Date.parse(day+'T10:00:00+08:00');
test('B09 shared comparison receipt remains isolated across concurrent and cached callers',async()=>{
 const {createQuoteCrossCheck}=require('../src/core/quote-cross-check');
 let calls=0;
 const check=createQuoteCrossCheck({clock:()=>now,isOpenDay:()=>true,governor:{run:(_url,fn)=>fn(),checkResponse(){}},fetchImpl:async()=>{calls++;throw Error('isolated transport unavailable');}});
 const [a,b]=await Promise.all([check('600001'),check('600001')]);
 const original=structuredClone(b),before=calls;
 assert.notEqual(a,b);assert.ok(Array.isArray(a.sourceStatuses));
 a.sourceStatuses.push({status:'eligible-for-comparison',quoteAt:now});a.referencePrice=999;
 assert.deepEqual(b,original);assert.deepEqual(await check('600001'),original);assert.equal(calls,before);
});
test('B06 sector coverage excludes ambiguous identities and refuses contradictory universe',()=>{
 const {auditSectorResearchInputs}=require('../src/core/sector-research-evidence-audit');
 const stock=code=>({code,source:'eastmoney',vendorQuoteAt:now-1000,pctChange:1});
 const member={tradeDate:day,provider:'original-board-membership',sectors:[{members:['600001','600002']}]};
 const snapshot={date:day,retrievedAt:new Date(now).toISOString(),source:'eastmoney',universeSize:2,stocks:[stock('600001'),stock('600002')]};
 const run=s=>auditSectorResearchInputs(s,member,{asOf:now});
 assert.equal(run(snapshot).metrics.freshMappedCoveragePct,100);
 const bad=run({...snapshot,stocks:[...snapshot.stocks,{...stock('600001'),pctChange:2}]});
 assert.equal(bad.status,'blocked');assert.equal(bad.tally.fresh,1);assert.equal(bad.metrics.freshMappedCoveragePct,50);assert.equal(bad.metrics.snapshotCompletenessPct,50);
 assert.ok(run({...snapshot,universeSize:1}).reasons.includes('snapshot-universe-count-conflict'));
});
test('L19 indicative auction consumer preserves identity, integer clocks and original arithmetic',()=>{
 const {auctionSourceRows}=require('../src/core/auction-source-rows'),at=Date.parse(day+'T09:24:00+08:00');
 const good={day,code:'600001',name:'样本',source:'东方财富竞价分时',quoteAt:at-1000,receivedAt:at-500,knownAt:at,price:10.5,preClose:10,openPct:5};
 const run=row=>auctionSourceRows([],2,at,{day,indicativeObserved:[row]});
 assert.equal(run(good).length,1);assert.equal(run(good)[0].canTrade,false);
 for(const p of [{symbol:'600002'},{code:'not-a-code'},{receivedAt:String(at-500)},{knownAt:at-.5},{openPct:99},{simulated:true},{withdrawnAt:at-500}])assert.deepEqual(run({...good,...p}),[],JSON.stringify(p));
});
test('L11 visible withdrawal fences the earlier board in the original decision-sector snapshot',()=>{
 const {projectSectors}=require('../src/core/decision-sector-context');
 const row={code:'BK0001',name:'板块',mainInflow:100,source:'eastmoney',upstream:'eastmoney',fundsUnit:'CNY',fundsMethod:'vendor-order-size-estimate',retrievedAt:now-1000,sourceTimestamp:null,tradeDate:day};
 const run=rows=>projectSectors({day,rows},{day,now});
 assert.equal(run([row]).rows[0].mainInflow,100);
 assert.deepEqual(run([row,{...row,retrievedAt:now,fundsWithdrawn:true}]).rows,[]);
 assert.deepEqual(run([{...row,fundsStatus:'revoked'}]).rows,[]);
 assert.equal(run([row,{...row,retrievedAt:now+1,fundsWithdrawn:true}]).rows.length,1);
 assert.equal(run([row,{...row,retrievedAt:now-2000,fundsWithdrawn:true}]).rows.length,1);
});
test('L13 funds-mode declarations cannot promote simulation/import into current strategy input',()=>{
 const {fundsObservationView}=require('../src/core/quote-observation-view');
 const row={mainInflow:0,fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',fundsSourceTimestamp:now-1000,fundsRetrievedAt:now};
 assert.equal(fundsObservationView(row,now).analysisValue,0);
 for(const mode of ['simulated','imported','fixture','synthetic','vendor-test',true]){
  const v=fundsObservationView({...row,fundsMode:mode},now);
  assert.equal(v.analysisValue,null);assert.equal(v.analysisEligible,false);assert.equal(v.receiptAnalysisEligible,false);assert.equal(v.reportedEstimateEligible,false);assert.equal(v.value,0);
 }
});
test('L04 B05 new fill builder cannot seal explicitly invalidated or withdrawn quote',()=>{
 const {createFillEvidence}=require('../src/core/paper-fill-evidence');
 const quote={symbol:'600001',tradeDate:day,timestamp:now-1000,receivedAt:now,source:'simulated',quoteSource:'fixture-provider',suspended:false,tradable:true,volumeUnit:'shares',volume:10000,price:10,lowerLimit:9,upperLimit:11};
 const context={executionAt:now,executionKind:'research-manual',symbol:'600001',tradeDate:day,price:10,limitPrice:11};
 assert.equal(createFillEvidence(quote,context).mode,'simulated');
 for(const patch of [{quoteWithdrawnAt:now-500},{expired:true},{invalidated:false,quoteInvalidatedAt:now},{superseded:true},{evidenceStatus:' Withdrawn '},{quoteFreshness:'expired'}])assert.throws(()=>createFillEvidence({...quote,...patch},context),/来源、口径或原时点冲突/);
});
test('B21 review rotation counts chronological distinct sessions, not duplicate dates',()=>{
 const {dueReviewDay}=require('../src/core/pick-review-horizons');
 const dates=['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-07','2026-12-08'],options={through:dates.at(-1),prioritySlot:1},expected={day:dates[2],backlog:false};
 assert.deepEqual(dueReviewDay(dates,dates,options),expected);
 assert.deepEqual(dueReviewDay(dates.slice().reverse(),[...dates.slice().reverse(),dates[4],dates[5]],options),expected);
 assert.deepEqual(dueReviewDay(dates,[...dates,'2026-02-30'],options),{day:null,backlog:true});
});
test('L02 anomaly nomination rejects explicit nonmarket price alias while preserving independent funds',()=>{
 const {createQuoteAnomalyIntake}=require('../src/core/quote-anomaly-intake');
 const options={publishedAt:now,version:'a'.repeat(64),authority:1,enabled:true};
 const row={code:'600001',price:10,quoteAt:now-1000,receivedAt:now,quoteSource:'tencent',quoteMode:'public-live-unverified',priceBasis:'unadjusted',sourceConflict:true};
 const run=patch=>createQuoteAnomalyIntake().observe([{...row,...patch}],options);
 assert.equal(run({source:'tencent'}),1);assert.equal(run({source:'mock'}),0);assert.equal(run({source:'simulated'}),0);
 assert.equal(run({source:'eastmoney',fundsSource:'eastmoney'}),1);
});
test('B17 environment sample dimensions cannot exceed the modeled denominator',()=>{
 const {environmentEvidence}=require('../src/core/research-review-metrics');
 const row={regime:'index-up',modeledCount:30,independentSignalDays:10,nonOverlappingWindows:10,distinctSymbols:10};
 assert.equal(environmentEvidence(row).status,'descriptive-only');
 for(const key of ['independentSignalDays','nonOverlappingWindows','distinctSymbols'])assert.equal(environmentEvidence({...row,[key]:31}).status,'insufficient-independent-samples');
});
test('B11 original fourteen reuse groups cannot be inflated with an orphan group',()=>{
 const {validateInventory}=require('../scripts/skills-manager'),{registeredSourceRows}=require('../src/core/data-source-lineage');
 const cfg=structuredClone(require('../config/intelligence-skills.json')),routes=registeredSourceRows();
 assert.equal(Object.keys(cfg.groups).length,14);assert.equal(new Set(cfg.candidates.map(c=>c.group)).size,14);
 assert.doesNotThrow(()=>validateInventory(cfg,routes));
 cfg.groups['orphan-group']={scripts:[],files:[]};assert.throws(()=>validateInventory(cfg,routes),/Unused local evidence group/);
});
test('A27 monitor discovery refuses frozen array accessors before they can poison identity cache',()=>{
 const {batchDiscoveryCodes}=require('../src/core/monitor-capacity');
 const row=Object.freeze({code:'600001',name:'示例科技',price:10,quoteSource:'eastmoney',priceBasis:'unadjusted',quoteAt:now-1000,receivedAt:now,canTrade:true,pct:3,speed:1,turnover:5,amount:3e8,floatCap:40e8});
 const input=rows=>({rows,receivedAt:now,now});
 assert.deepEqual(batchDiscoveryCodes(input(Object.freeze([row]))),['600001']);
 let reads=0;const rows=[];Object.defineProperty(rows,'0',{get(){reads++;return row;},enumerable:true});Object.freeze(rows);
 assert.deepEqual(batchDiscoveryCodes(input(rows)),[]);assert.equal(reads,0);
});
