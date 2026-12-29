'use strict';
// Worker-only bridge. No request field can name a source, set provenance
// or declare a batch complete. All timestamps below are original receipts.
const fs=require('node:fs'),path=require('node:path');
const {readBoundedJson}=require('../core/bounded-evidence-json');
const {dailySecurityIdentity,dailyProviderRowsValid}=require('../core/kline-source-continuity');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {openNews}=require('../server/personal-news');
const {historicalInput}=require('../server/personal-risk');
const {security}=require('../server/personal-daily-store');
const {loadInputs,files:marketFiles}=require('./inputs');
const {attachLimits,files:limitFiles}=require('./limit-input');
const {retained,files:historyFiles}=require('./retained');
const {followUp}=require('./follow-up');
const {savedView,readCheckpoint}=require('./checkpoint');
const {previousDay}=require('./auction-common');
const {publication}=require('./publication');
const {dailyCoverage}=require('./daily-coverage');
const {priceBook,lastSession}=require('./prices');
const supply=require('./supply');
const {intake,location}=require('./market-intake');
const tracking=require('./risk-tracking');
const market=require('./market-risk');
const files=[...new Set([...tracking.files,...(market.files??[]),'config/data-source-catalog.json',location,'data/auction-observations','stats.json','data/signal-evidence',...marketFiles,...limitFiles,...historyFiles,'learnall.json','ztpre.json',
 '.kline_cache','data/news-evidence'])];
const privateFile={requireMode600:true,localOnly:true,rejectPublic:true,maxBytes:4*1024*1024};
function model(root,name,reader,now){
 if(root!==path.resolve(__dirname,'../..'))return null;
 try{
  const s=fs.lstatSync(path.join(root,name));
  if(!s.isFile()||s.nlink!==1||(s.mode&0o077))return null;
  const value=reader.load({persisted:true});
  return Number.isSafeInteger(value?.updatedAt)&&value.updatedAt>0&&value.updatedAt<=now?value:null;
 }catch{return null;}
}
function bars(root,state,now){
 const dir=path.join(root,'.kline_cache'),klines=new Map();
 if(!fs.existsSync(dir))return klines;
 if(fs.realpathSync(dir)!==dir||!fs.lstatSync(dir).isDirectory())throw Error('日线目录异常');
 const names=fs.readdirSync(dir).filter(f=>/^\d{6}\.json$/.test(f)).sort();
 if(names.length>12000)throw Error('日线档案超出可核实范围');
 let size=0;
 for(const f of names){
  const file=path.join(dir,f),code=f.slice(0,6);
  size+=fs.lstatSync(file).size;
  if(size>256*1024*1024)throw Error('日线档案过大');
  try{
   const k=readBoundedJson(file,privateFile);
   const name=(state.dailyRoster??state.roster)?.names?.get(code)??security(code)?.name;
   if(!name||!k||k.name!==name||k.code!==code||historicalInput(k)||
      !Number.isSafeInteger(k.receivedAt)||k.receivedAt>now||k.receivedAt<=0||
      k.kind!=null&&k.kind!=='provider'||marketEvidenceAdverse(k)||dailySecurityIdentity(k,code)!=='matched'||
      !dailyProviderRowsValid(k.rows,now)||k.rows.some(r=>r.code!=null&&r.code!==code||
       r.symbol!=null&&r.symbol!==code||historicalInput(r)||marketEvidenceAdverse(r)||r.date>state.day))continue;
   klines.set(code,k);
  }catch{ /* One unreadable original leaves coverage incomplete. */ }
 }
 return klines;
}
// Persist only the original comparison witnesses. Never convert an old
// price into an input or let an equal-clock dispute vanish on restart.
function quoteOrder(S,previous=[]){
 const {decision,executionFacts}=require('../core/quote-order');
 const marks=new Map(previous);
 S.stocks=S.stocks.filter(row=>{
  const prior=marks.get(row.code);
  const status=decision(prior,row);
  if(status==='conflict')marks.set(row.code,{...prior,conflict:true});
  if(status==='conflict'||status==='hold')return false;
  marks.set(row.code,{quoteAt:row.quoteAt,price:row.price,
   facts:executionFacts(row,status==='same'?prior?.facts:null)});
  return true;
 });
 if(S.stockCoverage&&S.stockCoverage.accepted!==S.stocks.length){
  S.inputWarnings.push('较旧或同刻冲突的报价已隔离');
  S.stockCoverage.accepted=S.stocks.length;
  S.stockCoverage.excluded=S.stockCoverage.received-S.stocks.length;
 }
 return [...marks];
}
function scan(root,now,activeDigest,indexPacket){
 const day=aShareCalendarDate(now);
 const raw=intake(root,loadInputs(root,now),now,activeDigest);
 if(indexPacket&&require('./market-intake').permitted(undefined,'tencent')&&process.env.V6_LOCAL_READONLY_MARKET!=='1')
  raw.idxRt=require('../core/session-index-quote').indices(indexPacket,day,now);
 const existing=readCheckpoint(path.join(root,'data'),day);
 const quotes=quoteOrder(raw,existing?.quotes);
 const state=attachLimits(raw,root,now);
 if(state.day!==day)throw Error('批次日期冲突');
 const inputs=supply.attachSupply({...state,auctionObservationRoot:root,klines:bars(root,state,now),
  model:model(root,'learnall.json',require('../../learnall'),now),
  ztModel:model(root,'ztpre.json',require('../../ztpre'),now)},root,now);
 inputs.dailyCoverageComplete=dailyCoverage(inputs,now);
 const news=openNews({root,readJsonSafe:f=>readBoundedJson(f,privateFile)});
 const reviews=new Map();
 function check(stock){
  if(!reviews.has(stock.code)){
   let result=null;
   try{result=news.reviewRecommendationNews(stock,now);}catch{}
   reviews.set(stock.code,result);
  }
  return reviews.get(stock.code);
 }
 if(state.flowByCode?.size){
  for(const row of state.stocks)if(state.flowByCode.has(row.code))check(row);
  inputs.newsRisk=reviews;
 }
 const prior=previousDay(day),last=lastSession(day);
 let priorView,reviewUnavailable=false,report,learning,learningUnavailable=false,alerts;
 if(last){
  try{priorView=savedView(path.join(root,'data'),last);}catch{reviewUnavailable=true;}
 }
 const registry=tracking.registrations(root,inputs,now,last),trace=new Map();
 try{require('./learning').learningBatch(root,inputs,now,registry.verified,r=>{report=r;});}
 catch{learningUnavailable=true;}
 function review(view,S,results,plans){
  view.auctionDigest=S.auctionDigest??null;
  view.prices=priceBook(inputs,now,quotes,priorView);
  view.marketRisk=market.marketRisk(S,results,now,existing?.view?.marketRisk,priorView?.marketRisk);
  for(const p of [...view.pools,...(view.plans?[{items:[...view.plans.main,...view.plans.relay]}]:[])]){
   if(p.status==='retained')continue;
   for(const row of p.items){
    const receipt=check(row);
    row.newsStatus=receipt?.status??'unknown';
    if(row.newsStatus!=='available')row.risks.push(row.newsStatus==='blocked'?'原资讯审核拦截':'当日资讯风险尚未核实');
    row.riskReviewedAt=receipt?.checkedAt??null;
    const refs=[...(receipt?.matches||[]),...(receipt?.issuerDisclosureReview?.documents||[])];
    row.references=refs.filter(r=>/^[a-f0-9]{64}$/.test(r.eventHash)&&Number.isSafeInteger(r.knownAt)&&r.knownAt<=now)
      .slice(0,12).map(r=>({hash:r.eventHash,at:r.knownAt,kind:r.sourceRevisionId?'公告':'资讯'}));
   }
  }
  alerts=tracking.evaluate({root,state:S,results,plans,view,now,lastView:priorView,previous:existing?.view,check,
   registered:registry.rows});
 }
 const output=publication(inputs,now,retained(root,now),undefined,review,trace);
 output.view.qualification=require('./qualification').qualification(inputs,output.view,output.admission,now,trace);
 if(report){
  try{
   // Link reviewed changes without putting them in the scoring denominator.
   const changes=output.view.riskChanges;
   const risks=changes.length?{stock:changes.filter(x=>x.scope==='stock').length,
    market:changes.filter(x=>x.scope==='market').length,ids:changes.map(x=>x.id),learningEligible:false}:null;
   learning=require('./learning-history').stageHistory(root,{...report,risks});
  }catch{learningUnavailable=true;}
 }
 if(learningUnavailable)output.view.learningUnavailable=true;
 if(reviewUnavailable)output.view.reviewUnavailable=true;
 require('./learning-observations').rememberFirst(output.view,existing?.view,now);
 try{output.view.research=require('./research').researchSummary(inputs,output.view,now);}
 catch{output.view.research=null;}
 output.view.coverage={round:inputs.round??null,quotes:inputs.stockCoverage??null,completeDaily:inputs.dailyCoverageComplete===true,
   warnings:inputs.inputWarnings.slice(0,12),roster:inputs.dailyRoster?.names?.size??null};
 if(prior){
  try{output.view.followUp=followUp(output.view,priorView,inputs,now);}
  catch{output.view.reviewUnavailable=true;}
 }
 return {...output,quotes,learning,alerts};
}
module.exports={files,scan,bars};
