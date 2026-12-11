'use strict';
// New counterfactual descriptions only; original strategy/baseline is never called.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),a=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'../../../..'),HERE=__dirname,sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=n=>fs.readFileSync(path.join(HERE,n));
const raw=zlib.gunzipSync(fs.readFileSync(path.join(ROOT,'docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz')));a.equal(sha(raw),'2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67');
const archive=JSON.parse(raw),d=archive.data,bars=d.bars,baseline=JSON.parse(read('native-pattern-window-baseline-result.json')),labels=JSON.parse(read('pattern-window-baseline-public.json'));
const SPECS=[['research/drop-volume-gate','fourteen/volume-left-peak'],['research/drop-peak-gate','fourteen/volume-left-peak'],['research/glue-drop-close-gate','fourteen/ma-glue-break'],['research/glue-drop-spread-gate','fourteen/ma-glue-break']],HS=[1,3,5,10,20];
a.equal(bars.length,120);a.equal(baseline.rows.length,120);a.equal(labels.rows.length,120);a.equal(baseline.originalArchiveHash,archive.hash);
const rows=bars.map((b,i)=>{
 a.equal(b.knownAt,1796043917596);const old=baseline.rows[i];a.equal(old.date,b.date);a.equal(labels.rows[i].date,b.date);a.deepEqual(old.labels,labels.rows[i].labels);
 const variants=SPECS.map(([id,parent])=>{
  const original=old.patterns.find(p=>p.id===parent);a.ok(original);const qualified=original.status!=='unknown';let status='unknown';
  if(qualified){
   let pass;
   if(id==='research/drop-volume-gate')pass=b.close>Math.max(...bars.slice(i-60,i).map(x=>x.high));
   if(id==='research/drop-peak-gate')pass=original.observed.volumeRatio>=1.8;
   if(id==='research/glue-drop-close-gate')pass=original.observed.spreadPct<5;
   if(id==='research/glue-drop-spread-gate')pass=b.close>Math.max(original.observed.ma5,original.observed.ma10,original.observed.ma20);
   a.equal(typeof pass,'boolean');status=pass?'pass':'fail';
  }
  const transition=status==='unknown'?'unknown-preserved':original.status==='pass'?(status==='pass'?'retained-match':'lost-match'):(status==='pass'?'new-match':'unchanged-fail');
  return {id,baselineId:parent,baselineStatus:original.status,status,transition,qualification:qualified?'original-qualified-mask-only':'original-unknown-mask-preserved',formalSignal:false};
 });
 return {date:b.date,prefixLength:i+1,sourceFirstKnownAt:b.knownAt,baselineSourceRowDate:old.date,reusedFiveLabelsDate:labels.rows[i].date,variants};
});
const stats=xs=>{const v=[...xs].sort((a,b)=>a-b),n=v.length;return {n,up:v.filter(x=>x>0).length,down:v.filter(x=>x<0).length,flat:v.filter(x=>x===0).length,meanPct:n?v.reduce((s,x)=>s+x,0)/n:null,medianPct:n?(n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2):null,minPct:n?v[0]:null,maxPct:n?v.at(-1):null};};
const summaries=SPECS.map(([id,parent])=>{
 const vr=i=>rows[i].variants.find(v=>v.id===id),counts={},transitions={};for(const r of rows){const v=r.variants.find(v=>v.id===id);counts[v.status]=(counts[v.status]||0)+1;transitions[v.transition]=(transitions[v.transition]||0)+1;}
 for(const s of ['pass','fail','unknown'])counts[s]??=0;for(const s of ['new-match','retained-match','unchanged-fail','unknown-preserved','lost-match'])transitions[s]??=0;
 const selectors={pass:v=>v.status==='pass',fail:v=>v.status==='fail',unknown:v=>v.status==='unknown',newMatch:v=>v.transition==='new-match',notNewKnown:v=>v.status!=='unknown'&&v.transition!=='new-match'};
 const groups=HS.map(h=>({horizon:h,byGroup:Object.fromEntries(Object.entries(selectors).map(([group,pred])=>{
  const ls=rows.map((r,i)=>({v:vr(i),label:labels.rows[i].labels.find(l=>l.horizon===h)})).filter(x=>pred(x.v)).map(x=>x.label),labelStates={};for(const l of ls)labelStates[l.state]=(labelStates[l.state]||0)+1;
  return [group,{formationRows:ls.length,labelStates,...stats(ls.filter(l=>l.state==='available-price-change').map(l=>l.priceChangePct))}];
 }))}));
 return {id,baselineId:parent,baselineSummaryRef:{file:'native-pattern-window-baseline-result.json',pointer:'/summaries/'+baseline.summaries.findIndex(s=>s.id===parent),baselineStatsRecomputed:false},counts,transitions,newMatchDates:rows.filter((r,i)=>vr(i).transition==='new-match').map(r=>r.date),groups};
});
const volumeMask=baseline.rows.filter(r=>r.patterns.find(p=>p.id==='fourteen/volume-left-peak').status!=='unknown').length,glueMask=baseline.rows.filter(r=>r.patterns.find(p=>p.id==='fourteen/ma-glue-break').status!=='unknown').length;a.equal(volumeMask,59);a.equal(glueMask,60);
console.log(JSON.stringify({schemaVersion:1,methodId:'DTL46-48-49-subcondition-ablation-v1',classification:'post-receipt-four-counterfactual-subcondition-descriptions-not-original-strategy-or-upgrade',source:{eventHash:archive.hash,recordedAt:archive.recordedAt,asOf:d.asOf,firstKnownAt:1796043917596,symbol:d.symbol,provider:d.provider,priceBasis:d.priceBasis,supplierFinalityConfirmed:false},input:{bars:120,securities:1,from:bars[0].date,through:bars.at(-1).date},inherited:{baseline:{file:'native-pattern-window-baseline-result.json',sha256:sha(read('native-pattern-window-baseline-result.json')),originalEvaluationsRerun:0},labels:{file:'pattern-window-baseline-public.json',sha256:sha(read('pattern-window-baseline-public.json')),uniqueLabelCount:600,newLabelsComputed:0},qualification:{volumeKnown:volumeMask,volumeUnknown:120-volumeMask,glueKnown:glueMask,glueUnknown:120-glueMask,maskChanged:false}},rows,summaries,oldFiveTargetDefinitionCalls:0,formalStrategyCalls:0,formalParametersChanged:false,rankingOrOptimizationPerformed:false,marketAcquisitions:0,trainingRuns:0,independentMatureFormalEffectSamples:0,canTrade:false,canNotify:false,observedAt:Date.now()}));
