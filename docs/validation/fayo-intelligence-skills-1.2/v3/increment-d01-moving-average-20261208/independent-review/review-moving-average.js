'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const project = '/workspace/scratch/aee6c3340994/d01-moving-averages';
const review = __dirname;
const files = ['V6_BO/src/core/research-moving-average-comparison.js','V6_BO/src/core/evolution-research-statistics.js','V6_BO/tests/research-stage2-moving-averages.test.js'];
const identities = () => Object.fromEntries(files.map(file=>{const bytes=fs.readFileSync(path.join(project,file));return [file,{bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')}];}));
const startedAt=new Date().toISOString(), before=identities();
const run=spawnSync(process.execPath,['--test','--test-reporter=tap','tests/research-stage2-moving-averages.test.js'],{cwd:path.join(project,'V6_BO'),encoding:'utf8',timeout:60000});
fs.writeFileSync(path.join(review,'moving-average-current-tests.tap'),run.stdout+(run.stderr||''));
assert.equal(run.status,0,run.stderr||run.stdout);
const {movingAverageSeries,movingAverageComparison}=require(path.join(project,'V6_BO/src/core/research-moving-average-comparison'));
const maximum = [1,2,5,20,500].map(period=>{
 const values=Array.from({length:6000},(_,i)=>1e8+((i*37)%71)/100);
 const actual=movingAverageSeries(values,{period});
 assert.equal(actual.points.length,6000);assert.equal(actual.status,'ok');
 assert.ok(actual.points.every(p=>Object.values(p.values).every(v=>v===null||Number.isFinite(v))));
 assert.equal(actual.points.findIndex(p=>p.status==='ok'),3*(period-1));
 const nullIndex=3500, input=values.slice();input[nullIndex]=null;
 const restarted=movingAverageSeries(input,{period}),alone=movingAverageSeries(input.slice(nullIndex+1),{period});
 for(let i=nullIndex+1;i<input.length;i++)assert.deepEqual(restarted.points[i].values,alone.points[i-nullIndex-1].values);
 return {period,observations:values.length,firstCommonIndex:3*(period-1),restartCheckedPoints:alone.points.length};
});
const day=i=>new Date(Date.UTC(2018,0,1+i)).toISOString().slice(0,10);
const asOf=Date.parse('2026-12-04T16:00:00+08:00');
const groups=Array.from({length:4},(_,group)=>({symbol:'600001',source:'isolated-fixture-'+group,priceBasis:'unadjusted',sampleSet:'test',bars:Array.from({length:601},(_,i)=>{
 const date=day(group*601+i),close=100+Math.sin(i/13)*2+i/100;
 return {code:'600001',date,open:close-.1,high:close+.2,low:close-.2,close,volume:1000,complete:true,suspended:false,tradable:true,corporateAction:false,priceBasis:'unadjusted',knownAt:Date.parse(date+'T15:01:00+08:00')};
})}));
const {runEvolutionDiagnostics}=require(path.join(project,'V6_BO/src/core/evolution-research-statistics'));
const store=require(path.join(project,'V6_BO/src/core/research-workspace-store'));
(async()=>{
 const result=await runEvolutionDiagnostics({ohlcSeries:groups,asOf});
 assert.equal(result.stage2MovingAverages.length,4);
 for(const [i,r] of result.stage2MovingAverages.entries()){
  assert.equal(r.observationCount,601);assert.equal(r.comparison.commonObservations,544);assert.equal(r.canTrade,false);assert.equal(r.canTrain,false);assert.equal(r.autoPromotion,false);assert.equal(r.pointInTimeCertified,false);
  const {points,seriesDetail,...full}=movingAverageComparison(groups[i].bars,{...groups[i],asOf});
  assert.equal(points.length,601);assert.equal(seriesDetail,'full-series');
  assert.deepEqual(r,{...full,seriesDetail:'summary-only'});
 }
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-ma-independent-capacity-'));
 let stored;
 try {
  const saved=store.appendEvent(root,'diagnostic',{protocol:'independent-ma-review-fixture',asOf,result},{requestId:'ma_capacity_probe',now:asOf});
  const events=store.readEvents(root,{asOf});
  const found=events.find(e=>e.hash===saved.hash);
  assert.deepEqual(found.data.result.stage2MovingAverages,result.stage2MovingAverages);
  stored={groups:4,barsPerGroup:601,totalBars:2404,resultJsonBytes:Buffer.byteLength(JSON.stringify(result)),storedEventJsonBytes:Buffer.byteLength(JSON.stringify(found)),eventLimitBytes:2*1024*1024,persistedAndReadBack:true,allGroupsExactlyMatchFullSeriesExceptOmittedPoints:true};
 } finally {fs.rmSync(root,{recursive:true,force:true});}
 const input=groups[0].bars.slice(0,70),opts={period:5,asOf,priceBasis:'unadjusted',source:'isolated-fixture'};
 const baseline=movingAverageComparison(input,opts);
 const metadata=['priceKnownAt','statusKnownAt','corporateActionKnownAt'].map(field=>{
  const bars=structuredClone(input);bars[30][field]=asOf+1;bars[30].close=Number.MAX_VALUE;
  const report=movingAverageComparison(bars,opts);assert.equal(report.points[30].close,null);assert.equal(report.points[30].issue,'not-known-by-cutoff');
  bars[30].close=-1;assert.deepEqual(movingAverageComparison(bars,opts),report);
  return {field,futureValueIgnored:true,reset:true};
 });
 assert.equal(baseline.comparison.adjacentPairs,57);
 const after=identities();assert.deepEqual(after,before,'reviewed files changed during execution');
 const report={schemaVersion:1,reviewer:'/root/d01_existing_math',startedAt,finishedAt:new Date().toISOString(),sources:before,
  currentTests:{command:process.execPath+' --test --test-reporter=tap tests/research-stage2-moving-averages.test.js',cwd:path.join(project,'V6_BO'),exitCode:run.status,summary:run.stdout.split('\n').filter(s=>/^# (tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) /.test(s))},maximum,stored,metadata,
  interpretation:'Local arithmetic, metadata exclusion and capacity probes only. No real market profit, point-in-time certification, ranking, promotion, production network or remote write.',blockingFindings:[]};
 fs.writeFileSync(path.join(review,'moving-average-current-review.json'),JSON.stringify(report,null,2)+'\n');
 process.stdout.write(JSON.stringify(report,null,2)+'\n');
})().catch(error=>{process.stderr.write(error.stack+'\n');process.exitCode=1;});
