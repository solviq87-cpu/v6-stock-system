// WB-119 / 筑底启动与真假突破识别 · 要求 2 的两个真实缺口 G1/G2 最小闭环测试。
// 只覆盖 early-opportunity-research.js 追加的两个 bullish 观察信号，不改既有门。
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {RULE_VERSION,evaluateEarlyOpportunity,opportunityLifecycleItems}=require('../src/strategy/early-opportunity-research');
const {barsToIndicators}=require('../src/strategy/historical-indicators');
const {updateLifecycle}=require('../src/strategy/signal-pool-lifecycle');

const MA_CONVERGENCE_MAX=0.02;
const MACD_ZERO_AXIS_MAX_RATIO=0.01;
const MACD_HIST_ZERO_RATIO=0.01;
const MACD_HIST_CONTRACTION_MAX=1;
const MA_ID='early_ma_convergence',MACD_ID='early_macd_near_zero',NEW_IDS=[MA_ID,MACD_ID];
const day='2026-11-27',asOf=Date.parse(day+'T15:30:00+08:00'),closeAt=Date.parse(day+'T15:00:00+08:00');
const dates=Array.from({length:60},(_,i)=>new Date(Date.parse(day+'T00:00:00Z')-(59-i)*86400000).toISOString().slice(0,10));
const quality={usable:true,fresh:true,simulated:false,source:'imported',timestamp:asOf};
function base(){return {symbol:'600001',priceBasis:'unadjusted',bars:dates.map((d,i)=>{
 const quiet=i>=55,c=quiet?10.22+(i-55)*.002:10+(i%3)*.03;
 return {date:d,open:c-.01,close:c,high:quiet?c+.015:10.30,low:quiet?c-.02:9.9,volume:quiet?600:1000,
  closed:true,knownAt:Date.parse(d+'T15:10:00+08:00')};
})};}
// Low 60-day position (early bars at 12.9) + convergent quiet tail: both G1/G2 gates open.
function positiveStock(hi=12.9){const s=base();for(const b of s.bars.slice(0,10))Object.assign(b,{open:hi-.01,close:hi,high:hi+.02,low:hi-.02});return s;}
const run=(stock,extra={})=>evaluateEarlyOpportunity({stock,quality,asOf,...extra});
const ids=r=>r.signals.map(x=>x.id);
const newIds=r=>ids(r).filter(id=>NEW_IDS.includes(id));
const maSpread=bars=>{const i=barsToIndicators(bars),m=[i.ma5,i.ma10,i.ma20];return (Math.max(...m)-Math.min(...m))/i.ma20;};
const macdRatios=bars=>{const i=barsToIndicators(bars),p=barsToIndicators(bars.slice(0,-1)),c=bars.at(-1).close;
 return {dif:Math.abs(i.macd.dif)/c,dea:Math.abs(i.macd.dea)/c,hist:Math.abs(i.macd.hist)/c,
  contraction:p.macd.hist===0?(i.macd.hist===0?0:Infinity):Math.abs(i.macd.hist)/Math.abs(p.macd.hist)};};

test('RULE_VERSION is bumped and evidenceFingerprint reflects the appended signal set',()=>{
 assert.equal(RULE_VERSION,'early-opportunity-v2');
 const on=run(positiveStock()),off=run(base());
 assert.equal(on.ruleVersion,'early-opportunity-v2');
 assert.match(on.evidenceFingerprint,/^[a-f0-9]{64}$/);
 assert.notEqual(on.evidenceFingerprint,off.evidenceFingerprint);
 assert.notEqual(on.alert.eventKey,off.alert.eventKey);
});

test('G1 ma_convergence and G2 macd_near_zero both fire on the same closed 60-bar fixture',()=>{
 const s=positiveStock(),r=run(s);
 assert.equal(r.status,'observed-unverified');
 assert.equal(r.stage,'observe');
 assert.deepEqual(newIds(r),NEW_IDS);
 for(const x of r.signals.filter(y=>NEW_IDS.includes(y.id))){assert.equal(x.side,'bullish');assert.equal(x.status,'matched');}
 const ma=r.signals.find(x=>x.id===MA_ID),macd=r.signals.find(x=>x.id===MACD_ID);
 assert.match(ma.label,/均线收拢/);assert.match(ma.detail,/0\.02/);
 assert.match(macd.label,/靠近零轴/);assert.match(macd.detail,/0\.01/);assert.match(macd.detail,/12\/26\/9/);
 // The quantitative gates are genuinely satisfied, not merely labelled.
 assert.ok(maSpread(s.bars)<=MA_CONVERGENCE_MAX);
 const m=macdRatios(s.bars);
 assert.ok(m.dif<=MACD_ZERO_AXIS_MAX_RATIO&&m.dea<=MACD_ZERO_AXIS_MAX_RATIO&&m.hist<=MACD_HIST_ZERO_RATIO&&m.contraction<=MACD_HIST_CONTRACTION_MAX);
 // Research-only flags are untouched.
 assert.equal(r.researchOnly,true);assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
 assert.equal(r.effectVerified,false);assert.equal(r.probability,null);
});

test('the two signals flow through opportunityLifecycleItems into the observe pool',()=>{
 const s=positiveStock(),r=run(s);
 const items=opportunityLifecycleItems([{symbol:'600001',bars:s.bars,
  quality:{usable:true,fresh:true,simulated:false},patterns:{usable:true,matched:[]},earlyResearch:r}]);
 assert.ok(items[0].patterns.matched.some(x=>x.id===MA_ID&&x.side==='bullish'));
 assert.ok(items[0].patterns.matched.some(x=>x.id===MACD_ID&&x.side==='bullish'));
 const lifecycle=updateLifecycle({items,now:asOf});
 assert.equal(lifecycle.states[0].stage,'observe');
 assert.equal(lifecycle.pools['新发现观察池'].length,1);
 assert.ok(NEW_IDS.every(id=>lifecycle.states[0].matched.includes(id)));
});

test('G1 negative: divergent ma5/ma10/ma20 keeps the convergence signal closed',()=>{
 const s=positiveStock();
 // Raise five bars inside the prior-15 window so ma20 separates from ma5/ma10,
 // while quiet/orderly/nonChase/position remain satisfied (low_base still fires).
 for(let i=40;i<45;i++)Object.assign(s.bars[i],{open:11.49,close:11.5,high:11.55,low:11.45,volume:1000});
 assert.ok(maSpread(s.bars)>MA_CONVERGENCE_MAX);
 const r=run(s);
 assert.ok(!ids(r).includes(MA_ID));
 assert.ok(ids(r).includes('early_low_base'));
 assert.equal(r.metrics.position<=0.45,true);
 assert.equal(r.stage,'observe');
});

test('G2 negative: DIF/DEA far from the zero axis keeps macd_near_zero closed',()=>{
 const s=base();
 for(let i=40;i<60;i++){const c=10.2+(i-40)*.05;Object.assign(s.bars[i],{open:c-.02,close:c,high:c+.03,low:c-.03,volume:i>=55?600:1000});}
 s.bars[50].high=11.4;
 const m=macdRatios(s.bars);
 assert.ok(m.dif>MACD_ZERO_AXIS_MAX_RATIO&&m.dea>MACD_ZERO_AXIS_MAX_RATIO);
 const r=run(s);
 assert.ok(!ids(r).includes(MACD_ID));
 assert.ok(ids(r).includes('early_pre_breakout')); // quiet/orderly/nonChase still hold
 assert.equal(r.riskSignals.length,0);
});

test('existing quiet, orderly and nonChase gates still veto both appended signals',()=>{
 const variants=[
  ()=>{const s=positiveStock();for(const b of s.bars.slice(-5))b.volume=1000;return s;}, // quiet: volumeContraction>0.8
  ()=>{const s=positiveStock();Object.assign(s.bars.at(-1),{open:10.21,close:10.2,high:10.24,low:10.18});return s;}, // orderly
  ()=>{const s=positiveStock();s.bars.at(-1).volume=2600;return s;} // nonChase: relativeVolume>2.5
 ];
 for(const make of variants){const r=run(make());assert.deepEqual(newIds(r),[]);}
});

test('unavailable indicators / insufficient data keep unknown semantics, never zero-filled',()=>{
 const cases=[
  ()=>{const s=positiveStock();s.bars=s.bars.slice(0,59);return [s,{}];},
  ()=>{const s=positiveStock();delete s.bars[30].close;return [s,{}];},
  ()=>{const s=positiveStock();s.bars.at(-1).volume=0;return [s,{}];},
  ()=>{const s=positiveStock();s.bars.at(-1).closed=false;return [s,{}];},
  ()=>{const s=positiveStock();s.bars.at(-1).knownAt=asOf+1;return [s,{}];},
  ()=>[positiveStock(),{quality:{...quality,usable:false}}],
  ()=>[positiveStock(),{asOf:closeAt-1,quality:{...quality,timestamp:closeAt-1}}],
  ()=>[positiveStock(),{quality:{...quality,timestamp:closeAt-1}}]
 ];
 for(const [i,make] of cases.entries()){
  const [s,extra]=make(),r=run(s,extra);
  assert.equal(r.status,'unknown','case '+i);
  assert.equal(r.stage,'unknown','case '+i);
  assert.equal(r.metrics,null,'case '+i);
  assert.deepEqual(newIds(r),[],'case '+i);
  assert.deepEqual(r.signals,[],'case '+i);
 }
});

test('60-bar window and close-clock gate are not loosened',()=>{
 const s=positiveStock();s.bars=s.bars.slice(1);
 assert.equal(run(s).reason,'missing-qualified-sixty-bar-history');
 assert.equal(run(positiveStock(),{asOf:closeAt-1,quality:{...quality,timestamp:closeAt-1}}).reason,'bar-time-price-basis-or-volume-unconfirmed');
 // A 61st older bar must not widen the window: only the last 60 are consumed.
 const longer=positiveStock();
 longer.bars=[{date:'2026-09-28',open:10,high:10.3,low:9.9,close:10,volume:1000,closed:true,
  knownAt:Date.parse('2026-09-28T15:10:00+08:00')},...longer.bars];
 const a=run(positiveStock()),b=run(longer);
 assert.equal(b.status,'observed-unverified');
 assert.equal(b.evidenceFingerprint,a.evidenceFingerprint);
 assert.deepEqual(newIds(b),NEW_IDS);
});

test('independent risk is never covered by the new bullish signals',()=>{
 const s=positiveStock(),blocked=run(s,{blockedBySafety:true});
 assert.deepEqual(newIds(blocked),NEW_IDS);
 assert.equal(blocked.stage,'risk-review');
 const riskPhase=run(s,{sectorResearch:{status:'descriptive-unverified',riskReview:true,phase:'fading'}});
 assert.equal(riskPhase.stage,'risk-review');
 const out=opportunityLifecycleItems([{patterns:{usable:true,matched:[]},earlyResearch:riskPhase,
  sectorRotationResearch:{status:'descriptive-unverified',riskReview:true}}]);
 assert.ok(out[0].patterns.matched.every(x=>x.side==='bearish'));
 const failed=positiveStock();
 Object.assign(failed.bars.at(-1),{high:10.7,open:10.4,close:10.05,low:9.98,volume:2200});
 const r=run(failed);
 assert.ok(r.riskSignals.some(x=>x.id==='early_failed_breakout'));
 assert.equal(r.stage,'risk-review');
 assert.deepEqual(newIds(r),[]);
});
