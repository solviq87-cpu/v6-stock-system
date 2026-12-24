'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {reviewNativeBacktest}=require('../src/strategy/native-backtest-review');
const {SYSTEMS}=require('../src/core/independent-strategy-attribution');

const days=['2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11','2026-12-14','2026-12-15'];
const source={source:'tencent-index',symbol:'sh000001',retrievedAt:10,rawHash:'example',
 records:days.map((tradeDate,i)=>({tradeDate,shanghaiClose:[10,11,9,9,10,9,8][i]}))};
const history={asOf:days.at(-1),stocks:[{bars:days.map(date=>({date}))}]};
const costs={feeBps:8,slippageBps:10,sellTaxBps:5};
function signalGroup(symbol,day,net,passes,{late=false,conflicting=false}={}){
 return SYSTEMS.map((system,i)=>{
  const verdict=passes.includes(system)?'pass':'fail';
  const opportunity={status:'paper-estimate',entryDate:days[day+1],exitDate:days[day+2],
   netReturnPct:i===3&&conflicting?net+1:net,costAssumptions:costs};
  return {symbol,signalDate:days[day],system,verdict,evaluatorVersion:'v1',
   receipt:{status:late&&i===0?'invalid-or-late':'declared-before-entry'},
   opportunity,outcome:verdict==='pass'?opportunity:{status:'not-evaluated'}};
 });
}
function scope(records){
 return reviewNativeBacktest(history,{}, {dataFingerprint:'example',replay:{windows:{outOfSample:{records}}}}, {index:source});
}

test('STR04 uses original net outcome and risk in matching index direction and preserves empty regimes',()=>{
 const r=scope([...signalGroup('600000',1,-2,['fourteen']),...signalGroup('600000',2,4,['fourteen'])]);
 const environments=r.windows.outOfSample.market.environments;
 const up=environments.find(x=>x.name==='index-up'),down=environments.find(x=>x.name==='index-down');
 assert.equal(up.systems.fourteen.meanNetReturnPct,-2);
 assert.equal(up.systems.fourteen.lossCount,1);
 assert.equal(up.systems.fourteen.worstLoss.signalDate,days[1]);
 assert.equal(down.systems.fourteen.meanNetReturnPct,4);
 assert.equal(down.systems.fourteen.worstLoss,null);
 assert.equal(environments.find(x=>x.name==='index-flat').systems.fourteen.meanNetReturnPct,null);
 assert.equal(r.canTrade,false);
});

test('STR05 only pairs comparable cohorts and skips late, conflicting and overlapping windows',()=>{
 const a=['fourteen','bazi'],b=['fourteen'];
 const r=scope([
  ...signalGroup('600000',0,6,a),...signalGroup('600001',0,2,b),
  ...signalGroup('600000',1,15,a),...signalGroup('600001',1,2,b),
  ...signalGroup('600000',2,100,a,{late:true}),...signalGroup('600001',2,100,b,{conflicting:true}),
  ...signalGroup('600000',3,-2,a),...signalGroup('600001',3,0,b),
 ]);
 const v=r.windows.outOfSample.resonance,selected=v.comparisons.find(x=>x.system==='fourteen');
 assert.equal(v.counts.comparable,6);
 assert.equal(v.counts.receiptUnavailable,1);
 assert.equal(v.counts.conflictingExecution,1);
 assert.equal(selected.overlappingWindowsSkipped,1);
 assert.equal(selected.coMean,2);
 assert.equal(selected.singleMean,1);
 assert.equal(selected.differencePctPoints,1);
 assert.equal(v.effectVerified,false);
});

test('STR09 keeps roster coverage unknown despite a separately observed market denominator',()=>{
 const roster={breadth:{day:history.asOf,source:'archive',total:5000,observed:4990,knownAt:9}};
 const r=reviewNativeBacktest(history,{}, {dataFingerprint:'example',replay:{windows:{}}}, {roster});
 assert.equal(r.roster.status,'unknown');
 assert.equal(r.roster.fullHistoricalUniverseVerified,false);
 assert.equal(r.roster.listedSample.rosterCount,5000);
 assert.deepEqual(r.roster.missingDates,days);
});

test('STR05 rejects mixed costs across stocks without order-dependent pairing',()=>{
 const co=signalGroup('600010',0,8,['fourteen','python']);
 const single=signalGroup('600011',0,2,['fourteen']);
 for(const r of co)r.opportunity.costAssumptions={...costs,sellTaxBps:6};
 for(const records of [[...co,...single],[...single,...co]]){
  const v=scope(records).windows.outOfSample.resonance;
  assert.deepEqual(v.conflictingCostDates,[days[0]]);
  assert.equal(v.status,'no-comparable-pairs');
  assert.ok(v.comparisons.every(c=>!c.pairedDates&&c.differencePctPoints===null));
 }
});

test('STR05 requires a bound next-open window and a version for every evaluator',()=>{
 const co=signalGroup('600010',0,8,['fourteen','python']);
 const single=signalGroup('600011',0,2,['fourteen']);
 const review=()=>scope([...co,...single]).windows.outOfSample.resonance;
 assert.deepEqual(review().comparisons.find(r=>r.system==='fourteen').paired[0].costAssumptions,costs);
 delete co[0].evaluatorVersion;
 assert.equal(review().counts.missingVersion,1);
 assert.equal(review().status,'no-comparable-pairs');
 co[0].evaluatorVersion='v1';
 for(const row of [...co,...single])row.opportunity.exitDate=days[3];
 assert.equal(review().counts.conflictingExecution,2);
 assert.equal(review().status,'no-comparable-pairs');
});

test('native split isolates crossing evaluations and keeps costs with the worst loss',()=>{
 const record=(i,pct)=>{
  const row=signalGroup('600000',i,pct,['fourteen'])[0];
  return {...row,observedThrough:row.signalDate};
 };
 const windows={inSample:{records:[record(0,2)]},unassigned:{records:[record(1,-9),record(2,-4)]},
  outOfSample:{records:[record(3,-1),record(4,-3)]}};
 const run=()=>reviewNativeBacktest(history,{}, {replay:{windows,splitDay:3,splitDate:days[3]}}).splitReview;
 const split=run();
 assert.equal(split.lastTrainingExit,days[2]);
 assert.equal(split.firstValidationSignal,days[3]);
 assert.equal(split.groups.unassigned.evaluations,2);
 assert.equal(split.groups.outOfSample.losses,2);
 assert.deepEqual(split.groups.outOfSample.worstLoss,{system:'fourteen',symbol:'600000',
  signalDate:days[4],entryDate:days[5],exitDate:days[6],netReturnPct:-3,costAssumptions:costs});
 windows.inSample.records.push(windows.unassigned.records.pop());
 assert.throws(run,/越过分界/);
 windows.inSample.records.pop();
 windows.inSample.records[0].outcome.exitDate=days[3];
 assert.throws(run,/持有窗口不符/);
 windows.inSample.records[0]=record(0,-1);
 delete windows.inSample.records[0].outcome.costAssumptions;
 assert.throws(run,/缺少成本/);
});
