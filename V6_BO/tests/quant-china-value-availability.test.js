'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {chinaValue}=require('../src/strategy/china-value');
const rows=()=>Array.from({length:10},(_,i)=>({symbol:String(600000+i),marketCap:i+1,financials:{ttmProfit:1,publishedAt:'2024-12-01T09:00:00+08:00'}}));
const day='2025-05-02',close=Date.parse(day+'T15:00:00+08:00');
test('financial knowledge and receipt after the close never borrow an earlier publication date',()=>{
 for(const field of ['knownAt','firstKnownAt','availableAt','receivedAt','recordedAt','retrievedAt','observedAt','sourceTimestamp']){
  const x=rows();x[9].financials[field]=close+1;const result=chinaValue(x,day);assert.equal(result.has('600009'),false,field);assert.equal(result.has('600008'),true);
 }
});
test('declared financial stock identity cannot be supplied by another issuer',()=>{
 for(const field of ['code','symbol']){
  const x=rows();x[9].financials[field]='600008';const result=chinaValue(x,day);assert.equal(result.has('600009'),false,field);assert.equal(result.has('600008'),true);
 }
});
test('financial publication and knowledge use actual civil timestamps and explicit unknown remains unknown',()=>{
 for(const [field,value]of [['publishedAt','2025-02-30T15:00:00+08:00'],['publishedAt','2025-05-01T24:00:00+08:00'],['knownAt',null],['recordedAt','2025-04-31T15:00:00+08:00']]){
  const x=rows();x[9].financials[field]=value;assert.equal(chinaValue(x,day).has('600009'),false,field+':'+value);
 }
});
test('valid legacy profits and declared matching same-close knowledge preserve the original ratio',()=>{
 const x=rows(),legacy=chinaValue(x,day);for(const r of x){r.financials.code=r.symbol;r.financials.knownAt=close;r.financials.recordedAt=close;}
 assert.deepEqual([...chinaValue(x,day)],[...legacy]);assert.equal(legacy.get('600009'),.1);
});
function fixture(){
 const dates=[];for(let t=Date.UTC(2025,0,2);dates.length<104;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
 return {source:'simulated',splitDay:88,models:['ridge'],tradingDates:dates,stocks:Array.from({length:10},(_,j)=>({symbol:String(600000+j),market:'main',bars:dates.map((date,i)=>{
  const open=10+j+i*.02+.1*Math.sin(i/(j+3)),c=open+.02*Math.cos(i+j);
  return {date,open,close:c,high:Math.max(open,c)+.03,low:Math.min(open,c)-.03,volume:100000+i*5+j,marketCap:1e8*(j+1),financials:{ttmProfit:1e7,publishedAt:'2024-12-01T09:00:00+08:00'}};
 })}))};
}
function run(t,x){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-quant-value-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'input.json');fs.writeFileSync(file,JSON.stringify(x));
 const p=spawnSync(process.execPath,[path.resolve(__dirname,'../tools/research-runner.js'),'models',file],{encoding:'utf8',timeout:45000,env:{...process.env,OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1'}});
 assert.equal(p.status,0,p.stderr);return JSON.parse(p.stdout);
}
test('original models CLI and ledger never use late financial knowledge for the China-value benchmark',{timeout:60000},t=>{
 const x=fixture();for(const s of x.stocks)for(const b of s.bars)b.financials.knownAt='2026-01-01T15:00:00+08:00';
 const r=run(t,x);assert.equal(r.valueSignalDays,0);assert.ok(r.latest.every(row=>row.scores.chinaValue===null));assert.equal(r.trainingRows,260);assert.equal(r.autoTrade,false);
});
test('original models CLI rejects mismatched financial issuers while retaining ordinary price-model training',{timeout:60000},t=>{
 const x=fixture();for(const s of x.stocks)for(const b of s.bars)b.financials.symbol='600099';
 const r=run(t,x);assert.equal(r.valueSignalDays,0);assert.ok(r.latest.every(row=>row.scores.chinaValue===null));assert.equal(r.trainingRows,260);
});
