'use strict';
// Reuse the frozen WB129 selection, not a newly fitted trading rule.
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const {createHash} = require('node:crypto');
const load = createRequire(process.cwd()+'/V6_BO/src/core/index.js');
const E = load('./wb129-research-evidence.cjs');
const {doubleCommission} = load('./research-commission-stress');
const {ledgerBacktest} = load('../strategy/research-v2-position-ledger-backtest');
const {researchMarket} = load('../strategy/historical-session');
const {readResearchCalendar} = load('./research-calendar-source');
const {frozenTopKSelection} = load('./factor-redundancy');
const A=E.loadEvidenceArchives(process.cwd());
assert.equal(A.files.wb122.sha256,'0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6');
const defs=E.factorFormulaRegistry(A), frame=E.buildFrozenPanels(A,defs);
const ids=defs.definitions.map(f=>f.id);
const ic=E.dailyCrossSectionRankIC(frame,ids);
const fit=E.fitTrainingOnly(ic,ids,1,frame.split,A.files.wb122.sha256);
const {dates,split}=frame;
assert.equal(split,A.wb122.splitDay);
for(const day of Object.values(fit.fitDays).flat()){
  const i=dates.indexOf(day);
  assert.ok(i>=0 && i+1<split);
}
const stocks=A.wb122.stocks.map(s=>({...s,market:researchMarket(s)}));
for (const symbol of ['600000','000001']) {
  const cal=readResearchCalendar({symbol,asOf:Date.parse('2026-12-27T18:00:00+08:00')});
  assert.deepEqual(cal.tradeDates.filter(d=>d>=dates[split] && d<=dates.at(-1)),dates.slice(split));
}
const frozen=frame.panels.map((p,i)=>{
  if(i<split)return null;
  const r=E.syntheticScores(p.rows,fit.retainedFactorIds,fit.orientation,fit.weights);
  assert.equal(r.rows.length,stocks.length);
  const {weights,tiedBoundary}=frozenTopKSelection(r.scores,3);
  assert.equal(tiedBoundary,false);
  return r.rows.filter((_,j)=>weights[j]>0).map(row=>row.symbol);
});
const schedule=[{version:'research-only',effectiveFrom:dates[split],feeBps:8,minFee:5,sellTaxBps:5}];
const scenarios=[];
for (const multiplier of [1,2]) for (const slippageBps of [10,20]) {
  const feeSchedules=multiplier===1?schedule:doubleCommission(schedule);
  const r=ledgerBacktest({stocks,source:'imported',start:split,tradingDates:dates,
    initialCash:1000000,holdDays:3,topN:3,lotSize:100,slippageBps,feeSchedules,
    selectCandidates(input,d){
      assert.ok(input.every(s=>s.bars.at(-1).date===dates[d]));
      return frozen[d];
    }});
  const fills=r.orders.filter(o=>o.status==='filled');
  assert.ok(r.trades.length>0);
  for(const o of fills){
    const e=o.feeEvidence;
    const rawCommission=Math.max(5*multiplier,e.gross*8*multiplier/10000);
    const tax=o.side==='sell'?e.gross*5/10000:0;
    assert.equal(Math.round(o.fees*100),Math.round((rawCommission+tax+Number.EPSILON)*100));
    assert.equal(o.shares%100,0);
    if(o.side==='buy')assert.ok(frozen[o.day-1].includes(o.symbol));
  }
  assert.ok(r.trades.every(t=>t.sellDay>=t.buyDay+3));
  assert.equal(r.signalExecution.status,'descriptive-only');
  scenarios.push({multiplier,slippageBps,metrics:r.metrics,orders:r.orders.length,
    filled:fills.length,blocked:r.orders.filter(o=>o.status==='blocked').length,
    fees:+fills.reduce((s,o)=>s+o.fees,0).toFixed(2),open:r.openPositions.length,
    detailSha256:createHash('sha256').update(JSON.stringify([r.orders,r.trades,r.equity])).digest('hex')});
}
console.log(JSON.stringify({ids:['STR06','STR08','STR10'],archive:A.files.wb122,
  scope:'既有历史留出段，固定原 H1 训练方向与权重，次日开盘模拟，持有三日。每次最多三股。费用为研究假设。未核实当时实收、完整权益、证券状态、盘口、逐板手数或成交，原价损益不作有效性结论。',
  verifiedLive:false,autoPromotion:false,first:dates[split],last:dates.at(-1),sessions:dates.length-split,
  stocks:stocks.length,fit:fit.fingerprint,signalsSha256:createHash('sha256').update(JSON.stringify(frozen)).digest('hex'),
  schedule,scenarios},null,2));
