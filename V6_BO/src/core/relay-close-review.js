'use strict';

const {pairedClosePrices,invalidPoolEvidence}=require('./close-review-evidence');

const {sealTime,groupPool,references}=require('./shortline-structure');
const {tags}=require('../research/shortline-market-backfill');

// Limit height comes only from the original Eastmoney pool. Matched THS
// labels describe that cohort, never the size of a whole industry.
function reviewGroups(pair,items){
 const sealed=items.filter(r=>r.limitUp).map(r=>({
  code:r.code,name:r.name,level:r.limitUpDays,firstSealTime:r.firstSealTime,
  refs:r.reason?.source==='同花顺涨停聚焦'?references(tags(r.reason.text),{provider:'ths'}):[]
 }));
 const tagged=sealed.filter(r=>r.refs.length).length;
 if(!sealed.length||tagged!==pair.sealed)return {tagged,themes:null,leaders:null};
 const knownAt=Math.max(pair.knownAt,...items.filter(r=>r.limitUp).map(r=>r.reason.reportReceivedAt));
 const groups=groupPool({date:pair.day,provider:'ths',scope:'eastmoney-sealed',complete:true,
  totalCount:pair.sealed,knownAt,sealed});
 const roles=new Map(sealed.map(x=>[x.code,[]]));
 const themes=groups.map(g=>{
  const codes=g.members.map(m=>m.code);
  if(codes.length>1&&g.complete&&g.leader)for(const m of g.members)
   roles.get(m.code).push({theme:g.name,role:m.role,basis:m.basis,leader:g.leader.code});
  return {name:g.name,strength:codes.length,codes};
 });
 const leaders=sealed.some(r=>!r.level)?null:sealed.map(r=>({code:r.code,name:r.name,score:r.level,roles:roles.get(r.code)}))
  .sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
 return {day:pair.day,knownAt,tagged,caliber:'ths-labels-on-eastmoney-sealed',themes,leaders,scoreCaliber:'eastmoney-lbc'};
}

// Derive both views from the same immutable provider pair. The cross-check
// certifies only closing prices. All intraday fields remain vendor reports.
function pairedPoolReview(report,context,day,now=Date.now()){
 const pair=pairedClosePrices(report,context,day,now);
 if(!pair)return null;
 const byCode=new Map([...report.sealed.records,...report.broken.records].map(row=>[row.symbol,row]));
 const reasons=new Map();
 if(Number.isSafeInteger(report.receivedAt)&&report.receivedAt>=Date.parse(day+'T15:00:00+08:00')&&report.receivedAt<=now){
  for(const r of Array.isArray(report.reasons)?report.reasons:[]){
   if(!byCode.has(r?.code))continue;
   const valid=!invalidPoolEvidence(r)&&!reasons.has(r.code)&&['同花顺涨停聚焦','同花顺 F10'].includes(r.source)&&
    typeof r.text==='string'&&r.text.trim()&&r.text.length<=500&&
    [r.tradeDate,r.day,r.reasonTradeDate].every(d=>d==null||d===day);
   reasons.set(r.code,valid?{source:r.source,text:r.text,day,reportReceivedAt:report.receivedAt}:null);
  }
 }
 const buckets=new Map();
 let unknownLevel=0;
 const items=pair.items.map(quote=>{
  const row=byCode.get(quote.code),sealed=quote.kind==='sealed';
  const level=sealed&&Number.isSafeInteger(row.consecutiveLimits)&&row.consecutiveLimits>0?row.consecutiveLimits:null;
  if(level){
   if(!buckets.has(level))buckets.set(level,[]);
   buckets.get(level).push(quote.code);
  }else if(sealed)unknownLevel++;
  const first=sealTime(row.firstSealTime),last=sealed?sealTime(row.lastSealTime):null;
  const reversed=first&&last&&first>last;
  return {...quote,day,limitUp:sealed,broken:!sealed,limitUpDays:level,reason:sealed?reasons.get(quote.code)??null:null,
   breakCount:Number.isSafeInteger(row.breakCount)&&row.breakCount>=0?row.breakCount:null,
   industry:typeof row.industry==='string'&&row.industry.trim()?row.industry:null,
   firstSealTime:reversed?null:first,lastSealTime:reversed?null:last,
   sealedFundsCny:sealed&&Number.isFinite(row.sealedFundsCny)&&row.sealedFundsCny>=0?row.sealedFundsCny:null,
   limitUpPrice:!sealed&&Number.isFinite(row.limitUpPrice)&&row.limitUpPrice>row.price?row.limitUpPrice:null};
 });
 const tiers=[...buckets].sort(([a],[b])=>b-a).map(([boards,codes])=>({boards,count:codes.length,codes}));
 return {...pair,items,tiers,unknownLevel,fullMarketVerified:false,groups:reviewGroups(pair,items),
  poolSource:'eastmoney',sealedTotal:report.sealed.totalCount,brokenTotal:report.broken.totalCount,
  sealedComplete:report.sealed.complete,brokenComplete:report.broken.complete};
}

function relayCloseReview(report,context,day,now=Date.now()){
 const paired=pairedPoolReview(report,context,day,now);
 if(!paired)return null;
 const {unknownLevel}=paired;
 const items=paired.items.filter(r=>r.limitUpDays).map(r=>({
  code:r.code,name:r.name,kind:r.kind,price:r.price,pct:r.pct,reportedPct:r.reportedPct,
  quoteAt:r.quoteAt,receivedAt:r.receivedAt,level:r.limitUpDays,breakCount:r.breakCount,industry:r.industry
 }));
 const counts=paired.tiers.map(t=>({level:t.boards,count:t.count})).reverse();
 return {
  day,source:paired.source,poolReceivedAt:paired.poolReceivedAt,knownAt:paired.knownAt,
  sealed:paired.sealed,excludedBroken:paired.broken,unknownLevel,counts,items,
  levelBasis:'eastmoney-reported-consecutive-limits',historicalOnly:true,intradayTimeVerified:false,
  fullMarketVerified:false,canTrade:false,canNotify:false,decisionUsable:false
 };
}

module.exports={relayCloseReview,pairedPoolReview};

// Only invoked for editors. Reuse the original research ranking and its caps,
// without sending observations to the live queue or reading current model weights.
async function rankRelayClose(report,proof,context,scan,dirs,engine){
 const {day,items}=proof;
 if(scan.day!==day||!scan.snapshotId||!items.length||proof.unknownLevel)return null;
 const {reportedHistory,reconciledRelayHistory}=require('./close-market-scan');
 const {matchingVolume,comparableHistory}=require('./local-close-review');
 const stocks=[...context.observations()];
 if(stocks.length<200||stocks.length!==context.breadth.observed||
    stocks.some(x=>x.tradeDate!==day||!Number.isFinite(x.pct)))return null;
 const {adv,dec}=context.breadth;
 const resolve=require('./close-turnover-check').resolver(dirs,day,Date.now(),context.rosterCodes);
 const stockIndex=new Map(stocks.map(q=>[q.code,q]));
 if(stockIndex.size!==stocks.length)return null;
 const state={historicalOnly:true,ztDay:day,stocks,stockIndex,ztPool:[],sectors:[],ztBySector:Object.create(null),klines:new Map(),
  beta:+(stocks.reduce((sum,r)=>sum+r.pct,0)/stocks.length).toFixed(2),
  breadth:{upRatio:adv+dec?Math.round(adv*100/(adv+dec)):null}};
 const trace=new Map(),history=new Map();
 const raw=new Map(report.sealed.records.map(x=>[x.symbol,x]));
 for(const x of items){
  const r=raw.get(x.code);
  if(!r||!x.industry||x.industry==='未知'||!Number.isFinite(r.sealedFundsCny)||r.sealedFundsCny<0||
     !Number.isFinite(r.amountCny)||r.amountCny<=0||!Number.isFinite(r.floatCapCny)||r.floatCapCny<=0||
     !Number.isFinite(r.turnoverPct)||r.turnoverPct<0||x.breakCount==null||!/^\d{6}$/.test(r.firstSealTime))return null;
  const z={code:x.code,name:x.name,sector:engine.themeOfSec(x.industry),tradeDate:day,price:x.price,pct:x.pct,
   amount:r.amountCny,sealAmount:r.sealedFundsCny,floatCap:r.floatCapCny,turnover:r.turnoverPct,
   totalCap:Number.isFinite(r.totalCapCny)&&r.totalCapCny>0?r.totalCapCny:null,
   firstSeal:r.firstSealTime,limitUpCount:x.level,breakCount:x.breakCount};
  state.ztPool.push(z);
  (state.ztBySector[z.sector]??=[]).push(z);
  if(engine.A.isJunkName(x.name)||x.level>3){
   trace.set(x.code,{status:'excluded',reason:x.level>3?'仅作市场高度参考':'名称过滤'});
   continue;
  }
  if(state.ztPool.length%8===0)await new Promise(resolve=>setImmediate(resolve));
  let data;
  try{
   data=reportedHistory(scan,dirs,x.code)||reconciledRelayHistory(scan,dirs,stockIndex.get(x.code),resolve);
  }
  catch{throw Error('接力日线归档已改变');}
  if(!data)continue;
  const {quote:q,history:k}=data;
  if(q.code!==x.code||q.price!==x.price||q.name!==x.name||q.quoteAt!==x.quoteAt||q.receivedAt!==x.receivedAt||
     q.pct!==x.pct||k.rows.length<25||!comparableHistory(q,k,day,Date.now(),['ths','tx','em'])||
     !matchingVolume(q,k,k.rows.at(-1)))continue;
  state.klines.set(x.code,k);
  history.set(x.code,{source:k.src,receivedAt:k.receivedAt,bars:k.rows.length,
    ...(data.historyHash?{hash:data.historyHash}:{}),turnoverCheck:data.turnoverCheck??null});
 }
 state.mainline=engine.computeMainlineFor(state);
 const first=engine.scanYiEr(state,trace),relay=engine.scanLianbanRelay(state,trace);
 for(const list of [first,relay])list.forEach((x,i)=>{
  trace.set(x.code,{status:'ranked',rank:i+1,score:x.fused,reason:x.why});
 });
 const high=Math.max(...items.map(x=>x.level));
 const decisions=state.ztPool.map(z=>({
  code:z.code,level:z.limitUpCount,history:history.get(z.code)||null,sector:z.sector,
  breakCount:z.breakCount,turnover:z.turnover,firstSeal:z.firstSeal,sealAmount:z.sealAmount,amount:z.amount,
  ...trace.get(z.code)
 }));
 if(decisions.some(x=>!x.status))return null;
 return {day,snapshotId:scan.snapshotId,knownAt:Math.max(proof.knownAt,scan.knownAt,...[...history.values()].map(x=>Math.max(x.receivedAt,x.turnoverCheck?.receivedAt??0))),
  decisions,high,floor:engine.floor,beta:state.beta,upRatio:state.breadth.upRatio,
  historicalOnly:true,learnedAdjustment:false,canNotify:false,canTrade:false,decisionUsable:false};
}
module.exports.rankRelayClose=rankRelayClose;
