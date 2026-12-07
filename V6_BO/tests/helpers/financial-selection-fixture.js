'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const {createFixture}=require('./v6-studio-fixture');
const {financialFixtureRoots,archiveFinancialRevision}=require('./financial-linkage-fixture');
const {atomicWrite}=require('../../src/core/market-data-center');
const ROOT=path.resolve(__dirname,'../..'),DAY='2026-11-25',NOW=Date.parse(DAY+'T10:00:00+08:00'),CODE='600000';
const sha=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function completeFinancialExtras({code=CODE,receivedAt=NOW-100,reportDate='2026-09-30',risk=false}={}){
 const publicationDate=reportDate.endsWith('06-30')?'2026-08-30':'2026-10-30';
 const publishedAt=Date.parse(publicationDate+'T15:00:00+08:00'),revisionId='report-'+receivedAt;
 const meta={code,source:'exchange-report',reportDate,publishedAt,updatedAt:publishedAt,
  receivedAt,availableAt:receivedAt,revisionId,evidenceHash:sha({code,receivedAt,reportDate})};
 const features=Object.fromEntries([['receivableGrowthPct',risk?45:10],['inventoryGrowthPct',risk?40:8],['goodwillToEquityPct',risk?35:5]]
  .map(([id,value])=>[id,{...meta,value,unit:'percent'}]));
 const disclosures=[['audit','本期原审计意见',risk?'保留意见':null],['shareholding','本期重要股权变化披露',risk?'原披露股东减持':null],
  ['impairment','本期商誉及减值披露',risk?'原披露减值风险':null],['material-risk','本期财务风险披露',risk?'原披露重大风险':null]]
  .map(([category,description,riskTag])=>({...meta,id:category+'-'+reportDate,category,description,verified:true,riskTag,
   ...(category==='audit'?{auditOpinion:risk?'qualified':'unmodified'}:{})}));
 const valuationObservations=[['peTtm',12,10,'ratio','TTM'],['pb',1.2,1,'ratio','latest-disclosed-book'],
  ['dividendYieldPct',0,0,'percent','trailing-12m-cash-dividend']].map(([metric,value,industryValue,unit,basis])=>{
   const observedAt=receivedAt-1,common={unit,basis,currency:'CNY',priceBasis:'unadjusted',observedAt};
   return {...meta,...common,metric,value,financialPublishedAt:publishedAt,industry:{...common,
    code:'industry-banking',source:'industry-report',classificationVersion:'classification-2026',membershipKnownAt:publishedAt,
    method:'median',sampleSize:20,value:industryValue,knownAt:receivedAt,availableAt:receivedAt,
    evidenceHash:sha({metric,receivedAt,industryValue}),revisionId:'industry-'+receivedAt}};
  });
 return {features,disclosures,valuationObservations};
}
function archiveSelectionFinancials(roots,{at=NOW,code=CODE,risk=false,fields={},extra={},...options}={}){
 const receivedAt=options.receivedAt??at-1,reportDate=options.reportDate||'2026-09-30';
 const originalNow=Date.now;Date.now=()=>at;
 try{return archiveFinancialRevision(roots,{code,...options,receivedAt,reportDate,
  fields:{ORG_TYPE:'通用',NCO_NETPROFIT:risk?.5:1.2,JYXJLYYSR:risk?.05:.12,TOTALOPERATEREVE:100000000,XSJLL:10,
   ZCFZL:risk?85:40,XSMLL:25,EPSJB:1.2,MGJYXJJE:risk?-2:2,YSZKZZTS:45,CHZZTS:60,LD:1.5,SD:1.2,...fields},
  extra:{...completeFinancialExtras({code,receivedAt,reportDate,risk}),...extra}});
 }finally{Date.now=originalNow;}
}
function completeCandidate(financials,{code=CODE,now=NOW,day=DAY}={}){
 const row={code,name:'财务联动原完整候选',poolDay:day,price:10,amount:100000000,quoteAt:now-1000,receivedAt:now-500,
  quoteSource:'tencent',quoteMode:'public-live-unverified',score:85,paths:['趋势成立'],pathWhy:{趋势成立:'原均线规则'},canTrade:true,canNotify:true,
  levels:{ma5:9.8,stop:9.5,t1:11},baziDims:{trend:82,fund:78,position:75,support:70},baziWhy:{trend:'均线原条件成立'},
  bazi:{fundsEvidence:{observed:true,net:2000000,source:'eastmoney',sourceTimestamp:now-1000,method:'vendor-order-size-estimate'}}};
 return {pool:[row],poolDay:day,trading:true,marketClock:{day,trading:true},decisionAccountEvidence:{kind:'server-account-snapshot',source:'原账户',sourceAt:now},
  paper:{pool:{equity:100000,cash:100000,executionPolicy:{allocationPct:19.6},enabled:true,positions:[]}},
  decisionFinancials:financials,decisionLevels:{[code]:{levels:row.levels,source:'tencent',sourceAt:now-60000,throughDay:day,asOf:now,quoteAt:row.quoteAt,adjustment:'qfq'}},
  marketDistribution:{kind:'market-distribution-intraday',source:'打板客盘中涨跌分布',scope:'沪深京 A 股（含 ST）',day,
   quoteAt:now-10000,knownAt:now-9000,adv:3000,dec:1000,flat:100,observed:4100,total:4100,upLimit:70,downLimit:10},
  dabanke:{day,knownAt:now-9000,ecology:[{label:'当日封板',success:70,total:90}]}};
}
function isolatedSource(){
 const source=fs.readFileSync(path.join(ROOT,'server.js'),'utf8'),entry='function handle(req, res, u, body) {',projection="const display=sharedMarketRead('state',includePrivate),now=Date.now();";
 assert.equal(source.split(entry).length,2);assert.equal(source.split(projection).length,2);
 return source.replace(entry,entry+`
  // Only this disposable fixture seeds upstream state. All decision, financial
  // reader, worker, HTTP and approval code below remains the original program.
  if(!S.financialSelectionSeed){
   const at=Date.now(),day='${DAY}';
   const rows=Array.from({length:2},(_,i)=>({code:String(600000+i),name:'财务联动原候选'+(i+1),poolDay:day,
    price:10.4+i,pct:4,preClose:10+i,open:10.3+i,high:10.4+i,low:10.2+i,volume:1000000,amount:(10.4+i)*1000000,
    score:88-i,paths:['横盘放量'],pathWhy:{横盘放量:'原策略量价依据'},baziDims:{trend:82,fund:78},baziWhy:{trend:['原均线方向向上']},
    bazi:{fundsEvidence:{observed:true,net:2000000,source:'eastmoney',sourceTimestamp:at-1000,method:'vendor-order-size-estimate'}},
    quoteSource:'tencent',quoteMode:'public-live-unverified',canTrade:true,canNotify:true,quoteAt:at-1000,receivedAt:at-500}));
   S.financialSelectionSeed=rows;S.stocks=rows;S.stocksAt=at-500;S.candidatePool=rows;ingestPx(rows);
   for(const [i,row]of rows.entries()){
    const bars=Array.from({length:30},(_,n)=>({date:new Date(Date.parse(day)-(29-n)*86400000).toISOString().slice(0,10),
     open:10.2+i,high:n===29?row.high:11.6+i,low:10+i,close:10.2+i,volume:100000,amount:(10.2+i)*100000}));
    klineSet(row.code,{rows:bars,src:'tencent',adjust:'qfq',receivedAt:at-2000});
   }
  }
 `).replace(projection,`const now=Date.now(),display={...sharedMarketRead('state',includePrivate),
  marketDistribution:{kind:'market-distribution-intraday',source:'打板客',scope:'沪深京 A 股',day:'${DAY}',quoteAt:now-30000,
   knownAt:now-20000,adv:3000,dec:1000,flat:100,observed:4100,total:4100,upLimit:70,downLimit:10},
  dabanke:{day:'${DAY}',knownAt:now-20000,ecology:[{label:'当日封板',success:70,total:90}]}};`);
}
async function createSelectionFixture(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-l18-clock-')),clockFile=path.join(dir,'now');
 atomicWrite(clockFile,String(NOW));let app;
 try{
  app=await createFixture({count:2,clockFile,serverSource:isolatedSource()});
  fs.copyFileSync(path.join(ROOT,'config/intelligence-center.json'),path.join(app.tmp,'config/intelligence-center.json'));
  const close=app.close;
  return {...app,roots:financialFixtureRoots(app.tmp),now:NOW,
   advance(at){assert.ok(Number.isSafeInteger(at)&&at>=this.now&&at-NOW<14000);atomicWrite(clockFile,String(at));this.now=at;},
   close:async()=>{try{await close();}finally{fs.rmSync(dir,{recursive:true,force:true});}}};
 }catch(error){await app?.close();fs.rmSync(dir,{recursive:true,force:true});throw error;}
}
async function readSelectionReady(app,expected,{code=CODE}={}){
 let response;
 for(let i=0;i<80;i++){
  response=await app.request('/api/decision-center');assert.equal(response.status,200,response.raw);assert.equal(response.body.ok,true,response.raw);
  const card=response.body.cards.find(c=>c.code===code);assert.ok(card,'complete original candidate must produce a real card: '+JSON.stringify(response.body.reasons));
  if(expected(card))return {response,card};
  await new Promise(resolve=>setTimeout(resolve,25));
 }
 assert.fail('original worker did not publish expected financial state: '+JSON.stringify(response.body.evidenceByCode[code]));
}
module.exports={DAY,NOW,CODE,completeFinancialExtras,archiveSelectionFinancials,completeCandidate,createSelectionFixture,readSelectionReady,sha};
