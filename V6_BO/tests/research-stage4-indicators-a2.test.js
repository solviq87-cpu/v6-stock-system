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

const numericClose=(actual,expected,label)=>{
 const tolerance=1e-10+1e-11*Math.abs(expected);
 assert.ok(Number.isFinite(actual)&&Number.isFinite(expected)&&Math.abs(actual-expected)<=tolerance,
  `${label}: ${actual} != ${expected} (tolerance ${tolerance})`);
};
// Independent algebra: sec(w)-tan(w)=cos(w)/(1+sin(w)); no production
// coefficient helper or recursive filter output enters either reference.
function bandpassReferenceParameters({period,bandwidth}){
 const theta=2*Math.PI/period,width=theta*bandwidth;
 const pole=Math.cos(width)/(1+Math.sin(width));
 return {theta,pole,gain:(1+pole)/2};
}
function bandpassConvolution(values,options){
 const {theta,pole,gain}=bandpassReferenceParameters(options);
 const impulse=values.map((_,n)=>pole**n*Math.sin((n+1)*theta)/Math.sin(theta));
 // The original startup contract forces y[0]=y[1]=0: the two unavailable
 // lagged inputs are replaced by their respective current inputs.
 return values.map((_,n)=>{
  let output=0;
  for(let j=2;j<=n;j++)output+=gain*(values[j]-values[j-2])*impulse[n-j];
  return output;
 });
}
function bandpassFrequency(options,omega){
 const {theta,pole,gain}=bandpassReferenceParameters(options);
 // H(z)=gain*(1-z^-2)/(1-2*pole*cos(theta)*z^-1+pole^2*z^-2).
 const nr=gain*(1-Math.cos(2*omega)),ni=gain*Math.sin(2*omega);
 const dr=1-2*pole*Math.cos(theta)*Math.cos(omega)+pole**2*Math.cos(2*omega);
 const di=2*pole*Math.cos(theta)*Math.sin(omega)-pole**2*Math.sin(2*omega),norm=dr*dr+di*di;
 return {real:(nr*dr+ni*di)/norm,imaginary:(ni*dr-nr*di)/norm};
}
test('D01 A05 actual bandpass matches closed-form impulse convolution through startup, a jump and mixed frequencies',()=>{
 const paths={
  impulse:Array.from({length:192},(_,i)=>100+(i===32?1:0)),
  step:Array.from({length:192},(_,i)=>i<48?100:110),
  mixed:Array.from({length:192},(_,i)=>100+.03*i+Math.sin(2*Math.PI*i/20)+.3*Math.cos(2*Math.PI*i/7))
 };
 for(const options of [{period:4,bandwidth:.8},{period:20,bandwidth:.3},{period:100,bandwidth:.1}]){
  for(const [name,values]of Object.entries(paths)){
   const actual=causalBandpass(values,options),expected=bandpassConvolution(values,options);
   assert.equal(actual.length,values.length);
   actual.forEach((value,i)=>numericClose(value,expected[i],`${name}/${options.period}/${i}`));
  }
 }
});
test('D01 A05 measured frequency gain and phase agree with the independent transfer function',t=>{
 const options={period:20,bandwidth:.3},burnIn=800,sampleCount=400,measurements=[];
 // Fixed before observing any output; this experiment does not replace the
 // runtime initialization-error budget. Every window contains whole cycles.
 for(const cycle of [10,20,40]){
  const omega=2*Math.PI/cycle,values=Array.from({length:burnIn+sampleCount},(_,i)=>100+Math.sin(omega*i));
  const actual=causalBandpass(values,options),expected=bandpassFrequency(options,omega);
  let real=0,imaginary=0;
  for(let i=burnIn;i<values.length;i++){
   real+=2*actual[i]*Math.sin(omega*i)/sampleCount;
   imaginary+=2*actual[i]*Math.cos(omega*i)/sampleCount;
  }
  numericClose(real,expected.real,`cycle ${cycle} sine projection`);
  numericClose(imaginary,expected.imaginary,`cycle ${cycle} cosine projection`);
  const amplitude=Math.hypot(real,imaginary),phase=Math.atan2(imaginary,real);
  const expectedPhase=Math.atan2(expected.imaginary,expected.real);
  numericClose(amplitude,Math.hypot(expected.real,expected.imaginary),`cycle ${cycle} gain`);
  numericClose(Math.atan2(Math.sin(phase-expectedPhase),Math.cos(phase-expectedPhase)),0,`cycle ${cycle} phase`);
  measurements.push({cycleBars:cycle,gain:amplitude,phaseRadians:phase,principalPhaseDelayBars:-phase/omega});
 }
 // Signed principal phase delay is frequency-specific, not a lookahead,
 // group-delay certificate or permission to backdate a signal's availability.
 t.diagnostic('D01_BANDPASS_RESPONSE '+JSON.stringify({options,burnIn,sampleCount,measurements}));
});

const matrixTranspose=a=>a[0].map((_,j)=>a.map(row=>row[j]));
const matrixMultiply=(a,b)=>a.map(row=>b[0].map((_,j)=>row.reduce((sum,value,k)=>sum+value*b[k][j],0)));
const matrixAdd=(a,b,scale=1)=>a.map((row,i)=>row.map((value,j)=>value+scale*b[i][j]));
const matrixScale=(a,scale)=>a.map(row=>row.map(value=>value*scale));
function josephTrendReference(values,{qLevel,qSlope,obsVar}){
 const F=[[1,1],[0,1]],H=[[1,0]],I=[[1,0],[0,1]],Q=[[qLevel,0],[0,qSlope]],R=[[obsVar]];
 let state=null,P=I;
 return values.map(value=>{
  if(state===null){
   if(value===null)return {level:null,slope:null};
   state=[[value],[0]];
  }
  const prediction=matrixMultiply(F,state),prior=matrixAdd(matrixMultiply(matrixMultiply(F,P),matrixTranspose(F)),Q);
  state=prediction;P=prior;
  if(value!==null){
   const variance=matrixAdd(matrixMultiply(matrixMultiply(H,prior),matrixTranspose(H)),R)[0][0];
   const K=matrixScale(matrixMultiply(prior,matrixTranspose(H)),1/variance);
   const innovation=value-matrixMultiply(H,prediction)[0][0];
   state=matrixAdd(prediction,matrixScale(K,innovation));
   const residual=matrixAdd(I,matrixMultiply(K,H),-1);
   // Joseph form uses both observation-noise and residual-covariance terms,
   // independently of the production scalar P-KHP covariance update.
   P=matrixAdd(matrixMultiply(matrixMultiply(residual,prior),matrixTranspose(residual)),
    matrixMultiply(matrixMultiply(K,R),matrixTranspose(K)));
  }
  numericClose(P[0][1],P[1][0],'reference covariance symmetry');
  assert.ok(P[0][0]>=0&&P[1][1]>=0&&P[0][0]*P[1][1]-P[0][1]*P[1][0]>=-1e-12);
  return {level:state[0][0],slope:state[1][0]};
 });
}
test('D01 A03 original scalar Kalman states agree with independent matrix/Joseph observations and predictions',t=>{
 const paths={
  step:Array.from({length:160},(_,i)=>i<50?100:110),
  ramp:Array.from({length:160},(_,i)=>100+.075*i),
  mixedWithPrediction:Array.from({length:160},(_,i)=>i<3||i>=64&&i<69?null:100+Math.sin(i*.7)+.3*Math.cos(i*.11))
 };
 let compared=0,maxLevelError=0,maxSlopeError=0;
 for(const params of [{qLevel:1e-4,qSlope:1e-6,obsVar:1e-2},{qLevel:.002,qSlope:.0003,obsVar:.4}]){
  for(const [name,values]of Object.entries(paths)){
   const actual=kalmanLocalTrend(barsFromCloses(values),params),expected=josephTrendReference(values,params);
   assert.equal(actual.status,'ok');assert.equal(actual.points.length,expected.length);
   expected.forEach((reference,i)=>{
    if(reference.level===null){assert.equal(actual.points[i].level,null);assert.equal(actual.points[i].slope,null);return;}
    numericClose(actual.points[i].level,reference.level,`${name}/${i} level`);
    numericClose(actual.points[i].slope,reference.slope,`${name}/${i} slope`);
    maxLevelError=Math.max(maxLevelError,Math.abs(actual.points[i].level-reference.level));
    maxSlopeError=Math.max(maxSlopeError,Math.abs(actual.points[i].slope-reference.slope));compared++;
   });
  }
 }
 t.diagnostic('D01_KALMAN_MATRIX '+JSON.stringify({compared,maxLevelError,maxSlopeError}));
});
test('D01 A03 same-window step delays retain an exact EMA reference without implying financial superiority',t=>{
 const start=80,low=100,step=10,values=Array.from({length:240},(_,i)=>low+(i<start?0:step));
 const params={qLevel:1e-4,qSlope:1e-6,obsVar:1e-2},reference=josephTrendReference(values,params),measurements=[];
 const crossing=(series,fraction)=>{
  const offset=series.slice(start).findIndex(value=>value>=low+step*fraction);
  return offset<0?null:offset;
 };
 for(const span of [5,20,60]){
  const decay=(span-1)/(span+1);
  // First post-step bar is offset 0 and already applies one observation.
  const expected=values.map((_,i)=>i<start?low:low+step*(1-decay**(i-start+1)));
  const standalone=emaSeries(values,span),actual=kalmanLocalTrend(barsFromCloses(values),{...params,emaSpan:span});
  assert.equal(actual.status,'ok');
  expected.forEach((value,i)=>{
   numericClose(standalone[i],value,`EMA ${span}/${i} closed-form step`);
   numericClose(actual.points[i].ema,value,`embedded EMA ${span}/${i}`);
  });
  for(const fraction of [.5,.95]){
   const emaDelay=Math.ceil(Math.log1p(-fraction)/Math.log(decay))-1;
   assert.equal(crossing(standalone,fraction),emaDelay);
   assert.equal(crossing(actual.points.map(p=>p.ema),fraction),emaDelay);
   const kalmanDelay=crossing(actual.points.map(p=>p.level),fraction),referenceDelay=crossing(reference.map(p=>p.level),fraction);
   assert.notEqual(referenceDelay,null);assert.equal(kalmanDelay,referenceDelay);
   measurements.push({emaSpan:span,fraction,emaFirstCrossingBars:emaDelay,kalmanFirstCrossingBars:kalmanDelay});
  }
 }
 t.diagnostic('D01_STEP_RESPONSE '+JSON.stringify({stepAtBar:start,sampleBars:values.length,delayOrigin:'first post-step bar = 0',
  meaning:'first threshold crossing, not settling time or a backdated signal',measurements}));
});

function d01Choose(n,k){
 let numerator=1n,denominator=1n;
 for(let j=0;j<k;j++){numerator*=BigInt(n-j);denominator*=BigInt(j+1);}
 return numerator/denominator;
}
function d01FractionalCoefficient(p,q,k){
 if(k===0)return 1;
 // For d=1/2, use the central-binomial closed form, not the module recurrence.
 if(p===1&&q===2)return -Number(d01Choose(2*k,k))/Number((4n**BigInt(k))*BigInt(2*k-1));
 // General rational d=p/q: (-1)^k binom(p/q,k), as exact integer products.
 let numerator=k%2?-1n:1n,denominator=1n;
 for(let j=0;j<k;j++){numerator*=BigInt(p-j*q);denominator*=BigInt(q)*BigInt(j+1);}
 return Number(numerator)/Number(denominator);
}
function d01FractionalWindow(p,q,tau){
 const weights=[];
 for(let k=0;k<64;k++){
  const value=d01FractionalCoefficient(p,q,k);
  if(Math.abs(value)<tau)return {weights,firstExcluded:value};
  weights.push(value);
 }
 assert.fail('independent coefficient cutoff must occur before this bounded oracle limit');
}
test('D01 A04 noninteger fractional weights, strict cutoff and warmup convolution match independent binomial arithmetic',t=>{
 const values=[101,97,113,89,127,103,149,131,157,139,167,151,179,163,191],measurements=[];
 for(const {p,q,tau,expectedWidth} of [
  {p:1,q:2,tau:1/16,expectedWidth:4},
  {p:1,q:2,tau:1/16+1/1024,expectedWidth:3},
  {p:1,q:2,tau:1/16-1/1024,expectedWidth:4},
  {p:2,q:5,tau:1/25,expectedWidth:5},
  {p:3,q:4,tau:.03,expectedWidth:4}
 ]){
  const reference=d01FractionalWindow(p,q,tau),width=reference.weights.length;
  assert.equal(width,expectedWidth);assert.ok(Math.abs(reference.firstExcluded)<tau);
  assert.ok(reference.weights.every(weight=>Math.abs(weight)>=tau));
  const actualWeights=fracDiffWeights(p/q,tau);assert.equal(actualWeights.length,width);
  actualWeights.forEach((weight,k)=>numericClose(weight,reference.weights[k],`coefficient ${p}/${q}/${k}`));
  for(const length of [width-1,width,width+1,values.length]){
   const input=values.slice(0,length),actual=fracDiffSeries(input,{d:p/q,tau});
   assert.equal(actual.status,'ok');assert.equal(actual.width,width);assert.equal(actual.points.length,length);
   for(let i=0;i<length;i++){
    // Sum chronological observations with independently derived lag weights.
    // An asymmetric input exposes a reversed-weight or shifted-window oracle.
    let expected=0;
    for(let j=Math.max(0,i-width+1);j<=i;j++)expected+=input[j]*d01FractionalCoefficient(p,q,i-j);
    numericClose(actual.points[i].value,expected,`convolution ${p}/${q}/${length}/${i}`);
    assert.equal(actual.points[i].index,i);assert.equal(actual.points[i].terms,Math.min(i+1,width));
    assert.equal(actual.points[i].windowComplete,i>=width-1);
   }
   assert.deepEqual(actual.coverage,{available:length,warmup:Math.min(length,width-1),complete:Math.max(0,length-width+1)});
  }
  measurements.push({d:p/q,tau,width,firstExcluded:reference.firstExcluded});
 }
 assert.deepEqual(fracDiffWeights(.5,1/16),[1,-1/2,-1/8,-1/16],
  'equality at an exactly represented cutoff retains the coefficient');
 for(const missing of [null,NaN,Infinity]){
  const input=[...values];input[2]=missing;
  const result=fracDiffSeries(input,{d:.5,tau:1/16});
  assert.equal(result.status,'unknown');assert.equal(result.reason,'invalid-values');assert.deepEqual(result.points,[]);
 }
 t.diagnostic('D01_FRACDIFF_INDEPENDENT '+JSON.stringify({coefficientBasis:'exact binomial products; d=1/2 central-binomial form',measurements}));
});
