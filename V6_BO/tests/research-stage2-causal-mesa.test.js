'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {causalMesaSeries:series,causalMesaComparison:comparison,causalBandpass}=require('../src/core/research-causal-cycle');
const near=(x,y,label='')=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<=2e-10*Math.max(1,Math.abs(y)),`${label}: ${x} != ${y}`);
const day=i=>new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),asOf=Date.parse('2026-12-08T16:00:00+08:00');
const bars=xs=>xs.map((close,i)=>({date:day(i),open:close,close,high:close===null?null:close+.5,low:close===null?null:close-.5,
 knownAt:Date.parse(day(i)+'T15:01:00+08:00'),volume:100,complete:true}));
const options={asOf,priceBasis:'unadjusted',source:'isolated-fixture'};
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
function finiteTree(x){if(typeof x==='number')assert.ok(Number.isFinite(x));else if(x&&typeof x==='object')for(const v of Object.values(x))finiteTree(v);}

test('MAMA/FAMA at a fixed alpha match independent finite convolution from their explicit zero initial states',()=>{
 const xs=Array.from({length:160},(_,i)=>100+i/20+((i*17)%13)/10);
 for(const alpha of [.05,.2,.5,1]){
  const beta=alpha/2,r=series(xs,{fastLimit:alpha,slowLimit:alpha,includeTrace:true}),m=[];
  for(let t=12;t<xs.length;t++){
   let expected=0;for(let k=12;k<=t;k++)expected+=alpha*(1-alpha)**(t-k)*xs[k];m[t]=expected;
   let following=0;for(let k=12;k<=t;k++)following+=beta*(1-beta)**(t-k)*m[k];
   near(r.points[t].trace.mama,expected,`MAMA/${alpha}/${t}`);near(r.points[t].trace.fama,following,`FAMA/${alpha}/${t}`);
   if(t<32){assert.equal(r.points[t].values.mama,null);assert.equal(r.points[t].values.fama,null);}
   else{near(r.points[t].values.mama,expected);near(r.points[t].values.fama,following);}
  }
  assert.equal(r.warmup,33);assert.equal(r.initialPriceBuffer,13);assert.equal(r.convergenceCertified,false);
 }
});

test('lagged Hilbert stages, complex discriminator smoothing and variable-alpha outputs satisfy independent sum/product identities',()=>{
 const xs=Array.from({length:130},(_,i)=>100+5*Math.sin(2*Math.PI*i/20)+.2*Math.cos(i)),r=series(xs,{includeTrace:true});
 const trace=r.points.map(p=>p.trace),at=(i,key)=>trace[i]?.[key]??0;
 const taps=[[0,.0962],[2,.5769],[4,-.5769],[6,-.0962]],dot=(i,key)=>taps.reduce((v,[lag,w])=>v+w*at(i-lag,key),0);
 for(let t=12;t<xs.length;t++){
  const a=trace[t],scale=.075*at(t-1,'period')+.54;
  near(a.smooth,[.4,.3,.2,.1].reduce((v,w,j)=>v+w*xs[t-j],0),`smooth/${t}`);
  near(a.detrender,scale*dot(t,'smooth'),`detrend/${t}`);near(a.q1,scale*dot(t,'detrender'),`Q1/${t}`);
  near(a.i1,at(t-3,'detrender'),`I1/${t}`);near(a.ji,scale*dot(t,'i1'),`JI/${t}`);near(a.jq,scale*dot(t,'q1'),`JQ/${t}`);
  let i2=0,q2=0,re=0,im=0;
  for(let k=12;k<=t;k++){
   const w=.2*.8**(t-k);i2+=w*(at(k,'i1')-at(k,'jq'));q2+=w*(at(k,'q1')+at(k,'ji'));
   re+=w*(at(k,'i2')*at(k-1,'i2')+at(k,'q2')*at(k-1,'q2'));
   im+=w*(at(k,'i2')*at(k-1,'q2')-at(k,'q2')*at(k-1,'i2'));
  }
  near(a.i2,i2,`I2/${t}`);near(a.q2,q2,`Q2/${t}`);near(a.re,re,`Re/${t}`);near(a.im,im,`Im/${t}`);
  const rawAngle=re!==0&&im!==0?Math.atan(im/re)*180/Math.PI:0,rawPeriod=rawAngle>0?360/rawAngle:0;
  let bounded=rawPeriod,previous=at(t-1,'period');
  if(bounded>previous*1.5)bounded=previous*1.5;if(bounded<previous*.67)bounded=previous*.67;
  if(bounded<6)bounded=6;if(bounded>50)bounded=50;
  near(a.period,.2*bounded+.8*previous,`period/${t}`);
  near(a.phase,a.i1===0?0:Math.atan(a.q1/a.i1)*180/Math.PI,`phase/${t}`);
  near(a.alpha,Math.max(.05,.5/Math.max(1,at(t-1,'phase')-a.phase)),`alpha/${t}`);
  let mama=0,fama=0;
  for(let k=12;k<=t;k++){
   let wm=at(k,'alpha'),wf=.5*at(k,'alpha');
   for(let j=k+1;j<=t;j++){wm*=1-at(j,'alpha');wf*=1-.5*at(j,'alpha');}
   mama+=wm*xs[k];fama+=wf*at(k,'mama');
  }
  near(a.mama,mama,`variable MAMA/${t}`);near(a.fama,fama,`variable FAMA/${t}`);
 }
});

test('stationary known cycles are approximated within stated bounds; a constant input or out-of-range frequency is not a financial cycle certificate',()=>{
 for(const period of [10,20,40]){
  const r=series(Array.from({length:900},(_,i)=>100+5*Math.sin(2*Math.PI*i/period)));
  const estimates=r.points.slice(300).map(p=>p.values.dominantCycle);
  assert.ok(estimates.every(Number.isFinite));assert.ok(Math.abs(mean(estimates)-period)<period*.03);
  assert.equal(r.cycleAccuracyCertified,false);
 }
 const flat=series(Array(160).fill(100));
 for(const p of flat.points.slice(32)){assert.equal(p.cycleStatus,'unknown');assert.equal(p.cycleReason,'constant-window');assert.equal(p.values.dominantCycle,null);}
 const slow=series(Array.from({length:900},(_,i)=>100+5*Math.sin(2*Math.PI*i/100)));
 assert.ok(Math.abs(mean(slow.points.slice(300).map(p=>p.values.dominantCycle))-100)>40,'the6..50 bounded estimator must not be relabelled as a correct100-bar cycle');
});

test('prefixes never repaint, gaps restart all causal states, and arithmetic failure never destroys a prior valid prefix',()=>{
 const xs=Array.from({length:150},(_,i)=>100+Math.sin(i/3)),all=[...xs,null,...xs],full=series(all,{includeTrace:true}),alone=series(xs,{includeTrace:true});
 for(const length of [1,12,13,32,33,70,150,151,163,184,250,301])assert.deepEqual(series(all.slice(0,length),{includeTrace:true}).points,full.points.slice(0,length));
 for(let i=0;i<xs.length;i++){
  assert.deepEqual(full.points[151+i].values,alone.points[i].values);assert.deepEqual(full.points[151+i].trace,alone.points[i].trace);
 }
 assert.equal(full.points[182].status,'warmup');assert.equal(full.points[183].status,'ok');
 const unstable=series([...xs,...Array(40).fill(1e308),null,...xs],{includeTrace:true});
 assert.deepEqual(unstable.points.slice(0,150),alone.points);assert.ok(unstable.points.slice(150,190).some(p=>p.reason==='numerical-instability'));
 const failed=unstable.points.findIndex(p=>p.reason==='numerical-instability');
 for(const p of unstable.points.slice(failed,190))assert.equal(p.status,'unknown');
 for(let i=0;i<xs.length;i++)assert.deepEqual(unstable.points[191+i].values,alone.points[i].values);
 finiteTree(unstable);assert.equal(series(Array(40).fill(Number.MIN_VALUE)).status,'unknown');
});

test('HL2 availability, field revisions and company-action/suspension gaps use the same original admission and cannot backdate a phase estimate',()=>{
 const source=bars(Array.from({length:100},(_,i)=>100+5*Math.sin(i/3))),cutoff=Date.parse(day(69)+'T16:00:00+08:00');
 const prefix=comparison(source.slice(0,70),{...options,asOf:cutoff});
 const future=structuredClone(source);for(const r of future.slice(70)){r.high=Infinity;r.low=-1;r.close=NaN;}
 assert.deepEqual(comparison(future,{...options,asOf:cutoff}),prefix);
 for(const [key,value,reason] of [['highKnownAt',asOf+1,'not-known-by-cutoff'],['knownAt',null,'invalid-availability-time'],
  ['corporateAction',{},'price-basis-or-corporate-action'],['suspended',true,'suspended-or-no-trading'],['withdrawn',true,'source-declared-unavailable']]){
  const rows=structuredClone(source);rows[40][key]=value;const r=comparison(rows,options);
  assert.equal(r.points[40].issue,reason);assert.ok(Object.values(r.points[40].values).every(x=>x===null));
  assert.equal(r.points[72].status,'warmup');assert.equal(r.points[73].status,'ok');
 }
 const late=structuredClone(source);late[40].lowKnownAt=asOf;
 const r=comparison(late,options);assert.equal(r.current.inputAvailableAt,asOf);assert.equal(r.asOf,asOf);assert.equal(r.historicalSignalTimeCertified,false);
 assert.equal(r.independentContribution,'not-established');assert.equal(r.autoPromotion,false);
});

test('MAMA/FAMA and SMA/EMA use the same mature dates; bounded summaries preserve the6000-bar denominator',()=>{
 const source=bars([...Array(80).fill(100),null,...Array(80).fill(110)]),r=comparison(source,options);
 assert.equal(r.comparison.commonObservations,96);assert.equal(r.comparison.adjacentPairs,94);
 for(const m of Object.values(r.comparison.metrics))assert.equal(m.observations,96);
 const long=bars(Array.from({length:6000},(_,i)=>100+5*Math.sin(i/3))),before=JSON.stringify(long);
 const summary=comparison(long,{...options,asOf:Date.parse(day(5999)+'T16:00:00+08:00'),includePoints:false});
 assert.equal(summary.observationCount,6000);assert.equal(summary.comparison.commonObservations,5968);assert.equal(summary.current.index,5999);
 assert.equal(Object.hasOwn(summary,'points'),false);assert.ok(Buffer.byteLength(JSON.stringify(summary))<16384);assert.equal(JSON.stringify(long),before);finiteTree(summary);
 for(const bad of [{fastLimit:.01,slowLimit:.1},{slowLimit:0},{fastLimit:2}])assert.equal(series([100,100],bad).reason,'invalid-mesa-limits');
 assert.equal(series([100,,101]).reason,'invalid-values');assert.equal(series(Array(6001).fill(100)).reason,'invalid-values');
});

test('the original private producer and readback preserve S2-A05 separately from S4-A05 and the original close study',async t=>{
 t.mock.timers.enable({apis:['Date'],now:asOf});const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-s2-mesa-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'archive'),workspaceRoot=path.join(dir,'workspace'),code='600001';
 const E=require('../src/core/intelligence-evolution'),S=require('../src/core/research-workspace-store');
 const input=S.appendEvent(workspaceRoot,'analysis',{symbol:code,name:'原周期研究软件夹具',provider:'isolated-fixture',priceBasis:'unadjusted',asOf,
  observationHash:'stage2-mesa-fixture',bars:bars(Array.from({length:160},(_,i)=>100+5*Math.sin(i/3))),sampleSet:'test',systems:[]},
  {requestId:'stage2_mesa_original_input',now:asOf});
 const original=S.readEvents(workspaceRoot,{asOf}).find(e=>e.hash===input.hash);
 const {shortlineJob}=await import('../src/research/shortline/store.mjs'),archive=await shortlineJob({root,book:'main',replica:false});
 const saved=await E.runStoredEvolutionDiagnostics({root,workspaceRoot,query:{code,asOf},now:asOf,input:{symbol:code,asOf,requestId:'stage2_mesa_original_diagnostic'}},{beforeCommit:()=>true});
 assert.equal(saved.ok,true);const r=saved.result.stage2CausalCycles[0];assert.equal(r.originalTaskId,'S2-A05');assert.equal(r.status,'descriptive-only');
 assert.equal(r.comparison.commonObservations,128);assert.equal(r.seriesDetail,'summary-only');assert.equal(r.canTrade,false);
 assert.ok(saved.result.stage4Indicators.series[0].items.some(x=>x.taskId==='A05'));assert.ok(saved.result.stage2MovingAverages[0]);assert.ok(saved.result.stage2AdaptiveAverages[0]);
 const events=S.readEvents(workspaceRoot,{asOf});assert.deepEqual(events.find(e=>e.hash===input.hash),original);
 assert.deepEqual(events.find(e=>e.hash===saved.recordId).data.result.stage2CausalCycles,[r]);
 const read=await E.buildEvolutionReport({archive:archive.state,events,code,asOf});assert.deepEqual(read.statistics.diagnostics.stage2CausalCycles,[r]);
});

test('changing only the new adaptive file or the original cycle file invalidates the actual current diagnostic source closure',t=>{
 const version=require('../src/core/evolution-diagnostic-version'),actual=version.diagnosticImplementationManifest();
 const sourceRoot=path.resolve(__dirname,'..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-d01-source-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const f of actual.files){const dest=path.join(root,f.path);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,fs.readFileSync(path.join(sourceRoot,f.path)));}
 let fingerprint=version.diagnosticImplementationFingerprint({root});assert.equal(fingerprint,actual.fingerprint);
 for(const relative of ['src/core/research-adaptive-moving-averages.js','src/core/research-causal-cycle.js']){
  assert.ok(actual.files.some(f=>f.path===relative));fs.appendFileSync(path.join(root,relative),'\n// isolated same-module source change\n');
  const changed=version.diagnosticImplementationFingerprint({root});assert.notEqual(changed,fingerprint);
  assert.throws(()=>version.assertDiagnosticImplementationFingerprint(fingerprint,{root}),e=>e.code==='DIAGNOSTIC_IMPLEMENTATION_UNAVAILABLE');fingerprint=changed;
 }
});

test('A08 fixed probe episodes retain complete duration, censored runs and separate mature/reversion denominators',()=>{
 const {probeEpisodes}=require('../../docs/validation/fayo-intelligence-skills-1.2/v3/increment-d01-cycle-20261208/response-study.cjs');
 const xs=[100,106,107,99,100,108,109],rows=xs.map((value,index)=>({index,value,price:value,eligible:true}));
 const r=probeEpisodes(rows,{level:105,origin:0});
 assert.equal(r.starts,2);assert.equal(r.completedEpisodes,1);assert.equal(r.completedDurationTotal,2);assert.equal(r.censoredEpisodes,1);
 assert.equal(r.firstPostOriginStart,1);assert.equal(r.horizons[1].mature,2);assert.equal(r.horizons[1].inputBelowLevel,0);
 assert.equal(r.horizons[3].mature,1);assert.equal(r.horizons[3].pending,1);assert.equal(r.horizons[3].inputBelowLevelFraction,1);
 const missing=structuredClone(rows);missing[2].eligible=false;const gap=probeEpisodes(missing,{level:105,origin:0});
 assert.equal(gap.completedEpisodes,0);assert.equal(gap.episodes[0].endReason,'unavailable');assert.equal(gap.horizons[1].unavailable,1);
 const censored=probeEpisodes(rows.slice(1).map((r,index)=>({...r,index})),{level:105,origin:0});
 assert.equal(censored.episodes[0].leftCensored,true);assert.equal(censored.starts,1,'no warmup-boundary trigger is invented');
});
