// Explicit one-shot public diagnostics. Records metadata, not supplier bodies.
'use strict';
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),vm=require('node:vm');
const {createHash}=require('node:crypto'),{createRequire}=require('node:module');
const base=path.resolve(__dirname,'../../V6_BO'),load=createRequire(path.join(base,'server.js'));
const {requestResearchBytes}=load('./src/core/research-curl-bytes');
const {projectSseMarginReceipt}=load('./src/core/e2-public-market-adapters');
const em=load('./em'),sha=b=>createHash('sha256').update(b).digest('hex');
const result={startedAt:new Date().toISOString(),environment:'isolated one-shot; no account or production credentials',routes:[],other:[]};
function observer(id){
 const row={id,requests:[],qualifiedRows:null,consumer:null};
 async function traced(url,opts){
  const receipt={url:String(url),startedAt:Date.now()};row.requests.push(receipt);
  const response=await fetch(url,opts);
  receipt.status=response.status;receipt.headersAt=Date.now();return response;
 }
 return {row,traced};
}
async function check(id,withinRegistry,work){
 const {row,traced}=observer(id);
 try{await work(row,traced);}
 catch(error){row.error=String(error.code||error.message).slice(0,150);}
 row.finishedAt=Date.now();(withinRegistry?result.routes:result.other).push(row);
 return row;
}
async function bytes(url,row){
 const receipt={url,startedAt:Date.now()};row.requests.push(receipt);
 try{
  const data=await requestResearchBytes(url,{maxBytes:128*1024});
  Object.assign(receipt,{status:data.status,receivedAt:Date.now(),bytes:data.raw.length,sha256:sha(data.raw)});
  return data.raw;
 }catch(e){receipt.status=e.status??e.response?.status??null;throw e;}
}
async function official(id,work){
 const archiveRoot=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-route-'));
 try{
  await check(id,true,async(row,fetchImpl)=>{
   const snapshot=await work({archiveRoot,fetchImpl});
   row.qualifiedRows=snapshot.rows.filter(r=>(r.unitsPerEuro??r.value)!=null).length;
   const overview=load('./src/core/market-data-evidence').readBackgroundOverview({root:archiveRoot,asOf:Date.now()});
   const item=overview.rows.find(r=>r.provider===id);
   row.consumer={method:'readBackgroundOverview',status:item?.status||overview.status,displayRows:item?.records.length,
    firstKnownAt:item?.firstKnownAt,canTrade:overview.canTrade};
   row.dataVersion=item?.dataVersion;row.archiveHash=item?.archiveHash;row.sourceVintageVerified=false;
  });
 }finally{fs.rmSync(archiveRoot,{recursive:true,force:true});}
}
function manualQuoteReceipt(raw, provider, code){
 const source=raw.sources[0],checkedAt=raw.generatedAt;
 if(source?.id!==provider)throw Error('报价来源与测试请求不符');
 const {projectPublicQuoteSource}=load('./src/core/public-quote-probe');
 const {quote,receivedAt}=projectPublicQuoteSource(source,code,checkedAt);
 const result={health:source.failureKind||source.status,qualifiedRows:quote?1:0,checkedAt,receivedAt};
 if(!quote)return result;
 const purpose='intraday-recommendation';
 const review=load('./src/core/recommendation-evidence-review').reviewRecommendationEvidence({
  code,price:quote.price,volume:quote.volume,quoteAt:quote.quoteAt,
  receivedAt,quoteSource:provider,quoteMode:'public-live-unverified',canNotify:false
 },{purpose,now:checkedAt});
 return {...result,quoteAt:quote.quoteAt,quoteAgeMs:checkedAt-quote.quoteAt,
  verifiedFields:['code','price','previousClose','volume','timestamp'],
  consumer:{method:'reviewRecommendationEvidence',canRecommend:review.canRecommend,purpose,receivedAt,checkedAt}};
}
async function main(){
 if(process.argv[2]==='--szse-monthly'){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-szse-monthly-'));
  const months=[{month:'2025-03',documentId:'W020250402560972808549.html'},
   {month:'2025-04',documentId:'W020250513504907210876.html'}];
  const provider=load('./src/core/szse-etf-monthly');
  try{await check('szse-fund',true,async(row,fetchImpl)=>{
   const snaps=[];
   for(const m of months){
    const snapshot=await provider.collectEtfMonthly({...m,archiveRoot:root,fetchImpl});
    snaps.push(snapshot);
    row.qualifiedRows=(row.qualifiedRows||0)+snapshot.rows.filter(r=>r.monthlyTurnoverWanCny!==null).length;
    row.versions=[...(row.versions||[]),snapshot.archiveReceipt?.hash||snapshot.archiveReceipt?.dataVersion||null];
    if(snaps.length===1)await new Promise(resolve=>setTimeout(resolve,1000));
   }
   const next=snaps[1].rows;
   const first=snaps[0].rows.find(r=>r.monthlyTurnoverWanCny>0&&r.trackingIndex&&next.some(n=>
    n.symbol===r.symbol&&n.trackingIndex===r.trackingIndex&&n.monthlyTurnoverWanCny!==null));
   if(!first)return;
   const c=provider.compareArchivedMonths({root,symbol:first.symbol,decisionAt:Date.now(),earlier:months[0],later:months[1]});
   row.consumer={method:'compareArchivedMonths',status:c.status,selectedPublicSymbol:first.symbol,canTrade:c.canTrade};
  });}finally{fs.rmSync(root,{recursive:true,force:true});}
  result.finishedAt=new Date().toISOString();console.log(JSON.stringify(result,null,2));return;
 }
 if(process.argv[2]==='--manual-market-once'){
  for(const provider of ['tencent','sina','eastmoney']){
   await check(provider,true,async(row,fetchImpl)=>{
    const code='600000';
    const raw=await load('./src/core/public-market').createPublicMarket({code,providers:[provider],fetchImpl,timeoutMs:8000}).sync();
    Object.assign(row,manualQuoteReceipt(raw,provider,code));
   });
  }
  const restricted=result.routes.find(r=>r.id==='eastmoney')?.requests
   .some(r=>[401,403,429].includes(r.status));
  if(!restricted)await check('eastmoney-public-history',true,async(row,fetchImpl)=>{
   const r=await load('./src/core/eastmoney-historical-feed').fetchEastmoneyHistory({
    symbols:['600519'],start:'2026-11-25',end:'2026-11-30',priceAdjustment:'unadjusted',fetchImpl});
   row.qualifiedRows=r.dataset.stocks[0].bars.length;
  });
  result.finishedAt=new Date().toISOString();console.log(JSON.stringify(result,null,2));return;
 }
 if(process.argv[2]!=='--public-once')throw Error('Explicit --public-once or --manual-market-once required');
 // Independent source families. Each quote health check makes one attempt.
 for(const provider of ['tencent','sina','eastmoney']){
  await check(provider,true,async(row,fetchImpl)=>{
   const observed=await load('./src/core/public-quote-endpoint-health').inspectPublicQuoteEndpoints({code:'600000',providers:[provider],timeoutMs:8000,fetchImpl});
   const o=observed.providers[0];row.qualifiedRows=o.price==null?0:1;
   row.health=o.status;row.quoteAt=o.quoteAt;row.quoteAgeMs=o.quoteAgeMs;row.purpose='health-diagnostic';
  });
 }
 await official('worldbank',deps=>load('./src/core/worldbank-indicators').collectWorldBankIndicator({country:'CHN',indicator:'NY.GDP.MKTP.KD.ZG',startYear:2023,endYear:2024,...deps}));
 await official('us-treasury-yield-curve',deps=>load('./src/core/treasury-yield-curve').collect({year:2025,...deps}));
 await official('ecb',deps=>load('./src/core/ecb-fx-daily').collectEcbFxRate({currency:'CNY',start:'2026-11-25',end:'2026-11-27',...deps}));
 let sectors=[];
 await check('sina-industry-list',false,async row=>{
  sectors=await em.fetchSinaSectors({request:url=>bytes(url,row)});
  row.qualifiedRows=sectors.filter(r=>r.pct!==null).length;row.unknownPct=sectors.length-row.qualifiedRows;
 });
 if(sectors.length)await check('sina-industry-members',false,async row=>{
  // Run the existing server calculation in isolation; real public external
  // instrument observations and one real Sina member page, no private state.
  const external=await em.fetchExtQuotes();
  row.externalInstrumentCount=external.length;
  const S={global:[],extCache:{at:Date.now(),sectors,stocks:new Map()}};
  const server=fs.readFileSync(path.join(base,'server.js'),'utf8');
  const slice=(a,b)=>{const i=server.indexOf(a),j=server.indexOf(b,i+1);if(i<0||j<0)throw Error('server entry moved');return server.slice(i,j);};
  let nodes=0;
  const context=vm.createContext({S,require:load,console,A:load('./analysis'),
   em:{fetchExtQuotes:async()=>external,fetchSinaSectorStocks:async node=>{
    if(nodes++)return [];
    row.node=node;const members=await em.fetchSinaSectorStocks(node,6,{request:url=>bytes(url,row)});
    row.qualifiedRows=members.length;return members;
   }},
   pushAll:()=>{throw Error('unexpected notification');}});
  const target=slice('const EXT_MAP = [','\nasync function refreshGlobalForDisplay(');
  const cap=server.split('\n').find(l=>l.startsWith('function capTooSmall('));
  vm.runInContext(slice('function reviewRecommendation(','function researchSnapshotFields(')+'\n'+cap+'\n'+target,context);
  await context.refreshExtLink({notify:false});
  row.consumer={method:'refreshExtLink',scope:'isolated existing function; one 6-member page; other member pages suppressed',
   groups:S.extLink?.groups?.length,matchedIndustryRows:S.extLink?.groups?.reduce((n,g)=>n+g.sectors.length,0),
   picks:S.extLink?.picks?.length,canTrade:S.extLink?.canTrade,canNotify:S.extLink?.canNotify};
 });
 await check('sse-public-margin-detail',false,async row=>{
  const code='600519',requestedDate='2026-11-30';
  const params=new URLSearchParams({isPagination:'true',tabType:'mxtype',detailsDate:'20261130',stockCode:code,beginDate:'',endDate:'','pageHelp.pageSize':'10','pageHelp.pageNo':'1'});
  const raw=await bytes('https://query.sse.com.cn/marketdata/tradedata/queryMargin.do?'+params,row);
  const receivedAt=row.requests[0].receivedAt;
  const projected=projectSseMarginReceipt(raw,{code,requestedDate,receivedAt,asOf:receivedAt});
  row.qualifiedRows=projected.rows.length;row.rejected=projected.rejected;row.conflicts=projected.conflictingKeys.length;
  row.verifiedFields=Object.keys(projected.rows[0]||{}).filter(k=>/^financing|^lending/.test(k)&&projected.rows[0][k]!==null);
  row.scope={code,requestedDate,independentUpstream:'sse',unitAmount:'CNY',unitQuantity:'shares'};
 });
 result.finishedAt=new Date().toISOString();
 console.log(JSON.stringify(result,null,2));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={manualQuoteReceipt};
