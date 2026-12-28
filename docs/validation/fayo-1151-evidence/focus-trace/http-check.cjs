const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||process.cwd());
const {createFixture}=require(root+'/tests/helpers/v6-studio-fixture');
const now=Date.parse('2026-12-28T10:03:00+08:00'),day='2026-12-28',code='600000';
const q={code,name:'隔离测试',tradeDate:day,price:10.2,preClose:10,pct:2,volume:150,volumeUnit:'lots',
  amount:153000,amountUnit:'CNY',amountMethod:'reported',turnover:1.3,quoteSource:'tencent',
  priceBasis:'unadjusted',quoteAt:now-1000,receivedAt:now-100,canTrade:true,canNotify:true};
const publishedAt=now-120000;
const base={...q,price:10.1,pct:1,volume:100,amount:101000,turnover:1.1,quoteAt:publishedAt-1000,receivedAt:publishedAt};
(async()=>{
 const clockFile=path.join(require('node:os').tmpdir(),'focus-clock-'+process.pid);fs.writeFileSync(clockFile,String(now));
 const src=fs.readFileSync(root+'/server.js','utf8'),anchor='S.lastPx = new Map();';
 // The disposable server fixture denies upstream requests. Count calls to the
 // original collection entry points before they could touch any transport.
 const serverSource=src.replace(anchor,()=>anchor+
   '\nfor (const k of ["fetchBatchSnapshot","fetchBatchSnapshotTx","fetchAllStocks"]) if(typeof em[k]==="function") em[k]=()=>{fs.appendFileSync(path.join(__dirname,"blocked-collection"),k+"\\n");throw Error("unexpected collection from a read")};'+
   '\nS.stocks=['+JSON.stringify(base)+'];S.stocksAt='+publishedAt+';S.stocksVersion="a".repeat(64);'+
   'S.candidatePool=S.stocks.map(row=>({...row,focused:true})); ingestPx(['+JSON.stringify(q)+']);\n');
 const x=await createFixture({clockFile,count:0,serverSource,extraGuard:"process.on('uncaughtExceptionMonitor',e=>console.error(e.stack.slice(0,700)))"});
 try{
  let expected=0,current=0;
  for(const at of [now,now+14000,now+14001]){
   fs.writeFileSync(clockFile,String(at));
   for(const url of ['/api/state','/api/mobile-digest']){
    const res=await x.request(url),b=res.body,d=b.dashboard,r=d?.rows?.[0],v=r?.currentQuote;
    console.log(JSON.stringify({offline:true,fixture:'synthetic, no upstream requests',age:at-q.quoteAt,url,status:res.status,authenticated:b.authenticated,role:b.sessionRole,clock:b.marketClock?.day,trading:b.marketClock?.trading,frozen:d?.marketFrozen,isSnapshot:d?.isSnapshot,selected:r?.price,selectedAt:r?.quoteAt,broadAt:d?.observedAt,base:r?.baseQuote?.price,focus:v?.price??null,at:v?.quoteAt??null,time:v?.receivedAt??null,shares:v?.volumeShares,pc:v?.pct,canTrade:v?.canTrade,canNotify:v?.canNotify}));
    assert.equal(r?.price,base.price);assert.equal(d?.observedAt,publishedAt);
    if(at-q.quoteAt<=15000){expected++;if(v?.price===q.price&&v?.quoteAt===q.quoteAt&&v?.receivedAt===q.receivedAt&&v?.volumeShares===15000&&v?.pct===q.pct&&v.canTrade===false&&v.canNotify===false)current++}
    else assert.equal(v,null);
   }
  }
  const rejected=path.join(x.tmp,'blocked-collection');
  const blocked=fs.existsSync(rejected)?fs.readFileSync(rejected,'utf8').trim().split('\n'):[];
  console.log(JSON.stringify({offline:true,originalGetRequests:6,additionalCollectionCalls:blocked}));
  assert.deepEqual(blocked,[]);
  const file=path.join(x.tmp,'data','closing-card-snapshots.json');
  const archived=fs.existsSync(file)?fs.readFileSync(file,'utf8'):null;
  console.log(JSON.stringify({offline:true,archiveAvailable:!!archived,archiveBytes:archived?.length,containsFocusTick:archived?.includes(String(q.quoteAt))}));
  if(archived)assert.ok(!archived.includes(String(q.quoteAt)));
  assert.equal(current,expected);
 }finally{await x.close();fs.rmSync(clockFile,{force:true})}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
