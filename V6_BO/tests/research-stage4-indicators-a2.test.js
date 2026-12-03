'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {kalmanLocalTrend,emaSeries}=require('../src/core/research-kalman-trend');
const {fracDiffWeights,fracDiffSeries}=require('../src/core/research-fracdiff');
const {causalBandpass,assessWarmup,causalCycleSeries}=require('../src/core/research-causal-cycle');
const dates=[];for(let t=Date.parse('2024-01-01T00:00:00Z');dates.length<400;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
const barsFromCloses=cs=>cs.map((c,i)=>({day:dates[i],open:c,high:c,low:c,close:c}));
test('A03 Kalman 过滤严格因果：未来观测变化不改已产出时点；全程无后向平滑',()=>{
 const cs=[...Array(40).fill(100),...Array(40).fill(110)];
 const bars=barsFromCloses(cs),before=JSON.stringify(bars);
 const a=kalmanLocalTrend(bars);
 const mutated=barsFromCloses([...Array(40).fill(100),...Array(40).fill(500)]);
 const b=kalmanLocalTrend(mutated);
 assert.equal(a.status,'ok');
 assert.deepEqual(a.points.slice(0,40).map(p=>[p.level,p.slope]),b.points.slice(0,40).map(p=>[p.level,p.slope]),'past filtered state untouched by future');
 assert.ok(a.points[45].level>100&&a.points[45].level<110,'filter approaches the step gradually (lag exists, reported honestly)');
 assert.ok(a.points.at(-1).level>109,'filter eventually converges');
 assert.ok(a.points.at(-1).ema>109,'EMA baseline reported alongside');
 assert.equal(JSON.stringify(bars),before,'inputs not mutated');
});
test('A03 缺失观测只走预测步不吸收伪造价格；常量序列斜率收敛到零',()=>{
 const cs=Array(30).fill(50);
 const bars=barsFromCloses(cs);bars[15].close=null;bars[16].close=null; // 停牌
 const r=kalmanLocalTrend(bars);
 assert.equal(r.status,'ok');
 assert.equal(r.points[15].observed,false);assert.equal(r.points[16].observed,false);
 assert.ok(Math.abs(r.points.at(-1).level-50)<1e-6,'no fabricated price absorbed');
 assert.ok(Math.abs(r.points.at(-1).slope)<1e-6,'constant series slope converges to zero');
 assert.equal(kalmanLocalTrend(barsFromCloses([null,null])).reason,'no-observations');
 assert.equal(kalmanLocalTrend(bars,{qLevel:0}).reason,'invalid-params');
 const ema=emaSeries([1,2,3],2);assert.ok(Math.abs(ema[1]-5/3)<1e-12&&Math.abs(ema[2]-23/9)<1e-12,'alpha=2/3 recurrence');
});
test('A04 分数阶差分：d=0 恒等、d=1 一阶差分、截断宽度固定且因果',()=>{
 const values=Array.from({length:60},(_,i)=>100*Math.exp(0.001*i));
 const id=fracDiffSeries(values,{d:0,tau:1e-6});
 assert.equal(id.status,'ok');assert.equal(id.width,1);
 assert.ok(id.points.every((p,i)=>Math.abs(p.value-values[i])<1e-9&&p.windowComplete));
 const d1=fracDiffSeries(values,{d:1,tau:1e-6});
 assert.equal(d1.width,2);
 for(let t=1;t<60;t++)assert.ok(Math.abs(d1.points[t].value-(values[t]-values[t-1]))<1e-9);
 const half=fracDiffSeries(values,{d:0.5,tau:0.01});
 assert.ok(half.width>3&&half.width<60,'fixed truncated width');
 assert.ok(half.points.slice(half.width-1).every(p=>p.terms===half.width&&p.windowComplete),'mature points share one fixed width');
 assert.ok(half.points[0].windowComplete===false,'warmup honestly marked');
 const a=fracDiffSeries(values,{d:0.5,tau:0.01});
 const mutated=values.map((v,i)=>i<30?v:v*10);
 const b=fracDiffSeries(mutated,{d:0.5,tau:0.01});
 assert.deepEqual(a.points.slice(0,30),b.points.slice(0,30),'no future leakage');
 assert.equal(fracDiffSeries(values,{d:1.5}).reason,'invalid-params');
 assert.equal(fracDiffWeights(0.5,0),null,'tau must be positive');
});
test('A05 因果带通：预热期显式标记、早期输出不受未来影响、周期信号有响应',()=>{
 const t=i=>i;
 const sine=Array.from({length:200},(_,i)=>50+5*Math.sin(2*Math.PI*t(i)/20));
 const r=causalCycleSeries(barsFromCloses(sine),{period:20,bandwidth:0.3,tolerance:1e-3}); // IIR 记忆按 alpha^n 衰减，容差需可达成
 assert.equal(r.status,'ok');
 assert.ok(r.warmup.marked>0,'warmup window exists and is marked');
 assert.ok(r.points.slice(0,r.warmup.marked).every(p=>p.status==='warmup'));
 assert.ok(r.points.slice(r.warmup.marked).every(p=>p.status==='ok'));
 const mutated=barsFromCloses(sine.map((v,i)=>i<100?v:v+500));
 const m=causalCycleSeries(mutated,{period:20,bandwidth:0.3,tolerance:1e-3});
 assert.deepEqual(r.points.slice(0,100).map(p=>p.value),m.points.slice(0,100).map(p=>p.value),'causal: past outputs unchanged');
 const mature=r.points.filter(p=>p.status==='ok').map(p=>p.value);
 const amp=Math.max(...mature)-Math.min(...mature);
 assert.ok(amp>5,'period-20 sine passes the bandpass with retained amplitude');
 const offFreq=causalCycleSeries(barsFromCloses(Array.from({length:200},(_,i)=>50+5*Math.sin(2*Math.PI*i/200))),{period:20,bandwidth:0.3});
 const offAmp=(()=>{const v=offFreq.points.filter(p=>p.status==='ok').map(p=>p.value);return Math.max(...v)-Math.min(...v);})();
 assert.ok(offFreq.status==='ok'&&offAmp<amp,'far-off-period signal is attenuated');
});
test('A05 预热评估与参数门禁',()=>{
 const values=Array.from({length:80},(_,i)=>i*0.1);
 const w=assessWarmup(values,v=>causalBandpass(v,{period:20,bandwidth:0.3}),{tolerance:1e-9});
 assert.equal(w.status,'ok');assert.ok(w.warmupEnd>=1&&w.warmupEnd<=80);
 assert.equal(causalBandpass([1,2,3],{period:1}),null);
 assert.equal(assessWarmup(values,null).reason,'invalid-input');
 assert.equal(causalCycleSeries(barsFromCloses([1,2]),{period:0}).reason,'invalid-params');
});
