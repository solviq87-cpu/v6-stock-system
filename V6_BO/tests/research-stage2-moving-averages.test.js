'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {movingAverageSeries, movingAverageComparison}=require('../src/core/research-moving-average-comparison');
const {ema,sma}=require('../src/strategy/historical-indicators');
const day=i=>new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10);
const asOf=Date.parse('2026-12-04T16:00:00+08:00');
const bars=xs=>xs.map((close,i)=>({date:day(i),close,complete:true,knownAt:Date.parse(day(i)+'T15:01:00+08:00'),volume:100}));
const compare=(xs,opts={})=>movingAverageComparison(bars(xs),{asOf,period:5,priceBasis:'unadjusted',source:'isolated-fixture',...opts});
const near=(a,b,label='')=>assert.ok(Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b)),`${label}: ${a} != ${b}`);

// Independent finite convolution: no EMA recurrence and no calls to either
// native helper. Later levels have their own explicitly indexed first seed.
function closedEma(xs,period,start=0){
 const alpha=2/(period+1),q=1-alpha;
 return xs.map((_,i)=>{
  if(i<start)return null;
  let value=Math.pow(q,i-start)*xs[start];
  for(let k=start+1;k<=i;k++)value+=alpha*Math.pow(q,i-k)*xs[k];
  return value;
 });
}
function closedCandidates(xs,period){
 const a=closedEma(xs,period),b=closedEma(a,period,period-1),c=closedEma(b,period,2*(period-1));
 return xs.map((_,i)=>({ema:i>=period-1?a[i]:null,dema:i>=2*(period-1)?2*a[i]-b[i]:null,
  tema:i>=3*(period-1)?3*a[i]-3*b[i]+c[i]:null}));
}
function finiteNumbers(value){
 if(typeof value==='number')assert.ok(Number.isFinite(value));
 else if(value&&typeof value==='object')for(const child of Object.values(value))finiteNumbers(child);
}

test('S2-A01 DEMA/TEMA match independent closed convolution over constant, step, ramp, noise and jump paths',()=>{
 const paths=[Array(160).fill(30),Array.from({length:160},(_,i)=>i<60?30:40),
  Array.from({length:160},(_,i)=>30+i/5),Array.from({length:160},(_,i)=>30+((i*37)%17-8)/3),
  Array.from({length:160},(_,i)=>30+(i===70?20:0))];
 for(const period of [2,3,5,20,30])for(const xs of paths){
  const before=JSON.stringify(xs),actual=movingAverageSeries(xs,{period}),expected=closedCandidates(xs,period);
  assert.deepEqual(actual.warmup,{sma:period,ema:period,dema:2*period-1,tema:3*period-2});
  for(let i=0;i<xs.length;i++)for(const name of ['ema','dema','tema']){
   if(expected[i][name]===null)assert.equal(actual.points[i].values[name],null);
   else near(actual.points[i].values[name],expected[i][name],`${period}/${i}/${name}`);
  }
  const oldEma=ema(xs,period),oldSma=sma(xs,period);
  for(let i=period-1;i<xs.length;i++){
   assert.equal(actual.points[i].values.ema,oldEma[i]);assert.equal(actual.points[i].values.sma,oldSma[i]);
  }
  assert.equal(JSON.stringify(xs),before);assert.equal(actual.canTrade,false);
 }
});

test('analytic step, ramp and alternating-frequency checks expose response versus noise tradeoffs',()=>{
 const period=5,alpha=2/(period+1),step=movingAverageSeries([...Array(60).fill(100),...Array(40).fill(110)],{period});
 near(step.points[60].values.ema,100+10*alpha);
 near(step.points[60].values.dema,100+10*(2*alpha-alpha*alpha));
 near(step.points[60].values.tema,100+10*(3*alpha-3*alpha*alpha+alpha**3));
 assert.ok(step.points.some(p=>p.values.dema>110));assert.ok(step.points.some(p=>p.values.tema>110),'reduced lag can overshoot');
 const ramp=movingAverageSeries(Array.from({length:200},(_,i)=>100+i/5),{period}).points.at(-1);
 near(139.8-ramp.values.ema,(period-1)/2/5);near(ramp.values.dema,139.8);near(ramp.values.tema,139.8);
 const alternating=movingAverageSeries(Array.from({length:200},(_,i)=>100+(i%2?-1:1)),{period}).points.at(-1);
 const h=1/period;
 near(100-alternating.values.ema,h);near(100-alternating.values.dema,2*h-h*h);near(100-alternating.values.tema,3*h-3*h*h+h**3);
 assert.ok(100-alternating.values.tema>100-alternating.values.dema&&100-alternating.values.dema>100-alternating.values.ema);
});

test('each level restarts only after its own contiguous warmup following a missing observation',()=>{
 const prefix=Array.from({length:30},(_,i)=>50+i),suffix=Array.from({length:30},(_,i)=>100+i);
 const full=movingAverageSeries([...prefix,null,...suffix],{period:5}),alone=movingAverageSeries(suffix,{period:5});
 assert.equal(full.points[30].status,'unknown');assert.ok(Object.values(full.points[30].values).every(x=>x===null));
 for(let i=0;i<suffix.length;i++){
  assert.deepEqual(full.points[31+i].values,alone.points[i].values);
  assert.equal(full.points[31+i].consecutiveObservations,i+1);
 }
 assert.equal(full.points[34].values.ema,null);assert.notEqual(full.points[35].values.ema,null);
 assert.equal(full.points[38].values.dema,null);assert.notEqual(full.points[39].values.dema,null);
 assert.equal(full.points[42].values.tema,null);assert.notEqual(full.points[43].values.tema,null);
 for(let n=1;n<full.points.length;n++)assert.deepEqual(movingAverageSeries([...prefix,null,...suffix].slice(0,n),{period:5}).points,full.points.slice(0,n));
});

test('period one is exact identity and arithmetic overflow cannot leak a nonfinite or stale current value',()=>{
 const identity=movingAverageSeries([Number.MAX_VALUE,1,null,Number.MAX_VALUE],{period:1});
 for(const point of identity.points)for(const value of Object.values(point.values))assert.equal(value,[Number.MAX_VALUE,1,null,Number.MAX_VALUE][point.index]);
 const source=[...Array(25).fill(100),1.7e308,100],actual=compare(source),oldPrefix=compare(source.slice(0,25));
 assert.deepEqual(actual.points.slice(0,25),oldPrefix.points);
 assert.equal(actual.status,'unknown');assert.equal(actual.reason,'numerical-instability');
 assert.equal(actual.current.values.ema,null);assert.equal(actual.current.values.dema,null);assert.equal(actual.current.values.tema,null);
 finiteNumbers(actual);assert.equal(actual.current.date,day(26));
 assert.equal(movingAverageSeries([1,NaN,2]).status,'unknown');assert.equal(movingAverageSeries([1,,2]).status,'unknown');
 for(const period of [0,501,1.5])assert.equal(movingAverageSeries([1,2],{period}).reason,'invalid-period');
});

test('all methods compare the same mature dates, with gaps excluded from adjacent differences',()=>{
 const xs=[...Array(20).fill(100),null,...Array(20).fill(110)],report=compare(xs);
 assert.equal(report.originalTaskId,'S2-A01');assert.equal(report.original41Id,'D01');assert.equal(report.comparison.commonObservations,16);
 assert.equal(report.comparison.adjacentPairs,14);assert.equal(report.comparison.inputMeanAbsoluteStep,0);
 for(const metrics of Object.values(report.comparison.metrics)){
  near(metrics.meanAbsoluteTrackingError,0);near(metrics.meanAbsoluteStep,0);near(metrics.maximumTrailingEnvelopeExcess,0);
 }
 assert.equal(report.candidateDisposition,'research-not-promoted');assert.equal(report.independentContribution,'not-established');
 for(const flag of ['canTrade','canTrain','canNotify','autoPromotion','rankingAuthorized','pointInTimeCertified'])assert.equal(report[flag],false);
 assert.equal(compare(Array(4).fill(10)).comparison.commonObservations,0);
 assert.ok(Object.values(compare(Array(4).fill(10)).comparison.metrics).every(m=>m.meanAbsoluteTrackingError===null));
});

test('the query cutoff and unavailable clocks prevent future append or late-price leakage',()=>{
 const xs=Array.from({length:70},(_,i)=>100+i/10),input=bars(xs),cutoff=Date.parse(day(40)+'T16:00:00+08:00');
 const opts={asOf:cutoff,period:5,priceBasis:'unadjusted',source:'isolated-fixture'};
 const prefix=movingAverageComparison(input.slice(0,41),opts),full=movingAverageComparison(input,opts);
 assert.deepEqual(full,prefix);
 const future=structuredClone(input);for(const b of future.slice(41))b.close=Infinity;
 assert.deepEqual(movingAverageComparison(future,opts),prefix);
 const late=structuredClone(input.slice(0,41));late[25].knownAt=cutoff+1;late[25].close=99999;
 const unavailable=movingAverageComparison(late,opts);late[25].close=-1;
 assert.deepEqual(movingAverageComparison(late,opts),unavailable);
 assert.equal(unavailable.points[25].issue,'not-known-by-cutoff');assert.equal(unavailable.points[25].close,null);
 assert.equal(unavailable.points[26].consecutiveObservations,1);assert.equal(unavailable.pointInTimeCertified,false);
});

test('per-field clocks retained by the original evidenceBars consumer cannot backdate prices or trading metadata',()=>{
 const {evidenceBars}=require('../src/core/intelligence-evolution');
 const input=bars(Array(50).fill(100)).map(b=>({...b,code:'600001',priceBasis:'unadjusted',source:'isolated-fixture',
  suspended:false,tradable:true,corporateAction:false}));
 const opts={asOf,period:5,priceBasis:'unadjusted',source:'isolated-fixture'};
 for(const key of ['priceKnownAt','statusKnownAt','corporateActionKnownAt'])for(const time of [asOf+1,null,'unknown']){
  const rows=structuredClone(input);rows[25][key]=time;rows[25].close=1000;
  const admitted=evidenceBars({bars:rows},[],asOf);assert.equal(admitted.length,50,'original extractor preserves per-field clocks');
  const report=movingAverageComparison(admitted,opts);
  assert.equal(report.points[25].issue,time===asOf+1?'not-known-by-cutoff':'invalid-availability-time');
  assert.equal(report.points[25].close,null);assert.equal(report.points[26].consecutiveObservations,1);
  rows[25].close=-1;
  assert.deepEqual(movingAverageComparison(evidenceBars({bars:rows},[],asOf),opts),report,'unavailable payload cannot change the comparison');
 }
 const valid=structuredClone(input);valid[25].priceKnownAt=asOf;valid[25].statusKnownAt=asOf;valid[25].corporateActionKnownAt=asOf;
 const admitted=evidenceBars({bars:valid},[],asOf),report=movingAverageComparison(admitted,opts);
 assert.equal(report.points[25].issue,null);assert.equal(report.points[25].knownAt,asOf);
});

test('suspension, zero volume, incomplete data, unknown clocks and mixed bases reset instead of filling',()=>{
 const cases=[['suspended',true,'suspended-or-no-trading'],['volume',0,'suspended-or-no-trading'],
  ['complete',false,'incomplete-bar'],['knownAt',null,'invalid-availability-time'],['tradable',null,'unknown-trading-state'],
  ['priceBasis','qfq','price-basis-or-corporate-action'],['close','100','invalid-close']];
 for(const [key,value,reason] of cases){
  const input=bars(Array(50).fill(100));input[25][key]=value;
  const r=movingAverageComparison(input,{asOf,period:5,priceBasis:'unadjusted'});
  assert.equal(r.points[25].issue,reason);assert.equal(r.points[25].close,null);
  assert.equal(r.points[26].consecutiveObservations,1);assert.equal(r.points[37].values.tema,null);
  near(r.points[38].values.tema,100);
 }
 assert.equal(compare([1,2],{priceBasis:undefined}).status,'unknown');
 const undated=bars(Array(20).fill(10));undated[10].date=undated[9].date;
 assert.equal(movingAverageComparison(undated,{asOf,priceBasis:'unadjusted'}).reason,'invalid-ordered-dates');
});

test('original finality, withdrawal, conflict and unusable declarations survive the archive adapter as gaps',()=>{
 const {evidenceBars}=require('../src/core/intelligence-evolution');
 const input=bars(Array(50).fill(100)).map(b=>({...b,code:'600001',priceBasis:'unadjusted',source:'isolated-fixture'}));
 const opts={asOf,period:5,priceBasis:'unadjusted',source:'isolated-fixture',sampleSet:'test'};
 const cases=[...['closed','isClosed','final'].map(k=>[k,false,'incomplete-bar']),
  ['closed',null,'invalid-complete-state'],...['retracted','sourceConflict','withdrawn','revoked','conflict','expired'].map(k=>[k,true,'source-declared-unavailable']),
  ['quality',{usable:false},'source-declared-unavailable'],['feed',{status:'unavailable'},'source-declared-unavailable'],
  ['provenance',{withdrawnAt:asOf},'source-declared-unavailable'],['tradingStatus','停牌','suspended-or-no-trading']];
 for(const [key,value,reason] of cases){
  const rows=structuredClone(input);rows[25][key]=value;
  const admitted=evidenceBars({bars:rows},[],asOf);assert.equal(admitted.length,50);
  const report=movingAverageComparison(admitted,opts);
  assert.equal(report.points[25].issue,reason,`${key} must remain unavailable`);assert.equal(report.points[25].close,null);
  assert.equal(report.points[26].consecutiveObservations,1);assert.equal(report.points[37].values.tema,null);
  near(report.points[38].values.tema,100);
 }
 const control=structuredClone(input);control[25].synthetic=true;control[25].closed=true;control[25].quality={usable:true};
 control[25].retracted=false;control[25].sourceConflict=false;
 const report=movingAverageComparison(evidenceBars({bars:control},[],asOf),opts);
 assert.equal(report.points[25].issue,null);assert.equal(report.samplePurpose,'synthetic-arithmetic');assert.equal(report.canTrade,false);
});

test('explicit malformed volume and bar metadata remain unknown without inventing a requirement for omitted fields',()=>{
 const {evidenceBars}=require('../src/core/intelligence-evolution');
 const input=bars(Array(50).fill(100)).map(b=>({...b,code:'600001',priceBasis:'unadjusted',source:'isolated-fixture'}));
 const opts={asOf,period:5,priceBasis:'unadjusted',source:'isolated-fixture'};
 const cases=[...[null,NaN,'0',-1,{}].map(value=>['volume',value,'invalid-volume']),
  ...['quality','feed','provenance'].flatMap(key=>[null,undefined,'unknown',[],false].map(value=>[key,value,'invalid-source-metadata']))];
 for(const [key,value,reason] of cases){
  const rows=structuredClone(input);rows[25][key]=value;
  const admitted=evidenceBars({bars:rows},[],asOf);assert.equal(admitted.length,50);
  const report=movingAverageComparison(admitted,opts);
  assert.equal(report.points[25].issue,reason);assert.equal(report.points[25].close,null);assert.equal(report.points[26].consecutiveObservations,1);
  finiteNumbers(report);
 }
 const omitted=structuredClone(input);delete omitted[25].volume;
 omitted[25].quality={};omitted[25].feed={};omitted[25].provenance={};
 const report=movingAverageComparison(evidenceBars({bars:omitted},[],asOf),opts);
 assert.equal(report.points[25].issue,null);assert.equal(report.pointInTimeCertified,false);
});

test('the original cash-and-shares object is a reset boundary, with unknown event metadata kept unavailable',()=>{
 const input=bars(Array.from({length:50},(_,i)=>i<25?100:50)),opts={asOf,period:5,priceBasis:'unadjusted',source:'isolated-fixture'};
 const action={type:'cash-and-shares',source:'isolated-fixture',netCashPerShare:0,shareMultiplier:2,
  referenceClose:50,publishedAt:day(24)+'T16:00:00+08:00',cashDate:day(25),sharesAvailableDate:day(25)};
 assert.equal(require('../src/core/corporate-actions').corporateAction({...input[25],corporateAction:action}),action);
 for(const key of ['corporateAction','adjustmentEvent'])for(const value of [action,true,null,undefined,{}]){
  const rows=structuredClone(input);rows[25][key]=value;
  const report=movingAverageComparison(rows,opts),restart=movingAverageSeries(input.slice(26).map(b=>b.close),{period:5});
  assert.equal(report.points[25].issue,'price-basis-or-corporate-action');assert.equal(report.points[25].close,null);
  assert.equal(report.points[26].consecutiveObservations,1);
  for(let i=26;i<input.length;i++)assert.deepEqual(report.points[i].values,restart.points[i-26].values);
  assert.equal(report.gaps['price-basis-or-corporate-action'],1);
 }
 const explicitNone=structuredClone(input);explicitNone[25].corporateAction=false;explicitNone[25].adjustmentEvent=false;
 assert.deepEqual(movingAverageComparison(explicitNone,opts),movingAverageComparison(input,opts));
});

test('the original private diagnostic producer and readback retain S2-A01 without replacing S4-A01',async t=>{
 t.mock.timers.enable({apis:['Date'],now:asOf});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-s2-moving-averages-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'archive'),workspaceRoot=path.join(dir,'workspace'),code='600001';
 const E=require('../src/core/intelligence-evolution'),S=require('../src/core/research-workspace-store');
 const original=bars(Array.from({length:70},(_,i)=>100+i/10)).map(b=>({...b,open:b.close,high:b.close+.1,low:b.close-.1}));
 const savedInput=S.appendEvent(workspaceRoot,'analysis',{symbol:code,name:'独立均线软件夹具',provider:'isolated-fixture',
  priceBasis:'unadjusted',asOf,observationHash:'stage2-ma-fixture',bars:original,sampleSet:'test',systems:[]},
  {requestId:'stage2_ma_original_input',now:asOf});
 const originalRecord=S.readEvents(workspaceRoot,{asOf}).find(e=>e.hash===savedInput.hash);
 const {shortlineJob}=await import('../src/research/shortline/store.mjs');
 const archive=await shortlineJob({root,book:'main',replica:false});assert.equal(archive.ok,true);
 const saved=await E.runStoredEvolutionDiagnostics({root,workspaceRoot,query:{code,asOf},now:asOf,
  input:{symbol:code,asOf,requestId:'stage2_ma_original_diagnostic'}},{beforeCommit:()=>true});
 assert.equal(saved.ok,true);const report=saved.result.stage2MovingAverages[0];
 assert.equal(report.originalTaskId,'S2-A01');assert.equal(report.status,'descriptive-only');assert.equal(report.period,20);
 assert.equal(report.seriesDetail,'summary-only');assert.equal(Object.hasOwn(report,'points'),false);
 assert.equal(report.observationCount,70);assert.equal(report.current.index,69);assert.equal(report.comparison.commonObservations,13);
 assert.ok(report.comparison.commonObservations>0);assert.equal(report.canTrade,false);
 assert.ok(saved.result.stage4Indicators.series[0].items.some(x=>x.taskId==='A01'),'original RSRS evidence remains distinct');
 const events=S.readEvents(workspaceRoot,{asOf}),stored=events.find(e=>e.hash===saved.recordId);
 assert.deepEqual(stored.data.result.stage2MovingAverages,[report]);
 assert.deepEqual(events.find(e=>e.hash===savedInput.hash),originalRecord,'original observation is unchanged');
 const read=await E.buildEvolutionReport({archive:archive.state,events,code,asOf});
 assert.deepEqual(read.statistics.diagnostics.stage2MovingAverages,[report]);
 const manifest=require('../src/core/evolution-diagnostic-version').diagnosticImplementationManifest();
 assert.ok(manifest.files.some(f=>f.path==='src/core/research-moving-average-comparison.js'),'existing source dependency traversal binds the new helper');
});
