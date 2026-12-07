'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {adaptiveMovingAverageSeries:series,adaptiveMovingAverageComparison:comparison,METHODS}=require('../src/core/research-adaptive-moving-averages');
const {movingAverageSeries}=require('../src/core/research-moving-average-comparison');
const near=(actual,expected,label='')=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=2e-10*Math.max(1,Math.abs(expected)),`${label}: ${actual} != ${expected}`);
const input=xs=>xs.map(x=>x===null?null:{price:(x+.5)/2+(x-.5)/2,high:x+.5,low:x-.5});
const day=i=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10);
const asOf=Date.parse('2026-12-08T16:00:00+08:00');
const bars=xs=>xs.map((x,i)=>({date:day(i),close:x,open:x,high:x===null?null:x+.5,low:x===null?null:x-.5,
 complete:true,knownAt:Date.parse(day(i)+'T15:01:00+08:00'),volume:100}));
const report=(xs,options={})=>comparison(bars(xs),{asOf,period:4,priceBasis:'unadjusted',source:'isolated-fixture',...options});
function finiteTree(x){if(typeof x==='number')assert.ok(Number.isFinite(x));else if(x&&typeof x==='object')for(const v of Object.values(x))finiteTree(v);}

// A finite product solution to a time-varying first-order filter, not the
// implementation recurrence. The seed is fixed before the first alpha.
function productFilter(xs,alphas,seedIndex){
 return xs.map((_,t)=>{
  if(t<=seedIndex)return null;
  let value=xs[seedIndex];for(let j=seedIndex+1;j<=t;j++)value*=1-alphas[j];
  for(let k=seedIndex+1;k<=t;k++){
   let term=alphas[k]*xs[k];for(let j=k+1;j<=t;j++)term*=1-alphas[j];value+=term;
  }
  return value;
 });
}
function adaptiveAlphas(xs,n){
 const kama=[],vidya=[];
 for(let i=n;i<xs.length;i++){
  let up=0,down=0;
  for(let j=i-n+1;j<=i;j++){const change=xs[j]-xs[j-1];if(change>0)up+=change;else down-=change;}
  const ratio=up+down?Math.abs(up-down)/(up+down):0;
  kama[i]=(2/31+ratio*(2/3-2/31))**2;vidya[i]=2/(n+1)*ratio;
 }
 return {kama,vidya};
}
function finiteEma(xs,n,start){
 const q=(n-1)/(n+1),a=1-q;
 return xs.map((_,t)=>{
  if(t<start+n-1)return null;
  let value=q**(t-start)*xs[start];
  for(let j=start+1;j<=t;j++)value+=a*q**(t-j)*xs[j];
  return value;
 });
}
function closedGd(xs,n,v,start){
 const a=finiteEma(xs,n,start),b=finiteEma(a,n,start+n-1);
 return a.map((x,i)=>i<start+2*n-2?null:(1+v)*x-v*b[i]);
}
function hullKernel(n){
 const root=Math.round(Math.sqrt(n)),w=p=>Array.from({length:p},(_,j)=>(p-j)/(p*(p+1)/2));
 const fast=w(n/2),slow=w(n),outer=w(root),inner=slow.map((v,i)=>2*(fast[i]||0)-v),kernel=Array(n+root-1).fill(0);
 for(let a=0;a<outer.length;a++)for(let b=0;b<inner.length;b++)kernel[a+b]+=outer[a]*inner[b];
 return kernel;
}
// Exact rational McGinley oracle for a short path, evaluated without doubles.
const gcd=(a,b)=>{a=a<0n?-a:a;while(b){const r=a%b;a=b;b=r;}return a;};
const rat=(a,b=1n)=>{if(b<0n){a=-a;b=-b;}const g=gcd(a,b);return [a/g,b/g];};
const add=(a,b)=>rat(a[0]*b[1]+b[0]*a[1],a[1]*b[1]);
const sub=(a,b)=>add(a,[-b[0],b[1]]),mul=(a,b)=>rat(a[0]*b[0],a[1]*b[1]),div=(a,b)=>rat(a[0]*b[1],a[1]*b[0]);
const power=(a,n)=>rat(a[0]**BigInt(n),a[1]**BigInt(n));
const asNumber=a=>Number(a[0]*10n**15n/a[1])/1e15;

test('S2-A01 KAMA and CMO-VIDYA equal independent finite-product solutions, with each exact first valid bar',()=>{
 const paths=[Array(90).fill(100),Array.from({length:90},(_,i)=>100+i/10),
  Array.from({length:90},(_,i)=>100+((i*17)%23)/10),Array.from({length:90},(_,i)=>i<35?100:110)];
 for(const n of [4,10,20])for(const xs of paths){
  const actual=series(input(xs),{period:n}),a=adaptiveAlphas(xs,n);
  for(const name of ['kama','vidya']){
   const expected=productFilter(xs,a[name],n-1);
   for(let i=0;i<xs.length;i++)if(expected[i]===null)assert.equal(actual.points[i].values[name],null);else near(actual.points[i].values[name],expected[i],`${name}/${n}/${i}`);
  }
 }
});

test('ALMA Gaussian orientation, HMA FIR kernel and ZLEMA closed convolution have independent arithmetic oracles',()=>{
 const xs=Array.from({length:140},(_,i)=>100+i/20+((i*13)%19-9)/10);
 for(const n of [2,4,10,20]){
  const actual=series(input(xs),{period:n}),m=Math.floor(.85*(n-1)),s=n/6;
  const gaussian=Array.from({length:n},(_,j)=>Math.exp(-.5*((j-m)/s)**2)),sum=gaussian.reduce((a,b)=>a+b,0),kernel=hullKernel(n);
  const lag=Math.floor((n-1)/2),adjusted=xs.map((x,i)=>i<lag?null:2*x-xs[i-lag]),z=finiteEma(adjusted,n,lag);
  for(let i=0;i<xs.length;i++){
   if(i>=n-1)near(actual.points[i].values.alma,gaussian.reduce((v,w,j)=>v+w*xs[i-n+1+j],0)/sum,`alma/${n}/${i}`);
   else assert.equal(actual.points[i].values.alma,null);
   if(i>=kernel.length-1)near(actual.points[i].values.hma,kernel.reduce((v,w,j)=>v+w*xs[i-j],0),`hma/${n}/${i}`);
   else assert.equal(actual.points[i].values.hma,null);
   if(z[i]===null)assert.equal(actual.points[i].values.zlema,null);else near(actual.points[i].values.zlema,z[i],`zlema/${n}/${i}`);
  }
 }
 const forward=series(input([100,101,102,103]),{period:4,almaOffset:1}).points.at(-1).values.alma;
 const backward=series(input([100,101,102,103]),{period:4,almaOffset:0}).points.at(-1).values.alma;
 near(forward+backward,203);assert.ok(forward>backward);
});

test('T3 composes three independently expanded generalized-DEMA filters rather than using a single EMA',()=>{
 for(const n of [2,4,10])for(const v of [0,.7,1]){
  const xs=Array.from({length:100},(_,i)=>100+i/10+(i>30?5:0)+(i%2?-.2:.2));
  const a=closedGd(xs,n,v,0),b=closedGd(a,n,v,2*n-2),expected=closedGd(b,n,v,4*n-4),actual=series(input(xs),{period:n,t3Factor:v});
  assert.equal(actual.warmup.t3,6*n-5);
  for(let i=0;i<xs.length;i++)if(expected[i]===null)assert.equal(actual.points[i].values.t3,null);else near(actual.points[i].values.t3,expected[i],`t3/${n}/${v}/${i}`);
 }
});

test('FRAMA uses both actual high/low halves and explicit zero-range handling, with a constant-alpha analytic path',()=>{
 const xs=Array.from({length:90},(_,i)=>100+(i%2?1:-1)),n=4;
 const rows=xs.map(price=>({price,high:price+10,low:price-10})),actual=series(rows,{period:n});
 // Each even half and the full window span the same 22 price units: D=2.
 const alpha=2/199,expected=productFilter(xs,Array(xs.length).fill(alpha),n-1);
 for(let i=0;i<xs.length;i++)if(expected[i]===null)assert.equal(actual.points[i].values.frama,null);else near(actual.points[i].values.frama,expected[i],`frama/${i}`);
 const flat=series(Array.from({length:30},()=>({price:100,high:100,low:100})),{period:n});
 for(const row of flat.points.slice(n))assert.equal(row.values.frama,100);
 const asymmetric=structuredClone(rows);asymmetric[45]={price:101,high:102,low:100};
 assert.notEqual(series(asymmetric,{period:n}).points[45].values.frama,actual.points[45].values.frama);
});

test('McGinley seed and successive values match exact rational arithmetic; denominator failures remain explicitly unavailable',()=>{
 const xs=[100,102,98,101,103,102,105],n=4,actual=series(input(xs),{period:n});
 let state=rat(401n,4n);near(actual.points[3].values.mcginley,asNumber(state));
 for(let i=4;i<xs.length;i++){
  const x=rat(BigInt(xs[i]));state=add(state,div(sub(x,state),mul(rat(4n),power(div(x,state),4))));
  near(actual.points[i].values.mcginley,asNumber(state),`md/${i}`);
 }
 const crash=series(input([...Array(30).fill(100),1,100,100,100]),{period:n});
 for(const point of crash.points.slice(30)){
  assert.equal(point.values.mcginley,null);assert.equal(point.unavailable.mcginley,'nonpositive-recursive-state');
  assert.notEqual(point.values.alma,null,'one numeric failure does not silently certify or suppress the other formulas');
 }
 const overflow=series([...input(Array(30).fill(1)),{price:1e300,high:1e300,low:1e300}],{period:n});
 assert.equal(overflow.points.at(-1).unavailable.mcginley,'numerical-instability');finiteTree(overflow);
});

test('FRAMA dimension is scale invariant when positive subnormal ranges would vanish after window-length division',()=>{
 const rows=Array.from({length:550},(_,i)=>({price:i%2?200:100,high:i%2?250:150,low:i%2?150:50}));
 const regular=series(rows,{period:500}),small=series(rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v*Number.MIN_VALUE]))),{period:500});
 near(regular.points[500].values.frama,200+(100-200)*2/199);
 assert.ok(Math.abs(small.points[500].values.frama/Number.MIN_VALUE-regular.points[500].values.frama)<=2,
  'Only unavoidable final-value quantization may differ; a real D=2 range must not become alpha=1');
 assert.ok(small.points[500].values.frama/Number.MIN_VALUE>190);
});

test('all inherited baselines remain exact; gaps reset every method and appending future observations never repaints',()=>{
 const xs=Array.from({length:120},(_,i)=>100+i/40+Math.sin(i/3)),suffix=xs.map(x=>x+20),n=10;
 const full=series([...input(xs),null,...input(suffix)],{period:n}),alone=series(input(suffix),{period:n});
 const old=movingAverageSeries(input(xs).map(r=>r.price),{period:n});
 for(let i=0;i<xs.length;i++)for(const key of ['sma','ema','dema','tema'])assert.equal(full.points[i].values[key],old.points[i].values[key]);
 assert.ok(Object.values(full.points[120].values).every(x=>x===null));
 for(let i=0;i<suffix.length;i++)assert.deepEqual(full.points[121+i].values,alone.points[i].values);
 for(const length of [1,9,10,11,18,55,56,70,120,121,130,180,241]){
  assert.deepEqual(series([...input(xs),null,...input(suffix)].slice(0,length),{period:n}).points,full.points.slice(0,length));
 }
});

test('all twelve metrics use exactly one common mature intersection and never bridge a reset or a method failure',()=>{
 const xs=[...Array(80).fill(100),null,...Array(80).fill(110)],r=report(xs,{period:10});
 assert.equal(r.comparison.commonObservations,52);assert.equal(r.comparison.adjacentPairs,50);
 for(const name of METHODS){
  assert.equal(r.comparison.metrics[name].observations,52);near(r.comparison.metrics[name].meanAbsoluteTrackingError,0);
  near(r.comparison.metrics[name].meanAbsoluteStep,0);near(r.comparison.metrics[name].maximumTrailingEnvelopeExcess,0);
 }
 const short=report(Array(40).fill(100),{period:10});assert.equal(short.comparison.commonObservations,0);
 assert.ok(Object.values(short.comparison.metrics).every(x=>x.meanAbsoluteTrackingError===null));
 const crash=report([...Array(30).fill(100),1,...Array(30).fill(100)]);
 assert.equal(crash.comparison.commonObservations,12);assert.equal(crash.methodAvailability.mcginley.currentReason,'nonpositive-recursive-state');
 assert.equal(crash.status,'unknown');assert.ok(crash.methodAvailability.alma.matureObservations>12);
});

test('HL2 input is genuinely common: close-only data and contradictory high/low are unavailable for every candidate',()=>{
 const source=bars(Array.from({length:60},(_,i)=>100+i/10)),options={asOf,period:4,priceBasis:'unadjusted',source:'isolated-fixture'};
 const first=comparison(source,options),second=comparison(source.map(r=>({...r,close:r.close+.2})),options);
 assert.deepEqual(first.current.values,second.current.values);assert.deepEqual(first.comparison,second.comparison);
 for(const change of [r=>{delete r.high;},r=>{r.low=r.high+1;},r=>{r.high=NaN;},r=>{r.close=r.high+1;}]){
  const altered=structuredClone(source);change(altered[30]);const actual=comparison(altered,options);
  assert.equal(actual.points[30].issue,'invalid-or-missing-high-low');assert.ok(Object.values(actual.points[30].values).every(x=>x===null));
  assert.equal(actual.points[31].consecutiveObservations,1);finiteTree(actual);
 }
 assert.equal(series([{price:100,high:120,low:90}],{period:4}).reason,'invalid-values','a caller cannot label close as HL2');
});

test('query cutoff, each high/low clock and latest contributing availability prevent future or late-field leakage',()=>{
 const source=bars(Array.from({length:90},(_,i)=>100+i/10)),cutoff=Date.parse(day(59)+'T16:00:00+08:00');
 const options={asOf:cutoff,period:4,priceBasis:'unadjusted',source:'isolated-fixture'};
 const prefix=comparison(source.slice(0,60),options);
 for(const row of source.slice(60)){row.close=-1;row.high=Infinity;row.low=NaN;}
 assert.deepEqual(comparison(source,options),prefix);
 for(const key of ['highKnownAt','lowKnownAt','ohlcKnownAt'])for(const clock of [cutoff+1,null,'unknown']){
  const rows=structuredClone(source.slice(0,60));rows[30][key]=clock;rows[30].high=999;
  const result=comparison(rows,options);rows[30].high=-1;
  assert.deepEqual(comparison(rows,options),result);
  assert.equal(result.points[30].issue,clock===cutoff+1?'not-known-by-cutoff':'invalid-availability-time');
  assert.ok(Object.values(result.points[30].values).every(x=>x===null));assert.equal(result.points[31].consecutiveObservations,1);
 }
 const delayed=structuredClone(source.slice(0,60));delayed[20].highKnownAt=cutoff;
 const result=comparison(delayed,options);assert.equal(result.current.signalAvailableAt,cutoff);
 const early=structuredClone(delayed);early[30].knownAt=Date.parse(day(30)+'T09:00:00+08:00');
 assert.equal(comparison(early,options).points[30].issue,'availability-precedes-close');
});

test('suspension, company actions, withdrawal, mixed basis and absent times retain genuine gaps and fresh warmup',()=>{
 const source=bars(Array(90).fill(100)),options={asOf,period:4,priceBasis:'unadjusted',source:'isolated-fixture'};
 const cases=[['suspended',true,'suspended-or-no-trading'],['volume',0,'suspended-or-no-trading'],['corporateAction',{},'price-basis-or-corporate-action'],
  ['priceBasis','qfq','price-basis-or-corporate-action'],['knownAt',null,'invalid-availability-time'],['closed',false,'incomplete-bar'],
  ['withdrawn',true,'source-declared-unavailable'],['priceKnownAt',asOf+1,'not-known-by-cutoff']];
 for(const [key,value,reason] of cases){
  const rows=structuredClone(source);rows[40][key]=value;const r=comparison(rows,options);
  assert.equal(r.points[40].issue,reason,key);assert.ok(Object.values(r.points[40].values).every(x=>x===null));
  assert.equal(r.points[41].consecutiveObservations,1);assert.equal(r.points[58].values.t3,null);near(r.points[59].values.t3,100);
 }
 const noClocks=source.map(({knownAt,...r})=>r),r=comparison(noClocks,options);
 assert.equal(r.status,'unknown');assert.equal(r.gaps['invalid-availability-time'],90);
 assert.ok(r.points.every(p=>Object.values(p.values).every(x=>x===null)));
});

test('frozen parameters reject unsupported windows and all arithmetic stays bounded and non-mutating at the original 6000-bar limit',()=>{
 for(const options of [{period:1},{period:3},{period:502},{kamaFast:31},{almaSigma:0},{almaOffset:2},{t3Factor:-1},{framaLong:Infinity}])assert.equal(series(input([100,101]),options).reason,'invalid-adaptive-parameters');
 assert.equal(series([null,,null]).reason,'invalid-values');assert.equal(series(Array(6001).fill(null)).reason,'invalid-values');
 const source=bars(Array.from({length:6000},(_,i)=>100+(i%37)/10)),before=JSON.stringify(source);
 const end=Date.parse(day(5999)+'T16:00:00+08:00'),r=comparison(source,{asOf:end,period:500,priceBasis:'unadjusted',source:'isolated-fixture',includePoints:false});
 assert.equal(r.observationCount,6000);assert.equal(r.comparison.commonObservations,3006);assert.equal(r.current.index,5999);
 assert.equal(Object.hasOwn(r,'points'),false);assert.ok(Buffer.byteLength(JSON.stringify(r))<32768);assert.equal(JSON.stringify(source),before);finiteTree(r);
 for(const flag of ['canTrade','canNotify','canTrain','autoPromotion','rankingAuthorized','pointInTimeCertified'])assert.equal(r[flag],false);
 assert.equal(r.independentContribution,'not-established');assert.equal(r.candidateDisposition,'research-not-promoted');
});

test('the original private diagnostic producer and readback store the new bounded study without changing close or S4 results',async t=>{
 t.mock.timers.enable({apis:['Date'],now:asOf});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-s2-adaptive-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'archive'),workspaceRoot=path.join(dir,'workspace'),code='600001';
 const E=require('../src/core/intelligence-evolution'),S=require('../src/core/research-workspace-store');
 const original=bars(Array.from({length:160},(_,i)=>100+i/10));
 const savedInput=S.appendEvent(workspaceRoot,'analysis',{symbol:code,name:'独立均线软件夹具',provider:'isolated-fixture',priceBasis:'unadjusted',
  asOf,observationHash:'stage2-adaptive-fixture',bars:original,sampleSet:'test',systems:[]},{requestId:'stage2_adaptive_original_input',now:asOf});
 const originalRecord=S.readEvents(workspaceRoot,{asOf}).find(e=>e.hash===savedInput.hash);
 const {shortlineJob}=await import('../src/research/shortline/store.mjs');
 const archive=await shortlineJob({root,book:'main',replica:false});assert.equal(archive.ok,true);
 const saved=await E.runStoredEvolutionDiagnostics({root,workspaceRoot,query:{code,asOf},now:asOf,
  input:{symbol:code,asOf,requestId:'stage2_adaptive_original_diagnostic'}},{beforeCommit:()=>true});
 assert.equal(saved.ok,true);
 const r=saved.result.stage2AdaptiveAverages[0];assert.equal(r.originalTaskId,'S2-A01');assert.equal(r.original41Id,'D01');
 assert.equal(r.status,'descriptive-only');assert.equal(r.seriesDetail,'summary-only');assert.equal(r.observationCount,160);
 assert.equal(r.comparison.commonObservations,46);assert.equal(Object.hasOwn(r,'points'),false);assert.equal(r.canTrade,false);
 assert.equal(saved.result.stage2MovingAverages[0].comparison.commonObservations,103,'original close study still first matures on observation 58');
 assert.ok(saved.result.stage4Indicators.series[0].items.some(x=>x.taskId==='A01'));
 const events=S.readEvents(workspaceRoot,{asOf}),stored=events.find(e=>e.hash===saved.recordId);
 assert.deepEqual(stored.data.result.stage2AdaptiveAverages,[r]);assert.deepEqual(events.find(e=>e.hash===savedInput.hash),originalRecord);
 const read=await E.buildEvolutionReport({archive:archive.state,events,code,asOf});
 assert.deepEqual(read.statistics.diagnostics.stage2AdaptiveAverages,[r]);
 assert.ok(require('../src/core/evolution-diagnostic-version').diagnosticImplementationManifest().files.some(f=>f.path==='src/core/research-adaptive-moving-averages.js'));
 finiteTree(r);
});
