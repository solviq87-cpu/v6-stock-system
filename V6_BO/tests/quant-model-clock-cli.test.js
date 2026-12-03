'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
function fixture(){
 const dates=[];for(let t=Date.UTC(2025,0,2);dates.length<104;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
 return {source:'simulated',splitDay:88,models:['ridge'],tradingDates:dates,stocks:Array.from({length:5},(_,j)=>({symbol:String(600000+j),market:'main',bars:dates.map((date,i)=>{
  const open=10+j+i*.02+.1*Math.sin(i/(j+3)),close=open+.02*Math.cos(i+j);
  return {date,open,close,high:Math.max(open,close)+.03,low:Math.min(open,close)-.03,volume:100000+i*5+j};
 })}))};
}
function run(t,input){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-quant-model-clock-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'input.json');fs.writeFileSync(file,JSON.stringify(input));
 const child=spawnSync(process.execPath,[path.resolve(__dirname,'../tools/research-runner.js'),'models',file],{
  encoding:'utf8',timeout:45000,env:{...process.env,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1'}
 });
 assert.equal(child.status,0,child.stderr||child.error?.message);return JSON.parse(child.stdout);
}
for(const field of ['knownAt','recordedAt','receivedAt','observedAt','sourceTimestamp','quoteAt'])test('real original CLI excludes late '+field+' even if availableAt claims an earlier date',{timeout:60000},t=>{
  const x=fixture(),bar=x.stocks[0].bars[59];bar.availableAt=bar.date+'T15:10:00+08:00';bar[field]='2026-01-01T15:10:00+08:00';
  const r=run(t,x);assert.equal(r.trainingRows,104,field+' must not enter the training matrix');
  assert.equal(r.sampleAudit.training.rejected.RAW_WINDOW_NOT_KNOWN,26);
  assert.equal(r.latest.length,4);assert.ok(r.latest.every(row=>row.symbol!=='600000'));
  assert.equal(r.autoTrade,false);
});
test('real original CLI purges a pre-split price label received at the first evaluation boundary',{timeout:60000},t=>{
 const x=fixture(),bar=x.stocks[0].bars[87];bar.availableAt=bar.date+'T15:10:00+08:00';bar.recordedAt=x.tradingDates[88]+'T00:00:00+08:00';
 const r=run(t,x);assert.equal(r.trainingRows,129);assert.equal(r.sampleAudit.training.rejected.LABEL_NOT_KNOWN_BEFORE_SPLIT,1);
 assert.ok(r.lastTrainingLabelDate<r.firstEvaluationDate);
});
test('real original CLI never normalizes invalid civil evidence dates or 24:00 into usable observations',{timeout:120000},t=>{
 for(const bad of ['2025-04-31T15:10:00+08:00','2025-03-26T24:00:00+08:00']){
  const x=fixture();x.stocks[0].bars[59].availableAt=bad;
  const r=run(t,x);assert.equal(r.trainingRows,104);assert.equal(r.latest.length,4,bad);
 }
});
test('explicit valid knownAt remains compatible with the original legacy omitted-clock matrices',{timeout:120000},t=>{
 const x=fixture(),legacy=run(t,x);
 for(const stock of x.stocks)for(const bar of stock.bars){bar.knownAt=bar.date+'T15:10:00+08:00';bar.sourceTimestamp=null;bar.quoteAt=null;}
 const qualified=run(t,x);assert.equal(qualified.trainingRows,legacy.trainingRows);assert.deepEqual(qualified.latest,legacy.latest);
 assert.equal(qualified.protocol.rawAvailability.declaredBars,520);assert.equal(qualified.protocol.rawAvailability.legacyUndeclaredBars,0);
 assert.equal(qualified.protocol.rawAvailability.verifiedExternal,false);
});
