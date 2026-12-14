'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {attributeIndependentStrategies}=require('../src/core/independent-strategy-attribution');
const {runOfflineResearchClosure}=require('../src/core/offline-research-closure');
const dates=Array.from({length:40},(_,i)=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10));
const history={source:'fixture',asOf:dates.at(-1),stocks:[{code:'000001',market:'main',bars:dates.map((date,i)=>({date,open:10+i*.01,high:10.5+i*.01,low:9.5+i*.01,close:10+i*.01,volume:10000}))}]};
const signal={system:'fourteen',symbol:'000001',date:dates[33],verdict:'pass',provenance:'native-evaluator-test'};
test('no supplied independent evidence never fabricates four strategy returns',()=>{const r=attributeIndependentStrategies(history);for(const s of Object.values(r.systems)){assert.equal(s.status,'not-evaluated');assert.equal(s.winRatePct,null);}});
test('dated native evidence yields strictly later execution and cost-aware return',()=>{const r=attributeIndependentStrategies(history,{evidence:[signal]});assert.equal(r.systems.fourteen.paperTrades,1);assert.equal(r.systems.bazi.status,'not-evaluated');assert.equal(r.records[0].outcome.entryDate,dates[34]);assert.equal(r.records[0].outcome.exitDate,dates[35]);const high=attributeIndependentStrategies(history,{evidence:[signal],feeBps:100,slippageBps:100,sellTaxBps:100});assert.ok(high.records[0].outcome.netReturnPct<r.records[0].outcome.netReturnPct);});
test('reject duplicates, fake provenance and unrecognized strategy',()=>{assert.throws(()=>attributeIndependentStrategies(history,{evidence:[signal,signal]}),/重复/);assert.throws(()=>attributeIndependentStrategies(history,{evidence:[{...signal,provenance:''}]}),/来源/);assert.throws(()=>attributeIndependentStrategies(history,{evidence:[{...signal,system:'invented'}]}),/无效/);});
test('unknown and final-session signals never create fake trades',()=>{const r=attributeIndependentStrategies(history,{evidence:[{...signal,verdict:'unknown'},{...signal,date:dates[39]}]});assert.equal(r.systems.fourteen.paperTrades,0);assert.equal(r.systems.fourteen.winRatePct,null);});
test('offline closure exposes four independent unavailable states without changing ranking',()=>{const r=runOfflineResearchClosure(history);assert.equal(r.strategyAttribution.systems.python.status,'not-evaluated');assert.equal(r.canTrade,false);assert.equal(r.ranking.length,1);});

test('independent attribution rejects adjusted execution prices',()=>{
 assert.throws(()=>attributeIndependentStrategies({...history,priceBasis:'hfq'},{evidence:[signal]}),/未复权/);
});
test('opening locked limits and suspended rows cannot be estimated fills',()=>{
 const locked=structuredClone(history),b=locked.stocks[0].bars[34],prior=locked.stocks[0].bars[33];
 b.open=Math.round(prior.close*110)/100;b.high=b.open+.01;b.low=prior.close;b.close=prior.close;
 assert.equal(attributeIndependentStrategies(locked,{evidence:[signal]}).records[0].outcome.status,'blocked');
 const halted=structuredClone(history);halted.stocks[0].bars[34].suspended=true;
 assert.equal(attributeIndependentStrategies(halted,{evidence:[signal]}).records[0].outcome.status,'blocked');
});
test('a 20 percent board uses the original opening-price gate, not a fixed 10 percent rule',()=>{
 const board=structuredClone(history),stock=board.stocks[0],b=stock.bars[34],prior=stock.bars[33];
 stock.market='chinext';b.open=b.close=b.high=b.low=Math.round(prior.close*110)/100;
 assert.equal(attributeIndependentStrategies(board,{evidence:[signal]}).records[0].outcome.status,'blocked','000001 is not ChiNext');
 stock.code='300001';
 assert.equal(attributeIndependentStrategies(board,{evidence:[{...signal,symbol:stock.code}]}).records[0].outcome.status,'paper-estimate');
});

test('gross move and declared fee, tax and slippage reconcile to the same original net estimate',()=>{
 const r=attributeIndependentStrategies(history,{evidence:[signal]}),o=r.records[0].outcome,a=o.attribution;
 assert.equal(o.status,'paper-estimate');assert.equal(a.netReturnPct,o.netReturnPct);
 assert.ok(Math.abs(a.grossReturnPct-a.slippageDragPctPoints-a.feeDragPctPoints-a.sellTaxDragPctPoints-a.netReturnPct-a.roundingResidualPctPoints)<1e-8);
 assert.equal(a.actualProfitVerified,false);assert.equal(a.executionCertified,false);
});
test('explicit future, reversed or malformed signal receipts cannot become an earlier paper trade',()=>{
 const cutoff=Date.parse(dates[34]+'T09:30:00+08:00');
 for(const patch of [{knownAt:cutoff},{signalAt:cutoff-1,knownAt:cutoff-2},{knownAt:null},{knownAt:'bad'}]){
  const r=attributeIndependentStrategies(history,{evidence:[{...signal,...patch}]});
  assert.equal(r.records[0].outcome.status,'blocked');assert.equal(r.systems.fourteen.paperTrades,0);
 }
 const r=attributeIndependentStrategies(history,{evidence:[{...signal,signalAt:cutoff-3000,knownAt:cutoff-2000,recordedAt:cutoff-1000}]});
 assert.equal(r.records[0].receipt.status,'declared-before-entry');assert.equal(r.records[0].receipt.certified,false);
});
test('matched policy comparison uses same feasible opportunity and keeps missing or unknown decisions outside denominator',()=>{
 const systems=['fourteen','bazi','gpt','python'];
 const known=systems.map((system,i)=>({...signal,system,verdict:i===0?'pass':'fail'}));
 let r=attributeIndependentStrategies(history,{evidence:known}),m=r.matchedAttribution;
 assert.equal(m.comparable,1);assert.equal(m.systems.fourteen.meanCashBaselinePolicyReturnPct,r.records[0].outcome.netReturnPct);
 assert.equal(m.systems.bazi.meanCashBaselinePolicyReturnPct,0);assert.equal(r.systems.bazi.paperTrades,0);
 assert.equal(r.records[1].opportunity.status,'paper-estimate');assert.equal(m.independentEffectVerified,false);
 r=attributeIndependentStrategies(history,{evidence:known.slice(1)});assert.equal(r.matchedAttribution.missingDecision,1);assert.equal(r.matchedAttribution.systems.bazi.meanCashBaselinePolicyReturnPct,null);
 r=attributeIndependentStrategies(history,{evidence:known.map((s,i)=>i===1?{...s,verdict:'unknown'}:s)});assert.equal(r.matchedAttribution.unknownDecision,1);assert.equal(r.matchedAttribution.comparable,0);
 const halted=structuredClone(history);halted.stocks[0].bars[34].suspended=true;
 r=attributeIndependentStrategies(halted,{evidence:known});assert.equal(r.matchedAttribution.unobservableOpportunity,1);
});

test('direct attribution preserves evaluator versions and rejects explicit future observation cutoffs',()=>{
 const ids=['fourteen','bazi','gpt','python'];
 const evidence=ids.map(system=>({...signal,system,observedThrough:signal.date,evaluatorVersion:'v1'}));
 const r=attributeIndependentStrategies(history,{evidence});
 assert.deepEqual(r.matchedAttribution.systems.fourteen.evaluatorVersions,['v1']);
 assert.equal(r.records[0].observedThrough,signal.date);
 assert.throws(()=>attributeIndependentStrategies(history,{evidence:[{...signal,observedThrough:dates[34]}]}),/截止日/);
 assert.throws(()=>attributeIndependentStrategies(history,{evidence:[{...signal,evaluatorVersion:'  '}]}),/评估器版本/);
});

test('first availability and revision at the opening cutoff cannot enter the matched pool',()=>{
 const cutoff=Date.parse(dates[34]+'T09:30:00+08:00');
 const known={signalAt:cutoff-3000,knownAt:cutoff-2000,recordedAt:cutoff-1000};
 for(const key of ['availableAt','firstKnownAt','receivedAt','revisedAt']){
  const evidence=['fourteen','bazi','gpt','python'].map(system=>({...signal,system,...known,...(system==='gpt'?{[key]:cutoff}:{})}));
  const r=attributeIndependentStrategies(history,{evidence});
  assert.equal(r.records[2].receipt.status,'invalid-or-late');
  assert.equal(r.matchedAttribution.lateOrInvalidReceipt,1);
 }
});
test('security-date comparison rejects mismatched cost assumptions at identical rounded net and checks all four identities',()=>{
 const {compareMatchedStrategies}=require('../src/core/independent-strategy-attribution');
 const evidence=['fourteen','bazi','gpt','python'].map(system=>({...signal,system}));
 const rows=attributeIndependentStrategies(history,{evidence}).records;
 assert.deepEqual(rows[0].opportunity.costAssumptions,{feeBps:8,slippageBps:10,sellTaxBps:5});
 rows[1].opportunity.costAssumptions={feeBps:9,slippageBps:10,sellTaxBps:5};
 assert.equal(compareMatchedStrategies(rows).conflictingOpportunity,1);
 rows[1].system='unrecognized';
 assert.equal(compareMatchedStrategies(rows).missingDecision,1);
});
test('missed-selection funnel includes unknown, blocked and unsupplied decisions; excursion ends at exit open',()=>{
 const sample=structuredClone(history),bars=sample.stocks[0].bars;
 bars[34].low=9;bars[34].high=11;bars[35].open=10.9;bars[35].high=30;bars[35].low=1;
 const evidence=[signal,{...signal,system:'bazi',verdict:'fail'},{...signal,system:'gpt',verdict:'unknown'},
  {...signal,date:dates[39]}];
 const r=attributeIndependentStrategies(sample,{evidence,slippageBps:0}),f=r.matchedAttribution.systems;
 const entry=bars[34].open;
 assert.ok(Math.abs(r.records[0].outcome.excursion.maxAdversePct-(9/entry-1)*100)<.0001);
 assert.ok(Math.abs(r.records[1].opportunity.excursion.maxFavorablePct-(11/entry-1)*100)<.0001);
 assert.equal(r.records[1].outcome.status,'not-evaluated');
 assert.deepEqual(f.fourteen.funnel,{attemptedPool:2,selected:2,notSelected:0,unknown:0,missingDecision:0,selectedUnobservable:1,notSelectedUnobservable:0});
 assert.equal(f.python.funnel.missingDecision,2);assert.equal(f.gpt.funnel.unknown,1);
});
test('an imported price path cannot certify historical universe membership or the two opening sessions',()=>{
 const data=structuredClone(history);data.source='imported';data.priceBasis='unadjusted';
 const target=()=>attributeIndependentStrategies(data,{evidence:[signal]}).records[0].outcome;
 assert.equal(target().status,'blocked');
 data.universeHistory=[{symbol:'000001',from:dates[0],through:dates.at(-1),eligible:true,source:'fixture-declaration',knownAt:dates[0]+'T09:00:00+08:00'}];
 assert.equal(target().status,'blocked');
 for(const i of [34,35]){
  const b=data.stocks[0].bars[i],open=Date.parse(b.date+'T09:30:00+08:00');
  Object.assign(b,{suspended:false,isST:false,tradable:true,corporateAction:false,corporateActionKnownAt:open,
   statusKnownAt:open,limitKnownAt:open,noPriceLimit:false,upperLimit:11.3,lowerLimit:9.3});
 }
 assert.equal(target().status,'paper-estimate');
 data.stocks[0].bars[35].statusKnownAt++;assert.equal(target().status,'blocked');
});

test('explicit internally reversed availability clocks cannot certify a before-entry receipt',()=>{
 const cutoff=Date.parse(dates[34]+'T09:30:00+08:00');
 const base={...signal,signalAt:cutoff-5000,knownAt:cutoff-4000,recordedAt:cutoff-1000};
 for(const patch of [{availableAt:cutoff-4500},{firstKnownAt:cutoff-500,availableAt:cutoff-1000},
  {firstKnownAt:cutoff-500},{receivedAt:cutoff-500}]){
  const evidence=['fourteen','bazi','gpt','python'].map(system=>({...base,system,...(system==='gpt'?patch:{})}));
  const r=attributeIndependentStrategies(history,{evidence}),bad=r.records[2];
  assert.equal(bad.receipt.status,'invalid-or-late');assert.equal(bad.outcome.status,'blocked');
  assert.equal(r.matchedAttribution.comparable,0);assert.equal(r.matchedAttribution.lateOrInvalidReceipt,1);
  assert.equal(r.records[0].outcome.status,'paper-estimate');
 }
});
test('partial receipts still reject explicit chronology conflicts instead of ignoring missing core fields',()=>{
 const at=Date.parse(dates[33]+'T16:00:00+08:00');
 for(const patch of [{knownAt:at+1,availableAt:at},{firstKnownAt:at+1,availableAt:at},
  {firstKnownAt:at+1,recordedAt:at},{receivedAt:at+1,recordedAt:at}]){
  const r=attributeIndependentStrategies(history,{evidence:[{...signal,...patch}]});
  assert.equal(r.records[0].receipt.status,'invalid-or-late');assert.equal(r.systems.fourteen.paperTrades,0);
 }
});
test('the original replay keeps contradictory clocks out of per-version returns and matched comparisons',()=>{
 const {replayStrategyEvidence}=require('../src/core/strategy-evidence-replay');
 const at=Date.parse(dates[33]+'T16:00:00+08:00');
 const signals=['fourteen','bazi','gpt','python'].map(system=>({...signal,system,observedThrough:signal.date,evaluatorVersion:'receipt/v1',
  signalAt:at,knownAt:at+1,recordedAt:at+4,...(system==='gpt'?{receivedAt:at+5}:{})}));
 const r=replayStrategyEvidence(history,{source:'fixed-regression-input',generatedAt:dates[39]+'T16:00:00+08:00',signals});
 const window=r.windows.unassigned;
 assert.equal(r.receiptValidationVersion,'v6-independent-receipt-2');
 assert.equal(window.systems.gpt.paperTrades,0);assert.equal(window.systems.gpt.versionSummaries[0].paperTrades,0);
 assert.equal(window.matchedAttribution.comparable,0);assert.equal(window.records[2].receipt.status,'invalid-or-late');
});
test('equal numeric and ISO clocks, honest partial receipts and undated legacy evidence retain their meanings',()=>{
 const at=Date.parse(dates[33]+'T16:00:00+08:00'),iso=new Date(at).toISOString();
 const timed={...signal,signalAt:at,knownAt:iso,recordedAt:at,firstKnownAt:iso,receivedAt:at,availableAt:iso};
 const before=structuredClone(timed),r=attributeIndependentStrategies(history,{evidence:[timed]});
 assert.equal(r.records[0].receipt.status,'declared-before-entry');assert.equal(r.records[0].receipt.certified,false);
 assert.equal(r.records[0].outcome.status,'paper-estimate');assert.deepEqual(timed,before);
 assert.equal(attributeIndependentStrategies(history,{evidence:[{...signal,firstKnownAt:at,availableAt:iso}]}).records[0].receipt.status,'partial-receipt');
 assert.equal(attributeIndependentStrategies(history,{evidence:[signal]}).records[0].receipt.status,'undated-receipt');
});
