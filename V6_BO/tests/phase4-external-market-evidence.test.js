'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {projectEcbCsv,validate}=require('../src/core/ecb-fx-daily');
const em=fs.readFileSync(path.join(__dirname,'../em.js'),'utf8'),server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const now=Date.parse('2026-11-27T10:00:00+08:00');
class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
const tencent=(code,price='100',pre='90',pct='1',stamp='20261126160000')=>{
 const fields=Array(33).fill('');fields[1]=code;fields[3]=price;fields[4]=pre;fields[30]=stamp;fields[32]=pct;
 return 'v_'+code+'="'+fields.join('~')+'";';
};
function collectors(tx,sina=''){
 const start=em.includes('function externalObservedNumber(')?em.indexOf('function externalObservedNumber('):em.indexOf('async function fetchGlobal()');
 const a=em.slice(start,em.indexOf('// ⛔ if 轮：A股四大指数实时快讯',start));
 const b=em.slice(em.indexOf('async function fetchExtQuotes()'),em.indexOf('// 新浪行业板块列表'));
 const c=vm.createContext({Date:Clock,TextDecoder:class{decode(x){return x;}},txGet:async url=>url.includes('sinajs.cn')?sina:tx,_srcWarn(){}});
 vm.runInContext(a+'\n'+b,c);return c;
}
test('overseas missing percentages remain null, not a fabricated flat observation',async()=>{
 const c=collectors(tencent('usIXIC','100','90','')+tencent('usINX','200','190','0'),
  'var hq_str_int_nikkei="日经,100,,";var hq_str_znb_KOSPI="韩国,200,0,0";');
 const rows=await c.fetchGlobal();
 assert.equal(rows.find(x=>x.code==='usIXIC').pct,null);
 assert.equal(rows.find(x=>x.code==='usINX').pct,0);
 assert.equal(rows.find(x=>x.code==='nikkei').pct,null);
 assert.equal(rows.find(x=>x.code==='KOSPI').pct,0);
});
test('overseas numeric and identity checks reject malformed prices and conflicting duplicate codes',async()=>{
 const c=collectors(tencent('usDJI','0x20')+tencent('usINX','-1')+tencent('usIXIC','100','90','3')+tencent('usIXIC','101','90','4')+
 tencent('usOTHER','100','90','9')+tencent('hkHSI','100','90','NaN'));
 const rows=await c.fetchGlobal();
 assert.deepEqual(Array.from(rows,x=>x.code),['hkHSI']);assert.equal(rows[0].pct,null);
});
test('representative stocks cannot infer a return without a valid previous close or manufacture quote time',async()=>{
 const c=collectors(tencent('usNVDA','100','','')+tencent('usAAPL','110','100','10'));
 const rows=await c.fetchExtQuotes(),n=rows.find(x=>x.code==='usNVDA'),a=rows.find(x=>x.code==='usAAPL');
 assert.equal(n.pct,null);assert.equal(a.pct,10);
 assert.equal(a.quoteAt,null);assert.equal(a.tradeDate,null);assert.equal(a.providerTimeRaw,'20261126160000');
 assert.equal(a.receivedAt,now);assert.equal(a.decisionEligible,false);assert.equal(a.canTrade,false);
});
function moodContext(global){
 const start=server.indexOf('function marketMood()'),end=server.indexOf('// ═══ go 轮 C2',start),day='2026-11-27';
 const rosterSha256='a'.repeat(64),snapshotVersion='b'.repeat(64),codes=new Set(['600001','600002']);
 const roster={day,codes,counts:{'沪市主板':2},boards:new Map([...codes].map(code=>[code,'沪市主板'])),receivedAt:now-5000,sha256:rosterSha256,identity:{verifiedMembership:true}};
 const S={global,stocks:[{code:'600001',pct:1},{code:'600002',pct:-1}],ztPool:[],stocksAt:now,stocksVersion:snapshotVersion,
  marketAcquisition:{snapshotVersion,stockSnapshotAt:now,rosterSha256,startedAt:now-4000,publishedAt:now,
   listings:{day,expected:2,covered:2,missing:0,receivedAt:roster.receivedAt},captureSession:{status:'continuous'},
   canTrade:false,canNotify:false,fullMarketCertified:false}};
 S.stocks=S.stocks.map(row=>({...row,price:10,volume:100,tradeDate:day,priceBasis:'unadjusted',quoteAt:now,receivedAt:now,quoteSource:'eastmoney',quoteMode:'public-live-unverified',canTrade:true}));
 const c=vm.createContext({require:require('node:module').createRequire(require.resolve('../server.js')),Date:Clock,S,A:{isLimitUp:()=>false,limitPctOf:()=>10},sectorMktFlow:()=>null,
  boardQualityOf:()=>({hardRate:null,hard:0,weak:0,missing:0}),idxRtLine:()=>null,todayStr:()=> '20261127',exchangeRoster:{forDay:()=>roster}});
 vm.runInContext(server.slice(start,end),c);return c;
}
test('undated overseas changes cannot warm or cool the domestic decision, and genuine zero remains visible',()=>{
 const c=moodContext([{code:'usIXIC',pct:20},{code:'usINX',pct:20},{code:'usDJI',pct:20}]);
 let m=c.marketMood();assert.equal(m.mood,'中性');assert.equal(m.usAvg,20);assert.equal(m.cnAvg,null);
 assert.equal(m.externalDecisionEligible,false);assert.equal(m.usAnalysisAvg,null);
 c.S.global=[{code:'usIXIC',pct:-30},{code:'hkHSI',pct:0}];
 m=c.marketMood();assert.equal(m.mood,'中性');assert.equal(m.cnAvg,0);
 c.S.global=[];m=c.marketMood();assert.equal(m.mood,'中性');assert.equal(m.usAvg,null);
});
test('display refresh and scheduled external linkage retain research mapping without false excess or push',async()=>{
 const start=server.indexOf('async function refreshExtLink('),end=server.indexOf('\nasync function refreshGlobalForDisplay(',start);
 let sends=0;
 const S={global:[{code:'usIXIC',name:'index',pct:3}],
 stocks:[{code:'600001',name:'sample',pct:2,price:11,turnover:3,quoteSource:'tencent',quoteAt:now-1000,receivedAt:now}],
 stocksAt:now,stocksVersion:'batch-a',extCache:{at:now,sectors:[{name:'板块',node:'b',pct:2}],
 stocks:new Map([['b',[{code:'600001',name:'old',pct:8,price:9,turnover:99}]]])}};
 const c=vm.createContext({Date:Clock,S,console,EXT_PUSH_GAP:7200000,EXT_MAP:[{name:'fixture',exts:['usIXIC'],keys:['板块']}],
 em:{fetchExtQuotes:async()=>[]},A:{isJunkName:()=>false},capTooSmall:()=>false,reviewSnapshotFields:x=>x,reviewedRows:x=>x,isTradingTime:()=>true,
 sign:x=>x>0?'+':'',recommendationSendOptions:()=>({}),pushAll:()=>{sends++;}});
 const helperStart=server.indexOf('function boardQuotePublication('),helperEnd=server.indexOf('async function scanPreBreakout(',helperStart);
 vm.runInContext(server.slice(helperStart,helperEnd)+'\n'+server.slice(start,end),c);
 await c.refreshExtLink({notify:false});await c.refreshExtLink();
 assert.equal(sends,0);assert.equal(S.extPushed,undefined);assert.equal(S.extLink.basePct,null);
 assert.equal(S.extLink.groups[0].strength,null);assert.equal(S.extLink.picks.length,1);
 assert.equal(S.extLink.picks[0].canTrade,false);assert.equal(S.extLink.canNotify,false);
 assert.equal(S.extLink.picks[0].price,11);assert.equal(S.extLink.picks[0].pct,2);
 assert.equal(S.extLink.picks[0].quoteSource,'tencent');assert.equal(S.extLink.picks[0].quoteAt,now-1000);
 assert.equal(S.extLink.domesticQuoteStatus,'matched-publication');assert.equal(S.extLink.quoteCoverage.matched,1);
 const first=S.extLink;
 S.stocks=[{...S.stocks[0],price:12,pct:4}];S.stocksAt=now+1;S.stocksVersion='batch-b';
 const held=c.extLinkForPublication(first,c.boardQuotePublication());
 assert.equal(held.picks.length,0);assert.equal(held.domesticQuoteStatus,'held');assert.equal(first.picks.length,1);
 await c.refreshExtLink();assert.equal(S.extLink.picks[0].price,12);
 S.extCache.stocks.clear();
 let release,entered;const pending=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 c.em.fetchSinaSectorStocks=async()=>{entered();return pending;};
 const oldResult=S.extLink,scan=c.refreshExtLink();await started;
 S.stocks=[{...S.stocks[0],price:13,pct:5}];S.stocksAt=now+2;S.stocksVersion='batch-c';
 release([{code:'600001',price:1,pct:99}]);await scan;
 assert.equal(S.extLink,oldResult);assert.equal(c.extLinkForPublication(S.extLink,c.boardQuotePublication()).picks.length,0);
 c.em.fetchSinaSectorStocks=async()=>[{code:'600001'},{code:'600001'},{code:'600002'}];
 await c.refreshExtLink();assert.equal(S.extLink.picks[0].price,13);assert.equal(S.extLink.picks.length,1);
 assert.equal(S.extLink.quoteCoverage.members,2);assert.equal(S.extLink.quoteCoverage.missing,1);
 assert.equal(S.extLink.domesticQuoteStatus,'partial');
 S.extCache.sectors=null;
 let rejectSectors,enteredSectors;const sectorPending=new Promise((_,reject)=>rejectSectors=reject),sectorStarted=new Promise(r=>enteredSectors=r);
 c.em.fetchSinaSectors=async()=>{enteredSectors();return sectorPending;};
 const oldSectorResult=S.extLink,sectorScan=c.refreshExtLink();await sectorStarted;
 S.stocks=[{...S.stocks[0],price:14}];S.stocksAt=now+3;S.stocksVersion='batch-d';
 rejectSectors(Error('late board error'));await sectorScan;
 assert.equal(S.extLink,oldSectorResult);assert.equal(c.extLinkForPublication(S.extLink,c.boardQuotePublication()).picks.length,0);
 S.extCache.sectors=[{name:'板块',node:'b',pct:2}];
 S.stocks=[];S.stocksAt=0;S.stocksVersion=null;
 await c.refreshExtLink();assert.equal(S.extLink.picks.length,0);assert.equal(S.extLink.domesticQuoteStatus,'unavailable');
 assert.equal(S.extLink.groups.length,1);assert.equal(sends,0);
 c.em.fetchExtQuotes=async()=>[{code:'usIXIC',name:'index',pct:-3}];await c.refreshExtLink();
 assert.equal(S.extLink.groups.length,0);assert.equal(S.extLink.status,'unknown');
});
test('preselect does not use display-only external averages to boost model estimates',()=>{
 const start=server.indexOf('function computePreselect()'),end=server.indexOf('// ⛔ 预选盘买入前的独立分析',start);
 const S={candidatePool:[{code:'600001',name:'sample',mainInflow:1,score:70,paths:[],profitRatio:20}]};
 const c=vm.createContext({Date:Clock,S,A:{limitUpProbability:()=>.5},marketMood:()=>({usAvg:20,usAnalysisAvg:null,externalDecisionEligible:false,mood:'中性'}),
 numNeutral:(_,v)=>v,numGap:()=>2,calibratedProb:x=>x});
 vm.runInContext(server.slice(start,end),c);assert.equal(c.computePreselect().items[0].prob,50);
});
test('ECB direct projection rejects actual future European dates while preserving the query upper bound',()=>{
 const observation=Date.parse('2026-11-26T16:30:00Z'),cfg={currency:'USD',start:'2026-11-26',end:'2026-11-27'};
 const csv='KEY,FREQ,CURRENCY,CURRENCY_DENOM,TIME_PERIOD,OBS_VALUE\nEXR.D.USD.EUR.SP00.A,D,USD,EUR,2026-11-27,1.2\n';
 assert.doesNotThrow(()=>validate({...cfg,now:observation}));
 assert.throws(()=>projectEcbCsv(csv,{...cfg,observedAt:observation}),/不一致/);
 const before=projectEcbCsv(csv.replace(',2026-11-27,',',2026-11-26,'),{...cfg,observedAt:observation});
 assert.equal(before.rows[0].unitsPerEuro,1.2);assert.equal(before.rows[0].quoteAt,null);
 const after=Date.parse('2026-11-26T23:00:00Z'),r=projectEcbCsv(csv,{...cfg,observedAt:after});
 assert.equal(r.rows[0].unitsPerEuro,1.2);assert.equal(r.rows[0].quoteAt,null);assert.equal(r.canTrade,false);
});
test('ECB direct projection validates its own query and retains the EUR denominator',()=>{
 const c='KEY,FREQ,CURRENCY,CURRENCY_DENOM,TIME_PERIOD,OBS_VALUE\nEXR.D.USD.EUR.SP00.A,D,USD,EUR,2026-11-26,1.2\n';
 const cfg={currency:'USD',start:'2026-11-26',end:'2026-11-26',observedAt:now};
 assert.throws(()=>projectEcbCsv(c,{...cfg,start:'2025-01-01'}),/无效/);
 const r=projectEcbCsv(c,cfg);assert.equal(r.baseCurrency,'EUR');assert.equal(r.direction,'USD per 1 EUR');
 assert.equal(r.rows[0].providerPublishedAt,null);assert.equal(r.verifiedLive,false);assert.equal(r.canTrade,false);
});

test('A28/A45 existing international quote routes retain distinct market, unit and unknown source clock',async()=>{
 const c=collectors(tencent('usDJI')+tencent('hkHSI')+tencent('usAAPL','110','100','10'),
  'var hq_str_int_nikkei="日经,100,0,0";var hq_str_int_dax30="德国,200,0,0";');
 const indices=await c.fetchGlobal(),equity=(await c.fetchExtQuotes()).find(r=>r.code==='usAAPL');
 const us=indices.find(r=>r.code==='usDJI'),hk=indices.find(r=>r.code==='hkHSI'),jp=indices.find(r=>r.code==='nikkei'),de=indices.find(r=>r.code==='dax30');
 assert.equal(us.instrumentMarket,'US');assert.equal(us.instrumentTimeZone,'America/New_York');
 assert.equal(hk.instrumentMarket,'HK');assert.equal(hk.instrumentTimeZone,'Asia/Hong_Kong');
 assert.equal(jp.instrumentMarket,'JP');assert.equal(jp.instrumentTimeZone,'Asia/Tokyo');
 assert.equal(de.instrumentMarket,'DE');assert.equal(de.instrumentTimeZone,'Europe/Berlin');
 assert.equal(us.quoteSource,'tencent-global');assert.equal(jp.quoteSource,'sina-global');
 assert.equal(equity.instrumentKind,'equity');assert.equal(equity.referencePriceUnit,'USD');
 for(const row of [us,hk,jp,de,equity]){
  assert.equal(row.quoteAt,null);assert.equal(row.tradeDate,null);assert.equal(row.sourceTimeZone,null);
  assert.equal(row.sourcePriceUnitVerified,false);assert.equal(row.quoteDelayMs,null);
  assert.equal(row.decisionEligible,false);assert.equal(row.canTrade,false);assert.equal(row.canNotify,false);
  if(row.instrumentKind==='index')assert.equal(row.referencePriceUnit,'index-points');
 }
 assert.equal(c.externalQuoteRow('usDJI','index',100,0,'sina-global',now),null);
 assert.equal(c.externalQuoteRow('unknown','index',100,0,'sina-global',now),null);
});
