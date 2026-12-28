'use strict';
// Historical screen only. Preserve receipt times and do not invent sector data.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto'),assert=require('node:assert/strict');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {isJunkName}=require('../analysis');
async function verify(file){
 const raw=fs.readFileSync(file),{stocks,date}=JSON.parse(raw).snapshot;
 const hash=createHash('sha256').update(raw).digest('hex');
 assert.equal(date,'2026-12-21');
 assert.equal(new Set(stocks.map(s=>s.code)).size,5574);
 assert.ok(stocks.every(r=>r.quoteSource==='tencent'&&r.quoteAt<=r.receivedAt));
 const at=Math.max(...stocks.map(s=>s.receivedAt));
 const eligible=stocks.filter(s=>s.price>0&&/^(00|60|30)/.test(s.code)&&!isJunkName(s.name)&&
  [s.turnover,s.amount,s.pct].every(Number.isFinite)&&
  ((s.pct>=-5.5&&s.pct<=-0.5&&s.amount>=1e8&&s.turnover>=1.5&&s.turnover<=18)||
   (s.pct>=-6&&s.pct<=2&&s.amount>=1.5e8&&s.turnover>=1&&s.turnover<=15)));
 const excluded=eligible.filter(s=>s.floatCap>0&&s.floatCap<4e9);
 const boundary=excluded.filter(s=>Number((s.floatCap/1e8).toFixed(1))===40)
  .map(({code,floatCap,pct,turnover,amount,quoteAt,receivedAt})=>({code,floatCap,pct,turnover,amount,quoteAt,receivedAt}));
 assert.ok(boundary.some(s=>s.code==='300096'));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wash-cap-')),clockFile=path.join(dir,'clock');
 let f;
 try{
  fs.writeFileSync(clockFile,String(at+1000));
  const serverSource=fs.readFileSync(require.resolve('../server'),'utf8')+`
;setImmediate(async()=>{
 S.stocks=JSON.parse(fs.readFileSync(${JSON.stringify(path.resolve(file))})).snapshot.stocks;
 S.stocksAt=${at};
 const d=await washTrendScan({interactive:true,force:true});
 fs.writeFileSync('wash-cap-result.json',JSON.stringify(d));
});`;
  f=await createFixture({serverSource,count:0,clockFile});
  const result=path.join(f.tmp,'wash-cap-result.json');
  for(let i=0;i<80&&!fs.existsSync(result);i++)await new Promise(r=>setTimeout(r,100));
  const data=JSON.parse(fs.readFileSync(result));
  assert.equal(data.stockSnapshotAt,at);
  assert.equal(data.day,'20261221');
  assert.equal(data.washCoverage.belowCap,excluded.length);
  assert.equal(data.washCoverage.deep,0);
  assert.equal(data.status,'partial');
  assert.equal(data.count,null);
  assert.equal(data.washCoverage.unjudged,eligible.length-excluded.length);
  console.log(JSON.stringify({date,at,hash,stocks:stocks.length,eligibleBeforeCap:eligible.length,
   excluded:excluded.length,boundary,coverage:data.washCoverage,note:data.note,count:data.count,
   scope:'isolated historical prescreen only, no sector feed or live signals'},null,2));
 }finally{await f?.close();fs.rmSync(dir,{recursive:true,force:true});}
}
verify(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
