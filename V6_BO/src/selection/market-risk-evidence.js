'use strict';
// f70ee237 server.js 810–894. All calculations consume the same worker
// generation. No recovery clock, symbol-count estimate or index fallback.
const {createHash}=require('node:crypto');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay,iso}=require('../core/settled-calendar');
const {continuousDeadline}=require('../core/market-snapshot-quote-time');
const {displayBreadth,turnoverSample}=require('../core/market-breadth');
const {validResearchContext,sameResearchBatch}=require('../core/market-research-context');
const {quoteObservationView,fundsObservationView,QUOTE_NOTIFY_MAX_AGE_MS}=require('../core/quote-evidence');
const {matchesIndexLabel}=require('../core/index-quote-protocol');
const {projectSectors}=require('../core/decision-sector-context');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {historicalInput}=require('../server/personal-risk');
const {snapshotVersionOf}=require('../server/market-snapshot-runtime');
const {measureBreadth}=require('./limit-input');
const {verifiedBoardCoverage}=require('./ranked-roster');
const {observedPool}=require('./relay');
const {isLimitUp,limitPctOf}=require('../../analysis');
const clock=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const usable=row=>row&&!historicalInput(row)&&!marketEvidenceAdverse(row)&&row.authorized!==false;
const indexSymbols={'1.000001':'sh000001','0.399001':'sz399001','0.399006':'sz399006','1.000688':'sh000688'};
function indexEvidence(S,now){
 const {idxRt:r,day}=S;
 if(!usable(r)||!clock(r.at)||r.at>now||aShareCalendarDate(r.at)!==day||
    !Array.isArray(r.items)||r.items.length!==Object.keys(indexSymbols).length||
    !validResearchContext(r,day,now)||!sameResearchBatch(r,...r.items))return null;
 const indices=new Map();
 for(const x of r.items){
  if(!usable(x)||!Object.hasOwn(indexSymbols,x.code)||indices.has(x.code)||
     !matchesIndexLabel(indexSymbols[x.code],x.name)||x.quoteSource!=='tencent-index'||
     x.quoteMode!=='index-observation'||x.canTrade!==false||x.canNotify!==false||
     x.receivedAt!==r.at||x.tradeDate!==day||!validResearchContext(x,day,now)||
     !Number.isFinite(x.pct)||x.pct< -100||x.pctChange!=null&&x.pctChange!==x.pct||
     quoteObservationView(x,now).missingReason!==null)return null;
  const {code,name,price,pct,quoteAt,receivedAt,turnoverAmountYuan}=x;
  indices.set(code,{code,name,price,pct,quoteAt,receivedAt,
   amount:Number.isSafeInteger(turnoverAmountYuan)&&turnoverAmountYuan>0?turnoverAmountYuan:null});
 }
 const items=Object.keys(indexSymbols).map(code=>indices.get(code));
 // Only the two exchange totals are comparable. Do not count overlapping
 // growth-board indices twice or infer a missing exchange total.
 const [sh,sz]=items;
 const amount=sh.amount&&sz.amount&&Number.isSafeInteger(sh.amount+sz.amount)?sh.amount+sz.amount:null;
 const sourceAt=Math.min(...items.map(i=>i.quoteAt));
 return {items,amount,sourceAt,receivedAt:r.at,source:'tencent-index',expiresAt:sourceAt+QUOTE_NOTIFY_MAX_AGE_MS+1};
}
function sectorEvidence(S,now){
 const {sectorsInd:ind,sectorsDay:day,sectorsAt:at}=S;
 if(!Array.isArray(ind)||!ind.length||iso(day)!==S.day||!clock(at)||at>now||
    ind.some(r=>!usable(r)||r.retrievedAt>at||r.currentSourceConfirmed===false||
     !validResearchContext(r,S.day,now,{primary:false})))return null;
 const {rows}=projectSectors({day,rows:ind,ind},{day,now});
 if(rows.length!==ind.length||rows.some(r=>!Number.isFinite(r.mainInflow)||!/^BK\d+$/.test(r.code))||
    new Set(rows.map(r=>r.source)).size!==1||new Set(rows.map(r=>r.name)).size!==rows.length)return null;
 const observations=ind.map(r=>fundsObservationView(r,now));
 if(!observations.every(v=>v.analysisEligible&&v.tradeDate===S.day))return null;
 const sum=rows.reduce((n,r)=>n+r.mainInflow,0);
 if(!Number.isFinite(sum))return null;
 const sourceAt=Math.min(...observations.map(v=>v.quoteAt));
 return {amount:sum,sourceAt,receivedAt:Math.max(...rows.map(r=>r.retrievedAt)),expiresAt:sourceAt+QUOTE_NOTIFY_MAX_AGE_MS+1,
  observed:rows.length,positive:rows.filter(r=>r.mainInflow>0).length,
  scope:sha(rows.map(r=>[r.code,r.name,r.source]).sort()),receipt:sha(rows)};
}
function breadthEvidence(S,now){
 const {stocks,stocksAt,stocksVersion,roster,day}=S;
 if(!Array.isArray(stocks)||!stocks.length||!clock(stocksAt)||stocksAt>now||
    !continuousDeadline(now)||continuousDeadline(stocksAt)!==continuousDeadline(now)||
    snapshotVersionOf({at:stocksAt,rows:stocks})!==stocksVersion)return null;
 const verified=verifiedBoardCoverage(roster,stocksAt);
 const universe=verified?roster.codes.size:null;
 const sample=()=>{
  const d=displayBreadth(S,now,tradeDay);
  return d?{sample:true,up:d.adv,down:d.dec,flat:d.flat,observed:d.observed,universe,
    sourceAt:d.quoteAt,expiresAt:d.validUntil+1}:null;
 };
 if(!verified||!S.marketAcquisition&&!S.breadth||S.round&&!S.round.complete||
    S.stockCoverage?.excluded||stocks.length!==universe||stocks.some(r=>!usable(r)||
    r.name!==roster.names.get(r.code)||r.researchOnly||r.verifiedLive===false||r.providerAuthenticated===false||
    r.decisionUsable===false||r.quoteSource!==stocks[0].quoteSource))return sample();
 const b=measureBreadth(S,now,S.breadth);
 if(!b?.decisionEligible||b.day!==day||b.n!==universe||b.breadthQuality?.missingUniverseSymbols!==0||
    S.marketAcquisition&&S.marketAcquisition.listings?.covered!==b.n)return sample();
 const zt=stocks.filter(r=>isLimitUp(r.code,r.name,r.pct)).length;
 const dt=stocks.filter(r=>r.pct<=-(limitPctOf(r.code,r.name)-.3)).length;
 const amounts=turnoverSample(stocks);
 return {sample:false,up:b.up,down:b.down,flat:b.n-b.up-b.down,observed:b.n,universe,
  mean:b.avg,median:b.med,sourceAt:b.at,expiresAt:b.at+QUOTE_NOTIFY_MAX_AGE_MS+1,
  source:stocks[0].quoteSource,stockSnapshot:stocksVersion,roster:roster.sha256,
  amount:amounts.amountCount===b.n&&amounts.amountBasis==='explicit'?amounts.amountCny:null,
  limitUpEstimate:zt,limitDownEstimate:dt};
}
function boardEvidence(S,results,now){
 const original=observedPool(S,now),reported=results?.limits;
 if(!original||original.pool.supplemented||reported?.status!=='complete'||
    original.receipt.sourceDayProbed!==true||reported.receipt?.receivedAt!==original.receipt.receivedAt||
    reported.receipt?.tradeDate!==S.day||S.ztGroupingSource!==S.ztPoolSourceStatus||
    !usable(S.ztGroupingSource)||S.ztGroupingSource.receivedAt!==original.receipt.receivedAt)return null;
 const levels={},seen=new Set();
 for(const item of reported.items){
  const row=original.pool.members.get(item.code);
  if(!usable(item)||!row||row.name!==item.name||seen.has(item.code)||
     !Number.isSafeInteger(item.level)||item.level<1)return null;
  seen.add(item.code);
  levels[item.level]=(levels[item.level]||0)+1;
 }
 const known=S.ztPool.filter(z=>Number.isSafeInteger(z.breakCount)&&z.breakCount>=0);
 const hard=known.filter(z=>z.breakCount===0).length;
 if(!seen.size)return null;
 const broken=S.brokenPool;
 const pair=broken?.day===S.day&&broken.receivedAt<=now&&broken.expiresAt>now&&
  broken.sealedHash===S.ztPoolSourceStatus.rawHash&&broken.sealed===original.receipt.reported?broken:null;
 return {levels,observed:S.ztPool.length,hard,resealed:known.length-hard,
  breakCountMissing:S.ztPool.length-known.length,hardRate:known.length?Math.round(hard/known.length*100):null,
  receivedAt:original.receipt.receivedAt,expiresAt:Math.min(original.pool.until,pair?.expiresAt??Infinity),
  source:'eastmoney',brokenPool:pair};
}
module.exports={indexEvidence,sectorEvidence,breadthEvidence,boardEvidence,clock,sha,usable};
