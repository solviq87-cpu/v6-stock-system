'use strict';
// Real candidate server via the repository's isolated-studio fixture. Only state seeding below.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {createOpenFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const sha=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const now=Date.parse('2026-11-16T14:00:00+08:00');
const original=fs.readFileSync('server.js','utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
assert(original.includes(anchor));
const cases=['nonempty','verified','partial','not-verified','older','late-zero'];
async function run(name){
 assert(cases.includes(name));
 const zero=name==='verified'||name==='not-verified'||name==='late-zero';
 const age=name==='older'?16000:name==='late-zero'?596000:1000;
 // Same source clocks, lot units and adjustment as tests/quant-scan-coverage-http.test.js.
 const serverSource=original.replace(anchor,anchor+`
 S.stocksAt=Date.now()-500;S.stocksVersion='a'.repeat(64);
 S.ztDay='20261116'; S.ztDayProbed=true;
 S.sectors=S.stocks.map((s,i)=>({name:'隔离行业'+i,leaderCode:s.code,pct:1}));
 S.mainline={sourceDay:S.ztDay,items:S.sectors.map(x=>({sector:x.name}))};
 exchangeRoster.forDay=day=>({day,codes:new Set(S.stocks.map(s=>s.code)),sha256:'b'.repeat(64),receivedAt:S.stocksAt});
 for(const [i,q] of S.stocks.entries()){
   const k=S.klines.get(q.code),change=${zero}?0:4-i;
   const price=10+change/10;
   Object.assign(q,{quoteAt:Date.now()-${age},receivedAt:S.stocksAt,quoteSource:'tencent',tradeDate:'2026-11-16',
     price,pct:change,preClose:10,priceBasis:'unadjusted',volume:100000,volumeUnit:'lots'});
   const rows=k.rows.map((r,index)=>({...r,pct:index===k.rows.length-1?change:0,close:index===k.rows.length-1?price:10}));
   klineSet(q.code,{...k,rows,adjust:'qfq',frequency:'1d',volumeUnit:'lots',sharesPerLot:100,src:'tx'});
 }
 ${['partial','not-verified'].includes(name)?"S.klines.delete('600001'); S.mainline=null;":''}
 `);
 let f;
 try{
  f=await createOpenFixture({count:3,serverSource,barEndAtLatestSession:true});
  const read=async tok=>{
   const res=await f.request('/api/quant-picks?board=all&max=50','GET',null,tok);
   const d=res.body;assert.equal(res.status,200);
   const keys=['ok','status','asOf','totalScanned','count','completeForScope','snapshotDay','stockSnapshotVersion','snapshotId','scanCoverage','note','marketFrozen','snapshotRetained','boardFallback'];
   return {...Object.fromEntries(keys.filter(k=>k in d).map(k=>[k,d[k]])),items:d.items.map(({code,price,pct,quoteAt,receivedAt,hitIds,quoteUse,canTrade,canNotify,evidenceAt})=>({code,price,pct,quoteAt,receivedAt,hitIds,quoteUse,canTrade,canNotify,evidenceAt}))};
  };
  const api=await read(f.token);
  assert.deepEqual(await read(f.viewerToken),api);
  const pageSHA=crypto.createHash('sha256').update(fs.readFileSync(path.join(f.tmp,'public/nova/tianshu.html'))).digest('hex');
  const mode=process.argv[2];
  console.log(name,api.count,api.completeForScope,api.scanCoverage.zeroHitsVerified,api.scanCoverage.rule5);
  if(mode==='fixture'){console.log(JSON.stringify(api));return}
  const ret=cp.spawnSync('python3',[path.join(__dirname,'read.py'),mode,name],{input:JSON.stringify({sha,pageSHA,now,api,base:'http://127.0.0.1:'+f.port,edit:f.token,view:f.viewerToken}),stdio:['pipe','inherit','inherit'],timeout:150000});
  assert.equal(ret.status,0,ret.error?.message);
 }finally{await f?.close()}
}
(async()=>{for(const name of process.argv.length>3?process.argv.slice(3):cases)await run(name)})().catch(e=>{console.error(e.message);process.exitCode=1});
