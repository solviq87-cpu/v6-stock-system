#!/usr/bin/env node
'use strict';
// The real independent product modules run against an isolated synthetic HTTP
// transport. All observations are synthetic fixtures, never production data.
// Homepage positive cases declare an isolated research-only contract; explicit
// synthetic-source rejection is separately retained by the home consumer tests.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {collectTextContrast}=require('./fayo-contrast-audit');
const {buildRiskWorkbench,filterRiskWorkbench}=require('../src/core/risk-workbench');
const publicRoot=path.resolve(__dirname,'../public');
const releaseVersion=fs.readFileSync(path.join(publicRoot,'nova/index.html'),'utf8').match(/<meta name="application-version" content="([^"]+)"/)[1];
const output=process.env.FAYO_QA_DIR||process.env.V6_UI_QA_DIR||fs.mkdtempSync(path.join(os.tmpdir(),'fayo-browser-'));
fs.mkdirSync(output,{recursive:true});
const sourceAt=Date.parse('2026-11-13T07:00:00Z');
// A single explicitly synthetic API fixture for both native clients. The
// authority-backed browser test lives in fayo-risk-browser-check.js.
const riskFixture=accountId=>buildRiskWorkbench({accountId,now:sourceAt,
 rules:{policyVersion:'synthetic-risk-policy-v1',generatedAt:sourceAt,
  quoteEvidence:[{symbol:'600101',quoteAt:sourceAt}],rules:[{id:'maxGrossExposurePct',label:'合成总仓位',
   enabled:true,configurationStatus:'active',limit:100,used:120,remaining:0,exceeded:true,unit:'%',evidenceStatus:'available',missing:[]}]},
 system:{missing:['合成隔离验证；本次未取得其他真实行情、账户和研究证据']}});
// Model the server's original sector envelope; a receipt is not an upstream timestamp.
const sectorFixture=(name,mainInflow,pct=null)=>({name,mainInflow,pct,source:'eastmoney',
 fundsUnit:'CNY',fundsMethod:'vendor-order-size-estimate',tradeDate:'2026-11-13',
 retrievedAt:sourceAt,sourceTimestamp:null});
const stocks=Array.from({length:8},(_,i)=>({code:String(600101+i),name:'合成光谱'+(i+1),sector:i%2?'合成材料':'合成能源',price:12.3+i,pct:i%2?-1.2:2.1,score:86-i*3,quoteAt:sourceAt,vendorQuoteAt:sourceAt,receivedAt:sourceAt,quoteSource:'isolated-browser-contract',source:'isolated-browser-contract',quoteMode:'research-observation',canTrade:false,canNotify:false,signals:['合成趋势条件','合成资金条件'],hit:[{id:'fixture-trend',text:'合成趋势条件'},{id:'fixture-volume',text:'合成量能条件'}],hitIds:['fixture-trend','fixture-volume'],explanation:['仅用于隔离浏览器交互检查'],fourteen:i%2===0,bazi:i%2?{verdict:'仅研究'}:null,focused:i<3,riskLevel:'未评估'}));
stocks[7].name='<img src=x onerror=window.fayoInjected=true>';
// An isolated zero-hit publication must carry the same coverage contract as the service.
function emptyQuantFixture(){
 const {quantUniverse,quantCoverage}=require('../src/core/candidate-scan-coverage');
 const hash=value=>require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
 const n=stocks.length;
 const scanCoverage=quantCoverage({...quantUniverse([],sourceAt).counts,receivedRows:n,evaluated:n,expectedListed:n,
  listedWithoutSource:0,outsideListing:0,excludedOutsideListing:0,stockSnapshotAt:sourceAt,
  stockSnapshotVersion:hash(stocks),rosterHash:hash(stocks.map(s=>s.code))},n,true,0);
 assert.equal(scanCoverage?.zeroHitsVerified,true);
 return {scanCoverage,totalScanned:n};
}
const candles=Array.from({length:900},(_,i)=>{
 const date=new Date(sourceAt-(899-i)*86400000);
 return {date:date.toISOString().slice(0,10),open:10+i*.01,high:10.4+i*.01,low:9.8+i*.01,close:10.2+i*.01,volume:100000+i*10,amount:1200000+i*100};
}).filter(row=>![0,6].includes(new Date(row.date+'T12:00:00Z').getUTCDay()));
const indices=[['1.000001','上证指数',3210.12,.9],['0.399001','深证成指',10020.32,-.6],['0.399006','创业板指',2100.45,1.2],['1.000688','科创50',1020.4,.3]].map(([code,name,price,pct])=>({code,name,price,pct,quoteAt:sourceAt,quoteSource:'synthetic-friday-provider'}));
let phase='normal',role='edit',holdAnalysis=false,heldAnalysisReply=null,holdMarks=false,heldMarksReply=null;
const requests=[],resources=[];
let returnRetainedReview=false;
function leadershipFixture(){
 const {mergeLimitReviewPools}=require('../src/core/limit-review-pool');
 const tradeDate='2026-11-13';
 const poolEvidence={source:'em',scope:'eastmoney-limit-up-pool',tradeDate,receivedAt:sourceAt};
 const eastmoneyRows=['092500','093105','094620','103014','131502'].map((firstSeal,i)=>({
  code:i===0?stocks[0].code:String(601100+i),name:i===0?stocks[0].name:'合成同业'+i,
  sector:'合成能源',firstSeal,tradeDate,sourceTradeDate:tradeDate,src:'em',poolEvidence
 }));
 const cls={status:'available',complete:true,tradeDate,receivedAt:sourceAt,totalCount:2,fetchedCount:2,uniqueCount:2,
  items:eastmoneyRows.slice(0,2).map(row=>({...row,src:'cls',receivedAt:sourceAt}))};
 const pool=mergeLimitReviewPools({eastmoneyRows,cls,tradeDate,
  eastmoneyMeta:{totalCount:phase==='system-picks-refresh'?6:5,receivedAt:sourceAt}});
 return {ztReviewPool:pool.rows,ztReviewPoolMeta:pool.meta};
}
function state(){
 const rows=phase==='empty'?[]:phase==='picks-unverified'?stocks.map(row=>({...row,signals:[],hit:[],explanation:[],hitIds:[]})):stocks;
 const dashboard={observedAt:Date.now(),indexObservedAt:sourceAt,source:'合成浏览器数据 · 非真实行情',snapshotDay:phase==='empty'?'20261115':'20261113',snapshotRetained:true,isSnapshot:true,trading:false,indices:phase==='empty'?[]:indices,rows,counts:{candidates:rows.length,focused:3,signals:2,risk:1},mood:{upRatio:62,label:'休市观察',note:'保留合成周五快照'},strategies:[{label:'十四条选股',count:3},{label:'八字口诀',count:2},{label:'GPT 五策略',count:1},{label:'Python 三轮筛选',count:2}],pushes:{items:rows.slice(0,2).map(row=>({...row,stage:'history',triggerAt:sourceAt,sentAt:sourceAt,sendStatus:'sent'}))}};
 const sourcePanels={
  ...leadershipFixture(),
  fastStockMoves:{tradeDate:'2026-11-13',phase:'afternoon',checkedAt:sourceAt-300000,requested:12,observed:8,comparable:5,count:1,thresholdPct:1,
   items:[{...stocks[0],basePrice:12.1,risePct:1.653,spanMs:8000,quoteAt:sourceAt-300000,vendorQuoteAt:sourceAt-300000}]},
  sectorsDay:'20261113',ztDay:'20261113',
  ztBySector:[{sector:'合成能源',count:2,stocks:[{...stocks[0],role:'leader'},{...stocks[2],role:'mid'}]},
   {sector:'合成材料',count:1,stocks:[{...stocks[1],role:'leader'}]}],
  indexKline:{items:candles.slice(-32).map((bar,i)=>{
   const middle=3210+Math.sin(i*.7)*25+i*2;
   const open=middle+Math.cos(i)*9,close=middle-Math.cos(i)*9;
   return {date:bar.date,open,close,high:Math.max(open,close)+5,low:Math.min(open,close)-5};
  })}
 };
 const bars=sourcePanels.indexKline.items.map(b=>[b.date,b.close]);
 const marketRecovery={indexSeries:[{code:'1.000001',bars,knownAt:sourceAt,day:bars.at(-1)[0],source:'synthetic-index'}]};
 return {...sourcePanels,marketRecovery,now:Date.now(),role,trading:false,ready:true,isSnapshot:true,snapshotRetained:true,snapshotDay:phase==='empty'?'20261115':'20261113',dashboard,pool:rows,poolSize:rows.length,stocks:rows,global:[{name:'合成全球指数',price:3210.12,pct:.5}],external:{},auction:{stage:'收盘',strong:rows.slice(0,3),validCount:3,time:'2026-11-13 15:00'},sectors:[sectorFixture('合成能源',1e8,1.1),sectorFixture('合成材料',-2e7,-.3)],ztPool:rows.slice(0,2),ztPre:rows.slice(0,2),trendPool:rows.slice(2,5),trendScan:rows.slice(0,5),steadyUp:rows.slice(3),myrules:{items:rows.slice(0,4)},nextplan:{date:'20261113',applyDate:'20261116',plan:{picked:rows.slice(0,2)}},signals:rows.slice(0,2).map(row=>({...row,title:'合成研究提醒',time:sourceAt})),mainline:{time:sourceAt,items:[{name:'合成能源',pct:1.1,note:'仅合成测试'}]},review:{date:'20261113',ztN:3,items:stocks.slice(0,3).map(row=>({...row,limitUpCount:1,sealAmount:11000000,breakCount:0,turnover:4.2,reason:'合成涨停复盘样本'})),poolEvidence:[{source:'em',tradeDate:'20261113',reportedCount:phase==='coverage-gap'?37:3,returnedCount:phase==='coverage-gap'?33:3,uniqueCount:phase==='coverage-gap'?33:3}]},config:{},cfgSet:{},cfgRange:{},paper:role==='edit'?{pool:{positions:[],trades:[],capital:100000,equity:100000},pre:{positions:[],trades:[],capital:100000,equity:100000}}:{hidden:true},goodNews:{items:[{title:'合成周末公告继续更新',source:'synthetic-news',publishedAt:'2026-11-15T08:00:00+08:00',codes:['600101'],url:'https://example.invalid/synthetic-news'}]},badNews:{items:[]},news:{items:[]}};
}
const shortlineArchive={
 revision:0,scope:'live',market:[],marketHistory:[],checks:[],plans:[],trades:[],bars:[],notes:[],
 checkins:[],versions:[],candidates:[],explanations:[],corrections:[],
 catalog:JSON.parse(fs.readFileSync(path.join(publicRoot,'nova/shortline/catalog.json'),'utf8'))
};
function respond(url,req,body){
 const p=url.pathname;
 if(p==='/api/lock/status')return {ok:true,role:phase==='revoked'||!req.headers.authorization?null:role,hasPassword:true,hasViewPassword:true,local:false,pushRole:'replica',appVer:releaseVersion};
 if(p==='/api/lock/unlock')return body?.password==='synthetic-fayo-password'?{ok:true,role,token:'fayo-synthetic-session'}:{ok:false,error:'合成测试口令不匹配'};
 if(phase==='revoked')return {ok:false,locked:true,needAuth:true,error:'合成设备授权已失效'};
 if(p==='/api/risk-workbench')return role==='edit'&&req.headers.authorization?
  {ok:true,synthetic:true,result:filterRiskWorkbench(riskFixture(url.searchParams.get('account')||'pool'),url.searchParams.get('code'))}:{ok:false,error:'私人风险仅编辑身份可读'};
 if(p==='/api/fast-stock-moves'){
  const fast=state().fastStockMoves;
  return {schemaVersion:1,servedAt:Date.now(),trading:false,isSnapshot:true,
   fastStockMoves:{...fast,fetchMs:480,sources:[{source:'eastmoney',observed:8,medianAgeMs:1500,p95AgeMs:2200}],
    recentItems:[{...fast.items[0],code:stocks[2].code,name:stocks[2].name,detectedAt:sourceAt-5000}]}};
 }
 if(p==='/api/close-review-evidence'&&url.searchParams.has('list'))return {ok:true,latestDay:'2026-11-13',recentDays:['2026-11-13','2026-11-12'],archivedDays:['2026-11-12']};
 if(p==='/api/close-review-evidence'&&url.searchParams.get('date')==='2026-11-12'){
  const day='2026-11-12';
  const records=Array.from({length:28},(_,i)=>({symbol:String(600110+i),name:'归档合成'+(i+1),consecutiveLimits:i===0?3:1,
   firstSealTime:i===0?'093624':'100032',lastSealTime:'101100',breakCount:0,amountCny:2e8,industry:'归档测试行业'}));
  return {ok:true,result:{day,sealed:{tradeDate:day,complete:true,totalCount:28,records},broken:{tradeDate:day,complete:true,records:[]},
   down:9,reasons:records.slice(0,2).map((r,i)=>({code:r.symbol,text:i?'合成归档依据乙':'合成归档依据甲',source:'同花顺涨停聚焦'})),
   seats:records.slice(0,5).map((r,i)=>({code:r.symbol,name:r.name,dept:i<4?'机构专用':'深股通专用',category:i<4?'机构专用':'互联互通',net:i*10000})),seatsStatus:'observed'}};
 }
 if(p==='/api/close-review-evidence'&&phase==='close-outage')return {ok:false,error:'合成的供应商断连'};
 if(p==='/api/close-review-evidence')return {ok:true,result:{day:'2026-11-13',
  sealed:{tradeDate:'2026-11-13',complete:true,totalCount:1,records:[{symbol:'600101',name:'合成光谱1',consecutiveLimits:2,firstSealTime:'093005',breakCount:0,amountCny:1e8,industry:'合成能源'}]},
  broken:{tradeDate:'2026-11-13',complete:true,totalCount:1,records:[{symbol:'600102',name:'合成光谱2',changePct:2.3}]},
  sealRate:0.5,down:2,northTurnover:130e8,marketTurnover:1000e8,seatsStatus:'observed',
  retained:returnRetainedReview?['sealed','northTurnover']:[],
  reasons:[{code:'600101',text:returnRetainedReview?'合成同日源端更新的理由':'合成同日原版理由'}],
  seats:[{code:'600101',name:'合成光谱1',dept:'机构专用',category:'机构专用',net:-40000}],
  promotion:{previousDay:'2026-11-12',stages:[{level:1,promoted:1,total:2}],failed:[]}}};

 if(p==='/api/state'||p==='/api/mobile-digest'){
  const result=state();
  if(phase==='radar-refresh')result.dashboard.counts.risk=7;
  result.goodNews.items[0].related={indirect:[{code:'600102',name:'合成光谱2',via:'合成能源',membershipObservedAt:sourceAt}]};
  if(phase==='close-outage'){result.review=null;result.ztReviewPoolMeta=null;result.ztReviewPool=[];}
  if(phase==='news-refresh')result.goodNews.items.push({title:'合成刷新后的新公告',source:'synthetic-news',publishedAt:'2026-11-15T08:10:00+08:00'});
  if(phase==='system-picks-refresh')result.dashboard.rows=[...result.dashboard.rows,{...stocks[0],code:'600199',name:'合成刷新新增',score:98}];
  return result;
 }
 if(p==='/api/reference-indexes'){
  // Offline response for the provider contract. Never publish as a live quote.
  const flags={canTrade:false,canNotify:false,verifiedLive:false},price=indices[0].price,previousClose=3182;
  return {ok:true,asOf:new Date(sourceAt+20000).toISOString(),source:'tencent-qt',crossValidated:false,
   asOfKind:'retrieved-at-not-quote-time',missing:['sz','cyb','kc50'],rejected:{},...flags,items:{sh:{
    code:'sh000001',name:'上证指数',price,previousClose,changePct:Number(((price-previousClose)/previousClose*100).toFixed(2)),
    source:'tencent-index',quoteSource:'tencent-index',mode:'index-observation',quoteAt:sourceAt,receivedAt:sourceAt+20000,
    quoteAgeMs:20000,tradeDate:'2026-11-13',quoteStatus:'stale',freshness:'stale',...flags}}};
 }
 if(p==='/api/quant-picks'||p==='/api/auction-resonance')return {ok:true,asOf:sourceAt,board:url.searchParams.get('board')||'all',...(phase==='empty'&&p==='/api/quant-picks'?emptyQuantFixture():{}),count:phase==='empty'?0:stocks.length,completeForScope:true,items:phase==='empty'?[]:stocks.map((stock,index)=>index===0?{...stock,price:11.11,vendorQuoteAt:sourceAt-1000,quoteAt:sourceAt-1000,hit:[...stock.hit,{text:'仅此选股池保存的合成依据'}]}:stock),snapshotDay:'20261113',snapshotRetained:true,isSnapshot:true,note:'合成周五完成的扫描'};
 if(p==='/api/v6/matches')return {ok:true,snapshotId:'synthetic-friday',scope:'quant-picks-six-rules',asOf:sourceAt,totalStocks:stocks.length,totalSignals:16,items:stocks,hasMore:false,nextCursor:null};
 if(p==='/api/kline'){
  if(url.searchParams.get('period')==='minute'){
   const code=url.searchParams.get('code'),day=url.searchParams.get('day');
   return {code,day,status:'observed',offlineTheme:'隔离测试题材',minuteBars:['09:31','09:32'].map((m,i)=>({
    code,role:'stock',date:day+' '+m,close:12+i/10,knownAt:sourceAt,source:'合成分钟来源',period:'1m'}))};
  }
  const end=url.searchParams.get('end'),limit=Math.min(240,Math.max(1,Number(url.searchParams.get('n')||120)));
  const {paginateKlineRows,pageContinuity}=require('../src/core/kline-read-pagination');
  const eligible=candles.filter(row=>!end||row.date.replaceAll('-','')<end.replaceAll('-',''));
  const page=paginateKlineRows(eligible,{n:limit});
  const continuity=pageContinuity(eligible,page,url.searchParams.get('code'),'day',{src:'synthetic-friday-provider'});
  return {ok:true,code:url.searchParams.get('code'),...page,continuity,source:'synthetic-friday-provider',dataQuality:{tradeDate:'2026-11-13',source:'synthetic-friday-provider',freshness:'snapshot-only'}};
 }
 if(p==='/api/search')return {ok:true,items:stocks,results:stocks};
 if(p==='/api/analyze')return {ok:true,code:url.searchParams.get('code'),name:'合成光谱1',price:12.3,pct:2.1,quoteAt:sourceAt,quoteSource:'synthetic-friday-provider',signals:['合成趋势条件'],explanation:['合成历史依据'],score:86};
 if(p==='/api/kline-marks')return {ok:true,items:[]};
 if(p==='/api/quote-cross-check')return {ok:true,code:url.searchParams.get('code'),status:'source-price-or-time-conflict',checkedAt:new Date(sourceAt).toISOString(),referencePrice:null,sourceStatuses:[
  {provider:'tencent',status:'eligible-for-comparison',observedPrice:12.3,observedPreviousClose:12,quoteAt:sourceAt},
  {provider:'eastmoney',status:'eligible-for-comparison',observedPrice:13,observedPreviousClose:12,quoteAt:sourceAt}]};
 if(p==='/api/stock-news-risk'){
  // Local HTTP contract only. No supplier request or actual alert.
  const now=Date.now(),scope='direct-security-and-explicit-sector',source='eastmoney-fast-news',sector='合成能源';
  return {ok:true,code:url.searchParams.get('code'),schemaVersion:1,verified:false,scope,checkedAt:now,snapshotCheckedAt:now,
   coverageStatus:'available',coverageRequired:true,status:'blocked',canRecommend:false,reason:'CURRENT_NEGATIVE_NEWS',
   coverage:{source,schemaVersion:1,status:'available',columnsComplete:true,verified:false,decisionScope:scope,
    sourceCoverage:'two-configured-news-columns-only',checkedAt:now,validUntil:now+300000},
   issuerDisclosureReview:{status:'not-observed',documentCount:0,documents:[],limited:false,complete:false,riskConfirmed:false,
    canTrade:false,canNotify:false,scope:'direct-security-current-original-disclosure-three-calendar-days'},
   sectorAssociation:{status:'available-unverified',values:[sector],basis:[{value:sector,evaluatedAt:now}]},
   matches:[{eventId:'isolated-contract-1',eventHash:'a'.repeat(64),association:'explicit-sector',sectors:[sector],
    publishedAt:now-3000,receivedAt:now-2000,knownAt:now-1000,source}]};
 }
 if(p==='/api/holdings')return {ok:true,items:[],summary:{capital:100000,totalCost:0,equity:100000},cfg:{stopPct:7,reducePct:4,takePct:15,maxPosPct:30},allTags:[],time:sourceAt};
 if(p==='/api/paper')return {ok:true,paper:{pool:{...state().paper.pool,name:'合成策略跟踪',realizedSeries:[{day:'2026-11-12',value:0},{day:'2026-11-13',value:345.67}],cash:88888.88,initial:100000,totalPnl:345.67,totalPct:.35,enabled:true,positions:[],trades:[]},pre:{...state().paper.pre,name:'合成机会预选',cash:50000,initial:50000,totalPnl:0,totalPct:0,enabled:true,positions:[],trades:[]}}};
 if(p==='/api/paper/ledger')return {ok:true,paper:{pool:{schemaVersion:1,mode:'authoritative-paper-readonly-projection',accountId:'pool',paperOnly:true,canSubmitOrders:false,canCancelOrders:false,accounting:{initialCash:100000,cash:88888.88,realizedPnl:345.67,positions:[{code:'600101',shares:100,basis:1230}],tradeCount:1,auditStatus:'passed'},events:[{type:'FILL_RECORDED',side:'BUY',code:'600101',shares:100,price:12.3,amount:1230,fee:5,t:sourceAt,tradeDate:'2026-11-13',timeQuality:'known'}]},pre:{accountId:'pre',accounting:{initialCash:50000,cash:50000,realizedPnl:0,positions:[],tradeCount:0,auditStatus:'passed'},events:[]}}};
 if(p==='/api/push-log')return {ok:true,items:[]};
 if(p==='/api/lock/devices'||p==='/api/devices')return {ok:true,items:[],devices:[],online:[]};
 if(p==='/api/release/requests')return {ok:true,requests:[],items:[]};
 if(p==='/api/source')return {ok:true,file:url.searchParams.get('file')||'server.js',content:'// synthetic source fixture'};
 if(p==='/api/lock/phone')return {ok:true,bound:false};
 if(p==='/api/research/shortline'){
  if(role!=='edit'||!req.headers.authorization)return {ok:false,error:'需要研究编辑授权'};
  let result=null;
  if(req.method==='POST'){
   if(body?.revision!==shortlineArchive.revision||body?.action!=='v6:sync')return {ok:false,error:'fixture action or revision mismatch'};
   const {code,day='2026-11-13'}=body.payload;
   shortlineArchive.v6Observation={code,day,observedAtMs:Date.now(),stock:{code,name:'浏览器合成研究样本'}};
   shortlineArchive.checks.push({id:'browser-'+(++shortlineArchive.revision),code,date:day,name:'浏览器合成研究样本',strategy:'未匹配',status:'暂缓开仓',position:0,emotion:{stage:'未判定'},risks:['合成观测缺失']});
   result={code,day,missing:['完整盘面']};
  }
  return {ok:true,state:{...shortlineArchive,permissions:{canWrite:true,replica:false,role:'edit'}},result};
 }
 if(p==='/api/research/automatic-evidence'){
  const symbol=url.searchParams.get('symbol')||'600101',tradeDate='2026-11-13';
  return {ok:true,result:{symbol,name:'自动采集测试股票',tradeDate,asOf:sourceAt,provider:'tencent',source:'合成服务回包',stock:{symbol,bars:[{date:tradeDate,close:12}]},
   observations:[{name:'收盘价',value:12,unit:'元'}],systems:['十四条','八字口诀','GPT 五策略','Python 三轮'].map(label=>({label,known:2,total:4,support:[{label:'服务回包中的规则依据'}]})),
   research36:{evaluations:[],status:'测试观察已读取'},tradeDates:[tradeDate]}};
 }
 if(p==='/api/research/evidence-workbench'&&url.searchParams.get('mode')==='replay'){
  const asOf=Number(url.searchParams.get('asOf')),symbol=url.searchParams.get('symbol'),window=Number(url.searchParams.get('window')),flags={researchOnly:true,canTrade:false,canNotify:false,accountMutated:false,productionWeightsChanged:false},ref='a'.repeat(64),day=ms=>new Date(ms+28800000).toISOString().slice(0,10);
  const rows=Array.from({length:window},(_,i)=>({date:day(asOf-(window-i-1)*86400000),stock:{value:i*.1,source:'synthetic-replay-fixture',knownAt:asOf,ref,kind:'daily'},sector:null,index:null,close:null,comparison:'partial'}));
  return {ok:true,result:{protocol:'fayo-evidence-replay-v1',symbol,asOf,window,from:rows[0].date,to:day(asOf),scope:'historical-readonly',rows,boards:[],missing:['合成验证：板块指数缺失'],markers:[{kind:'news',ref,at:asOf,knownAt:asOf,source:'synthetic-replay-fixture',detail:{title:'隔离合成新闻标记'},...flags}],...flags}};
 }
 if(p==='/api/research/workspace'&&url.searchParams.get('limit')==='1'&&role==='edit'){
  const symbol=url.searchParams.get('symbol')||'600101';
  return {ok:true,result:{schemaVersion:1,mode:'research-workspace',asOf:sourceAt,researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false,selectedRun:{recordedAt:sourceAt,id:'b'.repeat(64),symbol,name:'合成封存测试股票',tradeDate:'2026-11-13',asOf:sourceAt,provider:'synthetic-archive',priceBasis:'unadjusted',bars:[],
   systems:['十四条','八字口诀','GPT 五策略','Python 三轮'].map(label=>({label,known:2,total:4,support:[{label:'归档时的规则依据'}]}))}}};
 }
 if(p==='/api/research/workspace')return {ok:true,result:{runs:[],total:0,items:[],selectedRun:null,preferences:{revision:0,value:{}},presets:[],timeline:[]}};
 if(p==='/api/learn-status')return {ok:true,status:{counts:{total:0,pending:0,matured:0},operation:{state:'idle'}}};
 if(p==='/api/research/learning-runtime')return {ok:true,result:{mode:'v6-learning-runtime-preflight',configuration:{status:'unconfigured'},overall:'unconfigured',current:{status:'unconfigured'},model:{status:'disabled'},lastRun:null}};
 if(p==='/api/strategy/dashboard')return {ok:true,strategies:state().dashboard.strategies,items:[],snapshotDay:'20261113'};
 if(p==='/api/research/strategy36')return {ok:true,result:{items:[],strategies:[]},items:[],catalog:[]};
 if(p.startsWith('/api/research/'))return {ok:true,result:{items:[],rows:[],records:[],status:'unconfigured',readOnly:true},items:[]};
 return {ok:true,items:[],rows:[],devices:[],requests:[]};
}
const aliases=new Set(['/','/m','/index.html','/mobile.html','/picks.html','/auction-picks.html','/reference-dashboard.html','/research.html','/model-library.html','/v6-studio.html','/v6-matches.html','/v6-research.html','/v6-validation.html','/v6-paper.html','/v6-market-radar.html']);
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 res.setHeader('Cache-Control','no-store');
 if(url.pathname.startsWith('/api/')){
  let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{
   let body;try{body=raw?JSON.parse(raw):null;}catch{body='invalid-json';}
   requests.push({path:url.pathname,query:Object.fromEntries(url.searchParams),method:req.method,body,authorization:req.headers.authorization||''});
   // The normal-browser fixture models a healthy SSE connection. Returning the
   // generic JSON fallback here creates an unintended reconnect/config-read storm.
   // Explicit failure/reconnect cases are exercised by realtime coordination tests.
   if(url.pathname==='/api/stream'){
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store'});
    res.write(': synthetic connected\n\n');
    const pulse=setInterval(()=>res.write(': heartbeat\n\n'),20000);pulse.unref();
    res.once('close',()=>clearInterval(pulse));return;
   }
   res.setHeader('Content-Type','application/json; charset=utf-8');
   if(holdAnalysis&&url.pathname==='/api/analyze'&&url.searchParams.get('code')==='600101'){holdAnalysis=false;heldAnalysisReply=()=>res.end(JSON.stringify({ok:true,code:'600101',privateNote:'late-analysis-A-must-not-paint'}));return;}
   if(holdMarks&&url.pathname==='/api/kline-marks'){holdMarks=false;heldMarksReply=()=>res.end(JSON.stringify({ok:true,items:[{note:'late-marks-wrong-date-must-not-paint'}]}));return;}
   res.end(JSON.stringify(respond(url,req,body)));
  });return;
 }
 try{
  const resource=aliases.has(url.pathname)?'nova/index.html':decodeURIComponent(url.pathname.slice(1));
  const file=path.resolve(publicRoot,resource);
  if(!file.startsWith(publicRoot+path.sep))throw Error('outside root');
  resources.push(url.pathname);
  const ext=path.extname(file);
  res.setHeader('Content-Type',ext==='.css'?'text/css':['.js','.mjs'].includes(ext)?'application/javascript':ext==='.json'?'application/json':ext==='.svg'?'image/svg+xml':'text/html; charset=utf-8');
  res.end(fs.readFileSync(file));
 }catch{res.writeHead(404);res.end();}
});

function automaticResearchRead(entry) {
 const body=entry.body;
 if(entry.method==='POST'&&body){
  if(['/api/research/decision-pipeline','/api/research/live-market'].includes(entry.path))return Object.keys(body).length===0;
  if(entry.path==='/api/research/public-factors')return body.schemaVersion===1&&body.stocks?.length===1;
  if(entry.path==='/api/research/linked-intelligence')return body.schemaVersion===1&&body.stocks?.length===1;
 }
 return entry.method==='POST'&&entry.path==='/api/research/shortline'&&body?.action==='v6:sync'&&
   Number.isSafeInteger(body.revision)&&/^\d{6}$/.test(body.payload?.code||'')&&
   Object.keys(body.payload).every(key=>['code','day'].includes(key))&&
   (!body.payload.day||/^\d{4}-\d{2}-\d{2}$/.test(body.payload.day));
}
async function checkFocusedMoveRetraction(page){
 const result=await page.evaluate(async()=>{
 const {renderOpportunities}=await import('/nova/market.js');
 const t=Date.now(),controller=new AbortController();
 let update;
 const data={tradeDate:'2026-12-17',phase:'morning',checkedAt:t,observed:1,comparable:1,requested:1,count:1,thresholdPct:1,items:[{name:'工程用例',code:'600001',quoteAt:t-14900,quoteSource:'fixture',spanMs:5000,price:11,basePrice:10,risePct:10}]};
 const ctx={state:{trading:true,now:t,fastStockMoves:data},signal:controller.signal,canEdit:false,role:'view',navigate(){},notify(){},readPool:()=>new Promise(()=>{}),onFastMoves(f){update=f;}};
 const view=renderOpportunities({sub:'movement'},ctx);
 document.body.append(view);
 try{
 const box=view.querySelector('[data-fast-stock-moves]');
 const btn=box.querySelector('button');btn.focus();
 await new Promise(r=>setTimeout(r,240));
 const expired=box.innerText.includes('历史观察')&&document.activeElement===box.querySelector('button');
 ctx.fastFrame={servedAt:t+500,trading:true,fastStockMoves:{...data,checkedAt:t+100,items:[],count:0,observed:0,comparable:0}};
 update();const withdrawn=!box.querySelector('button'),unconfirmed=box.innerText.includes('达标数未知');
 ctx.fastFrame.fastStockMoves={...data,count:0,items:[]};update();
 const zero=box.innerText.includes('达到 1% 0 只');
 ctx.fastFrame.fastStockMoves.recentItems=data.items;update();
 box.querySelector('[data-fast-section="recent"] summary').focus();
 ctx.fastFrame.fastStockMoves.recentItems=[];update();
 return {expired,withdrawn,unconfirmed,zero,focusReturned:document.activeElement===box.parentElement.querySelector('summary')};
 }finally{controller.abort();view.remove()}
 });
 assert.deepEqual(result,{expired:true,withdrawn:true,unconfirmed:true,zero:true,focusReturned:true});
}

async function navigate(page,view,sub='') {
 const control=page.locator('[data-fy-route="'+view+'"]:visible').first();
 if(await control.count())await control.click();
 else await page.evaluate(({view,sub})=>{location.hash='#/'+view+(sub?'/'+sub:'');},{view,sub});
 if(sub)await page.evaluate(({view,sub})=>{location.hash='#/'+view+'/'+sub;},{view,sub});
 await page.waitForFunction(view=>location.hash.startsWith('#/'+view),view);
}
async function checkHomeUpdates(page){
 const result=await page.evaluate(async sectorObservation=>{
  const {renderTerminalOverview}=await import('/nova/terminal-workbench.js');
  const callbacks=[],day='2026-11-13',at=Date.parse(day+'T09:25:00+08:00');
  const ctx={state:{trading:false,snapshotDay:day,sectors:[],dashboard:{snapshotDay:day}},
   role:'edit',canEdit:false,onState:fn=>callbacks.push(fn),navigate:()=>{},selectStock:()=>{}};
  const home=renderTerminalOverview(ctx);
  const find=(root,name)=>[...root.querySelectorAll('.fy-home-empty')].find(d=>d.firstElementChild.querySelector('strong')?.textContent===name);
  const emptyLabels=[...home.querySelectorAll('.fy-home-empty:not([open])>summary strong')].map(el=>el.textContent);
  const selected=()=>home.querySelector('.fy-home-tabs [aria-pressed=true]').textContent;
  const refresh=()=>callbacks.forEach(fn=>fn());
  const funds=find(home,'板块资金');funds.open=true;
  const repeat=()=>find(home,'板块资金')===funds&&funds.open;
  const valid={code:'000001',name:'竞价校验样本',day,quoteAt:at,knownAt:at+1000,sealSource:'隔离测试'};
  ctx.state.auctionObservations={day,phase:'matched',items:[{...valid,code:'000002',knownAt:Date.now()+60000},
   {...valid,code:'000003',quoteAt:at-86400000},valid]};
  refresh();
  const available=selected(),codes=[...home.querySelectorAll('.fy-home-opportunity [data-code]')].map(el=>el.dataset.code);
  const stayedOpen=repeat();
  home.querySelector('.fy-home-tabs button').click();
  const chosenFold=find(home.querySelector('.fy-home-opportunity'),'精选');chosenFold.open=true;
  ctx.state.sectorsDay=day;ctx.state.sectors=[{name:'资金校验样本',mainInflow:10000}];refresh();
  const refusedUnproven=repeat()&&!home.querySelector('.fy-reference-flow');
  ctx.state.sectors=[sectorObservation];refresh();
  const restored=!find(home,'板块资金')&&home.querySelector('.fy-reference-funds').textContent.includes('资金校验样本');
  const keptChoice=selected()==='精选'&&chosenFold.open&&chosenFold===find(home.querySelector('.fy-home-opportunity'),'精选');
  ctx.state.sectorsDay='2026-11-12';refresh();
  const staleFold=!!find(home,'板块资金')&&!find(home,'板块资金').open;
  const atTime=time=>Date.parse(day+'T'+time+':00+08:00');
  const phaseTab=(trading,time,nextOpenAt,matchingClock=true)=>{
   const state={trading,now:atTime(time),closeSession:null,marketClock:{day,trading,nextOpenAt},
    auctionObservations:atTime(time)>=atTime('09:25')?
     {day,phase:'matched',items:[{...valid,quoteAt:atTime('09:25'),knownAt:atTime('09:25')+1000}]}:
     {day,phase:'before-match',matchAt:atTime('09:25'),indicative:[{...valid,source:'隔离测试',openPct:1,quoteAt:atTime('09:16'),knownAt:atTime('09:16')}]},
    fastStockMoves:{tradeDate:day,checkedAt:atTime('09:16'),items:[{...valid,source:'隔离测试',spanMs:7000,risePct:1,quoteAt:atTime('09:16')}]}
   };
   // A positive current-session case needs a matching browser clock, too.
   // The new presentation contract correctly rejects stale server phases.
   const RealDate=Date;
   class PhaseClock extends RealDate{static now(){return state.now;}}
   let screen;
   try{if(matchingClock)globalThis.Date=PhaseClock;screen=renderTerminalOverview({...ctx,state,onState:()=>{}});}
   finally{globalThis.Date=RealDate;}
   return [screen.querySelector('.fy-home-stamp').textContent,screen.querySelector('.fy-home-tabs [aria-pressed=true]').textContent];
  };
  return {emptyLabels,available,codes,stayedOpen,refusedUnproven,restored,keptChoice,staleFold,
   auction:phaseTab(true,'09:18',null),session:phaseTab(true,'10:30',null),lunch:phaseTab(false,'12:00',atTime('13:00')),
   staleSession:phaseTab(true,'09:18',null,false)};
 },sectorFixture('资金校验样本',10000));
 for(const name of ['精选','市场情绪','市场环境','板块资金','板块资金排行','市场主线','涨停板分类','收盘与策略精选'])
  assert.ok(result.emptyLabels.includes(name),'collapsed evidence status for '+name);
 assert.deepEqual(result.auction,['集合竞价 · 2026-11-13','竞价引力']);
 assert.deepEqual(result.session,['上午盘中 · 2026-11-13','盘中异动']);
 assert.deepEqual(result.lunch,['午间休市 · 2026-11-13','竞价引力']);
 assert.equal(result.staleSession[0],'交易时段待核验 · 2026-11-13','old server phase cannot become current on a different browser date');
 assert.equal(result.available,'竞价引力');
 assert.deepEqual(result.codes,['000001'],'only a same-day observation already knowable is presented');
 assert.ok(result.stayedOpen&&result.restored&&result.keptChoice&&result.staleFold,'ordinary data updates preserve the disclosure and chosen channel, and show or collapse funds as evidence changes');
 assert.ok(result.refusedUnproven,'a same-day amount without source, unit, method and receipt evidence never becomes a funds ranking');
}

async function verifyMobileShell(page,width){
 if(width>820)return null;
 const result=await page.evaluate(()=>{
  const root=document.documentElement,keys=['--fy-safe-top','--fy-safe-bottom','--fy-safe-left','--fy-safe-right'];
  for(const [i,key]of keys.entries())root.style.setProperty(key,['24px','20px','8px','8px'][i]);
  try{
   const header=document.querySelector('.fy-header'),dock=document.querySelector('.fy-dock');
   const bounds=header.getBoundingClientRect(),bottom=dock.getBoundingClientRect();
   const controls=[...header.querySelectorAll('.fy-actions button'),...dock.querySelectorAll('button')].map(button=>{
    const r=button.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return {width:r.width,height:r.height,top:r.top,bottom:r.bottom,hit:!!hit&&button.contains(hit)};
   });
   return {headerTop:bounds.top,headerPadding:parseFloat(getComputedStyle(header).paddingTop),
    dockPadding:parseFloat(getComputedStyle(dock).paddingBottom),dockBottom:bottom.bottom,
    viewportHeight:innerHeight,controls,overflow:root.scrollWidth-innerWidth};
  }finally{for(const key of keys)root.style.removeProperty(key);}
 });
 assert.ok(result.headerTop>=-1&&result.headerPadding>=24&&result.dockPadding>=20,'emulated environment insets reserve real layout space');
 assert.ok(result.overflow<=1&&result.dockBottom<=result.viewportHeight+1,'safe-area simulation keeps shell in viewport');
 assert.equal(result.controls.length,9,'all four top and five dock actions remain accessible');
 for(const item of result.controls)assert.ok(item.width>=44&&item.height>=44&&item.hit&&item.top>=0&&item.bottom<=result.viewportHeight+1,'unobstructed touch target '+JSON.stringify(item));
 return result;
}
async function verifyProductReading(page,selector,label,minimum=1){
 const result=await page.locator(selector).evaluateAll(nodes=>{
  const luminance=color=>{
   const v=color.match(/^rgb\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*\)$/);
   if(!v)return null;
   const [r,g,b]=v.slice(1).map(Number).map(x=>{const t=x/255;return t<=.04045?t/12.92:((t+.055)/1.055)**2.4});
   return .2126*r+.7152*g+.0722*b;
  };
  return nodes.filter(n=>n.textContent.trim()&&n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden').map(n=>{
   const fg=getComputedStyle(n).color;
   let bg=null;
   for(let p=n;p;p=p.parentElement){
    const style=getComputedStyle(p);
    if(style.backgroundImage!=='none'){break;}
    if(luminance(style.backgroundColor)!==null){bg=style.backgroundColor;break;}
    if(style.backgroundColor!=='rgba(0, 0, 0, 0)'&&style.backgroundColor!=='transparent')break;
   }
   const a=luminance(fg),b=bg===null?null:luminance(bg);
   return {tag:n.tagName,text:n.textContent.trim().slice(0,60),contrast:a===null||b===null?null:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
  });
 });
 assert.ok(result.length>=minimum,label+' must exercise real rendered text');
 assert.ok(result.every(r=>r.contrast!==null&&r.contrast>=4.5),label+' reading contrast: '+JSON.stringify(result));
 return result;
}
const geometryFailures=[];
async function geometry(page,label){
 const result=await page.evaluate(()=>{
  const visible=node=>{const r=node.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(node).visibility!=='hidden';};
  const ids=[...document.querySelectorAll('[id]')].map(n=>n.id);
  const brand=[...document.querySelectorAll('.fy-product-brand,.fy-header .fy-brand')].find(visible);
  return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,
   duplicateIds:ids.filter((id,i)=>ids.indexOf(id)!==i),
   docks:[...document.querySelectorAll('.fy-dock')].filter(visible).length,
   iframeCount:document.querySelectorAll('iframe').length,
   oldShells:document.querySelectorAll('.vx-shell,.vx-sidebar,.workspace-header,#vx-dashboard').length,
   offenders:[...document.querySelectorAll('body *')].filter(visible).map(node=>({tag:node.tagName,cls:typeof node.className==='string'?node.className:'svg',right:node.getBoundingClientRect().right,width:node.getBoundingClientRect().width})).filter(node=>node.right>innerWidth+1).slice(0,15),
   reviewOverflow:[...document.querySelectorAll('[data-close-review] *')].filter(visible)
    .filter(node=>node.getBoundingClientRect().right>innerWidth+1).slice(0,10)
    .map(node=>({tag:node.tagName,className:node.className,right:node.getBoundingClientRect().right})),
   brand:brand?.innerText||'',
   brandBox:(()=>{const r=brand?.getBoundingClientRect();return r?{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}:null;})()};
 });
 // Keep the real route-level contrast evidence even if another assertion fails.
 const contrast=await page.evaluate(collectTextContrast);
 fs.writeFileSync(path.join(output,'fayo-contrast-'+label.replace(/[^\p{L}\p{N}_.-]/gu,'_')+'.json'),JSON.stringify({label,scope:'visible HTML text on resolvable solid surfaces; SVG, images, gradients and composited backgrounds require review',...contrast},null,2));
 const surfaceFailures=contrast.surfaceProfiles.filter(row=>row.status==='fail');
 if(contrast.fail||surfaceFailures.length)geometryFailures.push({label,reason:'text-contrast',solidFailures:contrast.fail,surfaceFailures});
 try{
 assert.ok(result.scrollWidth<=result.width+1,label+' never clips content horizontally: '+JSON.stringify(result));
 assert.deepEqual(result.duplicateIds,[],label+' has no duplicate identities');
 assert.equal(result.iframeCount,0,label+' does not embed a previous page');
 assert.equal(result.oldShells,0,label+' does not retain the previous shell');
 assert.match(result.brand,/(?=.*绯曜)(?=.*FAYO)/is,label+' the approved V6 product brand is visible');
 assert.ok(result.brandBox&&result.brandBox.top>=-1&&result.brandBox.left>=0&&result.brandBox.right<=result.width+1&&result.brandBox.height>0,label+' new brand mark and name stay in the visible header: '+JSON.stringify(result.brandBox));
 }catch(error){geometryFailures.push({label,reason:'route-geometry',message:error.message});}
 return result;
}
const primaryProducts={
 '市场':['home','决策首页'],'选股':['picks','智能选股'],'持仓':['portfolio','资产持仓'],
 '推送':['notice','资讯与推送'],'复盘':['evolution','复盘与进化']
};
async function openPrimary(page,label){
 const desktop=page.locator('.fy-reference-topnav [data-workspace-tab="'+label+'"]');
 if(await desktop.isVisible()){await desktop.click();return;}
 const [id,name]=primaryProducts[label],dock=page.locator('.fy-dock');
 if(!await dock.isVisible()){await page.locator('.fy-product-sidebar [data-product="'+id+'"]').click();return;}
 const shortcut=dock.locator('[data-product="'+id+'"]');
 if(await shortcut.count())await shortcut.click();
 else{
  await dock.getByRole('button',{name:'更多',exact:true}).click();
  await page.getByRole('dialog',{name:'全部中心'}).locator('a[data-product="'+id+'"]').click();
 }
}
async function checkWorkspaceTabs(page,width){
 const tabs=page.locator('.fy-reference-topnav');
 const labels=await tabs.locator('[data-workspace-tab]').evaluateAll(nodes=>nodes.map(node=>node.dataset.workspaceTab));
 assert.deepEqual(labels,['市场','选股','持仓','推送','复盘']);
 // A deep link has no click that would bring its button into view for us.
 for(const [route,productTitle] of [['lab/shortline-pressure','AI 研究与因子'],['settings/release','运维与安全']]){
  await page.evaluate(path=>{location.hash='#/'+path;},route);
  await page.waitForFunction(path=>document.querySelector('.fy-workspace-nav [aria-current]')?.dataset.workspaceRoute===path,route);
  assert.equal(await page.locator('.fy-product-title h1').innerText(),productTitle,'deep link names the current product workspace');
  assert.ok(await page.locator('.fy-workspace-nav').isVisible(),'the active subpage navigation is visible');
  for(const strip of [...(await tabs.isVisible()?[tabs]:[]),page.locator('.fy-workspace-nav')]){
   assert.equal(await strip.evaluate(nav=>{
    const area=nav.getBoundingClientRect(),tab=nav.querySelector('[aria-current]').getBoundingClientRect();
    return tab.left>=area.left-1&&tab.right<=area.right+1;
   }),true,width+'px deep link reveals the active tab for '+route);
  }
 }
 const security=page.locator('[data-workspace-route="settings/security"]');
 await security.focus();await security.press('Enter');
 await page.waitForFunction(()=>document.querySelector('.fy-workspace-nav [aria-current]')?.dataset.workspaceRoute==='settings/security');
 assert.ok(await security.evaluate(node=>node===document.activeElement),'switching within a workspace keeps keyboard focus');
 const home=page.locator('.fy-dock [data-product="home"]');
 if(await home.isVisible()){
  await home.click();
  await page.waitForFunction(()=>document.querySelector('.fy-reference-shell').dataset.workspace==='首页');
  assert.equal(await home.getAttribute('aria-current'),'page','the mobile dock highlights home after returning');
 }
 const grouped=[];
 for(const [label,branch] of [...labels.map(label=>[label,null]),['复盘','lab/strategies'],['市场','pulse/sectors']]){
  const openParent=async()=>{
   await openPrimary(page,label);
   const [id,title]=primaryProducts[label];
   await page.locator('.fy-product-title').getByRole('heading',{name:title,exact:true}).waitFor();
   const active=page.locator('.fy-product-nav a[data-product="'+id+'"]:visible,.fy-dock button[data-product="'+id+'"]:visible');
   if(await active.count())assert.equal(await active.first().getAttribute('aria-current'),'page');
   if(branch)await page.locator('[data-workspace-route="'+branch+'"]').click();
   await page.waitForFunction(value=>document.querySelector('.fy-reference-topnav [aria-current]')?.dataset.workspaceTab===value&&
    !!document.querySelector('.fy-main>:not(.fy-loading)'),label);
  };
  await openParent();
  assert.equal(await tabs.locator('[data-current="true"]').count(),1);
  assert.equal(await tabs.locator('[data-current="true"]').getAttribute('data-workspace-tab'),label);
  assert.doesNotMatch(await page.locator('.fy-main').innerText(),/该工作空间暂时未能打开/);
  await geometry(page,'workspace-'+label+'-'+width);
  await page.screenshot({path:path.join(output,'workspace-'+label+'-'+width+'.png'),fullPage:false});
  if(label==='市场'&&!branch){
   await verifyProductReading(page,'.fy-home-climate :is(h3,p,strong,b,small),.fy-home-risk-facts :is(h3,p,strong,b,small)','market sentiment and risk '+width,3);
   const risk=page.locator('.fy-home-risk-facts'),card=await risk.elementHandle();
   phase='radar-refresh';
   await page.evaluate(()=>window.dispatchEvent(new Event('online')));
   await risk.getByText('7 只',{exact:true}).waitFor();
   assert.ok(await card.evaluate(node=>node.isConnected),'market updates keep the existing risk container');
   phase='normal';
  }
  if(branch==='pulse/sectors'){
   await page.locator('[data-workspace-route="pulse/market-overview"]').click();
   const summary=page.getByText('查看四大指数原始回执',{exact:true});
   const evidence=page.locator('details').filter({has:summary});
   const count=requests.filter(r=>r.path==='/api/reference-indexes').length;
   await summary.click();await evidence.locator('.fy-index-receipt-row').getByText('上证指数',{exact:true}).waitFor();
   assert.match(await evidence.locator('[role="status"]').innerText(),/腾讯行情 · 1 个指数有原始报价 · 取回于/);
   await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/state')),page.evaluate(()=>window.dispatchEvent(new Event('online')))]);
   assert.ok(await evidence.evaluate(node=>node.open),'the raw receipt stays open through state refresh');
   assert.equal(requests.filter(r=>r.path==='/api/reference-indexes').length,count+1,'a state tick reuses the opened receipt');
   phase='normal';
  }
  const nav=page.locator('.fy-workspace-nav');
  const routes=await nav.locator('[data-workspace-route]').evaluateAll(nodes=>nodes.map(node=>node.dataset.workspaceRoute));
  assert.equal(new Set(routes).size,routes.length,'each destination appears once within '+label);
  if(await nav.isVisible()){
   for(const child of routes){
    if(!await nav.locator('[data-workspace-route="'+child+'"]').count())await openParent();
    await nav.locator('[data-workspace-route="'+child+'"]').click();
    await page.waitForFunction(value=>location.hash==='#/'+value&&
     document.querySelector('.fy-workspace-nav [aria-current="page"]')?.dataset.workspaceRoute===value&&
     !!document.querySelector('.fy-main>:not(.fy-loading)'),child);
    assert.equal(await page.locator('.fy-main').getAttribute('data-fy-current-route'),child,'visible workspace records the actual destination');
    assert.ok(['lab/strategies','settings/channels','opportunities/scan'].includes(child)||await tabs.locator('[data-current="true"]').getAttribute('data-workspace-tab')===label);
    assert.doesNotMatch(await page.locator('.fy-main').innerText(),/该工作空间暂时未能打开/);
    if(child==='assets/paper'){
     await page.getByRole('img',{name:'模拟账户已实现收益曲线'}).waitFor();
     assert.match(await page.locator('.fy-observed-line figcaption').first().innerText(),/345.67/);
    }
    if(child==='inbox/all')await page.getByText(/私密飞书 · 配置状态待核验/).waitFor();
    if(child==='lab/strategies'){
     const rules=page.locator('.fy-strategy-workbenches>section').first();
     await rules.getByText('合成封存测试股票',{exact:false}).first().waitFor();
     assert.equal(await rules.getByText('2 / 4 项有证据',{exact:true}).count(),4);
     assert.equal(await page.locator('.fy-main input[type="file"]:visible').count(),0);
    }
    if(child==='pulse/market-overview'){
     await page.locator('.fy-market-workspace .fy-market-detail-grid').waitFor();
     await verifyProductReading(page,'.fy-market-workspace .fy-market-detail-grid :is(h2,h3,p,strong,b,small)','market sentiment and risk '+width,3);
     await page.screenshot({path:path.join(output,'market-reading-'+width+'.png'),fullPage:false});
    }
    if(child==='opportunities/ranked'){
     await verifyProductReading(page,'.fy-system-picks .fy-view-heading>div>p','picks source caption '+width);
    }
    if(child==='pulse/review'){
     await page.locator('.fy-close-phase>strong').waitFor();
     await verifyProductReading(page,'.fy-close-review .fy-close-phase>strong','close phase badge '+width);
     await verifyProductReading(page,'.fy-close-review .fy-close-phase>p,.fy-close-review .fy-close-links>a','close source reading '+width,0);
    }
    await geometry(page,'workspace-'+child+'-'+width);
   }
  }
  grouped.push({label,routes});
 }
 return grouped;
}
const runChecks=async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 const report=[];
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  // Prove that the audit does not declare inaccessible/unknown text as passing.
  const contrastFixture=await browser.newPage();
  try{
   await contrastFixture.setContent('<body style="background:white;color:black"><p style="color:#111">readable</p><p style="color:#aaa">low contrast</p><p style="color:#777;font-size:24px">large</p><p style="background:linear-gradient(white,black)">manual review</p><button disabled>disabled</button><input style="color:black;background:white" placeholder="fixture"></body>');
   const audit=await contrastFixture.evaluate(collectTextContrast);
   assert.ok(audit.pass>=2&&audit.fail>=1&&audit.unresolved>=1&&audit.exempt>=1,'contrast collector distinguishes pass, fail, unresolved and exempt: '+JSON.stringify(audit));
   assert.ok(audit.failExamples.some(x=>x.threshold===4.5&&x.ratio<4.5));
   assert.ok(audit.unresolvedReasons['image-or-gradient']>=1);
   fs.writeFileSync(path.join(output,'fayo-contrast-collector-fixture.json'),JSON.stringify(audit,null,2));
   // Actual production cascade on shared solid reading surfaces.
   await contrastFixture.setContent('<body><div class="fayo-app fy-product-shell"><main class="fy-main"><section class="fy-panel"><dl class="fy-detail-grid"><div><dt>字段</dt><dd>数值</dd></div></dl><dl class="fy-facts"><div><dt>来源</dt><dd>原回执</dd></div></dl><div class="fy-risk-statuses"><span>证据未知</span></div><a href="#fixture">原始资料</a><p class="fy-decision-coverage">原样本范围</p><div class="fy-advanced"><p>原操作说明</p></div></section><section class="fy-panel fy-close-review"><div class="fy-close-kpis"><article class="fy-close-kpi"><span>统计范围</span><strong>10</strong><small>原始时点</small></article></div><dl class="fy-close-facts"><div><dt>证据</dt><dd>原记录</dd></div></dl><section class="fy-close-watch"><h3>观察</h3><p class="fy-muted">历史证据</p><strong class="fy-positive">+1%</strong><strong class="fy-negative">-1%</strong><section class="fy-panel"><dl class="fy-detail-grid"><div><dt>核验</dt><dd>原依据</dd></div></dl><a href="#fixture">详情</a></section></section></section><div class="fy-stock-grid"><button class="fy-stock-card"><span class="fy-score-ring"><small>评分</small></span><b class="fy-positive">+1%</b><b class="fy-negative">-1%</b></button></div></main></div></body>');
   for(const file of ['fayo.css','product-shell.css','decision-brief.css'])await contrastFixture.addStyleTag({path:path.join(publicRoot,'nova',file)});
   const colors=await contrastFixture.evaluate(collectTextContrast);
   fs.writeFileSync(path.join(output,'fayo-contrast-shared-surfaces-fixture.json'),JSON.stringify(colors,null,2));
   assert.ok(colors.pass>=20&&colors.fail===0&&colors.unresolved===0,'shared solid reading surfaces must meet contrast thresholds: '+JSON.stringify(colors));
   const palettes=await contrastFixture.evaluate(()=>{
    const rgb=s=>s.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number);
    return [...document.querySelectorAll('.fy-positive,.fy-negative')].every(el=>{const [r,g,b]=rgb(getComputedStyle(el).color);return el.matches('.fy-positive')?r>g&&r>b:g>r&&g>b;});
   });
   assert.equal(palettes,true,'both surface palettes retain A-share red rise and green fall');
   // Real cascade regression for remaining market and closing reading surfaces.
   await contrastFixture.setContent("<body><div class=\"fayo-app fy-reference-shell fy-product-shell\"><main class=\"fy-main\"><section class=\"fy-panel\"><article class=\"fy-item\"><h3>来源</h3><dl class=\"fy-facts\"><div><dt>交易日</dt><dd>原记录</dd></div></dl><p class=\"fy-muted\">原证据</p><span class=\"fy-positive\">+1%</span><span class=\"fy-negative\">-1%</span></article></section><section class=\"fy-market-workspace\"><div class=\"fy-overview-six\"><article><h3>市场环境</h3><strong>原判断</strong><small>原时点</small></article></div><button class=\"fy-button secondary\"><span class=\"fy-market-count\"><small>候选</small><strong>10</strong></span></button><section class=\"fy-panel\"><div class=\"fy-climate\"><strong>50%</strong><span>市场宽度</span></div></section></section><div class=\"fy-reference-home\"><div class=\"fy-terminal-panels\"><section class=\"fy-section fy-panel\"><div class=\"fy-reference-rank-head\"><small>排名</small><small>涨停样本</small></div><div class=\"fy-terminal-line\"><strong>题材</strong><span>1只</span><small>未知高度</small></div><div class=\"fy-terminal-flow\"><span>板块</span><span class=\"fy-terminal-bar\"></span><strong class=\"fy-negative\">-1</strong></div><p class=\"fy-terminal-hint\">原证据</p></section></div></div><div class=\"fy-close-review\"><div class=\"fy-close-grid\"><section class=\"fy-panel\" data-review-section=\"mood\"><div class=\"fy-close-phase\"><strong>原阶段</strong><p>原依据</p></div><div class=\"fy-close-level-title\"><strong>首板</strong><small>原样本</small></div><p class=\"fy-close-gap\">缺失证据</p></section></div></div></main></div></body>");
   for(const file of ['fayo.css','product-shell.css','decision-brief.css'])await contrastFixture.addStyleTag({path:path.join(publicRoot,'nova',file)});
   const marketColors=await contrastFixture.evaluate(collectTextContrast);
   fs.writeFileSync(path.join(output,'fayo-contrast-market-reading-fixture.json'),JSON.stringify(marketColors,null,2));
   assert.ok(marketColors.pass>=20&&marketColors.fail===0&&marketColors.unresolved===0,'market and closing solid reading surfaces must meet contrast thresholds: '+JSON.stringify(marketColors));
   const marketPalettes=await contrastFixture.evaluate(()=>[...document.querySelectorAll('.fy-positive,.fy-negative')].every(el=>{const [r,g,b]=getComputedStyle(el).color.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number);return el.matches('.fy-positive')?r>g&&r>b:g>r&&g>b;}));
   assert.equal(marketPalettes,true,'market evidence retains A-share red rise and green fall');


   await contrastFixture.setContent('<body style="background:#fff"><p style="color:white;background:linear-gradient(0deg,rgb(10,20,30),rgb(20,30,40))">bright on dark</p><p style="color:#182333;background:linear-gradient(0deg,rgb(10,20,30),rgb(20,30,40))">dark on dark</p><p style="color:#333;background:linear-gradient(0deg,white,black)">crossing</p><p style="color:white;background:rgba(20,20,20,.94);backdrop-filter:blur(10px)">bounded backdrop</p><svg><text x="0" y="15">tick</text></svg></body>');
   const profiles=(await contrastFixture.evaluate(collectTextContrast)).surfaceProfiles;
   for(const expected of ['pass','fail','unresolved'])assert.ok(profiles.some(p=>p.base==='opaque-gradient'&&p.status===expected));
   assert.ok(profiles.some(p=>p.base==='bounded-filtered-backdrop'&&p.status==='pass'));
   assert.ok(profiles.some(p=>p.kind==='svg-text'&&p.status==='unresolved'));
  }finally{await contrastFixture.close();}
  const origin='http://127.0.0.1:'+server.address().port;
  const widths=process.env.FAYO_UI_WIDTHS?process.env.FAYO_UI_WIDTHS.split(',').map(Number) :[320,390,402,768,1366,1920];
  for(const width of widths){
   phase='normal';role='edit';
   const context=await browser.newContext({
    viewport:{width,height:width===402?874:width<500?900:1000},
    deviceScaleFactor:width===402?3:1,isMobile:width===402,hasTouch:width===402,
    serviceWorkers:'block'
   });
   await context.addInitScript(()=>{localStorage.setItem('qd_device','fayo-synthetic-session');localStorage.setItem('qd_role','edit');});
   const page=await context.newPage(),errors=[],external=[];
   page.on('pageerror',error=>errors.push(error.message));
   await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin!==origin){external.push(url.href);return route.abort();}return route.continue();});
   const before=requests.length,entryStarted=performance.now();
   const streamRequest=page.waitForRequest(request=>new URL(request.url()).pathname==='/api/stream').catch(()=>null);
   // The fixture must settle both initial GETs and post-connect authority
   // reconciliation before measuring navigation-specific network effects.
   // Keep the strict leadership path/method assertion below unchanged.
   let stateReads=0,configReads=0;
   const startupState=page.waitForResponse(r=>r.ok()&&r.request().method()==='GET'&&new URL(r.url()).pathname==='/api/state'&&++stateReads===2).catch(()=>null);
   const startupConfig=page.waitForResponse(r=>r.ok()&&r.request().method()==='GET'&&new URL(r.url()).pathname==='/api/config'&&++configReads===2).catch(()=>null);
   await page.goto(origin+(width<500?'/m':'/'));
   await page.locator('.fy-header').waitFor({state:'visible'});
   await page.locator('.fy-product-title').getByRole('heading',{name:'决策首页',exact:true}).waitFor();
   assert.equal(await page.title(),'决策首页 · 绯曜 FAYO');
   const entryReadyMs=Math.round(performance.now()-entryStarted);
   // Exercise the actual shared control, including dynamically mounted and
   // unmarked native details. Remove the isolated fixture before screenshots.
   if(width===390||width===1366||width===1440){
    const plain=page.getByRole('button',{name:'普通模式',exact:true}),pro=page.getByRole('button',{name:'专业模式',exact:true});
    assert.equal(await plain.getAttribute('aria-pressed'),'true');
    await page.evaluate(()=>{
     const holder=document.createElement('section');holder.id='fy-reading-mode-isolated-fixture';
     for(const [id,marked] of [['fy-test-professional',true],['fy-test-risk',false]]){
      const details=document.createElement('details'),summary=document.createElement('summary');
      details.id=id;summary.textContent=id;details.append(summary,document.createTextNode('isolated original evidence'));
      if(marked)details.dataset.fyProfessional='true';else details.open=true;
      holder.append(details);
     }
     document.getElementById('fayo-content').append(holder);
    });
    const marked=page.locator('#fy-test-professional'),risk=page.locator('#fy-test-risk');
    await page.waitForFunction(()=>document.getElementById('fy-test-professional')?.open===false);
    await pro.click();assert.equal(await pro.getAttribute('aria-pressed'),'true');
    await page.waitForFunction(()=>document.getElementById('fy-test-professional')?.open===true);
    assert.equal(await risk.evaluate(node=>node.open),true);
    await plain.click();await page.waitForFunction(()=>document.getElementById('fy-test-professional')?.open===false);
    assert.equal(await risk.evaluate(node=>node.open),true);
    assert.equal(await marked.textContent(),'fy-test-professionalisolated original evidence');
    await page.evaluate(()=>{const n=document.getElementById('fy-test-risk');n.dataset.fyProfessional='true';});
    await page.waitForFunction(()=>document.getElementById('fy-test-risk')?.open===false);
    await pro.click();await page.waitForFunction(()=>document.getElementById('fy-test-risk')?.open===true);
    await page.evaluate(()=>{const n=document.getElementById('fy-test-risk');delete n.dataset.fyProfessional;});
    await plain.click();assert.equal(await risk.evaluate(node=>node.open),true,'removed passive marker must not close ordinary risk content');
    await page.evaluate(()=>document.getElementById('fy-reading-mode-isolated-fixture')?.remove());
   }
   const shellTouch=await verifyMobileShell(page,width);
   const visibleBrand=page.locator('.fy-product-brand:visible,.fy-header .fy-brand:visible');
   assert.equal(await visibleBrand.count(),1);
   assert.match(await visibleBrand.innerText(),/(?=.*绯曜)(?=.*FAYO)/is);
   assert.equal(await visibleBrand.getAttribute('href'),'#/pulse/overview');
   await page.locator('.fy-home-opportunity .fy-home-stock').first().waitFor({state:'visible'});
   if(width===320||width===390){
    // Deliberately enlarge the actual brand text and all visible stock facts.
    // This is a CSS reflow test, not a physical mobile accessibility certificate.
    const enlarged=await page.evaluate(()=>{
     const elements=[document.querySelector('.fy-header .fy-brand strong'),...document.querySelectorAll('.fy-home-stock :is(strong,.fy-home-pick-source,.fy-home-pick-why,.fy-home-pick-score)')].filter(Boolean);
     const previous=elements.map(node=>[node,node.style.fontSize]);
     for(const node of elements)node.style.fontSize=parseFloat(getComputedStyle(node).fontSize)*2+'px';
     const brand=document.querySelector('.fy-header .fy-brand strong').getBoundingClientRect(),header=document.querySelector('.fy-header').getBoundingClientRect();
     const result={fits:brand.top>=header.top-1&&brand.bottom<=header.bottom+1&&brand.right<=innerWidth+1,scroll:document.documentElement.scrollWidth,width:innerWidth};
     for(const [node,font]of previous)node.style.fontSize=font;
     return result;
    });
    assert.ok(enlarged.fits&&enlarged.scroll<=enlarged.width+1,'large text retains complete header and cards: '+JSON.stringify(enlarged));
   }
   if(width===390){
    // Resize the actual Chromium layout viewport while editing. This models
    // the resize branch of keyboard geometry only, not the physical OS IME.
    const normal=page.viewportSize();
    const stockSearch=page.getByRole('button',{name:'搜索股票与功能',exact:true});
    assert.match(await stockSearch.innerText(),/搜股票/,'the original search control has a visible stock label');
    assert.equal(await stockSearch.isVisible(),true,'stock search has a visible text entry on mobile');
    assert.ok((await stockSearch.boundingBox()).height>=44,'stock search retains a touch-sized target');
    await stockSearch.click();
    const dialog=page.getByRole('dialog',{name:'全局搜索'}),input=dialog.locator('input').first();
    await input.focus();await page.setViewportSize({width,height:440});
    await page.waitForFunction(()=>document.documentElement.dataset.fyKeyboard==='open');
    assert.equal(await page.locator('.fy-dock').isVisible(),false,'the dock yields to the editable visible viewport');
    const bounds=await dialog.boundingBox();
    assert.ok(bounds&&bounds.y>=-1&&bounds.y+bounds.height<=441,'search stays within the reduced visible height');
    await page.setViewportSize(normal);await input.press('Escape');
    await page.waitForFunction(()=>!document.documentElement.dataset.fyKeyboard);
    assert.equal(await page.locator('.fy-dock').isVisible(),true,'navigation returns after keyboard-sized obstruction');
   }
   // Actual rendered stock facts must occupy independent rows, not the old shared grid-row:3.
   const evidence=page.locator('.fy-home-opportunity .fy-home-stock-evidence:visible').first();
   if(!await evidence.evaluate(el=>el.open))await evidence.locator(':scope>summary').click();
   const factGeometry=await page.locator('.fy-home-stock:has(.fy-home-stock-evidence[open]):visible').evaluateAll(cards=>cards.flatMap(card=>{
    const lines=[...card.querySelectorAll(':scope > .fy-home-stock-evidence > .fy-home-pick-source,:scope > .fy-home-stock-main > .fy-home-pick-why')].map(n=>n.getBoundingClientRect()).filter(r=>r.height>0);
    return lines.slice(1).map((r,i)=>({previousBottom:lines[i].bottom,top:r.top,previousRight:lines[i].right,left:r.left}));
   }));
   assert.ok(factGeometry.length>0,'fixture exercises multiple stock facts');
   for(const r of factGeometry)assert.ok(r.top>=r.previousBottom-1||r.left>=r.previousRight-1,'stock facts overlap at '+width+'px '+JSON.stringify(r));
   await page.evaluate(()=>scrollTo(0,0));
   if(width<=820){
    // Headless Chromium has zero native iOS insets. Inject nonzero values to
    // exercise the same production CSS, without claiming a real iPhone test.
    const safe=await page.evaluate(()=>{
     const root=document.documentElement;
     root.style.setProperty('--fy-safe-top','47px');root.style.setProperty('--fy-safe-bottom','34px');
     const header=document.querySelector('.fy-header').getBoundingClientRect();
     const buttons=[...document.querySelectorAll('.fy-header .fy-actions button')].map(el=>{
      const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height,
       hit:el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};
     });
     const dock=[...document.querySelectorAll('.fy-dock button')].map(el=>el.getBoundingClientRect().bottom);
     const view={width:innerWidth,height:innerHeight,headerBottom:header.bottom,buttons,dock};
     root.style.removeProperty('--fy-safe-top');root.style.removeProperty('--fy-safe-bottom');
     return view;
    });
    assert.ok(safe.buttons.length>=4,'all header actions present');
    for(const b of safe.buttons)assert.ok(b.top>=47&&b.bottom<=safe.headerBottom+1&&b.left>=-1&&b.right<=safe.width+1&&b.width>=44&&b.height>=44&&b.hit,'header action is not safe or clickable at '+width+'px '+JSON.stringify(safe));
    assert.ok(safe.dock.every(y=>y<=safe.height-34+1),'bottom gesture region remains clear at '+width+'px');
   }
   const diagnostics=page.locator('.fy-topbar-status');
   await diagnostics.click();
   const deployment=page.getByRole('link',{name:'部署交接文档',exact:true});
   assert.equal(await deployment.getAttribute('href'),'https://github.com/solviq87-cpu/v6-stock-system/blob/dev/DEPLOYMENT.md');
   assert.equal(await deployment.getAttribute('rel'),'noopener noreferrer');
   const deploymentBox=await deployment.boundingBox();
   assert.ok(deploymentBox&&deploymentBox.y>=0&&deploymentBox.y+deploymentBox.height<=page.viewportSize().height,'editor opens the deployment guide from the first screen at '+width);
   await diagnostics.click();
   const stream=await streamRequest;
   assert.ok(stream,'the authenticated workspace requests its state stream');
   const streamResponse=await stream.response();
   assert.ok(streamResponse?.ok()&&/^text\/event-stream\b/i.test(streamResponse.headers()['content-type']||''),'normal browser fixture establishes a real SSE response');
   assert.equal(stream.headers()['x-qd-token'],'fayo-synthetic-session','stream also authenticates when the gateway owns Authorization');
   assert.ok(await startupState,'initial connection reconciles full state');
   assert.ok(await startupConfig,'initial connection reconciles protected configuration');
   assert.ok(!new URL(stream.url()).searchParams.has('token'),'stream credentials stay in headers');
   assert.equal(await page.locator('.fy-nav [data-fy-route]').count(),5,'five entirely new primary workspaces');

   if(width===402)await checkHomeUpdates(page);
   const focusTexts=await page.locator('.fy-terminal-priority').allTextContents();
   assert.equal(focusTexts.length,4,'overview answers market, opportunity, risk and next-action questions');
   assert.match(focusTexts[0],/最近交易日快照/,'closed-market snapshot must not be called live');
   assert.match(focusTexts[1],/复盘明细 3 条/,'opportunity count is sourced from the retained review');
   assert.match(focusTexts[2],/原始报价须逐股核验/,'matched totals do not certify live prices');
   assert.match(focusTexts[3],/查看机会证据/,'next action opens research, not a trade');
   const moreResearch=page.locator('.fy-home-research > summary');
   assert.equal(await page.locator('.fy-home-research').evaluate(e=>e.open),false);
   await moreResearch.click();
   const secondaryDetails=page.locator('details.fy-terminal-quick');
   assert.equal(await secondaryDetails.evaluate(element=>element.open),false,'secondary business tools begin collapsed');
   await secondaryDetails.locator('summary').click();
   assert.equal(await secondaryDetails.locator('.fy-terminal-shortcuts button').count(),12,
    'all original business quick routes remain available through disclosure');
   await secondaryDetails.locator('summary').click();
   assert.equal(await secondaryDetails.evaluate(element=>element.open),false,
    'business disclosure closes without altering permissions or route');

   await moreResearch.click();
   // The disclosure interaction may scroll the page. Capture the actual first fold,
   // not a convenient mid-page viewport that silently misses the key decisions.
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
   await page.waitForFunction(()=>Math.abs(window.scrollY)<1);
   assert.equal(await page.title(),'决策首页 · 绯曜 FAYO');
   assert.equal(await page.locator('meta[name="frontend-revision"]').getAttribute('content'),'integration-audit-20261126-2');
   const featured=page.locator('.fy-home-featured');
   assert.equal(await featured.locator('button:visible').count(),3);
   assert.deepEqual(await featured.locator('article.fy-home-stock[data-code]').evaluateAll(nodes=>nodes.map(n=>n.dataset.code)),stocks.slice(0,3).map(x=>x.code));
   assert.match(await featured.innerText(),/系统精选 · 3 只/);
   await featured.locator('button').nth(2).click();
   const symbolLens=page.getByRole('dialog',{name:'股票研究面板'});
   await symbolLens.getByRole('heading',{name:'分时走势'}).waitFor();
   await symbolLens.getByRole('img',{name:'原始分时价格'}).waitFor();
   await symbolLens.getByText('所属题材 · 隔离测试题材').waitFor();
   await symbolLens.locator('.fy-drawer-summary').getByText(/近期公告/).waitFor();
   assert.match(await symbolLens.locator('.fy-drawer-title').innerText(),/600103/);
   await page.keyboard.press('Escape');
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
   if(width<=820)assert.deepEqual(await page.locator('.fy-dock button:visible span').allTextContents(),['指挥','市场','选股','雷达','更多']);
   const summary=page.locator('.fy-home-layout [data-card-id="risk"] [data-risk-summary]');
   const headlineRisk=summary.locator('[data-risk-root="rule/maxGrossExposurePct"]');
   await headlineRisk.waitFor({state:'visible'});
   assert.equal(await headlineRisk.getAttribute('data-risk-id'),riskFixture('pool').risks.find(r=>r.rootCauseId==='rule/maxGrossExposurePct').id);
   assert.equal(await headlineRisk.getAttribute('data-risk-level'),'3');
   assert.match(await headlineRisk.innerText(),/动作被阻止|原风险门禁限制新增敞口/);
   assert.match(await summary.innerText(),/无法评估/,'missing inputs stay unknown in the same homepage summary');
   const metrics=await geometry(page,'pulse-'+width);
   const brief=page.locator('.fy-research-workbench');
   assert.deepEqual(await brief.locator('.fy-brief-overview .fy-brief-tile-label').allTextContents(),['市场行情','板块强弱','参与条件','模拟持仓风险']);
   assert.equal(await brief.locator('.fy-brief-watch li').count(),3);
   assert.deepEqual(await brief.locator('.fy-brief-accounts .fy-brief-tile-label').allTextContents(),['确认成交持仓','模拟账本','私密通知','行情来源']);
   const regions=await page.locator('.fy-home-layout').evaluate(home=>{
    const box=el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,width:r.width};};
    return {headings:[...home.querySelectorAll('.fy-home-section')].map(el=>el.getAttribute('aria-label')),
     market:box(home.querySelector('.fy-home-market')),opportunity:box(home.querySelector('.fy-home-opportunity')),
     risk:box(home.querySelector('.fy-home-risk')),more:box(home.querySelector('.fy-home-research')),
     decision:box(home.querySelector('.fy-decision-board')),weather:box(home.querySelector('.fy-decision-weather')),
     quoteStrip:box(home.querySelector('.fy-top-quote-strip')),opportunityCard:box(home.querySelector('[data-card-id="opportunity"]')),riskCard:box(home.querySelector('[data-card-id="risk"]')),
     indices:[...home.querySelectorAll('.fy-home-indices .fy-index-cell')].map(box),
     sourceCount:home.querySelectorAll('.fy-home-research .fy-terminal-stat').length,
     up:getComputedStyle(home.querySelector('.fy-overview-index.fy-positive')).color,
     down:getComputedStyle(home.querySelector('.fy-overview-index.fy-negative')).color};
   });
   fs.writeFileSync(path.join(output,'fayo-layout-'+width+'.json'),JSON.stringify(regions,null,2));
   assert.deepEqual(regions.headings.sort(),['大盘一眼看','今日机会','风险与持仓'].sort());
   assert.equal(regions.indices.length,3);
   assert.ok(regions.indices.every(b=>b.top===regions.indices[0].top&&b.width>70));
   assert.equal(regions.sourceCount,8);
   assert.ok(regions.quoteStrip.bottom<=regions.opportunityCard.top&&regions.more.top>=regions.riskCard.bottom);
   if(width>=1150)assert.equal(regions.opportunityCard.top,regions.riskCard.top);
   else assert.ok(regions.opportunityCard.bottom<=regions.riskCard.top);
   assert.ok(regions.decision.top>=0&&regions.weather.bottom<page.viewportSize().height-50,'current decision and market weather are visible on the first screen');
   const rgb=v=>v.match(/\d+/g).slice(0,3).map(Number);
   const [rr,rg]=rgb(regions.up),[gr,gg]=rgb(regions.down);
   assert.ok(rr>rg&&gg>gr,'index quotes retain red-up / green-down semantics');
   if(width>=1360){
    const rail=await page.evaluate(()=>{
     const nav=document.querySelector('.fy-product-sidebar');
     const main=document.querySelector('.fy-main');
     const a=nav.getBoundingClientRect(),b=main.getBoundingClientRect();
     return {position:getComputedStyle(nav).position,left:a.left,right:a.right,width:a.width,
      mainLeft:b.left,navLinks:nav.querySelectorAll('[data-product]').length};
    });
    assert.equal(rail.position,'fixed');
    assert.ok(rail.width>0&&rail.left===0&&rail.right<=rail.mainLeft+1,'visible product sidebar and main content do not overlap');
    assert.equal(rail.navLinks,19,'the full editor product catalog is reachable from the sidebar');
   }
   await page.screenshot({path:path.join(output,'fayo-pulse-'+width+'.png'),fullPage:false});
   if(width===390||width===1440){
    const beforePicks=requests.length;
    await page.getByRole('button',{name:'查看全部推荐 →',exact:true}).click();
    await page.getByRole('heading',{name:'系统精选',exact:true}).waitFor();
    const selected=page.locator('[aria-label="系统精选股票"]');
    await selected.locator('[data-code="600101"]').waitFor();
    assert.equal(await page.locator('.fy-workspace-nav button').first().textContent(),'系统精选');
    const pick=selected.locator('[data-code="600101"]');
    assert.match(await pick.locator('[data-sector-leadership="early-spread"]').textContent(),/先封后扩散/);
    await pick.click();
    const lens=page.getByRole('dialog',{name:'股票研究面板'});
    await lens.getByRole('button',{name:'查看完整校验'}).waitFor();
    assert.match(await lens.locator('.fy-drawer-shortline').innerText(),/暂缓开仓/);
    const beforeLeadership=requests.length;
    await lens.getByRole('button',{name:'带动性',exact:true}).click();
    const panel=lens.locator('[data-leadership-panel]');
    assert.match(await panel.innerText(),/本股首封 09:25:00.*晚于本股 4 只/);
    assert.match(await panel.innerText(),/财联社同日收录 · 本股已收录 · 同业 1 \/ 4 只/);
    await panel.getByText('查看随后封板的同业',{exact:true}).click();
    assert.match(await panel.locator('ul').innerText(),/合成同业1 601101 · 09:31:05/);
    const unexpectedLeadershipReads=requests.slice(beforeLeadership).filter(entry=>!['/api/state','/api/kline'].includes(entry.path)||entry.method!=='GET');
    assert.deepEqual(unexpectedLeadershipReads.map(({path,method})=>({path,method})),[],
     'stock leadership reads the shared state and never starts an additional scan (paths/methods only)');
    await lens.locator('.fy-tabs').evaluate(tabs=>{tabs.scrollLeft=0;});
    await page.screenshot({path:path.join(output,'fayo-leadership-'+width+'.png'),fullPage:false});
    await lens.getByRole('button',{name:'关闭股票研究面板'}).click();
    await page.locator('.fy-toast').waitFor({state:'hidden'});
    phase='system-picks-refresh';
    await page.getByRole('button',{name:'刷新结果',exact:true}).click();
    await selected.locator('[data-code="600199"]').waitFor();
    assert.equal(await pick.locator('[data-sector-leadership="pending"]').count(),0,'an unverified sector inference is omitted from the pick');
    assert.doesNotMatch(await pick.innerText(),/待评估/);
    assert.match(await page.locator('[data-system-picks-read-time]').textContent(),/最近读取 \d/);
    assert.equal(await page.locator('.fy-toast').isVisible(),false,'system pick refresh reports inline without covering the results');
    assert.ok(requests.slice(beforePicks).some(entry=>entry.path==='/api/state'&&entry.method==='GET'));
    assert.ok(!requests.slice(beforePicks).some(entry=>['/api/quant-picks','/api/intraday-strong','/api/refresh'].includes(entry.path)),
     'opening and refreshing system picks only reads the shared state');
    const pickSearch=page.getByRole('searchbox',{name:'筛选股票池'});
    await pickSearch.fill('fixture-no-matching-symbol');
    await page.getByText('当前筛选未取得策略精选',{exact:true}).waitFor();
    assert.match(await page.locator('.fy-system-picks-meta').innerText(),/系统精选 · 0 只/);
    await pickSearch.fill('');
    phase='picks-unverified';
    await page.getByRole('button',{name:'刷新结果',exact:true}).click();
    await page.getByText('尚无可确认的策略精选',{exact:true}).waitFor();
    assert.match(await page.locator('.fy-system-picks-meta').innerText(),/系统精选 · 待核验/);
    phase='normal';
    await page.getByRole('button',{name:'刷新结果',exact:true}).click();
    await selected.locator('[data-code="600101"]').waitFor();
    await checkFocusedMoveRetraction(page);
    await navigate(page,'opportunities','movement');
    const fastMoves=page.locator('[data-fast-stock-moves]');
    await fastMoves.waitFor({state:'visible'});
    assert.match(await fastMoves.innerText(),/有效报价 8 \/ 12 只 · 可比较 5 只/);
    assert.match(await fastMoves.innerText(),/\+1\.65% \/ 8 秒/);
    assert.match(await fastMoves.innerText(),/历史观察/);
    const moveSummary=page.getByText('重点股 · 近一分钟涨速',{exact:true});
    await moveSummary.click();await fastMoves.waitFor({state:'hidden'});
    await moveSummary.click();await fastMoves.waitFor({state:'visible'});
    const fresh=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/fast-stock-moves');
    await fresh;
    await fastMoves.locator('[data-fast-read-time]').waitFor();
    await fastMoves.getByText('采集质量与限流',{exact:true}).click();
    assert.match(await fastMoves.innerText(),/中位 1\.5 秒/);
    await fastMoves.getByText(/该快照前的近期异动/).click();
    const hit=fastMoves.getByRole('button',{name:'合成光谱3 600103'});
    await hit.click();
    await lens.locator('[data-detail-tab="evidence"]').click();
    assert.match(await lens.innerText(),/近一分钟异动/);
    assert.match(await lens.innerText(),/涨停原因/);
    await lens.getByRole('button',{name:'关闭股票研究面板'}).click();
    await page.locator('.fy-toast').waitFor({state:'hidden'});
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.screenshot({path:path.join(output,'fayo-fast-stock-moves-'+width+'.png'),fullPage:false});
    await navigate(page,'pulse','overview');
    await page.locator('.fy-reference-home').waitFor();
   }
   assert.match(await page.locator('.fy-reference-account-values').innerText(),/100,000\.00/);
   await moreResearch.click();
   const fundPanel=page.locator('.fy-reference-funds');
   await fundPanel.getByRole('button',{name:'资金流出榜',exact:true}).click();
   await fundPanel.locator('.fy-reference-flow .fy-negative').waitFor({state:'visible'});
   assert.match(await fundPanel.locator('.fy-reference-flow').innerText(),/合成材料/);
   await fundPanel.getByRole('button',{name:'资金流入榜',exact:true}).click();
   await fundPanel.locator('.fy-reference-flow .fy-positive').waitFor({state:'visible'});
   assert.match(await fundPanel.locator('.fy-reference-flow').innerText(),/合成能源/);
   // User-provided first reference: real dedicated daily-review route, same data and session.
   const beforeReview=requests.length;
   await navigate(page,'pulse','review');
   const closeReview=page.locator('[data-close-review]');
   await closeReview.waitFor({state:'visible'});
   assert.match(await closeReview.locator('h1').innerText(),/A 股收盘复盘/);
   assert.equal(await closeReview.locator('[data-review-section]').count(),6,'all six review cards are present');
   await closeReview.getByText('0 只可晋级',{exact:true}).waitFor();
   assert.equal(await closeReview.locator('[data-review-section="mood"] .fy-close-kpi').count(),7);
   const columns=await closeReview.locator('.fy-close-grid').evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length);
   assert.equal(columns,width>780?2:1,'the review card grid is active in ordinary browser mode');
   const metricColumns=await closeReview.locator('.fy-close-kpis').evaluate(node=>getComputedStyle(node).gridTemplateColumns.split(' ').length);
   assert.equal(metricColumns,width<=450?2:width<=780?3:width<=1120?4:7,'market cards follow viewport-aware columns');

   await closeReview.getByRole('combobox',{name:'复盘交易日'}).selectOption('2026-11-12');
   await closeReview.locator('.fy-close-level button').nth(27).waitFor();
   assert.equal(await closeReview.locator('.fy-close-level button').count(),28,'the archive preserves the full sourced pool');
   assert.match(await closeReview.locator('[data-review-section="mood"]').innerText(),/28 \/ 9/);
   assert.doesNotMatch(await closeReview.locator('[data-review-section="mood"]').innerText(),/退潮|合成能源/);
   await geometry(page,'close-review-'+width);
   await page.screenshot({path:path.join(output,'fayo-reference-review-'+width+'.png'),fullPage:true});
   await closeReview.locator('.fy-close-level').getByRole('button',{name:'归档合成1',exact:true}).click();
   let reason=closeReview.locator('[data-reason-selected]');
   await reason.getByText('合成归档依据甲',{exact:true}).waitFor();
   assert.match(await reason.innerText(),/09:36:24/);
   await closeReview.locator('.fy-close-level').getByRole('button',{name:'归档合成2',exact:true}).click();
   await reason.getByText('合成归档依据乙',{exact:true}).waitFor();
   const seats=closeReview.locator('[data-review-section="seats"]');
   await seats.getByRole('button',{name:'机构专用',exact:true}).click();
   assert.equal(await seats.locator('li').count(),4);
   assert.doesNotMatch(await seats.locator('li').allTextContents().then(rows=>rows.join('')),/深股通专用/);
   const reviewDate=closeReview.getByRole('combobox',{name:'复盘交易日'});
   returnRetainedReview=false;
   await reviewDate.selectOption('cloud');
   await closeReview.locator('[data-reason-selected]').getByText('合成同日原版理由',{exact:true}).waitFor();
   assert.match(await closeReview.locator('[data-review-section="mood"]').innerText(),/50\.0%/);
   assert.match(await closeReview.locator('[data-review-section="ladder"]').innerText(),/合成光谱2/);
   assert.doesNotMatch(await closeReview.locator('[data-review-section="ladder"]').innerText(),/盛剑科技/);
   await closeReview.locator('.fy-close-level').getByRole('button',{name:'合成光谱1',exact:true}).click();
   assert.equal(await closeReview.locator('[data-reason-selected]').evaluate(node=>node===document.activeElement),true);
   returnRetainedReview=true;
   await page.evaluate(()=>window.dispatchEvent(new Event('online')));
   await closeReview.locator('[data-reason-selected]').getByText('合成同日源端更新的理由',{exact:true}).waitFor();
   await closeReview.locator('[data-retained-review]').waitFor();
   assert.match(await closeReview.locator('[data-retained-review]').innerText(),/涨停池、北向成交/);
   assert.equal(await closeReview.locator('[data-reason-selected]').evaluate(node=>node===document.activeElement),true,
    'same-day recovery retains the selected reason and its keyboard focus');
   returnRetainedReview=false;
   if(width===390||width===1366){
    phase='close-outage';
    const cold=await context.newPage();
    await cold.goto(origin+'/#/pulse/review');
    await cold.locator('.fy-close-status').filter({hasText:'2026-11-12 · 已存收盘 · 正在补采 2026-11-13'}).waitFor();
    assert.equal(await cold.locator('.fy-close-level button').count(),28);
    phase='normal';
    await cold.evaluate(()=>window.dispatchEvent(new Event('online')));
    await cold.locator('[data-reason-selected]').getByText('合成同日原版理由',{exact:true}).waitFor();
    assert.equal(await cold.locator('.fy-close-level button').count(),1);
    await cold.close();await page.bringToFront();
   }
   await closeReview.locator('.fy-close-more > summary').click();
   await closeReview.locator('.fy-reference-review-footer').waitFor();
   assert.equal(await closeReview.locator('.fy-reference-review-footer .fy-reference-mini-module').count(),6,
    'existing research shortcuts remain available');
   const reviewStats=closeReview.locator('.fy-close-more .fy-terminal-stats');
   if(width<=430){
    const boxes=await reviewStats.locator('.fy-terminal-stat').evaluateAll(cards=>cards.map(card=>{
     const rect=card.getBoundingClientRect();return {top:rect.top,width:rect.width};
    }));
    assert.equal(boxes[0].top,boxes[2].top,'phone review groups the total, first and continued counts on row one');
    assert.ok(boxes[0].width>boxes[1].width*1.8&&boxes[3].top>boxes[0].top,'the total card is wide and the other four counts are below: '+JSON.stringify(boxes));
   }
   const filters=page.locator('.fy-reference-review-filters');
   await filters.getByRole('button',{name:'首板 3',exact:true}).click();
   assert.equal(await filters.getByRole('button',{name:'首板 3',exact:true}).getAttribute('aria-pressed'),'true');
   await filters.getByRole('button',{name:'有开板记录 0',exact:true}).click();
   await page.getByText('该筛选下暂无复盘记录',{exact:true}).waitFor({state:'visible'});
   await filters.getByRole('button',{name:'全部 3',exact:true}).click();
   assert.equal(await closeReview.locator('.fy-close-more .fy-terminal-mobile-stock').count(),3);
   if(width===390||width===1440){
    const stock=closeReview.locator('.fy-close-more').getByRole('button',{name:'合成光谱1 600101',exact:true}).filter({visible:true});
    await stock.click();
    const lens=page.getByRole('dialog',{name:'股票研究面板'});
    await lens.getByRole('button',{name:'带动性',exact:true}).click();
    assert.match(await lens.locator('[data-sector-leadership="early-spread"]').innerText(),/先封后扩散/);
    await lens.getByRole('button',{name:'关闭股票研究面板'}).click();
   }
   await closeReview.locator('.fy-close-more > summary').click();
   const reviewWrites=requests.slice(beforeReview).filter(r=>r.method!=='GET');
   assert.ok(reviewWrites.every(r=>automaticResearchRead(r)&&r.body.payload.code==='600101')&&reviewWrites.length<=1,
    'only the opened stock can archive a shortline observation; review navigation does not trade, scan, push or mutate accounts');
   await navigate(page,'pulse','overview');
   await page.locator('.fy-home-market').waitFor({state:'visible'});
   if(width===402){
    const initial=await page.evaluate(()=>({width:innerWidth,dpr:devicePixelRatio,scroll:scrollY,
     indexTop:document.querySelector('.fy-home-indices').getBoundingClientRect().top,
     dock:getComputedStyle(document.querySelector('.fy-dock')).position}));
    assert.equal(initial.width,402);assert.equal(initial.dpr,3);assert.ok(initial.scroll>=0,'return navigation preserves the prior reading position');
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    const firstWeather=await page.locator('.fy-decision-weather').boundingBox();
    assert.ok(firstWeather.y+firstWeather.height<page.viewportSize().height*.7,'today’s decision weather remains in the first screen');
    assert.equal(initial.dock,'fixed');
    if(!await moreResearch.evaluate(element=>element.parentElement.open))await moreResearch.click();
    const restoredHomeDetails=page.locator('.fy-reference-home-details > summary');
    if(!await restoredHomeDetails.evaluate(element=>element.parentElement.open))await restoredHomeDetails.click();
    assert.ok(await page.locator('.fy-terminal-mobile-stock:visible').count()>=3);
    assert.equal(await page.locator('.fy-terminal-desktop-table').isVisible(),false);
    await moreResearch.click();
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
    await page.setViewportSize({width:402,height:714});
    await geometry(page,'iphone17pro-safari-compact-402x714');
    await page.screenshot({path:path.join(output,'iphone17pro-402x714.png'),fullPage:false});
    await page.setViewportSize({width:874,height:402});
    await geometry(page,'iphone17pro-landscape-874x402');
    await page.screenshot({path:path.join(output,'iphone17pro-landscape-874x402.png'),fullPage:false});
    await page.setViewportSize({width:402,height:874});
    await moreResearch.click();
    phase='coverage-gap';
    await page.locator('.fy-header button[aria-label="刷新云端数据"]').click();
    await page.waitForFunction(()=>document.querySelector('[data-focus="risk"]')?.textContent.includes('源端覆盖不完整'));
    assert.match(await page.locator('[data-focus="risk"]').innerText(),/37|33/,'source mismatch is never presented as a verified total');
    assert.match(await page.locator('[data-focus="next"]').innerText(),/核对复盘缺口/,'missing upstream members changes the next step to review');
    phase='normal';
    await page.locator('.fy-header button[aria-label="刷新云端数据"]').click();
    await page.waitForFunction(()=>document.querySelector('[data-focus="risk"]')?.textContent.includes('原始报价须逐股核验'));
   }
   await navigate(page,'opportunities','quant');
   await page.waitForFunction(()=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===8);
   assert.equal(await page.locator('.fy-main h1').innerText(),'量化候选');
   assert.equal(await page.title(),'智能选股 · 绯曜 FAYO');
   if(width<=700){
    const positions=await page.getByRole('navigation',{name:'常用卡片'}).getByRole('button').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().top));
    assert.ok(positions.length===4&&positions[0]===positions[1]&&positions[2]===positions[3]&&positions[0]<positions[2],'four mobile shortcuts fit into two rows');
   }
   assert.equal(await page.locator('.fy-stage-chip').count(),3,'all three workflow stage counts remain visible');
   assert.equal(await page.locator('.fy-pool-column').count(),1,'only populated stages consume card space');
   assert.equal(await page.locator('.fy-pool-column .fy-empty').count(),0,'empty stage panels never push actual opportunities below the fold');
   assert.match(await page.locator('.fy-main').innerText(),/2026[-/]11[-/]13/,'Friday source date remains visible');
   assert.equal(await page.locator('img[src="x"]').count(),0,'provider names are text, never executable markup');
   assert.equal(await page.evaluate(()=>window.fayoInjected),undefined,'provider strings cannot execute');
   await geometry(page,'opportunities-'+width);
   await page.locator('.fy-toast').waitFor({state:'hidden'});
   await page.screenshot({path:path.join(output,'fayo-opportunities-'+width+'.png'),fullPage:false});

   const originCard=page.locator('.fy-stock-card[data-code="600101"]').first();
   await page.getByRole('searchbox',{name:'筛选股票池',exact:true}).focus();
   await originCard.evaluate(node=>node.click()); // Touch browsers can activate a card without focusing it.
   const drawer=page.locator('.fy-stock-drawer');
   await drawer.waitFor({state:'visible'});
   await drawer.locator('[data-stock-facts="600101"]').waitFor({state:'visible'});
   assert.match(await drawer.locator('[data-stock-facts="600101"]').innerText(),/开盘[\s\S]*最高[\s\S]*最低[\s\S]*收盘/,'returned daily fields are usable without a decision package');
   assert.doesNotMatch(await drawer.locator('.fy-drawer-summary').innerText(),/待核验 · 暂时回避|等待后台核验|原记录尚未返回/,'missing decision fields do not replace available daily facts with repeated defaults');
   const conclusionPresentation=await page.evaluate(async()=>{
    const {conclusionBar}=await import('/nova/decision-view.mjs'),now=Date.now(),day=new Date(now+28800000).toISOString().slice(0,10),code='600101';
    const conclusion={authority:'fayo-decision-center',schemaVersion:1,code,day,asOf:now,label:'回避',reason:'隔离验证：真实风险依据必须保留',evidence:[{label:'风险',known:true,text:'隔离原风险记录'}]};
    const known=conclusionBar({code,conclusion},{day,now}),missing=conclusionBar({code},{day,now});
    return {known:known.textContent,knownState:known.dataset.conclusion,missing:missing.textContent,missingState:missing.dataset.conclusion};
   });
   assert.equal(conclusionPresentation.knownState,'回避');assert.match(conclusionPresentation.known,/真实风险依据必须保留/);
   assert.equal(conclusionPresentation.missingState,'unknown');assert.doesNotMatch(conclusionPresentation.missing,/回避/);
   await drawer.evaluate(node=>node.scrollTop=0);
   await page.screenshot({path:path.join(output,'fayo-stock-facts-'+width+'.png'),fullPage:false});
   assert.equal(await drawer.locator('.fy-drawer-quote strong').innerText(),'11.11');
   if(width===402){
    await originCard.evaluate(node=>{window.poolCardBeforeQuotePoll=node;});
    await page.waitForResponse(r=>r.url().endsWith('/api/state'));
    assert.equal(await originCard.evaluate(node=>node===window.poolCardBeforeQuotePoll&&node.isConnected),true);
    assert.equal(await drawer.locator('.fy-drawer-quote strong').innerText(),'11.11',
     'rereading the same dashboard observation keeps the selected pool quote');
   }
   const beforeQuoteChecks=requests.filter(entry=>entry.path==='/api/quote-cross-check').length;
   await drawer.locator('.fy-chart svg').waitFor({state:'visible'});
   assert.match(await drawer.locator('.fy-quote-time').innerText(),/2026[-/]11[-/]13/,'drawer preserves original provider date');
   assert.match(await drawer.locator('.fy-quote-time').innerText(),/isolated-browser-contract/,'drawer shows original provider');
   assert.match(await drawer.locator('.fy-quote-time').innerText(),/历史/,'old prices are explicitly historical');
   assert.deepEqual(await drawer.locator('[data-period]').evaluateAll(nodes=>nodes.map(n=>n.dataset.period)),['5m','15m','30m','60m','day','week','month','year']);
   const priorPages=requests.filter(r=>r.path==='/api/kline').length;
   await drawer.getByRole('button',{name:'加载更早的历史',exact:true}).click();
   await page.waitForTimeout(80);
   assert.ok(requests.filter(r=>r.path==='/api/kline').length>priorPages,'older history reads actual service pages');
   for(const period of ['month','year','day']){
    await drawer.locator('[data-period="'+period+'"]').click();
    assert.equal(await drawer.locator('[data-period="'+period+'"]').getAttribute('aria-pressed'),'true','period selection is explicit');
    await drawer.locator('.fy-chart svg').waitFor({state:'visible'});
   }
   assert.ok(requests.some(r=>r.path==='/api/kline'&&r.query.end),'history pagination uses an older-date boundary');
   // Drive the real state-refresh listener while focus is inside the drawer.
   // The same stock button stays connected while the quote updates behind the drawer.
   await originCard.evaluate(node=>{window.drawerOriginBeforeRefresh=node;});
   await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/state')),page.evaluate(()=>document.querySelector('button[aria-label="刷新云端数据"]').click())]);
   assert.equal(await originCard.evaluate(node=>node===window.drawerOriginBeforeRefresh&&node.isConnected),true);
   await drawer.locator('[data-detail-tab="evidence"]').click();
   assert.equal(await drawer.locator('.fy-drawer-quote strong').innerText(),'12.30');
   assert.match(await drawer.innerText(),/仅此选股池保存的合成依据/,'cloud refresh cannot swap the selected pool evidence for the homepage row');
   assert.equal(requests.filter(entry=>entry.path==='/api/quote-cross-check').length,beforeQuoteChecks,'shared refresh cannot start public quotation checks');
   await drawer.locator('[data-detail-tab="sources"]').click();
   await drawer.getByRole('button',{name:'核对报价',exact:true}).click();
   await drawer.getByText(/来源价格或时点有冲突/).waitFor();
   assert.ok(requests.some(entry=>entry.path==='/api/quote-cross-check'&&entry.method==='POST'&&entry.query.code==='600101'));
   await drawer.getByRole('button',{name:'读取推送避险状态',exact:true}).click();
   await drawer.getByText(/利空命中 1 条，暂停推荐/).waitFor();
   assert.match(await drawer.innerText(),/板块 合成能源/);
   await drawer.locator('[data-detail-tab="replay"]').click();
   const replayBefore=requests.length;
   await drawer.getByRole('button',{name:'读取联动回放',exact:true}).click();
   await drawer.getByRole('img',{name:'个股板块指数同期价格变动与事件时间轴'}).waitFor();
   await drawer.getByRole('button',{name:/\d{4}-\d\d-\d\d 证据/}).click();
   await drawer.getByText(/隔离合成新闻标记/).waitFor();
   assert.match(await drawer.innerText(),/历史只读/);
   assert.ok(requests.slice(replayBefore).some(r=>r.path==='/api/research/evidence-workbench'&&r.query.symbol==='600101'&&r.method==='GET'));
   assert.ok(!requests.slice(replayBefore).some(r=>r.method==='POST'&&r.path==='/api/research/evidence-workbench'));
   await drawer.locator('[data-detail-tab="chart"]').click();
   await page.screenshot({path:path.join(output,'fayo-stock-lens-'+width+'.png'),fullPage:false});
   await drawer.press('Escape');
   assert.equal(await drawer.isVisible(),false,'Escape closes the stock research panel');
   assert.equal(await originCard.evaluate(node=>document.activeElement===node),true,'focus returns to the selected opportunity');
   // Drive an ordinary polling cycle after Escape. The board may repaint, but
   // the focused button must stay connected and continue to open the latest evidence.
   await originCard.evaluate(node=>{
    window.focusedStockAfterEscape=node;window.boardBeforeBackgroundPoll=node.closest('.fy-pool-board');
   });
   await page.waitForResponse(r=>r.url().endsWith('/api/state'));
   await page.waitForFunction(()=>window.boardBeforeBackgroundPoll.isConnected&&document.activeElement===window.focusedStockAfterEscape);
   assert.equal(await originCard.evaluate(node=>node===window.focusedStockAfterEscape&&node===document.activeElement),true,
    'background polling retains the exact focused stock button');
   await originCard.evaluate(node=>{window.drawerOriginAfterClose=node;});
   await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/state')),page.evaluate(()=>document.querySelector('button[aria-label="刷新云端数据"]').click())]);
   await page.waitForFunction(()=>window.drawerOriginAfterClose?.isConnected===true);
   assert.equal(await originCard.evaluate(node=>document.activeElement===node),true,'the next list refresh preserves the restored stock focus');
   if(width===1366){
    await originCard.click();
    await drawer.locator('[data-detail-tab="marks"]').click();
    await drawer.getByLabel('标记交易日',{exact:true}).fill('2026-11-12');
    holdMarks=true;
    const pendingMarks=page.waitForRequest(request=>new URL(request.url()).pathname==='/api/kline-marks');
    await drawer.getByRole('button',{name:'读取原始标记',exact:true}).click();
    await pendingMarks;
    for(let retry=0;retry<20&&!heldMarksReply;retry++)await new Promise(resolve=>setTimeout(resolve,5));
    assert.equal(typeof heldMarksReply,'function');
    await drawer.getByLabel('标记交易日',{exact:true}).fill('2026-11-13');
    heldMarksReply();heldMarksReply=null;
    await page.waitForTimeout(60);
    assert.doesNotMatch(await drawer.textContent(),/late-marks-wrong-date-must-not-paint/,'changing the date invalidates in-flight signal marks');
    await drawer.locator('[data-detail-tab="analysis"]').click();
    holdAnalysis=true;
    const pendingTab=page.waitForRequest(request=>new URL(request.url()).pathname==='/api/analyze');
    await drawer.getByRole('button',{name:'读取分析',exact:true}).click();
    await pendingTab;
    for(let retry=0;retry<20&&!heldAnalysisReply;retry++)await new Promise(resolve=>setTimeout(resolve,5));
    assert.equal(typeof heldAnalysisReply,'function');
    await drawer.locator('[data-detail-tab="company"]').click();
    heldAnalysisReply();heldAnalysisReply=null;
    await page.waitForTimeout(60);
    assert.match(await drawer.innerText(),/公司原始公告/,'late diagnosis does not paint over a newly selected evidence tab');
    assert.doesNotMatch(await drawer.innerText(),/late-analysis-A-must-not-paint/);
    await drawer.press('Escape');
    await originCard.click();
    await drawer.locator('[data-detail-tab="analysis"]').click();
    holdAnalysis=true;
    const analyzing=page.waitForRequest(request=>new URL(request.url()).pathname==='/api/analyze');
    await drawer.getByRole('button',{name:'读取分析',exact:true}).click();
    await analyzing;
    for(let retry=0;retry<20&&!heldAnalysisReply;retry++)await new Promise(resolve=>setTimeout(resolve,5));
    assert.equal(typeof heldAnalysisReply,'function','diagnosis response is held independently of UI selection');
    await drawer.press('Escape');
    await page.locator('.fy-stock-card[data-code="600102"]').first().click();
    await drawer.locator('.fy-chart svg').waitFor({state:'visible'});
    heldAnalysisReply();heldAnalysisReply=null;
    await page.waitForTimeout(60);
    assert.match(await drawer.locator('.fy-drawer-title').innerText(),/600102/,'late A diagnosis cannot replace selected B');
    assert.equal(await drawer.locator('.fy-chart svg').isVisible(),true,'late A diagnosis cannot replace B chart');
    assert.doesNotMatch(await drawer.innerText(),/late-analysis-A-must-not-paint/,'late private analysis is discarded');
    await drawer.press('Escape');
   }
   const search=page.getByRole('searchbox',{name:'筛选股票池'});
   await search.fill('合成光谱1');
   assert.equal(await page.locator('.fy-pool-board .fy-stock-card').count(),1,'pool search actually filters its cards');
   await search.fill('');
   assert.equal(await page.locator('.fy-pool-board .fy-stock-card').count(),8);

   // A completed empty scope is authoritative, including during closed sessions.
   // Legal historical references come from the server, never browser resurrection.
   phase='empty';
   await page.getByRole('button',{name:'刷新云端数据',exact:true}).click();
   await page.waitForTimeout(100);
   if(width<=650){
    const refresh=await page.getByRole('button',{name:'读取最新结果',exact:true}).boundingBox();
    const recompute=await page.getByRole('button',{name:'盘中重算本池',exact:true}).boundingBox();
    assert.ok(refresh&&recompute&&refresh.y+refresh.height<=recompute.y,'reading results stays clear of intraday recomputation');
   }
   await page.getByRole('button',{name:'读取最新结果',exact:true}).click();
   await page.waitForTimeout(100);
   assert.equal(await page.locator('.fy-pool-board .fy-stock-card').count(),0,'authoritative empty replies cannot revive old Friday cards');
   assert.match(await page.locator('.fy-snapshot').innerText(),/2026[-/]11[-/]15/,'the banner uses the current server scope and does not relabel old rows');
   assert.match(await page.locator('.fy-main').innerText(),/原始交易日 2026[-/]11[-/]13/,'empty scope uses the actual completed scan date, separately from the server session banner');
   assert.match(await page.locator('.fy-main').innerText(),/当前范围已完成筛选，0只/,'complete scope receipt is visible in ordinary mode');
   phase='normal';
   for(const view of ['lab','assets','settings','pulse']){
    await navigate(page,view);
    await page.waitForTimeout(40);
    await geometry(page,view+'-'+width);
   }
   await navigate(page,'assets','ledger');
   await page.waitForFunction(()=>document.querySelector('.fy-main')?.textContent.includes('88,888.88'));
   assert.match(await page.locator('.fy-main').innerText(),/600101/,'ledger reads authoritative accounting.positions');
   assert.match(await page.locator('.fy-main').innerText(),/345\.67/,'ledger reads authoritative realizedPnl');
   const ledgerText=await page.locator('.fy-main').innerText();
   const ledgerParity={positionCode:ledgerText.includes('600101'),authoritativeCash:ledgerText.includes('88,888.88'),realizedPnl:ledgerText.includes('345.67')};
   // Real mounted ledger, not a substitute DOM. Verify readability as well as geometry.
   const ledgerReading=await page.evaluate(()=>{
    const host=document.querySelector('.fy-operations[data-operations-sub="ledger"]');
    const panels=[...host.querySelectorAll('.fy-panel>.fy-section-heading')].filter(n=>n.querySelector('h2')&&n.querySelector('p'));
    const luminance=color=>{
     const values=(color.match(/[0-9.]+/g)||[]).slice(0,3).map(Number);
     if(values.length!==3)return NaN;
     const [r,g,b]=values.map(n=>{const x=n/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4});
     return .2126*r+.7152*g+.0722*b;
    };
    const ratio=(fg,bg)=>{const a=luminance(fg),b=luminance(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
    const headings=panels.map(n=>{
     const h=n.querySelector('h2'),p=n.querySelector('p');
     return {contrast:ratio(getComputedStyle(p).color,getComputedStyle(n.parentElement).backgroundColor),
      stacked:p.getBoundingClientRect().top>=h.getBoundingClientRect().bottom-1};
    });
    const links=[...host.querySelectorAll('.fy-table td>.fy-button.text')].map(b=>ratio(getComputedStyle(b).color,getComputedStyle(b.parentElement).backgroundColor));
    const metrics=[...host.querySelectorAll('.fy-metric>strong')].map(n=>({value:n.textContent,contained:n.scrollWidth<=n.clientWidth+1}));
    return {headings,links,metrics};
   });
   assert.ok(ledgerReading.headings.length>0&&ledgerReading.links.length>0&&ledgerReading.metrics.length>0,'real ledger content exercised');
   assert.ok(ledgerReading.headings.every(x=>x.contrast>=4.5&&(width>650||x.stacked)),'ledger caption readable and mobile title not squeezed');
   assert.ok(ledgerReading.links.every(x=>x>=4.5),'ledger stock links readable on light table');
   assert.ok(ledgerReading.metrics.every(x=>x.contained),'ledger full monetary values contained, not clipped');
   await page.screenshot({path:path.join(output,'fayo-ledger-'+width+'.png'),fullPage:false});
   if(width===390){
    await navigate(page,'inbox','all');
    const article=page.locator('.fy-news-item').filter({hasText:'合成周末公告继续更新'});
    await article.getByText('直接关联',{exact:true}).waitFor();
    await article.getByText('板块间接关联（1 只）',{exact:true}).click();
    phase='news-refresh';
    await page.getByRole('button',{name:'刷新资讯',exact:true}).click();
    await page.getByText('合成刷新后的新公告',{exact:true}).waitFor();
    await article.getByRole('button',{name:'合成光谱2 · 合成能源',exact:true}).click();
    phase='normal';
    await drawer.locator('.fy-drawer-title').getByText(/600102/).waitFor();
    await drawer.press('Escape');
   }
   const workspaces=width===390||width===1366?await checkWorkspaceTabs(page,width):null;
   if(width===390||width===1366){
    // Actual native shell: failed /api/state must not clear an independently
    // readable configuration or force the user to re-enter any credential.
    await page.route('**/api/settings/feishu',r=>r.fulfill({status:200,contentType:'application/json',headers:{'Cache-Control':'no-store'},body:JSON.stringify({ok:true,revision:4,public:{configured:true},private:{configured:true}})}));
    await navigate(page,'inbox','push');
    await page.getByText('私密推送 · 已配置',{exact:true}).waitFor();
    await page.getByText('主推送 · 已配置',{exact:true}).waitFor();
    await page.route('**/api/state',r=>r.abort('failed'));
    const failed=page.waitForEvent('requestfailed',{predicate:r=>new URL(r.url()).pathname==='/api/state'});
    await page.locator('.fy-header button[aria-label="刷新云端数据"]').click();await failed;
    await page.getByText('私密推送 · 已配置',{exact:true}).waitFor();
    await page.getByText('主推送 · 已配置',{exact:true}).waitFor();
    await page.unroute('**/api/state');await page.unroute('**/api/settings/feishu');
   }
   const browsing=requests.slice(before);
   const quoteChecks=browsing.filter(r=>r.path==='/api/quote-cross-check');
   assert.equal(quoteChecks.length,1,'the independent quote comparison requires one explicit request');
   const mutations=browsing.filter(r=>r.method!=='GET'&&!automaticResearchRead(r)&&!(r.path==='/api/research/order-account'&&['read','audit'].includes(r.body?.action))&&!(r.path==='/api/research/paper-account'&&r.body?.action==='read')&&!['/api/online/beat','/api/quote-cross-check'].includes(r.path));
   assert.deepEqual(mutations,[],'normal navigation never submits account, scan, publish or notification actions');
   // A five-second background GET may revoke access before a manual click can
   // start. Wait for the actual authorization gate instead of clicking a
   // button that correctly disappears when the revoked session is cleared.
   const beforeRevocation=requests.length;
   phase='revoked';
   await page.locator('.fy-gate').waitFor({state:'visible',timeout:12000});
   assert.ok(requests.slice(beforeRevocation).some(r=>r.path.startsWith('/api/')),
    'a server denial, not a client-only route change, revokes the session');
   assert.equal(await page.locator('.fy-stock-card').count(),0,'authorization loss removes retained cards, not just their visibility');
   assert.equal(await page.locator('.fy-stock-drawer:visible').count(),0,'authorization loss removes stock lens');
   assert.doesNotMatch(await page.locator('body').innerText(),/合成光谱|88,888\.88/,'private/previous market content clears on revoke');
   assert.equal(await page.evaluate(()=>localStorage.getItem('qd_device')),null,'revoked device token is cleared');
   assert.deepEqual(errors,[],'no application exceptions at '+width);
   assert.deepEqual(external,[],'no third-party data/font/model requests at '+width);
   report.push({width,metrics,workspaces,ledgerParity,ledgerReading,shellTouch,entryReadyMs,requests:browsing.length,checks:['new-native-shell','five-workspaces','workflow-board','source-date','three-period-chart','older-history','focus-return','local-filter','weekend-retention','accounting-schema','no-automatic-writes','revocation-clears','no-external-egress']});
   await context.close();
  }
  // Compare actual route catalog and the same accounting fixture across both entries.
  const desktop=report.find(x=>x.width===1366),mobile=report.find(x=>x.width===390);
  if(desktop&&mobile){assert.deepEqual(desktop.workspaces,mobile.workspaces,'both entries expose identical permitted secondary routes');assert.deepEqual(desktop.ledgerParity,mobile.ledgerParity,'both entries render the same authoritative accounting fixture');}
  // Read-only access remains usable without attempting editor endpoints.
  phase='normal';role='view';
  const reader=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'});
  await reader.addInitScript(()=>{localStorage.setItem('qd_device','fayo-synthetic-reader');localStorage.setItem('qd_role','view');});
  const readPage=await reader.newPage(),readerStart=requests.length;
  await readPage.goto(origin+'/m');await readPage.locator('.fy-header').waitFor({state:'visible'});
  await readPage.locator('.fy-reference-home').waitFor({state:'visible'});
  assert.equal(await readPage.getByRole('link',{name:'部署交接文档',exact:true}).count(),0,'viewer has no editor deployment shortcut');
  await openPrimary(readPage,'选股');
  await readPage.locator('.fy-workspace-nav [data-workspace-route="opportunities/all"]').waitFor({state:'visible'});
  assert.equal(await readPage.locator('.fy-workspace-nav [data-workspace-route="opportunities/wash"]').count(),0);
  await navigate(readPage,'assets','holdings');
  await readPage.waitForFunction(()=>document.querySelector('.fy-main')?.textContent.includes('私人工作区'));
  await navigate(readPage,'settings','channels');
  await readPage.waitForFunction(()=>document.querySelector('.fy-main')?.textContent.includes('私人工作区'));
  await navigate(readPage,'opportunities','wash');
  await readPage.waitForFunction(()=>document.querySelector('.fy-main')?.textContent.includes('需要开发者权限'));
  assert.equal(await readPage.locator('.fy-header').isVisible(),true,'a restricted tool does not log out an otherwise valid reader');
  const readerRequests=requests.slice(readerStart);
  assert.equal(readerRequests.filter(r=>['/api/holdings','/api/config','/api/wash-trend','/api/paper','/api/lock/devices','/api/risk-workbench'].includes(r.path)).length,0,'viewer navigation never attempts protected operations');
  await readPage.screenshot({path:path.join(output,'fayo-readonly-390.png'),fullPage:false});
  await readPage.getByRole('button',{name:'账户与授权',exact:true}).click();
  await readPage.getByRole('dialog',{name:'身份与访问',exact:true}).getByRole('button',{name:'切换登录身份',exact:true}).click();
  await readPage.locator('.fy-gate').waitFor({state:'visible'});
  assert.equal(await readPage.evaluate(()=>localStorage.getItem('qd_device')),null,'switching identity clears the prior device session');
  assert.equal(await readPage.locator('.fy-stock-card,.fy-stock-drawer').count(),0,'switching identity physically clears the previous research views');
  report.push({kind:'readonly',width:390,checks:['restricted-features-explained','no-private-endpoint-attempt','valid-reader-session-retained','native-identity-switch','prior-session-and-views-cleared']});
  await reader.close();
  const desktopReader=await browser.newContext({viewport:{width:1366,height:900},serviceWorkers:'block'});
  await desktopReader.addInitScript(()=>{localStorage.setItem('qd_device','fayo-synthetic-reader');localStorage.setItem('qd_role','view');});
  const desktopReadPage=await desktopReader.newPage(),desktopReaderStart=requests.length;
  await desktopReadPage.goto(origin+'/#/settings/channels');
  await desktopReadPage.waitForFunction(()=>document.querySelector('.fy-main')?.textContent.includes('私人工作区'));
  assert.equal(requests.slice(desktopReaderStart).filter(r=>r.path==='/api/settings/feishu').length,0,'desktop viewer also never reads private channel configuration');
  await desktopReader.close();

  phase='normal';role='edit';
  const anonymous=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:'block'}),gatePage=await anonymous.newPage();
  await gatePage.goto(origin+'/');await gatePage.locator('.fy-gate').waitFor({state:'visible'});
  assert.equal(await gatePage.locator('.fy-header').count(),0,'anonymous users receive the new gate before market/account views');
  await gatePage.locator('.fy-gate input[name="password"]').fill('wrong-synthetic-password');
  await gatePage.getByRole('button',{name:'进入绯曜',exact:true}).click();
  await gatePage.waitForFunction(()=>document.querySelector('.fy-gate .fy-note')?.textContent.includes('不匹配'));
  assert.equal(await gatePage.locator('.fy-gate').isVisible(),true,'wrong password never opens the product');
  await gatePage.screenshot({path:path.join(output,'fayo-gate-390.png'),fullPage:false});
  await gatePage.locator('.fy-gate input[name="password"]').fill('synthetic-fayo-password');
  await gatePage.getByRole('button',{name:'进入绯曜',exact:true}).click();
  await gatePage.locator('.fy-header').waitFor({state:'visible'});
  assert.equal(await gatePage.evaluate(()=>localStorage.getItem('qd_device')),'fayo-synthetic-session','successful login uses the issued device token');
  assert.equal(await gatePage.locator('input[type=password]').count(),0,'the login password is removed from mounted product UI');
  assert.equal(await gatePage.evaluate(()=>Object.values(localStorage).some(value=>value.includes('synthetic-fayo-password'))),false,'password is never persisted as browser state');
  report.push({kind:'fresh-login',width:390,checks:['new-gate','wrong-password-denied','real-login-form','token-only-persistence','password-cleared']});
  await anonymous.close();

  const oldResources=resources.filter(resource=>/\/assets\/(?:app|terminal-dashboard|unified-workspace|original-workspace|v6-design|reference-match)\.(?:js|css)/.test(resource));
  assert.deepEqual(oldResources,[],'new frontend never loads the previous frontend');
  assert.ok(resources.some(resource=>resource.startsWith('/nova/app.js'))&&resources.some(resource=>resource.startsWith('/nova/fayo.css')),'the actual new product assets loaded');
  fs.writeFileSync(path.join(output,'fayo-browser-report.json'),JSON.stringify({scope:'real new FAYO modules and CSS; synthetic isolated HTTP only; no actual account/market/physical-device certification',report,requests,resources,geometryFailures,performanceScope:'isolated navigation wall time to authenticated home; not production latency or a cross-device benchmark'},null,2));
  assert.deepEqual(geometryFailures,[],'Measured browser layout or contrast regressions; see fayo-browser-report.json');
  console.log('FAYO native product: '+report.length+' scenarios across '+widths.length+' viewport widths passed; report and synthetic-data screenshots '+output);
 }finally{if(heldAnalysisReply){heldAnalysisReply();heldAnalysisReply=null;}if(heldMarksReply){heldMarksReply();heldMarksReply=null;}await browser?.close();await new Promise(resolve=>server.close(resolve));}
};
if(require.main===module)runChecks().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
module.exports={server,state,stocks,indices,candles,requests,resources,output,aliases,get phase(){return phase;},set phase(value){phase=value;},get role(){return role;},set role(value){role=value;}};
