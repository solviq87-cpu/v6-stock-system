'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
function input(){
 const days=[];for(let t=Date.UTC(2025,0,2);days.length<104;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))days.push(new Date(t).toISOString().slice(0,10));
 return {source:'simulated',splitDay:88,models:['ridge'],tradingDates:days,stocks:Array.from({length:5},(_,j)=>({symbol:String(600000+j),market:'main',bars:days.map((date,i)=>{
  const open=10+j+i*.02+.1*Math.sin(i/(j+3)),close=open+.02*Math.cos(i+j);
  return {date,open,close,high:Math.max(open,close)+.03,low:Math.min(open,close)-.03,volume:100000+i*5+j};
 })}))};
}
function command(t,data){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-quant-model-identity-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'input.json');fs.writeFileSync(file,JSON.stringify(data));
 return spawnSync(process.execPath,[path.resolve(__dirname,'../tools/research-runner.js'),'models',file],{encoding:'utf8',timeout:45000,env:{...process.env,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1'}});
}
for(const [field,value]of [['code','600001'],['symbol','600001'],['exchange','SZSE']])test('original model CLI rejects declared wrong '+field+' before producing model research',{timeout:60000},t=>{
 const x=input();x.stocks[0].bars[59][field]=value;const r=command(t,x);
 assert.notEqual(r.status,0,'wrong-stock bars must not enter original training or ledger results');assert.match(r.stderr,/证券.*身份|身份.*一致/);
});
test('original model CLI rejects contradictory stock code and symbol',{timeout:60000},t=>{
 const x=input();x.stocks[0].code='600001';const r=command(t,x);assert.notEqual(r.status,0);assert.match(r.stderr,/证券.*身份|身份.*一致/);
});
test('original model CLI retains incomplete raw bars as unavailable rather than training or latest candidates',{timeout:60000},t=>{
 for(const field of ['complete','closed','isClosed','final']){
  const x=input();x.stocks[0].bars[59][field]=false;const r=command(t,x);assert.equal(r.status,0,r.stderr);const result=JSON.parse(r.stdout);
  assert.equal(result.trainingRows,104,field);assert.equal(result.latest.length,4);assert.equal(result.sampleAudit.training.rejected.RAW_WINDOW_NOT_KNOWN,26);
  assert.equal(result.ledgerStatus,'unavailable');assert.equal(result.summaries,null);assert.equal(result.unavailableRawBars,1);
 }
});
test('original model CLI preserves matching explicit stock and exchange identities',{timeout:60000},t=>{
 const x=input();for(const stock of x.stocks)for(const b of stock.bars){b.code=stock.symbol;b.exchange='SSE';b.complete=true;}
  const r=command(t,x);assert.equal(r.status,0,r.stderr);const result=JSON.parse(r.stdout);assert.equal(result.trainingRows,130);assert.equal(result.latest.length,5);assert.equal(result.autoTrade,false);
  assert.ok(result.summaries.v6Original&&result.summaries.ridge);
});
test('an explicitly simulated series without a feed stays simulated in the original ledger and training matrix',{timeout:60000},t=>{
 const x=input();
 for(const b of x.stocks[0].bars)Object.assign(b,{source:'simulated',simulated:true,quality:{simulated:true}});
 const run=command(t,x);assert.equal(run.status,0,run.stderr);
 const result=JSON.parse(run.stdout);
 assert.equal(result.source,'simulated');assert.equal(result.verifiedLive,false);assert.equal(result.autoTrade,false);
 assert.equal(result.trainingRows,130);assert.equal(result.latest.length,5);
 assert.ok(result.summaries.v6Original&&result.summaries.ridge);
});
