'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const root=path.resolve(process.argv[2],'V6_BO'),mode=process.argv[3];
let failures=0;
const report=record=>{if(!record.pass)failures++; console.log(JSON.stringify({...record,sha:process.env.CANDIDATE_SHA,variant:process.env.CHECK_VARIANT,mode}));};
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
 let seq=0;
 async function supply(t,changes){
  fs.writeFileSync(clockFile,String(t));
  const file=path.join(x.tmp,'test-input');fs.writeFileSync(file+'.tmp',JSON.stringify({seq:++seq,changes}));fs.renameSync(file+'.tmp',file);
  for(let i=0;i<100&&!fs.existsSync(path.join(x.tmp,'ack-'+seq));i++)await wait(20);
  assert(fs.existsSync(path.join(x.tmp,'ack-'+seq)));
 }
 if(mode==='late'||mode==='held'){
 const friday=now-3*86400000;
 const initial=changes(6,now,null);
 initial.stocks=[{...initial.stocks[0],tradeDate:'2026-12-25',quoteAt:friday-1000,receivedAt:friday-500}];
 initial.stocksVersion="d".repeat(64);initial.stocksAt=friday-500;delete initial.candidateScanReceipt;
 if(mode==='held')initial.candidatePool=initial.stocks.map(r=>({...r,focused:true}));
 await supply(now,initial);
 }else await supply(now,{stocks:[],stocksAt:0,stocksVersion:null,candidatePool:[]});
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium'});
 try{
 const url='http://127.0.0.1:'+x.port;
 const views=await Promise.all([1440,390].map(async width=>{
  const c=await browser.newContext({viewport:{width,height:width===390?844:920},timezoneId:'Asia/Shanghai'});
  await c.addInitScript(tok=>{localStorage.setItem('qd_device',tok);localStorage.setItem('qd_role','edit')},x.deviceToken);
  const p=await c.newPage();let requests=[],errors=[];
  p.on('pageerror',e=>errors.push(true));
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
    const r=requests.at(-1),shown=await panel.isVisible(),reads=requests.splice(0).length;
    const retained=r?.retained===true||r?.frozen===true||r?.snap===true;
    const codes=['600000','600001'],source=codes.filter(k=>r?.rows?.includes(k)),seen=codes.filter(k=>text.includes(k));
    const expected=retained||label.startsWith('base-')?[]:source;
    const note=dom.homeFocusNote??'',kpi=dom.kpiRow??'';
    const focus=note.includes('重点 1 只')?1:note.includes('重点 0 只')?0:null;
    const hits=kpi.includes('机会池命中 1 只')?1:kpi.includes('机会池命中 0 只')?0:null;
    const shouldFreeze=['frozen','refrozen','next-day-frozen'].includes(label)||(label==='boot'&&['held','late'].includes(mode));
    const dayOK=r?.day===(label==='next-day-frozen'?'2026-12-29':'2026-12-28');
    const live15=dom.deskStampC03?.includes('逐股报价 1/1')??false;
    const pass=shown&&reads>0&&!errors.length&&r?.role==='edit'&&r?.status===200&&r?.trading===true&&dayOK&&
      (!shouldFreeze||r?.frozen===true&&r?.retained===true)&&
      (label==='boot'||label.startsWith('base-')||label.includes('zero')||label.endsWith('Zero')||source.length===1)&&
      String(expected)===String(seen)&&focus===(expected.length?1:null)&&(!hits||expected.length===1)&&
      (expected.length>0||hits===null)&&(!label.startsWith('publish-')||!live15);
    report({offline:true,controlled:true,automatic:true,label,width,dayOK,retained,reads,shown,
      source,seen,focus,hits,live15,errors:errors.splice(0).length,pass});
  }
 }));
 const step=(...args)=>Promise.all(views.map(f=>f(...args)));
 await step('boot');
 if(mode==='auto'){
 for(const [label,code] of [['first','600000'],['substitute','600001'],['zero',null],['recovery','600001'],['indexOK','600001'],['staleChange','600000'],['staleZero',null],['indexRecovery','600001']]){
  const t=now+seq*35000;
  const input=changes(seq+1,t,code);
  await supply(t,input);
  await step(label,t);
 }
 }else if(mode==='late'){
 const a=changes(2,now+35000,'600000');
 await supply(now+35000,a);await step('first',now+35000);
 const b=changes(3,now+70000,'600001');
 await supply(now+70000,{stocks:b.stocks,stocksAt:b.stocksAt,stocksVersion:b.stocksVersion});await step('base-B',now+70000);
 b.candidateScanReceipt.finishedAt=now+73800;
 await supply(now+105000,b);await step('publish-B',now+105000);
 const z=changes(5,now+140000,null);
 await supply(now+140000,{stocks:z.stocks,stocksAt:z.stocksAt,stocksVersion:z.stocksVersion});await step('base-zero',now+140000);
 z.candidateScanReceipt.finishedAt=now+144000;
 await supply(now+175000,z);await step('publish-zero',now+175000);
 const r=changes(7,now+210000,'600001');
 await supply(now+210000,{stocks:r.stocks,stocksAt:r.stocksAt,stocksVersion:r.stocksVersion});await step('base-recovery',now+210000);
 r.candidateScanReceipt.finishedAt=now+212000;
 await supply(now+245000,r);await step('publish-recovery',now+245000);
 await supply(now+280000,changes(9,now+280000,'600001'));await step('index-recovery',now+280000);
 }else if(mode==='freeze'){
 const a=changes(6,now+35000,'600000');
 await supply(now+35000,a);await step('first',now+35000);
 await supply(now+650000,{});await step('frozen',now+650000);
 await supply(now+685000,changes(7,now+685000,'600001'));await step('recovery',now+685000);
 await supply(now+1300000,{});await step('refrozen',now+1300000);
 await supply(now+1335000,changes(9,now+1335000,'600000'));await step('index-recovery',now+1335000);
 {
  const t=now+1370000,universe=changes(8,t,'600000');
  const stocks=Array.from({length:61},(_,i)=>({...universe.stocks[0],code:String(600000+i)}));
  const stages=new Map(),coverage=scanCoverage({universe:stocks,prescreened:stocks.map(r=>r.code),scored:stocks},stages);
  reconcileScanCoverage(coverage,stages,{published:stocks});
  const scanEvidence=buildScanEvidence({coverage,prescreened:stocks.length,published:stocks.length,day});
  assert(validateScanEvidence(scanEvidence,{day}).valid);
  const n=stocks.length;
  await supply(t,{...universe,stocks,candidatePool:stocks.map(r=>({...r,focused:true})),
   candidateScanReceipt:{...universe.candidateScanReceipt,observed:n,prescreened:n,scored:n,published:n,scanEvidence}});
  for(const route of ['/api/state','/api/mobile-digest']){
   const response=await x.request(route),j=response.body,d=j.dashboard;
   const row={route,offline:true,testData:true,status:response.status,role:j.sessionRole,input:n,rows:d.rows.length,counts:d.counts.candidates,legacyPool:j.pool?.length??null};
   report({route,offline:true,controlled:true,input:n,rows:row.rows,counts:row.counts,legacyPool:row.legacyPool,
    pass:row.status===200&&row.role==='edit'&&row.rows===n&&row.counts===n});
  }
 }
 }else if(mode==='roll'){
 const a=changes(6,now+35000,'600000');
 await supply(now+35000,a);await step('first',now+35000);
 await supply(now+86435000,{});await step('next-day-frozen',now+86435000);
 }else assert.equal(mode,'held');
 }finally{await browser.close()}
 assert(!fs.existsSync(path.join(x.tmp,'deny-collection')));
 }finally{await x.close();fs.rmSync(clockFile,{force:true});}
})().then(()=>{if(failures)process.exitCode=1;}).catch(e=>{console.error('offline fixture execution failed',mode,e.name);process.exitCode=2;});
