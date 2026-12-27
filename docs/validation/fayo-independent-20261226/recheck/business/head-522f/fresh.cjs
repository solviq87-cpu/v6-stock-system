'use strict';
// Product holdings.js declared-book read only. No checkNow, watch or real supplier.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto'),vm=require('node:vm'),assert=require('node:assert/strict');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const createHoldings=require(path.resolve('holdings.js'));
const {declarationValuation}=require(path.resolve('public/nova/account-readout.mjs'));
const source='../docs/validation/fayo-unified-20261226/proof/risk-radar/risk/fresh.json';
const receipt=JSON.parse(fs.readFileSync(source));
const page=fs.readFileSync('public/nova/tianshu.html','utf8');
const prod=hash(fs.readFileSync('holdings.js'));
assert.equal(prod,receipt.server);
const now=receipt.now;
const helpers=page.slice(page.indexOf('function declaredRiskSnapshot('),page.indexOf('function projectWatches('));
const run=vm.runInNewContext(helpers+'\n;book=>[declaredRiskSnapshot(book),declaredRows(book)]',
 {declarationValuation,Date:{now:()=>now},regStock:()=>0,arr:v=>Array.isArray(v)?v:[],num:v=>Number.isFinite(v)?v:null});
const report={sha:process.env.AUDIT_SHA,node:process.version,scope:'Local synthetic declarations, native holdings.readForDisplay and candidate rendering. Controlled stock clocks. No external request, notifications, broker, account mutation or real positions.',
 producerSHA256:prod,tianshuSHA256:hash(page),receiptPageHashMatches:hash(page)===receipt.page,functionsSHA256:hash(helpers),
 receiptSHA256:hash(fs.readFileSync(source)),now,reads:0,writes:0,externalMessages:0,cases:[]};
async function readDeclared({capital,second,age,price}){
 const first='600276',other='600036';
 const item=code=>({code,name:'隔离样本',cost:10,shares:100,tags:[],locked:false,muted:false});
 const items=[item(first)];if(second)items.push(item(other));
 const data={capital,items,stopPct:-8,reducePct:-4,takePct:15,maxPosPct:90};
 const deny=()=>{report.writes++;throw Error('unexpected write')};
 const unsent=()=>{report.externalMessages++;throw Error('messages forbidden')};
 const io={readFileSync:p=>p.endsWith('holdings.json')?JSON.stringify(data):'{}',writeFileSync:deny,renameSync:deny,existsSync:()=>false};
 const quote=(code,price,age)=>({code,price,quoteSource:'tencent',quoteAt:now-age,receivedAt:now,canNotify:true,canTrade:true,preClose:10,priceBasis:'unadjusted'});
 const bars=Array.from({length:10},()=>({close:10,high:10.1}));
 const quotes=[quote(first,price,age)];
 if(second==='old')quotes.push(quote(other,10,15001));
 if(second==='current')quotes.push(quote(other,10,0));
 if(second==='future')quotes.push(quote(other,10,-1));
 if(second==='future-received')quotes.push({...quote(other,10,0),receivedAt:now+1});
 if(second==='reversed')quotes.push({...quote(other,10,0),receivedAt:now-1});
 const api=createHoldings({fs:io,path,dir:'fixture-only',S:{stocks:[],klines:new Map(items.map(x=>[x.code,{rows:bars}]))},
  nowDate:()=>new Date(now),em:{fetchBatchSnapshot:async()=>quotes,fetchThsActiveBatch:async()=>new Map(),fetchKline:async()=>null},
  newsContext:()=>({evidenceStatus:'unknown',goodAll:[],badAll:[],goodCodes:new Set(),badCodes:new Set()}),sseSend:deny,sseSendEdit:deny,pushAll:unsent});
 // server.js:30548-30566 appends the current declaration revision as part of the HTTP envelope.
 const revision=api.declarationRevision();
 const book={ok:true,...await api.readForDisplay({waitForValuation:true}),declarationRevision:revision};
 assert.equal(api.declarationRevision(),revision);
 report.reads++;
 return book;
}
async function trial({capital,second,age,price}){
 const book=await readDeclared({capital,second,age,price});
 const [view,rows]=run(book),a=book.items[0],r=rows[0];
 assert.equal(book.brokerVerified,false);assert.equal(book.canTrade,false);
 return {capital,second,age,price,bookStatus:book.valuationStatus,summaryPct:book.summary.positionPct,
   clock:a.quoteQuality?.quoteAt,eligible:a.quoteQuality?.canNotify,urgent:a.acts.filter(x=>x.urgent).map(x=>x.type),
   warnings:view.warnings,tag:r.tag,visibleStop:r.state.includes('止损'),position:view.marks?.exposure||null,
   invalidOtherStop:!!rows[1]?.state.includes('止损'),secondPriceShown:Number.isFinite(rows[1]?.price),
   secondMissing:book.items[1]?.quoteQuality?.missingReason||null,secondValued:Number.isFinite(book.items[1]?.price),
   remainingMs:r.until?r.until-now:0};
}
module.exports={readDeclared,now};
if(require.main===module)(async()=>{
 for(const x of [...receipt.output,{capital:10000,second:null,price:9,age:15000},...['current','future','future-received','reversed'].map(second=>({capital:10000,second,price:9,age:0}))]){
  const y=await trial(x);
  if(Object.hasOwn(x,'revision'))y.disagreements=Object.keys(y).filter(k=>Object.hasOwn(x,k)&&JSON.stringify(x[k])!==JSON.stringify(y[k]));
  report.cases.push(y);
 }
 for(const path of ['baseline','first-future','old-first','old-confirmation']){
  const book=await readDeclared({capital:10000,second:'future',age:path==='old-first'?15001:0,price:9});
  if(path==='first-future')book.items[0].quoteQuality.quoteAt=now+1;
  if(path==='old-confirmation')book.items[1].quoteQuality.canNotify=true;
  const [view,rows]=run(book);
  assert.equal(view.warnings,null);
  assert.equal(rows[1].price,null);
  assert.equal(rows[1].acts.length,0);
  if(path!=='baseline')assert.equal(rows[0].acts.length,0);
 }
 report.controls=4;
 assert.equal(report.writes,0);assert.equal(report.externalMessages,0);
 console.log(JSON.stringify(report,null,2));
})().catch(err=>{console.error(err.name,err.stack.split('\n').slice(1,3));process.exitCode=1});
