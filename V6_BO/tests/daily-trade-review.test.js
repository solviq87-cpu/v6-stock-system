'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {dailyReview,freezeBoard}=require('../src/core/daily-pick-review');
const M=require('../src/core/manual-decision-loop'),S=require('../src/core/research-workspace-store');
const {at,seedManualDay}=require('./helpers/daily-trade-review-fixture');
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-daily-trade-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const calendarFile=path.join(dir,'calendar.json');
 const sessions=Array.from({length:40},(_,i)=>{const date=new Date(Date.parse('2026-11-02T00:00:00Z')+i*86400000);
  return {date:date.toISOString().slice(0,10),open:date.getUTCDay()>0&&date.getUTCDay()<6};});
 fs.writeFileSync(calendarFile,JSON.stringify({schemaVersion:1,exchange:'SSE',source:'isolated-test-calendar',
  firstObservedAt:'2026-11-01T01:00:00Z',from:sessions[0].date,to:sessions.at(-1).date,sessions}),{mode:0o600});
 const cfg={root:path.join(dir,'picks'),workspaceRoot:path.join(dir,'research'),manualRoot:path.join(dir,'manual'),calendarFile,
  day:'2026-11-03',now:at('2026-11-03T16:30:00')};
 return {dir,cfg};
}
test('A36 original daily review includes unselected manual holdings and actual operations without a frozen signal',t=>{
 const {cfg}=setup(t),seed=seedManualDay(cfg.manualRoot),before=S.digest(S.readEvents(cfg.manualRoot));
 const result=dailyReview(cfg),account=result.accountReview;
 assert.ok(account,'the original daily review must include the separate dated account section');
 assert.equal(result.status,'no-freeze');assert.deepEqual(result.rows,[]);assert.equal(result.counts,null);
 assert.equal(account.day,cfg.day);assert.equal(account.manual.status,'available');
 assert.equal(account.manual.positions.length,1);
 const position=account.manual.positions[0];
 assert.equal(position.code,'600099');assert.equal(position.openingQuantity,100);assert.equal(position.closingQuantity,60);
 assert.equal(position.realizedPnlCents,3500);assert.equal(position.closingCostCents,60300);
 assert.equal(position.feesCents,300);assert.equal(position.status,'partially-settled');
 assert.equal(position.marketValueCents,null);assert.equal(position.unrealizedPnlCents,null);
 assert.equal(account.manual.operations.length,1);assert.equal(account.manual.operations[0].eventId,seed.sold.recordId);
 assert.equal(account.manual.operations[0].realizedPnlCents,3500);assert.equal(account.manual.counts.sellFills,1);
 assert.equal(account.manual.sourceReceipt.headHash,seed.sold.recordId);assert.equal(account.manual.sourceReceipt.revision,3);
 assert.equal(account.paper.status,'time-unverifiable');assert.equal(account.paper.counts,null);
 assert.equal(account.brokerVerified,false);assert.equal(account.canTrade,false);assert.equal(account.accountWrites,false);
 assert.equal(account.selectedDenominatorChanged,false);assert.equal(S.digest(S.readEvents(cfg.manualRoot)),before);
 assert.equal(fs.existsSync(cfg.root),false,'a read without selections must not create a freeze or outcomes journal');
});
test('dated holdings use execution time while knowledge and later corrections retain separate prefixes',t=>{
 const {cfg}=setup(t),seed=seedManualDay(cfg.manualRoot);
 const read=extra=>dailyReview({...cfg,...extra}).accountReview;
 const buyDay=read({day:'2026-11-02'});
 assert.equal(buyDay.manual.positions[0].openingQuantity,0);assert.equal(buyDay.manual.positions[0].closingQuantity,100);
 assert.equal(buyDay.manual.counts.fills,1);assert.equal(buyDay.manual.counts.feesCents,500);assert.equal(buyDay.manual.counts.realizedPnlCents,0);
 const beforeSale=read({now:at('2026-11-03T09:00:00')});
 assert.equal(beforeSale.manual.positions[0].closingQuantity,100);assert.equal(beforeSale.manual.operations.length,0);
 const original=read();
 const correction=seed.run('correct-fill',{planId:seed.planId,fillId:seed.sold.recordId,
  fill:{...seed.sell,fee:'4.00'},reason:'本人次日更正原费用'},at('2026-11-04T09:00:00'));
 assert.deepEqual(read(),original,'the same original knowledge cutoff must remain byte-equivalent after later records');
 const corrected=read({now:at('2026-11-04T10:00:00')});
 assert.equal(corrected.manual.positions[0].realizedPnlCents,3400);assert.equal(corrected.manual.operations[0].lateRecorded,true);
 assert.equal(corrected.manual.operations[0].correctionId,correction.recordId);assert.equal(corrected.manual.counts.recordChanges,1);
 const correctionDay=read({day:'2026-11-04',now:at('2026-11-04T10:00:00')});
 assert.equal(correctionDay.manual.counts.fills,0);assert.equal(correctionDay.manual.counts.realizedPnlCents,0);
 assert.equal(correctionDay.manual.recordChanges[0].type,'correct-fill');
 assert.equal(corrected.knowledgeAsOf,corrected.manual.sourceReceipt.knowledgeAsOf);
});
test('voids, no-operation days and explicit nonexecution are not fabricated fills or selected observations',t=>{
 const {cfg}=setup(t),seed=seedManualDay(cfg.manualRoot),original=dailyReview(cfg).accountReview;
 seed.run('void-fill',{planId:seed.planId,fillId:seed.sold.recordId,reason:'本人撤销重复填报'},at('2026-11-04T09:00:00'));
 assert.deepEqual(dailyReview(cfg).accountReview,original);
 const later=dailyReview({...cfg,now:at('2026-11-04T10:00:00')}).accountReview.manual;
 assert.equal(later.positions[0].closingQuantity,100);assert.equal(later.counts.realizedPnlCents,0);assert.equal(later.counts.fills,0);
 const voidDay=dailyReview({...cfg,day:'2026-11-04',now:at('2026-11-04T10:00:00')}).accountReview.manual;
 assert.equal(voidDay.counts.closingHoldings,1);assert.equal(voidDay.recordChanges[0].type,'void-fill');
 assert.equal(voidDay.recordChanges[0].fillId,seed.sold.recordId);
 const emptyRoot=path.join(path.dirname(cfg.manualRoot),'unexecuted');
 const {freezeManualSelection}=require('./helpers/review-case-fixture');
 const pending=freezeManualSelection(emptyRoot,{at:at('2026-11-03T10:00:00'),signalId:'nonexecution-36',code:'600099'});
 pending.recordNotExecuted(at('2026-11-03T10:05:00'),'未达本人记录的条件');
 const noFill=dailyReview({...cfg,manualRoot:emptyRoot});
 assert.equal(noFill.accountReview.manual.counts.notExecuted,1);assert.equal(noFill.accountReview.manual.counts.fills,0);
 assert.equal(noFill.accountReview.manual.plans[0].notExecuted.reason,'未达本人记录的条件');
 assert.equal(noFill.counts,null);assert.deepEqual(noFill.rows,[]);
});
test('complete and reopened positions remain separate and FIFO includes real costs and same-day rule deviations',t=>{
 const {cfg}=setup(t),seed=seedManualDay(cfg.manualRoot);
 seed.run('fill',{planId:seed.planId,fill:{...seed.sell,reference:'final-sell',quantity:60,fee:'4.00',executedAt:'2026-11-03T11:00:00+08:00'}},at('2026-11-03T11:01:00'));
 seed.run('fill',{planId:seed.planId,fill:{...seed.buy,reference:'rebuy',quantity:20,executedAt:'2026-11-03T11:02:00+08:00'}},at('2026-11-03T11:03:00'));
 seed.run('fill',{planId:seed.planId,fill:{...seed.sell,reference:'same-day',quantity:10,fee:'1.00',executedAt:'2026-11-03T11:04:00+08:00'}},at('2026-11-03T11:05:00'));
 const manual=dailyReview(cfg).accountReview.manual;
 assert.equal(manual.positions.length,2);assert.equal(manual.positions[0].status,'closed');assert.equal(manual.positions[0].closingQuantity,0);
 assert.equal(manual.positions[1].period,2);assert.equal(manual.positions[1].closingQuantity,10);
 assert.notEqual(manual.positions[0].positionId,manual.positions[1].positionId);
 assert.ok(manual.positions[1].deviations.includes('卖出未满足 T+1'));
 assert.equal(manual.counts.fills,4);assert.equal(manual.counts.realizedPnlCents,9450);
 assert.equal(manual.plans[0].netPnlCents,null,'a partly held plan is not a complete return');
});
test('company action cash and quantity are inherited from the existing position projection without price guesses',t=>{
 const {cfg}=setup(t),seed=seedManualDay(cfg.manualRoot),position=M.view(cfg.manualRoot).activePositions[0];
 seed.run('corporate-action',{planId:seed.planId,adjustment:{reference:'declared-action',positionId:position.positionId,
  effectiveAt:'2026-11-04T09:30:00+08:00',priceFactor:'0.5',quantityFactor:'2',cashAmount:'6.00',
  basisFrom:'before',basisTo:'after',evidence:'本人合成分红拆股记录'}},at('2026-11-04T09:31:00'));
 const manual=dailyReview({...cfg,day:'2026-11-04',now:at('2026-11-04T10:00:00')}).accountReview.manual;
 assert.equal(manual.positions[0].openingQuantity,60);assert.equal(manual.positions[0].closingQuantity,120);
 assert.equal(manual.positions[0].corporateCashCents,600);assert.equal(manual.counts.realizedPnlCents,600);
 assert.equal(manual.counts.adjustments,1);assert.equal(manual.counts.fills,0);assert.equal(manual.positions[0].marketValueCents,null);
});
test('missing, corrupt and isolated manual accounts retain explicit unknowns while frozen sample evidence remains independent',t=>{
 const {dir,cfg}=setup(t),seed=seedManualDay(cfg.manualRoot);
 const unconfigured=dailyReview({...cfg,manualRoot:undefined}).accountReview.manual;
 assert.equal(unconfigured.status,'unconfigured');assert.equal(unconfigured.counts,null);
 const other=path.join(dir,'separate-user');
 const missing=dailyReview({...cfg,manualRoot:other}).accountReview.manual;
 assert.equal(missing.status,'not-present');assert.equal(missing.counts,null);assert.equal(fs.existsSync(other),false);
 fs.mkdirSync(other,{mode:0o700});
 const empty=dailyReview({...cfg,manualRoot:other}).accountReview.manual;
 assert.equal(empty.status,'verified-empty');assert.equal(empty.counts.fills,0);assert.equal(empty.positions.length,0);
 const when=at('2026-11-03T10:00:00'),id='a'.repeat(64);
 freezeBoard(cfg.root,{authority:'fayo-decision-center',schemaVersion:1,day:cfg.day,calculatedAt:when,ruleVersion:'a36-isolated',
  sessionOpen:true,weather:{status:'green'},scan:{status:'finished',validQuotes:1,examined:1},cards:[{
   authority:'fayo-decision-center',day:cfg.day,code:'600000',decisionId:id,reason:'原独立选股分母',priceBasis:'unadjusted',
   quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:when-100,receivedAt:when},
   plan:{decisionId:id,buyLow:9.8,buyHigh:10,target:11,stop:9}}]},{now:when,calendarFile:cfg.calendarFile,authorize:()=>true});
 const selected=dailyReview({...cfg,save:true,authorize:()=>true});
 assert.equal(selected.counts.selected,1);assert.equal(selected.rows.length,1);assert.equal(selected.rows[0].code,'600000');
 assert.deepEqual(selected.rows[0].windows.map(w=>w.days),[1,3,5,10,20]);
 assert.equal(selected.accountReview.manual.positions[0].code,'600099');
 const without=dailyReview({...cfg,includeAccountReview:false});
 assert.deepEqual(without.rows,selected.rows);assert.deepEqual(without.counts,selected.counts);assert.equal(without.reviewHash,selected.reviewHash);
 fs.writeFileSync(path.join(cfg.manualRoot,'000003.json'),'{}',{mode:0o600});
 const corrupt=dailyReview(cfg);
 assert.equal(corrupt.accountReview.manual.status,'unavailable');assert.equal(corrupt.accountReview.manual.counts,null);
 assert.equal(corrupt.accountReview.manual.sourceReceipt,null);assert.equal(corrupt.counts.selected,1);
 assert.equal(corrupt.rows.length,1);assert.equal(corrupt.rows[0].code,'600000');
 assert.equal(seed.root,cfg.manualRoot);
});
test('A36 future-date account unknowns preserve the original daily review no-freeze contract',t=>{
 const {dir}=setup(t),root=path.join(dir,'empty'),manualRoot=path.join(dir,'unread-manual');
 fs.mkdirSync(root,{mode:0o700});
 const options={root,manualRoot,day:'2026-12-09',now:Date.parse('2026-12-07T08:00:00Z')};
 const original=dailyReview({...options,includeAccountReview:false});
 const {accountReview,...result}=dailyReview(options);
 const {producerReview,...central}=original;
 assert.deepEqual(central,{status:'no-freeze',day:'2026-12-09',rows:[],counts:null});
 assert.deepEqual(producerReview,{
  scope:'independent-dated-producers',status:'no-producer-freeze',centralCoverageCertified:false,performanceCertified:false,
  producerCounts:Object.fromEntries(['candidate-pool','trend-pool','ztPre','trendScan','steadyUp','yier','lianban'].map(producer=>[producer,{
   status:'unobserved',publications:0,sourceRowCount:0,uniqueSignalVersions:0,repeatedRows:0,selected:0,currentSelected:0,superseded:0,missing:0,withdrawn:0,incomplete:0,contra:0
  }])),freezeCount:0,sourceHashes:[],rows:[],taskCount:0,reviewHash:null,
  scanStageEvidence:{schemaVersion:1,scope:'candidate-pool-frozen-scan-stages',status:'unknown',freezeCount:0,
   validFreezeCount:0,conflictFreezeCount:0,unknownFreezeCount:0,overBudgetFreezeCount:0,latest:null,freezes:[],
   freezesOmitted:0,rejectionCauseVerified:false,
   note:'阶段只证明该股在原扫描中到达哪一步，不证明被哪条规则拒绝或已错失机会；历史无此字段保持unknown。'}
 });
 assert.deepEqual(result,original);
 assert.equal(accountReview.manual.status,'future-date');assert.equal(accountReview.manual.counts,null);
 assert.equal(accountReview.manual.sourceReceipt,null);assert.deepEqual(accountReview.manual.positions,[]);
 assert.match(accountReview.manual.reason,/所选日期.*晚于.*知晓/);
 assert.equal(accountReview.paper.status,'future-date');assert.equal(accountReview.paper.counts,null);
 assert.equal(accountReview.period.through,null);assert.equal(accountReview.period.dayComplete,false);
 assert.deepEqual(fs.readdirSync(root),[]);assert.equal(fs.existsSync(manualRoot),false);
});
test('dated manual reader rejects future dates and invalid ranges without creating a source or trusting an injected paper total',t=>{
 const {cfg}=setup(t),api=require('../src/core/daily-trade-review');
 assert.throws(()=>api.manualDailyReview({...cfg,day:'2026-11-04'}),/日期/);
 assert.throws(()=>api.dailyAccountReview({...cfg,day:'2026-02-30'}),/日期/);
 assert.throws(()=>M.readPeriod(cfg.manualRoot,{from:2,through:1,asOf:3}),/时点/);
 const result=api.dailyAccountReview({...cfg,paperDailyReview:{status:'available',counts:{netPnlCents:10000}}});
 assert.equal(result.paper.status,'time-unverifiable');assert.equal(result.paper.counts,null);
 assert.equal(fs.existsSync(cfg.manualRoot),false);
});
