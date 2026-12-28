'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=process.env.FAYO_ROOT,pageFile='public/nova/tianshu.html';
const {createFixture}=require(root+'/tests/helpers/v6-studio-fixture');
const {scanCoverage,reconcileScanCoverage,buildScanEvidence,validateScanEvidence}=require(root+'/src/core/candidate-scan-coverage');
const source=fs.readFileSync(root+'/server.js','utf8'),anchor='const HD = createHoldings(';
assert(source.includes(anchor));
const tmp=process.env.TMPDIR,clockFile=path.join(tmp,'clock');
const now=Date.parse('2026-12-28T10:03:00+08:00'),day='2026-12-28';
const wait=t=>new Promise(r=>setTimeout(r,t));
const setup=`
for(const name of ["fetchBatchSnapshot","fetchBatchSnapshotTx","fetchAllStocks"])if(typeof em[name]==="function")em[name]=()=>{fs.appendFileSync(path.join(__dirname,"deny-collection"),name+"\\n");throw Error("unexpected collection");};
let testSeen=0;
setInterval(()=>{
 const file=path.join(__dirname,'test-input'); if(!fs.existsSync(file))return;
 const {seq,changes}=JSON.parse(fs.readFileSync(file));if(seq<=testSeen)return;
 Object.assign(S,changes);S.lastPx.clear();if(S.stocksAt)ingestPx(S.stocks);
 testSeen=seq;fs.writeFileSync(path.join(__dirname,'ack-'+seq),'ok');
},10).unref();
`;
function changes(seq,t,code){
 let stocks=[{code:code||'600000',name:code==='600001'?'隔离乙':'隔离甲',tradeDate:day,price:10.2,preClose:10,pct:2,volume:150,volumeUnit:'lots',amount:153000,amountUnit:'CNY',amountMethod:'reported',turnover:1.3,quoteSource:'tencent',priceBasis:'unadjusted',quoteAt:t-1000,receivedAt:t-100,canTrade:true,canNotify:true}];
 const stocksAt=stocks[0].receivedAt,stocksVersion=String(seq).repeat(64);
 const candidatePool=code ? stocks.map(row=>({...row,focused:true})):[];
 const stages=new Map(),coverage=scanCoverage({universe:stocks,prescreened:[stocks[0].code],scored:stocks},stages);
 reconcileScanCoverage(coverage,stages,{published:candidatePool});
 const published=candidatePool.length,scanEvidence=buildScanEvidence({coverage,prescreened:1,published,day});
 assert(validateScanEvidence(scanEvidence,{day,requireZero:!published}).valid);
 const idxRt=(seq===6||seq===9)?{items:[{code:'000001',name:'上证指数',tradeDate:day,price:3200.50,preClose:3200,pct:.02,quoteAt:t-1000,receivedAt:t-100,quoteSource:'tencent-index',mode:'index-observation'}],t:stocksAt}:{items:[]};
 return {idxRt,stocks,stocksAt,stocksVersion,candidatePool,candidateScanReceipt:{day,receivedAt:stocksAt,snapshotVersion:stocksVersion,finishedAt:t-50,observed:1,prescreened:1,scored:1,published,scanEvidence}};
}
(async()=>{
 fs.writeFileSync(clockFile,String(now));
 const x=await createFixture({count:0,clockFile,serverSource:source.replace(anchor,()=>setup+anchor)});
 try{
 const html=path.join(root,pageFile);
 fs.copyFileSync(html,path.join(x.tmp,pageFile));
 let seq=0;
 async function supply(t,changes){
  fs.writeFileSync(clockFile,String(t));
  const file=path.join(x.tmp,'test-input');fs.writeFileSync(file+'.tmp',JSON.stringify({seq:++seq,changes}));fs.renameSync(file+'.tmp',file);
  for(let i=0;i<100&&!fs.existsSync(path.join(x.tmp,'ack-'+seq));i++)await wait(20);
  assert(fs.existsSync(path.join(x.tmp,'ack-'+seq)));
 }
 const first=changes(6,now,null);await supply(now,{...first,candidateScanReceipt:null});
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
 const url='http://127.0.0.1:'+x.port;
 const views=await Promise.all([1440,390].map(async width=>{
  const c=await browser.newContext({viewport:{width,height:width===390?844:920},timezoneId:'Asia/Shanghai'});
  await c.addInitScript(tok=>{localStorage.setItem('qd_device',tok);localStorage.setItem('qd_role','edit')},x.deviceToken);
  const p=await c.newPage();let requests=[],errors=[];
  p.on('pageerror',e=>errors.push(e.name+': '+e.message.slice(0,70)));
  p.on('response',async r=>{
    if(new URL(r.url()).pathname!=='/api/state')return;
    try {const j=await r.json(),d=j.dashboard;
      requests.push({status:r.status(),role:j.sessionRole,rows:d?.rows?.map(x=>x.code),counts:d?.counts,at:d?.observedAt,index:d?.indices?.length,idxTime:d?.indices?.[0]?.quoteAt,day:j.marketClock?.day,trading:j.marketClock?.trading,frozen:j.marketFrozen,retained:j.snapshotRetained,snap:j.isSnapshot,df:d.marketFrozen,dr:d.snapshotRetained,ds:d.isSnapshot,batch:d.snapshotVersion?.slice(0,5)});
    }catch{}
  });
  await p.clock.setFixedTime(now);p.setDefaultTimeout(7000);
  await p.goto(url+(width===390?'/m':'/'));
  await p.locator('#refreshCapsule').waitFor({state:'visible'});
  await p.waitForTimeout(600);
  return async function inspect(label,t){
    if(t){
      const response=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/state');
      await p.clock.setFixedTime(t);
      await response;
      await p.waitForTimeout(520);
    }
    const panel=p.locator(width===390?'#homeStockList':'#dashOppRows');
    const dom=await p.evaluate(()=>Object.fromEntries(['kpiRow','homeFocusNote','degradeNote','deskStampC03'].map(id=>{
     const e=document.getElementById(id);return [id,e&&e.getClientRects().length>0?e.innerText.replaceAll(/\s+/gu,' ').slice(0,148):null];
    })));
    const text=(await panel.innerText()).replaceAll(/\s+/gu,' ').slice(0,123);
    console.log(JSON.stringify({offline:true,testData:true,automatic:true,label,width,receipt:requests.at(-1),reads:requests.splice(0).length,dom,shown:await panel.isVisible(),text,errors:errors.splice(0)}));
  }
 }));
 const step=(...args)=>Promise.all(views.map(f=>f(...args)));
 await step('base-only');
 await supply(now+7000,first);await step('empty-evaluated',now+7000);
 const a=changes(9,now+14000,'600000');
 await supply(now+14000,a);await step('positive',now+14000);
 const b=changes(6,now+21000,'600001');
 await supply(now+21000,{...b,candidatePool:a.candidatePool,candidateScanReceipt:a.candidateScanReceipt});await step('next-pending',now+21000);
 await supply(now+28000,b);await step('late-scan',now+28000);
 }finally{await browser.close()}
 assert(!fs.existsSync(path.join(x.tmp,'deny-collection')));
 }finally{await x.close();fs.rmSync(clockFile,{force:true});}
})().catch(e=>{console.error(e.stack?.slice(0,540));process.exitCode=1;});
