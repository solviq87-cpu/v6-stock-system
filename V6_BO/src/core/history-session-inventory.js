'use strict';
// One bounded instrument/window at a time. A gap is a request candidate only
// when an open session AND a dated listing are known. Eligibility is a strategy
// decision: ST and excluded-but-listed stocks still need historical prices.
const {aShareIdentity,barOwnersMatch}=require('../strategy/kline-bar-validation');
const {validateUniverseHistory,universeObservation}=require('./historical-universe');
const {readResearchCalendar,observedTime}=require('./research-calendar-source');
const {assessDailyBarFinality,isAShareCalendarDate:day}=require('./a-share-calendar');
const {auditKlineSourceContinuity,dailyKlineMetadataValid}=require('./kline-source-continuity');
const {assessDailyTurnoverBar}=require('./daily-turnover-sanity');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {exactLimitPrices,priceToTickCents,boardOf,isLimitUp,isLimitDown}=require('./a-share-price-limit');
const {digest,FLAGS}=require('./research-workspace-store');
const {resolveEvidenceUpstream}=require('./data-source-lineage');
const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10);
const periodStart=(d,frequency)=>frequency==='month'?d.slice(0,8)+'01':shift(d,-((new Date(d).getUTCDay()+6)%7));
function aggregate(sessions,calendar,frequency){
 const buckets=new Map();
 for(const session of sessions){
  const from=periodStart(session.date,frequency);
  if(!buckets.has(from))buckets.set(from,[]);
  buckets.get(from).push(session);
 }
 const result=[];
 for(const [from,group] of buckets){
  const end=frequency==='week'?shift(from,6):new Date(Date.UTC(+from.slice(0,4),+from.slice(5,7),0)).toISOString().slice(0,10);
  // Reject truncated edges even if every supplied row was continuous.
  if(calendar.calendar.from>from||calendar.calendar.to<end||
     calendar.tradeDates.some(d=>d>=from&&d<=end&&(d<group[0].date||d>group.at(-1).date))||
     group.some(x=>!['observed','suspended'].includes(x.status)))continue;
  const bars=group.filter(x=>x.status==='observed').map(x=>x.bar);
  if(!bars.length)continue;
  const volume=bars.reduce((a,b)=>a+b.volume,0);
  const amount=bars.every(b=>b.amount!=null)?bars.reduce((a,b)=>a+b.amount,0):null;
  if(!Number.isSafeInteger(volume)||amount!=null&&!Number.isFinite(amount))throw Error('聚合量额溢出');
  result.push({from,end,frequency,lastSession:group.at(-1).date,open:bars[0].open,close:bars.at(-1).close,
   high:Math.max(...bars.map(b=>b.high)),low:Math.min(...bars.map(b=>b.low)),volume,amount,
   tradedSessions:bars.length,inputHash:digest(group)});
 }
 return result;
}

function limitObservation(symbol,bar,master,basis,previous){
 // No inferred ex-date reference price, IPO exemption, or streak through a gap.
 if(!master||basis!=='unadjusted'||bar.noLimit!==false||bar.volume===0||master.actionIds.length)return null;
 const rule=exactLimitPrices({code:symbol,asOf:bar.date,st:master.isST,preClose:bar.preClose});
 if(rule.status!=='ok'||rule.rateBp!==master.limitPct*100)return null;
 const [high,low,close]=[bar.high,bar.low,bar.close].map(priceToTickCents);
 if(!high||!low||!close||high>rule.limitUpCents||low<rule.limitDownCents)throw Error('原价超出已声明涨跌停规则');
 const up=isLimitUp(close,rule.limitUpCents);
 return {up,down:isLimitDown(close,rule.limitDownCents),broken:!up&&isLimitUp(high,rule.limitUpCents),
  observedStreak:up?(previous?.observedStreak??0)+1:0,leftCensored:up&&(!previous||previous.leftCensored),
  regime:rule.regime,status:rule.evidenceStatus};
}

function datedMaster(rows,symbol,date){
 if(!rows.length)return null;
 const row=rows.find(r=>r.from<=date&&date<=r.through);
 if(!row)return null;
 const observation=universeObservation([row],symbol,date,{at:'open'});
 const s=observation.securityMaster;
 if(!s)return null;
 const expected=boardOf(symbol)?.replace(/^(sh|sz)-main$/,'main');
 if(s.board!==expected||!barOwnersMatch({symbol},[row,s])||
    s.name!==undefined&&(typeof s.name!=='string'||!s.name.trim()||s.name.length>128)||
    s.concepts!==undefined&&(!Array.isArray(s.concepts)||s.concepts.length>256||
      s.concepts.some(v=>typeof v!=='string'||!v.trim()||v.length>128)))throw Error('历史证券身份或分类冲突');
 return {name:s.name??null,sector:row.sector??null,concepts:s.concepts??null,board:s.board,
  listedOn:s.listedOn,delistedOn:s.delistedOn,isST:s.isST,suspended:s.suspended,limitPct:s.limitPct,
  actionIds:s.actionIds,source:s.source,version:s.dataVersion,knownAt:row.knownAt,availableAt:s.availableAt,
  masterKnownAt:s.knownAt,feeVersion:s.feeVersion,membershipSource:row.source,
  evidenceHash:s.evidenceHash,selectionEligible:observation.eligible};
}

// Calendar and dated membership are independent of a price provider. Cache
// diagnostics may reuse them without asserting an adjustment version.
function dailySessionScope({symbol,from,to,asOf,calendarFile,universeHistory=[]}){
 if(typeof symbol!=='string'||!/^\d{6}$/.test(symbol)||!boardOf(symbol)||!day(from)||!day(to)||from>to||
    !Number.isSafeInteger(asOf)||asOf>Date.now()||!assessDailyBarFinality(to,{observedAt:asOf,now:asOf}).usable||
    !Array.isArray(universeHistory)||universeHistory.length>1000)
  throw Error('日线审计身份、窗口或时点无效');
 const {exchange}=aShareIdentity(symbol);
 const calendar=readResearchCalendar({symbol,asOf,calendarFile});
 if(calendar.status!=='available'||from<calendar.calendar.from||to>calendar.calendar.to)
  throw Error(calendar.reason||'超出交易日历');
 const dates=calendar.tradeDates.filter(d=>d>=from&&d<=to);
 if(!dates.length)throw Error('窗口无开市日');
 if(universeHistory.length){
  validateUniverseHistory(universeHistory);
  if(universeHistory.some(r=>r.symbol!==symbol))throw Error('历史名册混入其他证券');
 }
 const sessions=dates.map(date=>{
  const master=datedMaster(universeHistory,symbol,date);
  const outside=!!master&&(date<master.listedOn||!!master.delistedOn&&date>=master.delistedOn);
  return {date,master,outside};
 });
 return {exchange,calendar,dates,sessions};
}

function inspectDailyHistory({symbol,from,to,asOf,calendarFile,universeHistory=[],bars=[],priceBasis,
 provider,volumeUnit,amountUnit,availableAt,adjustmentVersion=null}={}){
 if(!Array.isArray(bars)||bars.length>1000)throw Error('日线审计身份、窗口或时点无效');
 const {exchange,calendar,dates,sessions:membership}=dailySessionScope({symbol,from,to,asOf,calendarFile,universeHistory});
 const upstream=resolveEvidenceUpstream(provider);
 if(!upstream.ok||upstream.dataClass!=='a-share-daily'&&!['sina','eastmoney','tencent'].includes(provider)||!['unadjusted','qfq','hfq'].includes(priceBasis)||
    priceBasis!=='unadjusted'&&(typeof adjustmentVersion!=='string'||!adjustmentVersion.trim()||adjustmentVersion.length>128)||
    volumeUnit!=='shares'||amountUnit!==null&&amountUnit!=='CNY'||
    !Number.isSafeInteger(availableAt)||availableAt<=0||availableAt>asOf||
    !barOwnersMatch({symbol},bars)||!dailyKlineMetadataValid({rows:bars},{expectedBasis:priceBasis}))
  throw Error('日线来源、身份、单位、时点或复权口径无效');
 for(const [i,b] of bars.entries()){
  if(i&&b.date<=bars[i-1].date||marketEvidenceAdverse(b,{historical:true})||
     b.provider!=null&&b.provider!==provider||b.source!=null&&b.source!==provider||
     b.volumeUnit!=null&&b.volumeUnit!==volumeUnit||b.amountUnit!=null&&b.amountUnit!==amountUnit||
     b.adjustmentVersion!=null&&b.adjustmentVersion!==adjustmentVersion||
     b.vol!=null&&b.vol!==b.volume||b.amountBasis!=null&&b.amountBasis!=='actual-unadjusted-turnover'||
     b.finalized!=null&&b.finalized!==true||b.noLimit!=null&&typeof b.noLimit!=='boolean'||
     b.preClose!=null&&(!Number.isFinite(b.preClose)||b.preClose<=0)||
     b.limitPct!=null&&(!Number.isFinite(b.limitPct)||b.limitPct<=0||b.limitPct>100)||
     b.amount!=null&&(amountUnit!=='CNY'||!Number.isFinite(b.amount)||b.amount<0||
      (b.volume===0)!==(b.amount===0)||priceBasis==='unadjusted'&&!['in-range','no-trades'].includes(assessDailyTurnoverBar(b).status)))
   throw Error('日线可选字段、金额或身份冲突');
  for(const key of ['sourceTimestamp','quoteAt']){
   if(b[key]!=null){
    const at=observedTime(b[key]);
    if(!Number.isSafeInteger(at)||at>availableAt||require('./a-share-calendar').aShareCalendarDate(at)!==b.date)
     throw Error('原始行情时间无效');
   }
  }
  for(const v of [availableAt,...['knownAt','observedAt','availableAt','receivedAt','retrievedAt','firstKnownAt','recordedAt']
   .filter(k=>Object.hasOwn(b,k)).map(k=>observedTime(b[k]))])
   if(!Number.isSafeInteger(v)||v>availableAt||!assessDailyBarFinality(b.date,{observedAt:v,now:asOf}).usable)
    throw Error('日线尚未完成或取得时点冲突');
 }
 const audit=auditKlineSourceContinuity({primaryBars:bars,expectedDates:dates});
 if(audit.unexpectedDates.length)throw Error('日线不在指定交易日内');
 const byDate=new Map(bars.map(b=>[b.date,b])),sessions=[];
 let continuousThrough=null,blocked=false;
 for(const {date,master,outside} of membership){
  const bar=byDate.get(date)??null;
  if(bar&&(outside||master&&(bar.isST!=null&&bar.isST!==master.isST||bar.suspended!=null&&bar.suspended!==master.suspended||
     bar.limitPct!=null&&bar.limitPct!==master.limitPct||master.suspended&&bar.volume!==0)))
   throw Error('成交记录与历史名册冲突');
  const status=outside?'outside-listing':master?.suspended?'suspended':bar?.suspended?'unconfirmed-suspension':
   bar?'observed':master?'missing':'unknown-membership';
  const limits=status==='observed'?limitObservation(symbol,bar,master,priceBasis,sessions.at(-1)?.limits):null;
  sessions.push({date,status,master,bar,limits});
  if(!['observed','suspended','outside-listing'].includes(status))blocked=true;
  if(!blocked)continuousThrough=date;
 }
 const missing=sessions.filter(x=>x.status==='missing').map(x=>x.date);
 const unknown=sessions.filter(x=>!x.master).map(x=>x.date);
 const inputs={symbol,exchange,from,to,provider,priceBasis,adjustmentVersion,volumeUnit,amountUnit,
  calendarHash:calendar.metadata.sha256,availableAt,historyHash:digest(sessions.filter(s=>s.master).map(s=>[s.date,s.master])),barsHash:digest(bars)};
 return {...inputs,asOf,upstream:upstream.group,verifiedIndependent:false,verifiedExternal:false,
  generation:digest(inputs),maxObserved:bars.at(-1)?.date??null,continuousThrough,missing,unknown,
  missingAmount:sessions.filter(s=>s.status==='observed'&&s.bar.amount==null).map(s=>s.date),
  sessions,weeks:aggregate(sessions,calendar,'week'),months:aggregate(sessions,calendar,'month'),
  pointInTimeCertified:false,...FLAGS};
}
module.exports={dailySessionScope,inspectDailyHistory};
