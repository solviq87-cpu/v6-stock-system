'use strict';
// Shared advisory projection for a selection or an existing owner watch.
// No event from here grants candidate, delivery, execution or learning rights.
const {candidateRisk,historicalInput}=require('../server/personal-risk');
const {inspectQuote}=require('./qualification');
const {tradeDay}=require('../core/settled-calendar');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {chartPercent}=require('../core/kline-source-continuity');
const {candidateRiskVeto}=require('../core/candidate-entry-receipt');
const {normalizeStock}=require('../strategy/snapshot-normalizer');
const {baseQuoteEligibility,quoteUseEligibility,quoteChangePercent,measurementIssues,
 closePublicationWindow,publicationQuote,orderSizeInputsAtTick}=require('../core/quote-evidence');
const {numGapRaw}=require('./auction-common');
const {dailyEvidence,sectorEvidence,newsEvidence,gapEvidence,priceEvidence}=require('./monitor-risk-evidence');
const clock=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const asserted=value=>value===true||value===1||typeof value==='string'&&/^(true|1)$/i.test(value.trim());
const textList=a=>[...new Set(a.flat().filter(x=>typeof x==='string'&&x.trim()))];

function readQuote(q,{row,day,now,state,previous,missing,cache}){
 if(!q||q.code!==row.code||q.name!==row.name||q.symbol!=null&&q.symbol!==row.code||
    q.priceBasis!=='unadjusted'||q.tradeDate!=null&&q.tradeDate!==day||
    historicalInput(q)||marketEvidenceAdverse(q)||q.priceConflict||q.fieldIssues?.f2||q.fieldIssues?.f124||
    previous?.quoteAt>q.quoteAt||previous?.quoteAt===q.quoteAt&&previous.price!==q.price||
    row.sourceAt>q.quoteAt||q.quoteAt===row.sourceAt&&row.entry?.price!=null&&row.entry.price!==q.price){
  missing.push('同股原始行情');
  return null;
 }
 if(cache?.quotes.has(q)){
  const saved=cache.quotes.get(q);
  missing.push(...saved.missing);
  return saved.result;
 }
 const result=quoteEvidence(q,{day,now,state,missing});
 cache?.quotes.set(q,{result,missing:[...missing]});
 return result;
}
function quoteEvidence(q,{day,now,state,missing}){
 const base=baseQuoteEligibility(q,now),use=quoteUseEligibility(q,now);
 const close=Date.parse(day+'T15:00:00+08:00');
 const valid=base.eligible||now>=close&&state.stocksAt<=now&&closePublicationWindow(q,state.stocksAt)||
   now<close&&publicationQuote(q,day,now);
 if(!valid||base.tradeDate!==day){
  missing.push('报价源、交易时段或时效');
  return null;
 }
 const pct=quoteChangePercent(q),expected=q.preClose>0?chartPercent(q.price,q.preClose,q.preClose):null;
 if(expected==null||pct==null||Math.abs(expected-pct)>.005001||
    q.change!=null&&(!Number.isFinite(q.change)||Math.abs(q.price-q.preClose-q.change)>.000001)){
  missing.push('涨跌幅与昨收核对');
  return {stock:q,pct:null,instant:false};
 }
 const instant=now<close&&use.canNotify===true&&inspectQuote(q,now).sourceEligible;
 if(!instant)missing.push('即时行情资格');
 return {stock:q,pct,instant};
}

function quoteRisks({stock:q,now,missing,add,block,pct}){
 const risk=candidateRisk(q),amount=risk.liquidity;
 if(risk.hardBlock)block();
 if(candidateRiskVeto(q)&&!risk.reasons.some(reason=>/ST|停牌|不可交易/.test(reason))){
  block();
  if(q.riskBlocked===true||q.riskWarning===true)add('filter:original','原风险过滤已拦截',true,q.quoteAt);
  else missing.push('原候选资格被否决，原因待核实');
 }
 const amountUnknown=amount.amountYuan==null||measurementIssues(q).amountStatus;
 if(amountUnknown){
  missing.push('人民币成交额或单位');
  block();
 }
 for(const reason of risk.reasons){
  if(amountUnknown&&reason.includes('成交额'))continue;
  if(reason==='ST/风险标的'&&![q.st,q.isST].some(asserted)&&!normalizeStock({name:q.name}).isST){
   missing.push('ST 状态');
   continue;
  }
  if(reason==='停牌'&&!['suspended','halted'].includes(q.tradeStatus)&&
     ![q.suspended,q.isSuspended,q.halt].some(asserted)){
   missing.push('停牌状态');
   continue;
  }
  if(reason.includes('评分证据异常')&&q.tradable!==false){
   missing.push('交易资格或风险评分');
   continue;
  }
  const id=reason.includes('成交额')?'liquidity':reason;
  add('filter:'+id,reason,true,q.quoteAt);
 }
 // f70ee237 server.js:13533 riskNoteOf. Keep the two original warning
 // bands separate from the strict pre-selection filter. No generic stop.
 if(pct!=null){
  if(pct>=8)add('chase-high','涨幅已高，追高需谨慎',false,q.quoteAt);
  else if(pct>=5)add('chase','涨幅偏高，注意回落',false,q.quoteAt);
  const gap=numGapRaw(q.code,q.name,pct);
  if(gap!=null&&gap>0&&gap<1)add('near-limit','距涨停仅'+gap.toFixed(1)+'%，封板不确定',false,q.quoteAt);
 }
 const funds=orderSizeInputsAtTick(q,now);
 if(!Number.isFinite(funds?.mainPct))missing.push('同刻资金流');
 else if(funds.mainPct<0)add('outflow','主力净流出（供应商订单口径）',false,q.quoteAt);
}

// One immutable worker generation. Replay only facts from the *same*
// original quote and series, never a signal-specific judgment or grant.
function createRiskReader(state,now){
 const cache={quotes:new WeakMap(),facts:new Map(),sectors:new Map()};
 return input=>assessRisk({...input,state,now},cache);
}
function sourceFacts(ctx){
 const {row,stock,kline,cache,add,block,missing,levels}=ctx;
 const cached=cache?.facts.get(row.code);
 let facts=cached;
 if(!facts||facts.stock!==stock||facts.kline!==kline||facts.name!==row.name){
  facts={name:row.name,stock,kline,levels:[],missing:[],events:[],blocked:false};
  const capture={...ctx,levels:facts.levels,missing:facts.missing,block:()=>{facts.blocked=true;},
    add:(...args)=>facts.events.push(args)};
  if(stock)try{quoteRisks(capture);}catch{facts.missing.push('原风险过滤');facts.blocked=true;}
  try{dailyEvidence(capture);}catch{facts.missing.push('日线与连板风险');}
  cache?.facts.set(row.code,facts);
 }
 if(facts.blocked)block();
 levels.push(...facts.levels.map(level=>({...level})));
 missing.push(...facts.missing);
 for(const event of facts.events)add(...event);
}
function assessRisk({row,stock,kline,state={},news,now=Date.now(),previous,watch}={},cache){
 const {code,name,signalId=null}=row||{};
 const day=clock(now)?aShareCalendarDate(now):null;
 const result={code,name,signalId,day,checkedAt:clock(now)?now:null,quoteAt:null,price:null,
  level:'unknown',reasons:[],missing:[],events:[],invalidation:[],levels:[],triggered:false,
  blocked:false,sector:null,canNotify:false,canTrade:false,canRecommend:false};
 const expected=(state.dailyRoster??state.roster)?.names?.get(code);
 if(!day||!tradeDay(day)||state.day!=null&&state.day!==day||
    typeof code!=='string'||!/^\d{6}$/.test(code)||typeof name!=='string'||!name.trim()||
    expected!=null&&expected!==name||row.symbol!=null&&row.symbol!==code||
    row.selectedAt!=null&&(!clock(row.selectedAt)||row.selectedAt>now)||
    row.sourceAt!=null&&(!clock(row.sourceAt)||row.sourceAt>(row.selectedAt??now))||
    historicalInput(row)||marketEvidenceAdverse(row)){
  result.missing.push('证券身份、选股时间或原始证据');
  result.blocked=true;
  return result;
 }
 const {invalidation,levels,events,missing}=result;
 invalidation.push(row.invalidation,row.invalidWhen);
 if(previous?.code!==code||previous.name!==name||previous.signalId!==signalId||
    previous.day!==day||!clock(previous.checkedAt)||previous.checkedAt>now)previous=null;
 const q=readQuote(stock,{row,now,day,state,previous,missing,cache});
 if(q){
  result.quoteAt=stock.quoteAt;
  result.price=stock.price;
 }
 const block=()=>{result.blocked=true;};
 const add=(id,reason,hard,at,eligible=true)=>{
  const known=clock(at)&&at<=now;
  const triggered=!!(known&&eligible&&q?.instant&&!row.researchOnly&&
    (row.validUntil==null||clock(row.validUntil)&&row.validUntil>now));
  if(hard)block();
  events.push({id,reason,level:hard?'high':'elevated',blocked:hard,at:known?at:null,triggered});
 };
 const ctx={row,stock:q?.stock,kline,state,news,now,day,previous,watch,levels,invalidation,cache,
  add,block,missing,pct:q?.pct};
 // Bad or absent evidence in one consumer must never erase a separate veto.
 function check(fn,label,required=false){
  try{return fn(ctx);}
  catch{missing.push(label);if(required)block();return null;}
 }
 sourceFacts(ctx);
 if(!q&&normalizeStock({name}).isST)add('filter:ST/风险标的','ST/风险标的',true,row.sourceAt,false);
 if(candidateRiskVeto(row)&&!result.blocked){
  block();
  missing.push('原入池风险或资格已被否决');
 }
 check(gapEvidence,'隔夜低开风险');
 check(newsEvidence,'资讯公告审核',true);
 check(priceEvidence,'冻结价位与跟踪条件',true);
 result.sector=check(sectorEvidence,'板块热度变化');
 if(!levels.length)missing.push('有效风险价位');
 if(!textList(invalidation).length)missing.push('原策略失效条件');
 events.sort((a,b)=>Number(b.blocked)-Number(a.blocked));
 result.level=events.some(e=>e.blocked)?'high':events.length?'elevated':'unknown';
 result.reasons=textList(events.map(e=>e.reason));
 result.invalidation=textList(invalidation);
 result.missing=textList(missing);
 result.triggered=events.some(e=>e.triggered);
 return result;
}
module.exports={assessRisk,createRiskReader};
