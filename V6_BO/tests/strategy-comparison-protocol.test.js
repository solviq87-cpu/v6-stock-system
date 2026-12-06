'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const lab=require('../src/core/strategy-portfolio-lab');
const {runCompleteWorkbench}=require('../src/core/complete-workbench');
const {runUnifiedStrategyProject}=require('../src/core/unified-strategy-project');
const {SYSTEMS}=require('../src/core/independent-strategy-attribution');
const dates=Array.from({length:44},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
const history=()=>({source:'fixture',asOf:dates.at(-1),stocks:['600001','600002'].map(code=>({code,bars:dates.map((date,i)=>({date,open:10+i*.01,close:10+i*.01,high:10.5+i*.01,low:9.5+i*.01,volume:100000}))}))});
const signal=(system,day=31,verdict='pass')=>({system,symbol:'600001',date:dates[day],observedThrough:dates[day],evaluatorVersion:'isolated-test-v1',provenance:'isolated-test/native',verdict});
function compare(h,signals,config){const portfolios=lab.replayStrategyPortfolios(h,signals,{config});return {portfolios,view:lab.describeStrategyComparison(h,{signals},portfolios)};}
test('comparison is opt-in and leaves original backtest, paper and native results unchanged',t=>{
 const original=lab.replayStrategyPortfolios;let calls=0;lab.replayStrategyPortfolios=(...args)=>{calls++;return original(...args);};t.after(()=>{lab.replayStrategyPortfolios=original;});
 const h=history(),before=JSON.stringify(h),plain=runCompleteWorkbench({history:h});assert.equal(calls,0);assert.equal(Object.hasOwn(plain,'strategyComparison'),false);
 const extra=runCompleteWorkbench({history:h,includeStrategyComparison:true});assert.equal(calls,1);
 for(const key of ['backtest','paper','strategies','reconciliation'])assert.deepEqual(extra[key],plain[key]);
 assert.equal(JSON.stringify(h),before);assert.equal(extra.strategyComparison.mode,'native-strategy-protocol-comparison');
 assert.equal(extra.strategyComparison.executionEvidence.mode,'four-independent-native-evidence-paper-portfolios');
});
test('unknown inputs and zero transactions are not treated as zero-return winners',()=>{
 const h=history(),{view}=compare(h,[]);assert.equal(view.commonEvaluatedSignals,0);assert.equal(view.totalCandidateSignals,26);
 assert.equal(view.status,'insufficient-common-evaluated-signals');
 for(const s of view.systems){assert.equal(s.status,'not-evaluated');assert.deepEqual(s.coverage,{total:26,evaluated:0,unknown:26,missing:26,passed:0,failed:0});assert.equal(s.paperReturnPct,null);assert.equal(s.paperDrawdownPct,null);assert.equal(s.accountMetrics.returnPct,0);}
 for(const k of ['canTrade','canTrain','canNotify','verifiedLive','eligibleForPromotion','weightsChanged','pointInTimeCertified'])assert.equal(view[k],false);
});
test('same capital, costs and next-session execution are shared without changing original ledger math',()=>{
 const h=history(),signals=SYSTEMS.map(s=>signal(s)),before=JSON.stringify(signals),{view,portfolios}=compare(h,signals,{initialCash:12345.67,feeBps:9.5,slippageBps:11.5});
 assert.equal(view.commonEvaluatedSignals,1);assert.equal(view.protocol.initialCash,12345.67);assert.equal(view.protocol.feeBps,9.5);
 assert.equal(view.protocol.signalStart,dates[30]);assert.equal(view.protocol.signalEnd,dates[42]);assert.equal(view.protocol.entryStart,dates[31]);
 for(const s of view.systems){assert.equal(s.accountMetrics.initialCash,12345.67);assert.equal(s.paperReturnPct,portfolios.systems[s.id].metrics.returnPct);assert.equal(s.status,'paper-estimate');assert.equal(s.buyFills,1);assert.equal(s.coverage.evaluated,1);assert.equal(portfolios.systems[s.id].fills[0].date,dates[32]);assert.equal(portfolios.systems[s.id].fills[1].date,dates[33]);}
 assert.equal(JSON.stringify(signals),before);assert.equal(view.eligibleForPromotion,false);
});
test('own coverage and common evaluated coverage remain separate',()=>{
 const {view}=compare(history(),[signal('fourteen'),signal('python',31,'unknown')]);assert.equal(view.commonEvaluatedSignals,0);
 assert.equal(view.systems.find(x=>x.id==='fourteen').coverage.evaluated,1);assert.equal(view.systems.find(x=>x.id==='python').coverage.unknown,26);
});
test('known signals that cannot buy retain failures rather than fabricated performance',()=>{
 const h=history();h.stocks[0].bars[32].volume=0;const {view}=compare(h,SYSTEMS.map(s=>signal(s)));
 for(const s of view.systems){assert.equal(s.status,'no-buy-fills');assert.equal(s.paperReturnPct,null);assert.ok(s.blockedOrders>0);}
});
test('duplicates, future knowledge and mismatched accounts cannot certify a comparison',()=>{
 const h=history(),s=signal('fourteen'),p=lab.replayStrategyPortfolios(h,[s]);
 assert.throws(()=>lab.describeStrategyComparison(h,{signals:[s,s]},p),/重复/);
 assert.throws(()=>lab.describeStrategyComparison(h,{signals:[{...s,observedThrough:dates[32]}]},p),/未来/);
 assert.throws(()=>lab.describeStrategyComparison(h,{signals:[{...s,observedThrough:'2025-02-31'}]},p),/无效/);
 assert.throws(()=>lab.describeStrategyComparison(h,{signals:[{...s,observedThrough:'2024-12-31'}]},p),/同日信号合同/,'the original ledger requires the same signal date, including earlier snapshots');
 p.systems.fourteen.metrics.initialCash++;assert.throws(()=>lab.describeStrategyComparison(h,{signals:[s]},p),/资金/);
});
test('malformed options fail closed without changing original completed research',()=>{
 const h=history(),plain=runCompleteWorkbench({history:h});
 assert.throws(()=>runCompleteWorkbench({history:h,includeStrategyComparison:'true'}),/布尔/);
 for(const cfg of [{feeBps:-1},{initialCash:NaN},{perSystem:{}},{apiKey:'must-not-echo-secret'}]){
  const r=runCompleteWorkbench({history:h,includeStrategyComparison:true,strategyComparisonConfig:cfg});assert.equal(r.strategyComparison.status,'unavailable');assert.equal(r.strategyComparison.canTrade,false);assert.deepEqual(r.paper,plain.paper);assert.equal(JSON.stringify(r).includes('must-not-echo-secret'),false);
 }
});
test('existing unified CLI reuses its already-computed portfolios and binds all fingerprints',()=>{
 const h=history(),r=runUnifiedStrategyProject(h),v=r.strategyComparison;assert.equal(v.datasetFingerprint,r.datasetFingerprint);assert.equal(v.systems.length,4);
 assert.match(v.protocolFingerprint,/^[a-f0-9]{64}$/);assert.match(v.signalsFingerprint,/^[a-f0-9]{64}$/);
 for(const s of v.systems)assert.deepEqual(s.accountMetrics,r.independentPortfolios.systems[s.id].metrics);
 const changed=compare(h,[],{feeBps:9}).view;assert.notEqual(changed.protocolFingerprint,v.protocolFingerprint);assert.equal(changed.datasetFingerprint,v.datasetFingerprint);
});
test('interactive evidence is retained completely or the comparison is unavailable, never truncated',t=>{
 const h=history(),plain=runCompleteWorkbench({history:h}),original=lab.replayStrategyPortfolios;t.after(()=>{lab.replayStrategyPortfolios=original;});
 lab.replayStrategyPortfolios=()=>({systems:{fourteen:{orders:new Array(40001),fills:[],equity:[],positions:[]}}});
 const r=runCompleteWorkbench({history:h,includeStrategyComparison:true});assert.equal(r.strategyComparison.status,'unavailable');assert.match(r.strategyComparison.reason,/未截断/);assert.deepEqual(r.paper,plain.paper);
});

test('F21.3 paired candidate overlap counts exact common verdicts, unknowns and missing rows',()=>{
 const h=history(),signals=[signal('fourteen',31),signal('bazi',31),signal('fourteen',33),signal('bazi',33,'fail'),
  signal('fourteen',34,'fail'),signal('bazi',34),signal('fourteen',35,'fail'),signal('bazi',35,'fail'),
  signal('fourteen',36),signal('bazi',36,'unknown'),signal('fourteen',37)];
 const before=JSON.stringify(signals),{view}=compare(h,signals),c=view.complementarity;
 const p=c.pairs.find(x=>x.a==='fourteen'&&x.b==='bazi');
 assert.equal(c.pairs.length,6);assert.equal(p.total,26);assert.equal(p.commonEvaluated,4);
 assert.deepEqual([p.bothPass,p.onlyAPass,p.onlyBPass,p.bothFail],[1,1,1,1]);
 assert.equal(p.unknownEither,22);assert.equal(p.missingEither,21);assert.equal(p.passOverlap,.333333);
 assert.equal(p.sharedExactReferences,4);assert.equal(p.sharedPassBothBought,1);assert.equal(p.sharedPassNeitherBought,0);
 assert.equal(p.fillEvidenceAvailable,true);assert.equal(c.independentEvidenceCertified,false);
 assert.equal(c.incrementalNetBenefit,null);assert.equal(c.errorCorrelation,null);assert.equal(JSON.stringify(signals),before);
});
test('F21.3 blocked duplicate candidates are not fake fills and missing pairs never report perfect independence',()=>{
 const h=history();h.stocks[0].bars[32].volume=0;
 const {view}=compare(h,[signal('fourteen'),signal('bazi')]);
 const p=view.complementarity.pairs.find(x=>x.a==='fourteen'&&x.b==='bazi');
 assert.equal(p.bothPass,1);assert.equal(p.passOverlap,1);assert.equal(p.sharedPassBothBought,0);
 assert.equal(p.sharedPassNeitherBought,1);
 const empty=view.complementarity.pairs.find(x=>x.a==='gpt'&&x.b==='python');
 assert.equal(empty.commonEvaluated,0);assert.equal(empty.passOverlap,null);assert.equal(empty.missingEither,26);
});
test('F21.3 incompatible fill lineage is unknown and mixed evaluator versions are disclosed',()=>{
 const h=history(),signals=[signal('fourteen',31),signal('bazi',31),{...signal('fourteen',35),evaluatorVersion:'v2'},signal('bazi',35)];
 const {portfolios,view}=compare(h,signals),p=view.complementarity.pairs[0];assert.equal(p.mixedVersions,true);
 assert.equal(p.sharedPassBothBought,2);
 portfolios.systems.fourteen.fills.find(f=>f.side==='buy').signalRef.provenance='wrong';
 const changed=lab.describeStrategyComparison(h,{signals},portfolios).complementarity.pairs[0];
 assert.equal(changed.fillEvidenceAvailable,false);assert.equal(changed.sharedPassBothBought,null);assert.equal(changed.bothPass,2);
});

test('comparison rejects reusing an old replay with revised data, signals or costs',()=>{
 for(const change of ['history','signals','config','missing']){
  const h=history(),signals=[signal('fourteen')],p=lab.replayStrategyPortfolios(h,signals);
  if(change==='history')h.stocks[0].bars[32].volume++;
  if(change==='signals')signals[0].verdict='fail';
  if(change==='config')p.config.feeBps++;
  if(change==='missing')delete p.inputFingerprints;
  assert.throws(()=>lab.describeStrategyComparison(h,{signals},p),/回放输入指纹/);
 }
});
test('comparison input binding survives serialization without changing ledger returns',()=>{
 const h=history(),signals=[signal('fourteen')],p=lab.replayStrategyPortfolios(h,signals);
 const copy=JSON.parse(JSON.stringify(p));
 const view=lab.describeStrategyComparison(JSON.parse(JSON.stringify(h)),{signals:JSON.parse(JSON.stringify(signals))},copy);
 assert.equal(view.systems[0].accountMetrics.returnPct,p.systems.fourteen.metrics.returnPct);
 assert.equal(view.eligibleForPromotion,false);
});

test('fair comparison group binds dataset, research evidence and execution configuration',()=>{
 const h=history(),base=runUnifiedStrategyProject(h).strategyComparison;
 assert.equal(base.fairComparisonGroup.status,'input-identity-bound-not-certified');
 assert.match(base.fairComparisonGroup.fingerprint,/^[a-f0-9]{64}$/);
 assert.equal(base.fairComparisonGroup.productionCertified,false);
 const revised=history();revised.stocks[0].bars[32].volume++;
 for(const other of [runUnifiedStrategyProject(revised).strategyComparison,
  runUnifiedStrategyProject(h,{portfolioConfig:{feeBps:9}}).strategyComparison,
  runUnifiedStrategyProject(h,{snapshots:{['600001/'+dates[31]]:{symbol:'600001',observedThrough:dates[31]}}}).strategyComparison]){
  assert.notEqual(other.fairComparisonGroup.fingerprint,base.fairComparisonGroup.fingerprint);
 }
});
test('missing native input identities cannot acquire a fair experiment group',()=>{
 const {view}=compare(history(),[]);
 assert.equal(view.fairComparisonGroup.status,'input-identity-missing');assert.equal(view.fairComparisonGroup.fingerprint,null);
});
test('an explicit native dataset mismatch is rejected instead of relabeling the replay',()=>{
 const h=history(),signals=[],portfolios=lab.replayStrategyPortfolios(h,signals);
 assert.throws(()=>lab.describeStrategyComparison(h,{signals,dataFingerprint:'a'.repeat(64)},portfolios),/原生数据指纹/);
});

test('comparison rejects inconsistent original valuation, counts and financial summaries without altering archived rows',()=>{
 const h=history(),signals=SYSTEMS.map(s=>signal(s)),original=lab.replayStrategyPortfolios(h,signals);
 const cases=[
  a=>a.metrics.finalEquity++,a=>a.metrics.returnPct++,a=>a.metrics.maxDrawdownPct++,
  a=>a.metrics.realizedPnl++,a=>a.metrics.closedTrades++,a=>a.metrics.blockedOrders++,
  a=>a.metrics.passSignalsConsidered++,a=>a.metrics.openPositions++,
  a=>a.equity.pop(),a=>a.equity[0].date=dates[0],a=>a.equity[0].cash=-1,
  a=>a.equity.at(-1).cash--,a=>a.equity.at(-1).positions++,
  a=>a.positions.push({symbol:'600002',qty:100,cost:1000}),
  a=>a.fills[0].executionCertified=true,a=>a.fills[0].qty=0,
  a=>a.fills[1].pnl=Infinity,a=>a.orders.pop(),a=>a.canTrade=true
 ];
 for(const mutate of cases){
  const p=structuredClone(original);mutate(p.systems.fourteen);const before=structuredClone(p);
  assert.throws(()=>lab.describeStrategyComparison(h,{signals},p),/独立组合.*账本/);
  assert.deepEqual(p,before);
 }
 assert.deepEqual(lab.describeStrategyComparison(h,{signals},original).systems.map(s=>s.accountMetrics),
  SYSTEMS.map(s=>original.systems[s].metrics));
});
test('wrong buy receipt day or provenance suppresses affected account performance while retaining diagnostic overlap',()=>{
 const h=history(),signals=SYSTEMS.map(s=>signal(s)),p=lab.replayStrategyPortfolios(h,signals);
 for(const change of ['date','provenance']){
  const copy=structuredClone(p),fill=copy.systems.fourteen.fills.find(x=>x.side==='buy');
  if(change==='date')fill.date=fill.signalDate;else fill.signalRef.provenance='wrong';
  const view=lab.describeStrategyComparison(h,{signals},copy),row=view.systems.find(x=>x.id==='fourteen');
  assert.equal(view.status,'unavailable');assert.equal(row.status,'account-evidence-unavailable');
  assert.equal(row.paperReturnPct,null);assert.equal(row.paperDrawdownPct,null);assert.equal(row.accountMetrics,null);
  assert.equal(row.buyFills,null);assert.equal(row.versionAttribution,null);
  const pair=view.complementarity.pairs[0];assert.equal(pair.fillEvidenceAvailable,false);
  assert.equal(pair.sharedPassBothBought,null);assert.equal(pair.bothPass,1);
 }
});

test('comparison verifies recorded win-rate count and original Sharpe arithmetic without modifying replay',()=>{
 const h=history(),signals=SYSTEMS.map(s=>signal(s)),original=lab.replayStrategyPortfolios(h,signals);
 const metrics=original.systems.fourteen.metrics;assert.equal(metrics.closedTrades,1);assert.ok(Number.isFinite(metrics.sharpeEstimate));
 for(const mutate of [m=>m.winRatePct=m.winRatePct===100?0:100,m=>m.winRatePct=50,m=>m.sharpeEstimate+=1,m=>m.sharpeEstimate=null]){
  const p=structuredClone(original);mutate(p.systems.fourteen.metrics);const before=structuredClone(p);
  assert.throws(()=>lab.describeStrategyComparison(h,{signals},p),/独立组合.*账本/);assert.deepEqual(p,before);
 }
 assert.deepEqual(lab.describeStrategyComparison(h,{signals},original).systems.map(s=>s.accountMetrics),
  SYSTEMS.map(s=>original.systems[s].metrics));
});
test('ordinary rounded zero P&L preserves legal winning, losing and breakeven replay without inventing fractional wins',()=>{
 for(const delta of [0,1e-9,-1e-9]){
  const h=history(),signals=SYSTEMS.map(s=>signal(s)),bars=h.stocks[0].bars;
  bars[33].open=bars[32].open+delta;
  const p=lab.replayStrategyPortfolios(h,signals,{config:{feeBps:0,slippageBps:0,sellTaxBps:0,minCommission:0}});
  const a=p.systems.fourteen;assert.equal(a.metrics.closedTrades,1);assert.ok(a.fills.find(f=>f.side==='sell').pnl===0);
  assert.equal(a.metrics.winRatePct,delta>0?100:0);
  const copy=JSON.parse(JSON.stringify(p));
  assert.equal(lab.describeStrategyComparison(h,{signals},copy).systems[0].accountMetrics.winRatePct,a.metrics.winRatePct);
  copy.systems.fourteen.metrics.winRatePct=50;
  assert.throws(()=>lab.describeStrategyComparison(h,{signals},copy),/独立组合.*账本/);
 }
});
test('no exits and constant equity retain unknown win rate and Sharpe instead of a fabricated numeric zero',()=>{
 const h=history(),p=lab.replayStrategyPortfolios(h,[]);
 assert.equal(p.systems.fourteen.metrics.winRatePct,null);assert.equal(p.systems.fourteen.metrics.sharpeEstimate,null);
 for(const key of ['winRatePct','sharpeEstimate']){
  const copy=structuredClone(p);copy.systems.fourteen.metrics[key]=0;
  assert.throws(()=>lab.describeStrategyComparison(h,{signals:[]},copy),/独立组合.*账本/);
 }
});

test('C03 ordinary order and fill receipts must agree before projecting account performance',()=>{
 const h=history(),signals=SYSTEMS.map(s=>signal(s)),original=lab.replayStrategyPortfolios(h,signals);
 for(const mutate of [
  a=>a.orders.find(o=>o.side==='buy').price++,
  a=>a.orders.find(o=>o.side==='sell').qty++,
  a=>a.orders.find(o=>o.side==='buy').symbol='600002',
  a=>a.orders[1]={...a.orders[0]},
  a=>a.orders.reverse(),
  a=>a.fills.find(f=>f.side==='sell').fees++
 ]){
  const copy=JSON.parse(JSON.stringify(original));mutate(copy.systems.fourteen);
  const before=structuredClone(copy),v=lab.describeStrategyComparison(h,{signals},copy),row=v.systems.find(x=>x.id==='fourteen');
  assert.equal(v.status,'unavailable');assert.match(v.reason,/委托与成交回执/);
  assert.equal(row.status,'account-evidence-unavailable');assert.equal(row.paperReturnPct,null);
  assert.equal(row.paperDrawdownPct,null);assert.equal(row.accountMetrics,null);
  assert.equal(row.versionAttribution,null);assert.equal(row.buyFills,null);
  for(const pair of v.complementarity.pairs.filter(x=>x.a==='fourteen'||x.b==='fourteen')){
   assert.equal(pair.fillEvidenceAvailable,false);assert.equal(pair.sharedPassBothBought,null);
  }
  assert.deepEqual(copy,before);
 }
 const roundtrip=JSON.parse(JSON.stringify(original));
 roundtrip.systems.fourteen.orders=roundtrip.systems.fourteen.orders.map(o=>Object.fromEntries(Object.entries(o).reverse()));
 const valid=lab.describeStrategyComparison(h,{signals},roundtrip);
 assert.deepEqual(valid.systems.map(s=>s.accountMetrics),SYSTEMS.map(s=>original.systems[s].metrics));
});

test('C08 ordinary recorded cost, turnover basis and closing exposure are descriptive and never modify the ledger',()=>{
 const h=history(),signals=SYSTEMS.map(s=>signal(s)),original=lab.replayStrategyPortfolios(h,signals);
 const before=structuredClone(original),v=lab.describeStrategyComparison(h,{signals},original);
 for(const row of v.systems){
  const a=original.systems[row.id],s=row.executionSummary,ordinary=a.fills.filter(f=>f.execution!=='provider-settlement');
  const gross=ordinary.reduce((n,f)=>n+f.qty*f.price,0),fees=ordinary.reduce((n,f)=>n+f.fees,0);
  assert.equal(s.basis,'recorded-rounded-ordinary-paper-fills-and-close-valuations');
  assert.equal(s.status,'paper-receipts-observed');assert.equal(s.ordinaryFillCount,ordinary.length);
  assert.equal(s.buyFillCount,1);assert.equal(s.sellFillCount,1);assert.equal(s.settlementExitCount,0);
  assert.equal(s.grossRecordedNotionalCny,Number(gross.toFixed(4)));
  assert.equal(s.recordedOrdinaryFeesCny,Number(fees.toFixed(4)));
  assert.equal(s.grossNotionalToInitialCashPct,Number((gross/a.metrics.initialCash*100).toFixed(4)));
  assert.equal(s.valuationSessions,a.equity.length);assert.equal(s.investedCloseSessions,a.equity.filter(e=>e.positions>0).length);
  assert.equal(s.maxMarkedInvestedPct,Number(Math.max(0,...a.equity.map(e=>(1-e.cash/e.equity)*100)).toFixed(4)));
  assert.equal(s.canTrade,false);assert.equal(s.verifiedLive,false);assert.equal(s.rankingAuthorized,false);
  assert.deepEqual(row.accountMetrics,a.metrics);
 }
 assert.deepEqual(original,before);
 const bad=structuredClone(original);bad.systems.fourteen.orders[0].price++;
 assert.equal(lab.describeStrategyComparison(h,{signals},bad).systems[0].executionSummary,null);
});
test('C08 zero ordinary costs only follow assessed receipts; unassessed is unknown',()=>{
 const h=history(),empty=compare(h,[]).view;
 assert.ok(empty.systems.every(x=>x.executionSummary===null));
 const blocked=history();blocked.stocks[0].bars[32].volume=0;
 const view=compare(blocked,SYSTEMS.map(s=>signal(s))).view;
 for(const row of view.systems){
  const s=row.executionSummary;
  assert.equal(row.status,'no-buy-fills');assert.equal(row.paperReturnPct,null);
  assert.equal(s.status,'no-ordinary-fills');assert.equal(s.ordinaryFillCount,0);
  assert.equal(s.grossRecordedNotionalCny,0);assert.equal(s.recordedOrdinaryFeesCny,0);
  assert.equal(s.investedCloseSessions,0);assert.equal(s.maxMarkedInvestedPct,0);
 }
 const zero=compare(h,SYSTEMS.map(s=>signal(s)),{feeBps:0,sellTaxBps:0,minCommission:0}).view;
 assert.ok(zero.systems.every(x=>x.executionSummary.recordedOrdinaryFeesCny===0&&x.executionSummary.grossRecordedNotionalCny>0));
});
