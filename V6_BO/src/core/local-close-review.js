'use strict';
const path=require('node:path');
const {readBoundedJson}=require('./bounded-evidence-json');
const {dailySecurityIdentity,dailyKlineMetadataValid,dailyProviderRowsValid,
  dailyKlineResearchEvidenceValid}=require('./kline-source-continuity');
const {quantHistoryConditions,quantAdjustment,quantRawScore}=require('./quant-history-conditions');
const {tencentVolumeUnit,sameTencentCloseAmount}=require('./public-market');
const {latestQuote}=require('./stock-measurements');
const {localReviewContext}=require('./local-close-breadth');
const {isJunkName}=require('../../analysis');

function comparableHistory(q,k,day,now,providers=['tx'],turnoverOnly=false) {
  if (!q || !/^\d{6}$/.test(q.code) || typeof q.name!=='string' || q.name.length>64 ||
      q.tradeDate!==day || q.canTrade!==false || q.canNotify!==false ||
      q.quoteSource!=='tencent' || q.volumeUnit!==tencentVolumeUnit(q.code) || q.priceBasis!=='unadjusted' ||
      q.quoteAt<Date.parse(day+'T15:00:00+08:00') || latestQuote([q],q.code,now)!==q ||
      !Number.isFinite(q.pct) || !Number.isFinite(q.volume) || q.volume<=0) return null;
  const bars=k?.rows;
  if (!Array.isArray(bars) || bars.length<(turnoverOnly?5:21) || bars.length>1000 ||
      !providers.includes(k.src)||k.adjust!=='qfq'||k.volumeUnit!=='lots'||
      dailySecurityIdentity(k,q.code)!=='matched' ||
      !dailyKlineMetadataValid(k,{expectedBasis:'qfq'}) || !dailyProviderRowsValid(bars,now) ||
      !dailyKlineResearchEvidenceValid(k,{observedAt:k.receivedAt,now}) ||
      bars.some(b=>b.turnover!=null&&(!Number.isFinite(b.turnover)||b.turnover<0))) return null;
  const last=bars.at(-1);
  if(last.date!==day || last.close!==q.price ||
     last.suspended===true || last.tradable===false) return null;
  return bars;
}
// Some close packets round an exact half lot down while the THS adapter
// rounds it up. Never widen this to a one-lot tolerance. Require the reported
// share count and a second, independently rounded CNY measurement.
function halfLotReceipt(q,k,b){
 return k.src==='ths'&&q.quoteSource==='tencent'&&q.volumeUnit==='lots'&&k.sharesPerLot===100&&
   Number.isSafeInteger(q.volume)&&Number.isSafeInteger(b.reportedVolumeShares)&&
   b.reportedVolumeShares===q.volume*100+50&&b.volume===q.volume+1&&
   q.amountMethod==='reported'&&k.amountMethod==='reported'&&q.amountUnit==='CNY'&&k.amountUnit==='CNY'&&
   (b.amountMethod==null||b.amountMethod==='reported')&&(b.amountStatus==null||b.amountStatus==='reported')&&
   !q.amountConflict&&(q.amountStatus==null||q.amountStatus==='reported')&&
   Number.isFinite(b.amount)&&b.amount>0&&q.amount>0&&sameTencentCloseAmount(q.code,q.amount,b.amount)&&
   ['open','high','low'].every(field=>q[field]===b[field]);
}
// Run the existing rules against both end points, including the volume
// verdict and score adjustment. Never publish the alternate calculation.
function stableVolumeDecision(q,k,shares){
 const A=require('../../analysis'),before=k.rows.slice(0,-1),last=k.rows.at(-1);
 if(before.length<20)return false;
 const signature=rows=>{
  const conditions=quantHistoryConditions(rows,q.pct,q.turnover);
  const adjust=quantAdjustment(A,rows,q.price,k.adjust);
  const sum=range=>range.reduce((v,r)=>v+r.volume,0);
  const profitRatio=A.calcProfitRatio(rows);
  return JSON.stringify([conditions.shrink,conditions.breakout,
   sum(rows.slice(-3))>sum(rows.slice(-6,-3)),adjust.adjustment,adjust.chipUsable,adjust.volumeUsable,
   A.volTenOf(rows)?.verdict,profitRatio==null?null:profitRatio>=.7,
   A.scoreStock({rows,profitRatio,pct:q.pct}).score]);
 };
 const expected=signature(k.rows);
 return [shares,last.reportedVolumeShares].every(n=>signature([...before,{...last,volume:n/100,reportedVolumeShares:n}])===expected);
}
function closeVolume(q,k,last){
 const {shares,dailyVolume}=require('./volume-consistency');
 const quote=shares(q.volume,q.volumeUnit,q.sharesPerLot);
 if(quote==null||quote<=0||!Number.isSafeInteger(q.volume))return null;
 const exact=last.reportedVolumeShares;
 if(exact!=null&&(!Number.isSafeInteger(exact)||exact<=0||Math.round(exact/100)!==last.volume))return null;
 if(q.volumeUnit==='shares'?exact===quote:last.volume===q.volume||halfLotReceipt(q,k,last))
  return {selected:exact??quote,reason:exact==null||exact===quote?'exact':'rounded-lots'};
 // Never use the tolerance for a same-provider revision, an unknown unit,
 // or an unaligned price series. Prices and amount keep their original gates.
 if(k.src!=='ths'||q.quoteSource!=='tencent'||k.code!==q.code||q.tradeDate!==last.date||
    k.frequency!=='1d'||k.volumeUnit!=='lots'||k.sharesPerLot!==100||exact==null||
    k.adjust!=='qfq'||q.priceBasis!=='unadjusted'||q.volumeUnit!==tencentVolumeUnit(q.code)||
    q.price!==last.close||q.preClose!==k.rows.at(-2)?.close||
    ['open','high','low'].some(key=>!Number.isFinite(q[key])||q[key]!==last[key])||
    q.amountUnit!=='CNY'||k.amountUnit!=='CNY'||q.amountMethod!=='reported'||k.amountMethod!=='reported'||
    [q,last].some(r=>r.amountStatus!=null&&r.amountStatus!=='reported'||r.amountMethod!=null&&r.amountMethod!=='reported'||
      r.volumeStatus!=null&&r.volumeStatus!=='reported'||r.volumeUnitConflict||r.sourceConflict||r.quoteSourceConflict||r.halt)||
    q.amountConflict||last.amountConflict||!(last.amount>0)||!Number.isFinite(last.amount)||
    !sameTencentCloseAmount(q.code,q.amount,last.amount))return null;
 const proof=dailyVolume(q.code,last.date,
  {source:k.src,value:exact,unit:'shares',trusted:true,suspended:last.suspended},
  {source:q.quoteSource,value:q.volume,unit:q.volumeUnit,trusted:true,suspended:q.suspended},
  {sensitive:true,unchanged:()=>stableVolumeDecision(q,k,quote)});
 return proof.accepted?{...proof,decisionStable:true}:null;
}
function calculationBars(rows,proof){
 if(!proof?.delta)return rows;
 return [...rows.slice(0,-1),{...rows.at(-1),volume:proof.selected/100}];
}
function matchingVolume(q,k,last){return !!closeVolume(q,k,last);}
function reviewSecurity(q,k,day,now,providers=['tx'],validated=null) {
  if(!q||isJunkName(q.name)||!Number.isFinite(q.floatCap)||q.floatCap<40e8)return null;
  const bars=comparableHistory(q,k,day,now,providers);
  if(!bars)return null;
  const last=bars.at(-1);
  // The two-day turnover input uses today's quote and the preceding bar.
  // A discrepancy in today's volume still vetoes volume-based strategies.
  validated?.(bars);
  const volumeCheck=closeVolume(q,k,last);
  if(!volumeCheck)return null;
  const turnover=Number.isFinite(q.turnover)&&q.turnover>=0?q.turnover:null;
  const calculation=calculationBars(bars,volumeCheck);
  const c=quantHistoryConditions(calculation,q.pct,turnover);
  const rule=(id,match,reason)=>({id,state:match==null?'unknown':match?'hit':'miss',reason});
  const turnoverRule=(id,match,reason)=>c.turnoverRatio==null?
    rule(id,null,'缺当日或前五日换手率，无法计算换手率倍数'):rule(id,match,reason);
  const row={volumeShares:volumeCheck.selected,...(volumeCheck.reason==='within-three-lots'?{volumeCheck}:{}),code:q.code,name:q.name,price:q.price,pct:q.pct,turnover,turnoverRatio:c.turnoverRatio,
    quoteAt:q.quoteAt,receivedAt:q.receivedAt,historyAt:k.receivedAt,historyThrough:last.date,
    historySource:k.src,historyBasis:'qfq',barCount:bars.length,
    ma5:c.ma5,ma10:c.ma10,ma20:c.ma20,high20:c.high20,volume:last.volume,
    reportedVolume:q.volume,reportedVolumeUnit:q.volumeUnit,
    volume5:c.volume5,previousVolume:bars.at(-2).volume,volumeUnit:'lots',
    rules:[
      rule(1,null,'缺全市场两日换手前百排名'),
      rule(2,c.shrink,'涨幅为正、量低于前日、收盘不低于五日均线的99.5%'),
      turnoverRule(3,c.moderate,'涨幅(3.1%,7%)、换手率倍数[0.7,1.92]、换手(4.5%,10%)'),
      turnoverRule(4,c.expansion,'换手率倍数>1.4、换手(5%,10%]、涨幅(3%,5%]'),
      rule(5,null,'缺同日板块热度与同板块涨停数'),
      rule(6,c.volume5==null?null:c.breakout,'五日、十日、二十日均线多头，收盘达到前二十日最高价，量超过前五日有量均值1.3倍')
    ]};
  const hitIds=row.rules.filter(r=>r.state==='hit').map(r=>r.id);
  const unknownIds=row.rules.filter(r=>r.state==='unknown').map(r=>r.id);
  const {adjustment,chipUsable,volumeUsable,description}=quantAdjustment(require('../../analysis'),calculation,q.price,k.adjust);
  row.scoreEvidence={hitIds,unknownIds,adjustment,chipUsable,volumeUsable,description,
    observedRaw:hitIds.length?quantRawScore(hitIds.length,q.pct,adjustment):null,
    finalScore:null,smoothed:false,canTrade:false,canNotify:false};
  return row;
}

// Only a separately labelled close review. No synthetic intraday snapshot,
// cursor, market-regime score, publication, trading or notification authority.
function localCloseReview(state,directory,quotes,cache) {
  const context=localReviewContext(state,directory);
  if(!context || !Array.isArray(quotes) || quotes.length>20 ||
      new Set(quotes.map(q=>q?.code)).size!==quotes.length) return null;
  const {breadth,breadthScore,qualifiedObserved}=context;
  const rows=[],now=Date.now();
  for(const q of quotes) {
    if(!/^\d{6}$/.test(q?.code)||!context.agrees(q))continue;
    try {
      const history=readBoundedJson(path.join(cache,q.code+'.json'),
        {maxBytes:2*1024*1024,localOnly:true,rejectPublic:true});
      const row=reviewSecurity(q,history,breadth.day,now);
      if(row)rows.push(row);
    } catch { /* Unreadable bars cannot certify a zero hit. */ }
  }
  return {...breadth,kind:'local-close-review',breadthScore,qualifiedObserved,
    knownAt:Math.max(breadth.knownAt,...rows.flatMap(r=>[r.historyAt,r.receivedAt])),
    decisionUsable:false,completeForScope:false,requested:quotes.length,reviewed:rows.length,
    matched:rows.filter(r=>r.scoreEvidence.hitIds.length).length,
    ruleCoverage:Array.from({length:6},(_,i)=>({id:i+1,
      hits:rows.filter(r=>r.rules[i].state==='hit').length,
      misses:rows.filter(r=>r.rules[i].state==='miss').length,
      unknown:rows.filter(r=>r.rules[i].state==='unknown').length})),rows};
}
module.exports={calculationBars,matchingVolume,localCloseReview,reviewSecurity,comparableHistory};
