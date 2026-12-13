'use strict';
// One new exploratory support-volume reference only. No baseline/library calls.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'../../../../..'),HERE=__dirname;
const {readBoundedJsonEvidence}=require(path.join(ROOT,'V6_BO/src/core/bounded-evidence-json'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H=[1,3,5,10,20],ID='pattern/support-stabilization';
const partialResults=[];
const FLAGS={researchOnly:true,counterfactual:true,adopted:false,canTrain:false,canTrade:false,canNotify:false,productionWeightsChanged:false};
const stats=xs=>{const v=[...xs].sort((a,b)=>a-b),n=v.length;return {n,up:v.filter(x=>x>0).length,down:v.filter(x=>x<0).length,flat:v.filter(x=>x===0).length,meanPct:n?v.reduce((a,b)=>a+b,0)/n:null,medianPct:n?(n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2):null,minPct:n?v[0]:null,maxPct:n?v.at(-1):null};};
const read=(f,pin)=>{const x=readBoundedJsonEvidence(f,{maxBytes:2*1024*1024});assert.equal(sha(x.raw),pin.sha256);assert.equal(x.raw.length,pin.bytes);return x.data;};
function variant(bars,i,baselineState){
 if(baselineState==='insufficient_data')return {state:'insufficient_data',transition:'unknown-preserved',atoms:null,mechanism:null};
 assert.ok(['matched','not_matched'].includes(baselineState));assert.ok(i>=20);
 const last=bars[i],previous20=bars.slice(i-20,i).map(b=>b.volume),sum=previous20.reduce((a,b)=>a+b,0),ordered=[...previous20].sort((a,b)=>a-b);
 assert.equal(previous20.length,20);assert.ok(Number.isSafeInteger(sum));assert.ok(Number.isSafeInteger(ordered[9]+ordered[10]));
 const mean=sum/20,median=(ordered[9]+ordered[10])/2;let tr=0,gains=0,losses=0;
 for(let j=i-13;j<=i;j++){const b=bars[j],pc=bars[j-1].close;tr+=Math.max(b.high-b.low,Math.abs(b.high-pc),Math.abs(b.low-pc));const d=b.close-pc;gains+=Math.max(0,d);losses+=Math.max(0,-d);}
 const atr=tr/14,rsi=losses===0?(gains===0?50:100):100-100/(1+gains/losses);
 // Eligibility comes from the exact old support mask, not from a shorter gate.
 assert.ok(atr>0&&mean>0,'old known mask contradicts original support eligibility');
 const priceDistance=Math.max(...bars.slice(i-19,i+1).map(b=>b.high))-last.close;
 const other={distanceAtLeast2ATR:priceDistance>=2*atr,rsi30to55:rsi>=30&&rsi<=55,notBelow96pctLow10:last.low>=Math.min(...bars.slice(i-9,i+1).map(b=>b.low))*.96,up:last.close>last.open&&last.high-last.low>0};
 const medianVolumeGate=last.volume<=median*.7,passed=Object.values(other).every(Boolean)&&medianVolumeGate,state=passed?'matched':'not_matched';
 const transition=baselineState==='matched'?(passed?'retained-match':'removed-match'):(passed?'new-match':'unchanged-nonmatch');
 return {state,transition,atoms:{atr,rsi,...other,medianVolumeGate},mechanism:{previous20Count:20,previous20ExcludesCurrent:true,meanVolumeFraction:{numerator:sum,denominator:20},medianVolumeFraction:{numerator:ordered[9]+ordered[10],denominator:2},maximumShareFraction:{numerator:ordered.at(-1),denominator:sum},meanAboveMedian:mean>median,meanEqualsMedian:mean===median,medianZero:median===0}};
}
async function main(){
 assert.equal(process.env.DTL48_REPLACEMENT_AUTHORIZED,'reviewed-once');assert.equal(process.argv.length,6);
 const [manifestFile,independentFile,out,approvedPlanSha]=process.argv.slice(2),pr=readBoundedJsonEvidence(path.join(HERE,'plan.json'),{maxBytes:2*1024*1024});assert.equal(sha(pr.raw),approvedPlanSha);const plan=pr.data;
 const manifest=read(manifestFile,plan.inheritedInputManifest),independent=read(independentFile,plan.inheritedBaselineIndependent);assert.equal(independent.totalDifferences,178,'preserve original whole-study failure');
 assert.deepEqual(manifest.cases.map(c=>c.symbol),plan.symbols);assert.equal(manifest.actualNodeSourceCommit,plan.baselineSourceCommit);
 const results=partialResults;
 for(const pin of plan.inputs){
  const c=manifest.cases.find(c=>c.symbol===pin.symbol);assert.ok(c);assert.equal(c.actualSourceCommit,plan.baselineSourceCommit);assert.equal(c.ownerCaseExitCode,0);
  for(const role of ['input','labels','actualResult']){assert.equal(c[role].sha256,pin[role].sha256);assert.equal(c[role].bytes,pin[role].bytes);}
  const checked=independent.cases.find(x=>x.symbol===pin.symbol);assert.ok(checked);assert.ok(!checked.differences.some(x=>JSON.stringify(x).includes(ID)),'old support independent disagreement');
  const input=read(c.input.path,pin.input),labels=read(c.labels.path,pin.labels),base=read(c.actualResult.path,pin.actualResult),bars=input.stock.bars;
  assert.equal(input.stock.symbol,pin.symbol);assert.equal(input.status,'observed-unverified');assert.equal(input.priceBasis,'unadjusted');assert.equal(input.researchOnly,true);assert.equal(input.canTrade,false);assert.equal(input.canNotify,false);assert.equal(input.retrievedAt,pin.firstKnownAt);assert.equal(input.rawHash,pin.rawSha256);
  assert.equal(base.sourceCommit,plan.baselineSourceCommit);assert.equal(base.source.symbol,pin.symbol);assert.equal(base.source.inputReceiptSha256,pin.input.sha256);assert.equal(base.labelReuse.sourceResultSha256,pin.labels.sha256);
  assert.equal(labels.plan.symbol,pin.symbol);assert.equal(labels.plan.sourceCommit,plan.labelSourceCommit);assert.equal(bars.length,500);assert.equal(base.rows.length,500);assert.equal(labels.rows.length,500);
  const before=sha(JSON.stringify({bars,base,labels}));
  const rows=bars.map((b,i)=>{
   const old=base.rows[i],label=labels.rows[i];assert.equal(old.date,b.date);assert.equal(label.date,b.date);assert.equal(b.knownAt,pin.firstKnownAt);assert.equal(label.sourceFirstKnownAt,b.knownAt);assert.equal(old.sourceFirstKnownAt,b.knownAt);assert.equal(old.prefixFingerprint,sha(JSON.stringify(bars.slice(0,i+1))));
   assert.deepEqual(label.labels.map(l=>l.horizon),H);assert.ok(Number.isSafeInteger(b.volume)&&b.volume>0);
   const baseline=old.predicateStates.find(x=>x.id===ID);assert.ok(baseline);const v=variant(bars,i,baseline.state);
   return {date:b.date,prefixLength:i+1,sourceFirstKnownAt:b.knownAt,baselineState:baseline.state,...v,reusedLabelRowSha256:sha(JSON.stringify(label.labels))};
  });
  const transitions=Object.fromEntries(['new-match','removed-match','retained-match','unchanged-nonmatch','unknown-preserved'].map(t=>[t,rows.filter(r=>r.transition===t).length]));
  const groups=H.map(h=>({horizon:h,byGroup:Object.fromEntries(['new-match','removed-match','retained-match','unchanged-nonmatch','unknown-preserved','candidate-matched'].map(g=>{
   const ls=rows.flatMap((r,i)=>(g==='candidate-matched'?r.state==='matched':r.transition===g)?[labels.rows[i].labels.find(l=>l.horizon===h)]:[]),labelStates={};for(const l of ls)labelStates[l.state]=(labelStates[l.state]||0)+1;
   for(const l of ls){assert.ok(['available-provided-observation','beyond-provided-window'].includes(l.state));assert.ok(l.state==='available-provided-observation'?Number.isFinite(l.priceChangePct):l.priceChangePct===null);}
   return [g,{formationRows:ls.length,labelStates,...stats(ls.filter(l=>l.state==='available-provided-observation').map(l=>l.priceChangePct))}];
  }))}));
  assert.equal(before,sha(JSON.stringify({bars,base,labels})));results.push({symbol:pin.symbol,source:{provider:input.provider,firstKnownAt:pin.firstKnownAt,priceBasis:input.priceBasis,usagePermission:'private-research permission-pending',sourceAuthenticated:false,pointInTimeCertified:false},inheritedBaselineSummary:base.summaries.find(s=>s.id===ID),baselineStatisticsRecomputed:false,transitions,rows,groups,inputAndLabelsMemoryUnchanged:true});
 }
 const result={schemaVersion:1,methodId:plan.methodId,classification:'exploratory-post-receipt-one-volume-reference-replacement-not-adopted',flags:FLAGS,results,old600000Calls:0,originalPatternLibraryCalls:0,baselinePredicatesRecomputed:0,priceLabelsRecomputed:0,newMarketRequests:0,baselineGlobalIndependentFailurePreserved:178,outOfSample:false,causal:false,optimizationSucceeded:null,sourceLoadedFiles:Object.keys(require.cache).filter(f=>f.startsWith(ROOT+path.sep)).map(f=>({path:path.relative(ROOT,f),sha256:sha(fs.readFileSync(f))}))};
 fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});console.log(JSON.stringify({status:'new-variant-completed-awaiting-independent-review',symbols:results.map(x=>x.symbol),transitions:results.map(x=>({symbol:x.symbol,...x.transitions})),...FLAGS}));
}
if(require.main===module)main().catch(e=>{
 console.error(e.stack||String(e));
 const out=process.argv[4];if(out){try{fs.writeFileSync(path.join(out,'primary-failure.json'),JSON.stringify({status:'failed-preserved',error:{name:e.name,message:e.message,stack:e.stack},completedCases:partialResults,flags:FLAGS},null,2)+'\n',{flag:'wx',mode:0o600});}catch(saveError){console.error('Failure preservation error: '+saveError.message);}}
 process.exitCode=1;
});
