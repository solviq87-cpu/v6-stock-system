'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const sourcePath=path.resolve(__dirname,'../src/strategy/model-experiment.js');
const ledgerPath=path.resolve(__dirname,'../src/strategy/research-v2-position-ledger-backtest.js');
const scannerPath=path.resolve(__dirname,'../src/strategy/research-v2-universe-scanner.js');
// Instrument the trainer and original ledger boundary, not the sample builder.
// No trained-performance assertion is made by these input-level counterexamples.
function harness(){
 const module={exports:{}},fits=[],fitEnvironments=[],scans=[],runs=[];
 const req=id=>{
  if(id==='node:child_process')return {spawnSync(_bin,_args,opts){
   const p=JSON.parse(opts.input);fits.push(p);fitEnvironments.push(opts.env);
   return {status:0,stdout:JSON.stringify({version:'isolated-matrix-fixture',modelVersions:{ridge:'fixture'},scores:{ridge:p.test.map(()=>0)}})};
  }};
  if(id==='./research-v2-position-ledger-backtest')return {ledgerBacktest(opts){
   runs.push(opts);
   if(opts.selectCandidates)for(let day=opts.start;day<=opts.end;day++)opts.selectCandidates(opts.stocks.map(s=>({symbol:s.symbol})),day);
   return {metrics:{returnPct:0}};
  }};
  if(id==='./research-v2-universe-scanner')return {scanUniverse({stocks}){scans.push(stocks.map(s=>s.symbol));return {items:stocks.map(s=>({symbol:s.symbol,tradable:true}))};}};
  return require(id.startsWith('.')?path.resolve(path.dirname(sourcePath),id):id);
 };
 new Function('require','module','exports','__dirname',fs.readFileSync(sourcePath,'utf8'))(req,module,module.exports,path.dirname(sourcePath));
 return {run:module.exports.modelExperiment,fits,fitEnvironments,scans,runs};
}
function fixture(){
 const dates=[];for(let i=0;dates.length<104;i++){const d=new Date(Date.UTC(2025,0,2+i));if(d.getUTCDay()%6!==0)dates.push(d.toISOString().slice(0,10));}
 const stocks=Array.from({length:5},(_,j)=>({symbol:String(600000+j),market:'main',bars:dates.map((date,i)=>{
  const open=10+j+i*.02+.1*Math.sin(i/(j+3)),close=open+.02*Math.cos(i+j);
  return {date,open,high:Math.max(open,close)+.03,low:Math.min(open,close)-.03,close,volume:100000+i*5+j};
 })}));
 return {source:'simulated',splitDay:88,models:['ridge'],tradingDates:dates,stocks};
}
test('model experiment rejects adjusted raw dataset, stock or bar prices before calling the trainer',()=>{
 for(const patch of [d=>d.priceBasis='qfq',d=>d.priceAdjustment={mode:'unadjusted',provider:'eastmoney-public-history-fqt-1'},
  d=>d.stocks[0].priceBasis='hfq',d=>d.stocks[0].bars[5].priceAdjustment={mode:'unknown'}]){
  const h=harness(),d=fixture();patch(d);
  assert.throws(()=>h.run(d),/未复权|复权元数据/);assert.equal(h.fits.length,0);assert.equal(h.runs.length,0);
 }
});
test('declared late or invalid daily observations cannot become training features or latest baseline candidates',()=>{
 for(const late of [null,'2025-01-02 15:10:00','2026-01-01T15:10:00+08:00',1]){
  const h=harness(),d=fixture();d.stocks[0].bars[59].availableAt=late;
  const r=h.run(d);
  assert.equal(r.trainingRows,104);assert.equal(r.sampleAudit.training.rejected.RAW_WINDOW_NOT_KNOWN,26);
  assert.equal(r.latest.length,4);assert.ok(!r.latest.some(x=>x.symbol==='600000'));
  assert.ok(h.scans.length&&h.scans.every(group=>!group.includes('600000')));
  assert.equal(r.protocol.rawAvailability.declaredBars,1);assert.equal(r.protocol.rawAvailability.legacyUndeclaredBars,519);
 }
});
test('a label ending before the split is excluded if its declared observation is published at or after the split',()=>{
 const h=harness(),d=fixture(),end=87;
 d.stocks[0].bars[end].availableAt=d.tradingDates[d.splitDay]+'T00:00:00+08:00';
 const r=h.run(d);
 assert.equal(r.trainingRows,129);assert.equal(r.sampleAudit.training.rejected.LABEL_NOT_KNOWN_BEFORE_SPLIT,1);
 assert.equal(h.fits[0].x.length,129);assert.equal(h.fits[0].y.length,129);
 assert.ok(r.lastTrainingLabelDate<r.firstEvaluationDate);
 assert.equal(r.protocol.rawAvailability.purgedSignalSessions,2);
});
test('same-session declared daily availability and legacy omission preserve existing sample matrices',()=>{
 const d=fixture(),a=harness(),before=a.run(d);
 const original=JSON.stringify(a.fits[0]);
 d.priceBasis='unadjusted';
 for(const stock of d.stocks){
  stock.priceAdjustment={mode:'unadjusted'};
  // Separately adjusted research history is not execution-price metadata.
  stock.factorHistory={priceBasis:'adjusted',bars:[]};
  for(const b of stock.bars)b.availableAt=b.date+'T15:10:00+08:00';
 }
 const b=harness(),r=b.run(d);
 assert.equal(JSON.stringify(b.fits[0]),original);assert.equal(r.trainingRows,before.trainingRows);
 assert.equal(r.protocol.rawAvailability.declaredBars,520);assert.equal(r.protocol.rawAvailability.verifiedExternal,false);
 assert.deepEqual(r.protocol.rawAvailability.knowledgeClocks,['availableAt','knownAt','firstKnownAt','receivedAt','recordedAt','retrievedAt']);
 assert.equal(r.protocol.rawAvailability.clockPolicy,'latest-explicit-clock; invalid-clock-or-incomplete-bar-unavailable; undeclared-legacy-unverified');
});

test('native daily receipt aliases cannot bypass the existing raw feature or label cutoffs',()=>{
 const keys=['knownAt','firstKnownAt','receivedAt','retrievedAt','recordedAt','revisedAt'];
 for(const key of keys){
  const h=harness(),d=fixture(),bar=d.stocks[0].bars[87];
  bar.availableAt=bar.date+'T15:10:00+08:00';
  bar[key]=d.tradingDates[d.splitDay]+'T00:00:00+08:00';
  const r=h.run(d);
  assert.equal(r.trainingRows,129,key);
  assert.equal(r.sampleAudit.training.rejected.LABEL_NOT_KNOWN_BEFORE_SPLIT,1,key);
  assert.equal(r.protocol.rawAvailability.declaredBars,1,key);
 }
 const h=harness(),d=fixture();
 for(const bar of d.stocks[0].bars)bar.knownAt=d.tradingDates.at(-1)+'T16:05:00+08:00';
 const r=h.run(d);
 assert.equal(r.sampleAudit.training.rejected.RAW_WINDOW_NOT_KNOWN,26);
 assert.equal(r.sampleAudit.evaluation.rejected.RAW_WINDOW_NOT_KNOWN,15);
 assert.equal(r.protocol.rawAvailability.declaredBars,104);
 assert.equal(r.protocol.rawAvailability.legacyUndeclaredBars,416);
 assert.equal(r.latest.length,5);
});

test('declared null, invalid and contradictory clocks never become a legacy sample',()=>{
 for(const patch of [
  {availableAt:null,knownAt:'valid'}, {knownAt:null,availableAt:'valid'},
  {retrievedAt:'2025-02-30T16:00:00+08:00'}, {recordedAt:'invalid'},
  {sourceTimestamp:'valid'}, {revisedAt:'valid'}, {observedAt:'valid',receivedAt:'early'},
  {receivedAt:'late',recordedAt:'valid'}
 ]){
  const h=harness(),d=fixture(),bar=d.stocks[0].bars[59];
  for(const [key,value] of Object.entries(patch))
   bar[key]=({valid:bar.date+'T16:00:00+08:00',early:bar.date+'T15:10:00+08:00',late:bar.date+'T18:00:00+08:00'})[value]??value;
  const r=h.run(d);
  assert.equal(r.sampleAudit.training.rejected.RAW_WINDOW_NOT_KNOWN,26,JSON.stringify(patch));
  assert.equal(r.protocol.rawAvailability.declaredBars,1);
 }
});

test('withdrawn, unfinished or malformed raw evidence stays excluded even without a legacy clock',()=>{
 for(const patch of [{complete:false},{isClosed:null},{quality:null},{quality:{usable:null}},
   {final:false},{retracted:true},{status:'withdrawn'},{sourceConflict:true},
   {availableAt:'valid',receivedAt:'valid',revisedAt:'later'},
   {knownAt:'valid',firstKnownAt:'later'}]){
  const h=harness(),d=fixture(),bar=d.stocks[0].bars[59];
  for(const [key,value] of Object.entries(patch))
   bar[key]=value==='valid'?bar.date+'T15:10:00+08:00':value==='later'?bar.date+'T15:20:00+08:00':value;
  const r=h.run(d);
  assert.equal(r.sampleAudit.training.rejected.RAW_WINDOW_NOT_KNOWN,26,JSON.stringify(patch));
  assert.ok(h.scans.every(group=>!group.includes('600000')));
 }
});

test('the explicitly selected simulated legacy input preserves simulation provenance without overriding a withdrawal',()=>{
 const d=fixture();
 for(const b of d.stocks[0].bars)Object.assign(b,{source:'simulated',simulated:true,quality:{simulated:true}});
 assert.equal(harness().run(d).trainingRows,130);
 d.stocks[0].bars[59].withdrawn=true;
 assert.equal(harness().run(d).trainingRows,104);
});

test('a missing original receipt permits only the as-of diagnostic on unaffected histories',()=>{
 const d=fixture(),h=harness();
 // The first invalid bar has rolled out of the 61-session model window.
 // It must still stay out of the scanner, which consumes the entire history.
 d.stocks[0].bars[0].quality={withdrawn:true};
 d.stocks[1].bars[59].availableAt=null;
 d.stocks[2].bars.at(-1).knownAt=d.tradingDates.at(-1)+'T15:10:00+08:00';
 const r=h.run(d);
 assert.equal(r.ledgerStatus,'unavailable');assert.equal(r.summaries,null);
 assert.equal(h.runs.length,0);assert.equal(r.unavailableRawBars,2);
 assert.deepEqual(h.scans,[['600003','600004']]);
 assert.deepEqual(r.sampleAudit.latestBaseline,{asOf:r.asOf,considered:5,scanned:2,matched:2});
 assert.equal(r.autoTrade,false);assert.equal(r.verifiedLive,false);
});

test('legacy simulation never overrides an imported envelope, a conflicting feed or withdrawn nested evidence',()=>{
 for(const patch of [d=>d.source='imported',d=>d.stocks[0].feed={source:'imported'},
   d=>d.stocks[0].source='eastmoney',d=>d.stocks[0].bars[59].quality.withdrawn=true,
   d=>d.stocks[0].bars[59].provenance={sourceConflict:true},
   d=>d.stocks[0].bars[59].quality.source='imported',
   d=>d.stocks[0].bars[59].quality.receivedAt=d.tradingDates[59]+'T15:01:00+08:00',
   d=>d.stocks[0].bars[59].mock=null]){
  const h=harness(),d=fixture();
  Object.assign(d.stocks[0].bars[59],{source:'simulated',simulated:true,quality:{simulated:true}});
  patch(d);
  const r=h.run(d);
  assert.equal(r.trainingRows,104);assert.equal(r.latest.length,4);
  assert.equal(r.summaries,null);assert.equal(h.runs.length,0);
  assert.equal(r.verifiedLive,false);assert.equal(r.autoTrade,false);
 }
});


test('B12 model trainer receives only the fixed runtime environment and no service credentials or startup overrides',()=>{
 const keys=['V6_B12_SYNTHETIC_SECRET','PYTHONPATH','PYTHONHOME','HTTP_PROXY','OMP_NUM_THREADS'];
 const saved=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
 try{
  for(const key of keys)process.env[key]='synthetic-b12-probe';
  const h=harness();h.run(fixture());assert.equal(h.fitEnvironments.length,1);
  const env=h.fitEnvironments[0];
  const expected=['PATH','LANG','OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS',...(process.env.SystemRoot?['SystemRoot']:[])];
  assert.deepEqual(Object.keys(env).sort(),expected.sort());
  for(const key of keys.slice(0,-1))assert.equal(Object.hasOwn(env,key),false,key);
  assert.equal(env.PATH,process.env.PATH||'/usr/bin:/bin');
  assert.equal(env.LANG,'C.UTF-8');
  for(const key of ['OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS'])assert.equal(env[key],'1');
 }finally{for(const key of keys){if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];}}
});
