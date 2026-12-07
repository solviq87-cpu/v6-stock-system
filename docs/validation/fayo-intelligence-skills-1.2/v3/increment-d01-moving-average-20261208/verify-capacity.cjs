'use strict';
// Reproduce from any working directory; all stores are isolated and removed.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../../../..'),src=path.join(root,'V6_BO/src/core');
const {runEvolutionDiagnostics}=require(path.join(src,'evolution-research-statistics'));
const {movingAverageComparison}=require(path.join(src,'research-moving-average-comparison'));
const store=require(path.join(src,'research-workspace-store'));
const day=i=>new Date(Date.UTC(2024,0,1+i)).toISOString().slice(0,10);
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
const receipt={schemaVersion:1,originalTaskId:'S2-A01',original41Id:'D01',kind:'maximum-original-input-budget-and-actual-store-readback',
 maximumEventBytes:2*1024*1024,source:'isolated deterministic synthetic data; no market or source-admission claim',
 scope:'Actual original runEvolutionDiagnostics fallback history path, then actual private appendEvent/readEvents. Full S2 input is retained; the unrelated ledger fixture uses its last three bars and one existing baseline sensitivity scenario to bound this storage check.',cases:[]};
(async()=>{
 for(const [count,n] of [[20,300],[10,600]]){
  const history={source:'simulated',priceBasis:'unadjusted',asOf:day(n-1),start:n-3,topN:2,initialCash:100000,
   stocks:Array.from({length:count},(_,j)=>({code:String(600000+j),market:'main',isST:false,suspended:false,tradable:true,limitPct:10,
    bars:Array.from({length:n},(_,i)=>{const c=1000+j*100+Math.floor(i/10)+(i%11);return {date:day(i),open:(c-2)/100,high:(c+10)/100,low:(c-10)/100,close:c/100,
     volume:1000000,amount:1e8,knownAt:Date.parse(day(i)+'T15:10:00+08:00'),complete:true,priceBasis:'unadjusted',suspended:false,tradable:true,corporateAction:false};})}))};
  const asOf=Date.parse(day(n-1)+'T16:00:00+08:00');
  const result=await runEvolutionDiagnostics({history,asOf,options:{sensitivity:{scenarios:[{id:'baseline'}]}}});
  assert.equal(result.stage2MovingAverages.length,count);
  let fullSeriesBytes=0;
  for(let i=0;i<count;i++){
   const summary=result.stage2MovingAverages[i],full=movingAverageComparison(history.stocks[i].bars,{asOf,period:20,symbol:history.stocks[i].code,priceBasis:'unadjusted',source:'simulated'});
   const {points,seriesDetail,...rest}=full;
   assert.deepEqual(summary,{...rest,seriesDetail:'summary-only'});
   assert.equal(Object.hasOwn(summary,'points'),false);assert.equal(summary.observationCount,n);
   assert.equal(summary.current.index,n-1);assert.equal(summary.comparison.commonObservations,n-57);
   fullSeriesBytes+=bytes(full);
  }
  const isolated=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-s2-capacity-'));
  try{
   const prior={...result};delete prior.stage2MovingAverages;
   store.appendEvent(isolated,'diagnostic',{protocol:'isolated-s2-capacity',asOf,result:prior},{requestId:`ma_capacity_prior_${count}_${n}`,now:asOf});
   const saved=store.appendEvent(isolated,'diagnostic',{protocol:'isolated-s2-capacity',asOf,result},{requestId:`ma_capacity_current_${count}_${n}`,now:asOf});
   const rows=store.readEvents(isolated,{asOf}),stored=rows.find(e=>e.hash===saved.hash);
   assert.deepEqual(stored.data.result,result);
   const priorEventBytes=fs.statSync(path.join(isolated,'000001.json')).size,eventBytes=fs.statSync(path.join(isolated,'000002.json')).size;
   assert.ok(eventBytes<receipt.maximumEventBytes);assert.ok(bytes(result.stage2MovingAverages)<128*1024);
   receipt.cases.push({stocks:count,barsPerStock:n,totalInputBars:count*n,queryAsOf:asOf,inputFrom:day(0),inputThrough:day(n-1),
    fullSeriesBytes,summaryBytes:bytes(result.stage2MovingAverages),originalResultBytes:bytes(prior),currentResultBytes:bytes(result),
    priorEventBytes,eventBytes,unchangedEventLimit:receipt.maximumEventBytes,allSampleDenominatorsVerified:true,allSummaryFieldsMatchFullCalculation:true,
    commonObservationsPerStock:n-57,actualPrivateReadbackEqual:true,readbackEventHash:stored.hash,
    note:'Expanded output is omitted, not input rows or common-date denominators. This is a synthetic capacity check, not certification of every unrelated result payload.'});
  }finally{fs.rmSync(isolated,{recursive:true,force:true});}
 }
 receipt.sources=['research-moving-average-comparison.js','evolution-research-statistics.js','research-workspace-store.js'].map(name=>({path:'V6_BO/src/core/'+name,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(src,name))).digest('hex')}));
 fs.writeFileSync(path.join(__dirname,'capacity-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
 process.stdout.write(JSON.stringify(receipt.cases,null,2)+'\n');
})().catch(error=>{process.stderr.write(error.stack+'\n');process.exitCode=1;});
