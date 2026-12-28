'use strict';
// #168 STR13. Node 22 from V6_BO. Recompute gross label IC, not a paid
// execution, trading decision, or a confirmation of causal strategy decay.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const digest=v=>require('node:crypto').createHash('sha256').update(v).digest('hex');
const req=require('node:module').createRequire(path.resolve('server.js'));
const V=req('./src/core/taskbook-real-verification-runtime.cjs');
const root=path.resolve('..'), bytes=fs.readFileSync(path.join(root,'docs/validation/fayo-wb122-real-market-input-20261225.json'));
assert.equal(digest(bytes),'0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6');
const {stocks,tradeDates:dates,splitDay:split}=JSON.parse(bytes);
const factors=V.factorDefinitions(root).defs.map(x=>x.id);
assert.deepEqual(factors,['qlib_cord20','qlib_vsumd20','qlib_wvma20','amihud_illiq20_rmb','qlib_sumd20']);
const names=stocks.map(s=>s.symbol),byName=new Map(stocks.map(s=>[s.symbol,new Map(s.bars.map(b=>[b.date,b]))]));
assert.equal(names.length,24);
assert.equal(byName.size,24);
assert.equal(dates.length-split,109);
for(const stock of stocks){
  assert.deepEqual(stock.bars.map(b=>b.date),dates);
  for(const b of stock.bars.slice(split-80)){
    assert.ok(V.replayBarUsable(b,b.date,stock.symbol));
    assert.equal(b.amount,undefined);
  }
}
const daily=V.dailyLearning(root,dates,names,byName,split,factors);
const T=req('./src/core/total-taskbook-closure-runtime.cjs');
const data=fs.readFileSync(process.argv[2]),csv=fs.readFileSync(process.argv[3]);
assert.equal(digest(data),'a469f83d92d7150c96cfa11b7d7d0f581719473f08bb7534827e4b86c32135fe');
assert.equal(digest(csv),'ad56c6a118a4c76a18f1a99eb6ee4003d71f83c86a3d00d058036226929c3db8');
const original=csv.toString().trimEnd().split('\n').slice(1).map(r=>r.split(','));
const paper=T.businessLoop(root,{postCloseSZSEProof:data}).fixedHorizon;
const flags=new Map(),monitor={active:0,watch:0,inspection:0,inspectionWhilePaused:0};
assert.equal(original.length,545);
for(const [i,day] of daily.dailyReport.entries()){
 const prior=original.slice(i*5,i*5+5);
 const at=daily.trialLedger.entries.filter(r=>r.lastObservationDay===day.day);
 assert.equal(at.length,day.shadowTrial.inspectedTrial?2:1);
 assert.equal(at.at(-1).fingerprint,day.shadowTrial.realTrialRecord);
 const paused=day.health.some(h=>h.reasons.includes('recent-factor-decay-or-sign-reversal'));
 const expected=paused?'paused-shadow-decay':'paused-shadow-cooldown';
 assert.equal(at[0].status,expected);
 for(const [j,f] of prior.entries()){
  assert.equal(f.length,18);
  assert.equal(f[0],day.day);
  assert.equal(f[1],day.factorEffect[j].id);
  assert.equal(f[3]?Number(f[3]):null,day.factorEffect[j].ic);
  assert.equal(f[7],day.candidateStates[j].state);
  assert.equal(f[13],expected);
  assert.equal(f[15],day.shadowTrial.status);
 }
 assert.equal(day.shadowTrial.promoted,0);
 assert.equal(day.version.productionWeightsChanged,false);
 if(paused)monitor.active++;else monitor.watch++;
 if(at.length===2){
   monitor.inspection++;if(paused)monitor.inspectionWhilePaused++;
 }
 flags.set(day.day,paused?'decay':'monitor');
}
assert.deepEqual(monitor,{active:71,watch:38,inspection:5,inspectionWhilePaused:4});

const cents=n=>Math.round(n*100);
const results={};
for(const key of ['candidate','baseline']){
 const r=paper[key], index=new Map(),closed=new Set();
 assert.equal(r.holdDays,3);
 assert.equal(r.earlyExitCount,0);
 assert.equal(r.feeBps,8);assert.equal(r.sellTaxBps,5);
 assert.equal(r.fillsAreRealTrades,false);assert.equal(r.formalWeightsChanged,false);
 assert.equal(r.limitEvidence.postCloseOnly,true);
 assert.equal(r.limitEvidence.eligibilityConfirmed,false);
 assert.deepEqual(r.equityCurve.map(s=>s.day),[...flags.keys()]);
 let fee=0,pnl=0;
 for(const row of r.fillsDetail){
  assert.equal(row.simulated,true);assert.ok(!index.has(row.tradeId));
  const open=byName.get(row.code).get(row.tradingDay).open;
  const amount=cents(open)*row.quantity;
  assert.equal(cents(row.amount),amount);
  const charge=Math.round(amount*8/10000)+(row.side==='SELL'?Math.round(amount*5/10000):0);
  assert.equal(charge,cents(row.fee));
  fee+=charge;index.set(row.tradeId,row);
 }
 assert.equal(fee,cents(r.feeTotal));
 const counts={decay:{closed:0,grossLoss:0,netLoss:0,feeReversal:0},
   monitor:{closed:0,grossLoss:0,netLoss:0,feeReversal:0}};
 for(const c of r.closedTradeDetails){
   const a=index.get(c.buyTradeId),b=index.get(c.sellTradeId);
   assert.equal(a.side,'BUY');assert.equal(b.side,'SELL');
   assert.equal(a.code,c.code);assert.equal(b.code,c.code);
   assert.equal(a.tradingDay,c.buyDay);assert.equal(b.tradingDay,c.sellDay);
   assert.equal(a.quantity,b.quantity);
   assert.ok(c.holdDays>=3);
   for(const leg of [a,b]){
    assert.ok(!closed.has(leg.tradeId));closed.add(leg.tradeId);
   }
   const gross=cents(b.amount)-cents(a.amount), net=gross-cents(a.fee)-cents(b.fee);
   assert.equal(gross,cents(c.grossPnl));assert.equal(net,cents(c.netPnl));pnl+=net;
   const totals=counts[flags.get(c.sellDay)];
   totals.closed++;
   if(gross<=0)totals.grossLoss++;
   if(net<=0)totals.netLoss++;
   if(gross>0&&net<=0)totals.feeReversal++;
 }
 assert.equal(pnl,cents(r.realizedPnl));
 assert.equal(index.size-closed.size,r.openAtEnd.length);
 assert.ok(r.openAtEnd.every(x=>x.realizedPnl===null));
 results[key]={trades:r.closedTradeDetails.length,feeChecks:index.size,unsettled:r.openAtEnd.length,byExitDay:counts};
}
console.log(JSON.stringify({days:flags.size,monitor,results,realTrades:false,originalHorizon:3,
  causalEffect:false,canTrade:false,productionChanges:false,formalSignoff:false}));
