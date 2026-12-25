 'use strict';
const {barsToIndicators}=require('./historical-indicators');
const {barOwnersMatch,aShareIdentity,completeOHLCV}=require('./kline-bar-validation');
const {dailyModelClock,clockFields}=require('./model-evidence-clock');
const SOURCES=new Set(['eastmoney','tonghuashun','akshare','simulated','imported']);
const num=x=>typeof x==='number'&&Number.isFinite(x);
const scalarNumber=x=>num(x)||(typeof x==='string'&&x.trim()!==''&&Number.isFinite(Number(x)));
// The feed timestamp is not a certification of the date or origin of every bar.
const validTime=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;
const marketDay=x=>new Date(x+8*3600000).toISOString().slice(0,10);
const tags=x=>[x?.source,x?.mode,x?.quoteMode,x?.dataMode,x?.feedMode];
const syntheticTag=/(?:^|[-_:/\.\s])(?:simulat(?:ed|ion)?|fixture|mock|synthetic|test|backtest|demo)(?:$|[-_:/\.\s])/i;
const historicalTag=/(?:^|[-_:/\.\s])(?:import(?:ed)?|histor(?:y|ical)|read[-_ ]?only)(?:$|[-_:/\.\s])/i;
const tagged=(row,pattern)=>tags(row).some(v=>typeof v==='string'&&pattern.test(v));
const flagged=(row,keys)=>keys.some(k=>row?.[k]===true);
// Match the shared quote contract: a declared conflict flag must be boolean false.
const disputed=row=>row!=null&&(['sourceConflict','quoteSourceConflict','conflict'].some(k=>Object.hasOwn(row,k)&&row[k]!==false)||row.evidenceStatus==='conflict'||row.quoteStatus==='conflict');
// The cache adapter keeps exact shares beside fractional lots. An unmarked
// series still requires integral volume. Never round away a threshold crossing.
function validVolume(bar){
 if(bar.volumeUnit==='lots'&&bar.volumeShares!==undefined)
  return bar.sharesPerLot===100&&Number.isSafeInteger(bar.volumeShares)&&bar.volumeShares>=0&&
   bar.volume===bar.volumeShares/100;
 return Number.isSafeInteger(bar.volume)&&bar.volume>=0;
}
function validateBars(bars,{requireDates=false}={},checkConflicts){
 const errors=[];
 if(!Array.isArray(bars)||bars.length<2)return {usable:false,errors:['历史K线数量不足']};
 let dated=0,previous=null;
 for(let i=0;i<bars.length;i++){
  const b=bars[i];
  if(checkConflicts&&disputed(b))errors.push(`第${i}根K线来源冲突或冲突声明无效`);
  if(!Object.hasOwn(bars,i)||!completeOHLCV(b)||![b.open,b.high,b.low,b.close].every(num)||[b.open,b.high,b.low,b.close].some(x=>x<=0)||
   b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close)||
   !validVolume(b)||(b.amount!==undefined&&(!num(b.amount)||b.amount<0))){
   errors.push(`第${i}根K线OHLCV无效`);continue;
  }
  if(b.date!==undefined&&b.date!==null&&b.date!==''){
   dated++;const d=String(b.date);
   if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d+'T00:00:00Z'))||new Date(Date.parse(d+'T00:00:00Z')).toISOString().slice(0,10)!==d)errors.push(`第${i}根K线日期无效`);
   else if(previous!==null&&d<=previous)errors.push(`第${i}根K线日期重复或倒序`);
   else previous=d;
  }
 }
 if(requireDates&&dated!==bars.length)errors.push('历史K线日期不完整');
 if(dated!==0&&dated!==bars.length)errors.push('历史K线日期字段不一致');
 return {usable:errors.length===0,errors};
}
// Structure alone is never a research-eligibility decision. Only archive
// consumers that independently quarantine each disputed bar may use it.
function validateHistoricalBarStructure(bars,options){return validateBars(bars,options,false);}
function validateHistoricalBars(bars,options){return validateBars(bars,options,true);}
function validateFeed(stock,{now=Date.now(),maxAgeMs=900000,requireReal=false,indicatorContext,barEvidenceAsOf}={}){
 const errors=[],warnings=[],safeStock=stock&&typeof stock==='object'?stock:{},feed=safeStock.feed&&typeof safeStock.feed==='object'?safeStock.feed:{},bars=safeStock.bars;
 const validClock=validTime(now);
 const validTimestamp=validTime(feed.timestamp);
 const provenanceRows=[safeStock,feed,...(Array.isArray(bars)?bars:[])];
 if(provenanceRows.some(disputed))errors.push('行情或历史K线来源冲突，禁止用于研究信号');
 const simulated=provenanceRows.some(row=>flagged(row,['simulated','synthetic','mock','fixture','test'])||tagged(row,syntheticTag));
 const historical=provenanceRows.some(row=>flagged(row,['imported','readOnlyBackup'])||tagged(row,historicalTag));
 let barDate=null,barAgeDays=null,lateBarCount=0,lateBarIndex=-1;
 const validAge=num(maxAgeMs)&&maxAgeMs>=0;
 if(!validClock||!validAge)errors.push('行情校验时间或新鲜度阈值无效');
 if(!SOURCES.has(feed.source))errors.push('缺少受支持的行情来源');
 if(requireReal&&(simulated||historical))errors.push('不允许将模拟或导入行情标为真实行情');
 if(!validTimestamp)errors.push('缺少有效毫秒时间戳');
 else if(validClock&&validAge){
  if(feed.timestamp>now+(requireReal?0:60000))errors.push('行情时间戳超前');
  if(feed.timestamp>now)warnings.push('行情时间位于未来');
  if(now-feed.timestamp>maxAgeMs)warnings.push('行情超过允许延迟');
 }
 if(!Array.isArray(bars)||bars.length<27)errors.push('历史K线少于27根');
 // Dated replay must reject a declared future receipt before any original
 // strategy consumes the bars. Fully undeclared legacy rows keep their old
 // unverified contract; an explicit clock/finality declaration is strict.
 if(barEvidenceAsOf!==undefined){
  if(!validTime(barEvidenceAsOf))errors.push('历史K线证据截止时点无效');
  else if(Array.isArray(bars))for(let i=0;i<bars.length;i++){
   const bar=bars[i];if(!bar||typeof bar!=='object')continue;
   const declared=[...clockFields,'complete','closed','isClosed','final'].some(k=>Object.hasOwn(bar,k));
   if(!declared)continue;
   const close=Date.parse(bar.date+'T15:00:00+08:00');
   if(!Number.isFinite(close)||dailyModelClock(bar,close,false)>barEvidenceAsOf){
    lateBarCount++;lateBarIndex=i;errors.push(`第${i}根K线证据在评估时点后才可用或未完成`);break;
   }
  }
 }
 const ind=barOwnersMatch(safeStock,bars)?barsToIndicators(bars,indicatorContext):
  {valid:false,ready:false,reason:'历史K线证券或市场身份不一致'};
 if(!ind.valid)errors.push(ind.reason);
 if(ind.valid&&bars.length>=2){
  const last=bars.at(-1);
  if(safeStock.close!==undefined){
   if(!scalarNumber(safeStock.close)||Number(safeStock.close)<=0)errors.push('快照价格无效');
   else if(Math.abs(Number(safeStock.close)-Number(last.close))>Math.max(.02,Number(last.close)*.001))errors.push('快照价格与最后K线不一致');
  }
  // Preserve fully undated legacy series. If dates are provided, they must be
  // complete, actual calendar days and strictly increasing; string order alone
  // can incorrectly accept an impossible date (e.g. September 31).
  const dated=bars.filter(b=>b.date!==undefined&&b.date!==null&&b.date!=='').length;
  if(dated>0&&dated!==bars.length)errors.push('历史K线日期字段不一致');
  if(requireReal&&dated!==bars.length)errors.push('真实行情研究缺少完整K线日期');
  if(dated>0){
   let previous=null;
   for(let i=0;i<bars.length;i++){
    const date=bars[i].date;
    if(date===undefined||date===null||date==='')continue;
    const millis=typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)?Date.parse(date+'T00:00:00Z'):NaN;
    if(!Number.isFinite(millis)||new Date(millis).toISOString().slice(0,10)!==date){
     errors.push('历史K线日期无效');break;
    }
    if(previous!==null&&date<=previous){errors.push('历史K线日期重复或倒序');break;}
    if(requireReal&&validClock&&validTimestamp&&date>marketDay(Math.min(now,feed.timestamp))){
     errors.push('K线日期晚于行情原观察日期');break;
    }
    previous=date;
   }
   if(dated===bars.length&&previous===last.date){
    barDate=previous;
    if(validClock)barAgeDays=(Date.parse(marketDay(now)+'T00:00:00Z')-Date.parse(barDate+'T00:00:00Z'))/86400000;
   }
  }
 }
 if(safeStock.isST||safeStock.suspended||safeStock.tradable===false)warnings.push('风险或不可交易标的');
 if(simulated)warnings.push('模拟行情，禁止作为实盘信号');
 if(historical)warnings.push('导入历史数据，非实时行情');
 const feedFresh=validClock&&validAge&&validTimestamp&&feed.timestamp<=now&&now-feed.timestamp<=maxAgeMs;
 const visiblePrefixResearchEligible=lateBarCount===1&&lateBarIndex===(Array.isArray(bars)?bars.length-1:-1)&&errors.length===1&&feedFresh;
 return {usable:errors.length===0,fresh:errors.length===0&&feedFresh,
  source:feed.source||null,timestamp:validTimestamp?feed.timestamp:null,simulated,historical,visiblePrefixResearchEligible,
  barDate,barAgeDays,freshnessBasis:'feed-timestamp-only',errors,warnings,indicatorReady:ind.valid&&ind.ready};
}
// Count the entire input before evaluating any candidate. The first copy of
// a duplicated security is just as ambiguous as the later copies.
const scanSymbol=stock=>String(stock?.symbol||stock?.code||'').trim();
function scanKey(symbol){
 if(!symbol)return null;
 try{const id=aShareIdentity(symbol);if(id)return id.exchange+':'+id.code;}catch{}
 return symbol;
}
function scanSymbolCounts(stocks){
 const counts=new Map();
 for(const stock of stocks){const key=scanKey(scanSymbol(stock));if(key)counts.set(key,(counts.get(key)||0)+1);}
 return counts;
}
function applyScanIdentityGate(quality,symbol,counts){
 const key=scanKey(symbol);
 if(!key||counts.get(key)!==1){
  quality.errors.push(key?'重复股票代码':'股票代码缺失');
  quality.usable=false;quality.fresh=false;quality.visiblePrefixResearchEligible=false;
 }
 return quality;
}
module.exports={validateFeed,validateHistoricalBars,validateHistoricalBarStructure,hasQuoteConflict:disputed,SOURCES,scanSymbol,scanSymbolCounts,applyScanIdentityGate};
