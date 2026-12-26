const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
const {spawnSync}=require('node:child_process');
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gap-browser-')),clockFile=path.join(dir,'clock');
 const now=Date.parse('2026-12-25T09:25:30+08:00');
 fs.writeFileSync(clockFile,String(now));
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 const original=fs.readFileSync('server.js','utf8');
 const seed=`
   Object.assign(S.stocks[0],{code:'600000',tradeDate:'2026-12-25',priceBasis:'unadjusted',quoteSource:'eastmoney',price:9.5,open:9.5,preClose:10,volume:1000,amount:9500,pct:-5,quoteAt:Date.now()-2000,receivedAt:Date.now()-1000});
   S.stocksAt=Date.now();S.stocksVersion='a'.repeat(64);
   S.marketAcquisition={startedAt:Date.now()-3000,stockSnapshotAt:Date.now(),received:2,canTrade:false,canNotify:false,snapshotVersion:S.stocksVersion,publishedAt:S.stocksAt};
   em.fetchBatchSnapshot=async()=>[];em.fetchThsActiveBatch=async()=>new Map();em.fetchKline=async()=>null;
 `;
 let f;
 try{
  f=await createFixture({count:2,clockFile,serverSource:original.replace(anchor,anchor+seed)});
  const item={code:'600000',name:'隔离甲',cost:10,shares:100};
  if(!(await f.request('/api/holdings','POST',{action:'add',item})).body.ok)throw Error('synthetic declaration rejected');
  const p=spawnSync('python',[path.join(__dirname,'browser.py')],{input:JSON.stringify({edit:f.token,view:f.viewerToken,base:'http://127.0.0.1:'+f.port,now}),encoding:'utf8',timeout:150000});
  console.log(p.stdout,p.stderr);process.exitCode=p.status||+!!p.error;
 }finally{await f?.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1});
