'use strict';
const {archiveBook,readLocal,localBook,mergeBatch,security,check,closeAt,nextDay}=require('./personal-daily-store');
const {scanUniverseWithRationale}=require('../strategy/scan-with-rationale');
const {normalizeStock}=require('../strategy/snapshot-normalizer');
const {prepareCandidateRisk}=require('../strategy/risk-filter');
const {barsToIndicators}=require('../strategy/historical-indicators');
const {tradeDay}=require('../core/learning-outcome-integrity');

const sourceOf=b=>b.kind==='archive'?'新浪历史日线':'本人导入日线';
const relative=(a,b)=>b>0&&Number.isFinite(a)?Math.round((a/b-1)*1e6)/1e4:null;
const nextCache=new Map();
function nextDate(day){
 if(!nextCache.has(day))nextCache.set(day,nextDay(day));
 return nextCache.get(day);
}
function upTo(rows,day){
 const i=rows.findIndex(b=>b.date===day);
 if(i<0)return null;
 let start=i;
 while(start>0&&nextDate(rows[start-1].date)===rows[start].date)start--;
 return rows.slice(start,i+1);
}
function quote(symbol,bars){
 const last=bars.at(-1),previous=bars.at(-2);
 return {code:symbol,name:security(symbol).name,day:last.date,price:last.close,
  open:last.open,high:last.high,low:last.low,volume:last.volume,amount:last.amount??null,
  previousClose:previous?.close??null,changePct:relative(last.close,previous?.close),
  volumeRatio:bars.length>=6?barsToIndicators(bars.slice(-6)).volumeRatio:null};
}
function stockFor(book,symbol,bars){
 const last=bars.at(-1),archive=book.kind==='archive';
 // Only the archived packet actually declares a historical 15:00 label.
 // Local files carry their true import time, never a backdated receipt.
 const timestamp=archive?Date.parse(last.observedAt):Math.max(...bars.map(b=>b.observedAt));
 return {symbol,priceBasis:'unadjusted',bars,feed:{source:'imported',timestamp},
  ...(archive?{source:'sina-kline-unadjusted',provider:'sina-cn-marketdata'}:{}),
  ...(last.amount!=null?{amount:last.amount,amountUnit:'CNY'}:{})};
}
function explain(item,stock){
 const {strategy,patterns,earlyResearch:early,rationale}=item;
 const strict=prepareCandidateRisk(normalizeStock(stock),stock,{requireLiquidityEvidence:true}).risk;
 const riskReview=early?.stage==='risk-review'||item.blockedBySafety||patterns?.matched?.some(x=>x.side==='bearish');
 const ruleList=rationale.selection.rules;
 const reasons=ruleList.map(rule=>({id:rule.id,label:rule.name,
  detail:rule.evidence?.filter(x=>typeof x==='string').join('；')||'',
  pool:patterns?.matched?.find(p=>rule.id==='pattern:'+p.id)?.pool||null}));
 // Preserve negative and overlapping pool evidence even if it did not qualify
 // for the original positive watchlist. Never turn it into an extra hit.
 for(const p of patterns?.matched||[])if(!reasons.some(r=>r.id==='pattern:'+p.id))
  reasons.push({id:'pattern:'+p.id,label:p.label,detail:p.detail,pool:p.pool});
 const watch=rationale.selection.watchEligible===true;
 const pass=watch&&strategy?.pass===true&&strict.pass===true&&!riskReview;
 const stage=riskReview?'risk':early?.stage==='observe'?'observe':watch?'pattern':'none';
 const invalidation=[...new Set([...(early?.alert?.invalidation||[]),...(rationale.conditions?.invalidation||[])])];
 const risks=[...new Set([...(early?.riskSignals||[]).map(s=>s.label),...strict.reasons,
  ...(rationale.risks||[]).map(x=>typeof x==='string'?x:x?.label).filter(Boolean)])];
 return {stage,reasons,risks,invalidation,watch,modelPass:pass,score:item.score,
  strategyVersion:strategy?.version||null,configHash:strategy?.configHash||null,
  matchedStrategies:(strategy?.strategies||[]).filter(s=>s.pass).map(s=>({name:s.name,score:s.score,minScore:s.minScore})),
  earlyStatus:early?.status||'unknown',metrics:early?.metrics||null};
}
function scanDay(book,day){
 const market=[],stocks=[],missing=[],byCode=new Map();
 let asOf=closeAt(day);
 for(const [code,rows] of book.stocks){
  const bars=upTo(rows,day);
  if(!bars){missing.push(code);continue;}
  const current=quote(code,bars);
  if(bars.length<27){
   current.unavailable='连续日线只有 '+bars.length+' 根，原扫描至少需要 27 根';
  }else{
   const stock=stockFor(book,code,bars);
   stocks.push(stock);
   asOf=Math.max(asOf,stock.feed.timestamp);
   byCode.set(code,{stock,current});
  }
  market.push(current);
 }
 const result=stocks.length?scanUniverseWithRationale({stocks,now:asOf,market:{},opportunityResearch:true,
  barEvidenceAsOf:asOf,requireReal:false}):null;
 let assessed=0;
 for(const item of result?.items||[]){
  const binding=byCode.get(item.symbol);
  if(!binding||item.patternDate!==day||item.rationale?.symbol!==item.symbol)throw Error('日线扫描证券或日期不一致');
  if(!item.quality?.usable||!item.quality.historical||item.quality.simulated||!item.patterns?.usable){
   binding.current.unavailable='原策略输入不完整';
   continue;
  }
  binding.current.signal=explain(item,binding.stock);
  assessed++;
 }
 const rank=new Map((result?.researchWatchlist||[]).map((w,i)=>[w.symbol,i]));
 const signals=market.filter(r=>r.signal&&r.signal.stage!=='none')
  .sort((a,b)=>(rank.get(a.code)??Infinity)-(rank.get(b.code)??Infinity)||a.code.localeCompare(b.code));
 const hits=signals.filter(x=>['observe','pattern'].includes(x.signal.stage));
 const coverage=book.stocks.size;
 const status=!market.length?'unavailable':!assessed?'insufficient':assessed===coverage?'complete':'partial';
 const change=market.map(x=>x.changePct).filter(Number.isFinite);
 const breadth=change.length?{up:change.filter(x=>x>0).length,down:change.filter(x=>x<0).length,
  flat:change.filter(x=>x===0).length,comparable:change.length}:null;
 return {day,status,scope:coverage,market,assessed,missing,breadth,signalCodes:signals.map(x=>x.code),
  count:status==='complete'?hits.length:null,fullMarket:false,canTrade:false,canNotify:false,learningEligible:false};
}
function chartFor(book,code,day){
 check(security(code),'未核实证券身份');
 const all=book.stocks.get(code),bars=all&&upTo(all,day);
 check(bars,'该证券在所选日期缺少日线');
 const rows=bars.map(b=>({code,date:b.date,open:b.open,close:b.close,high:b.high,low:b.low,
  volume:b.volume,volumeShares:b.volume,volumeUnit:'shares',volumeStatus:'reported',priceBasis:'unadjusted',
  ...(b.amount!=null?{amount:b.amount,amountYuan:b.amount,amountMethod:'reported',amountUnit:'CNY',amountStatus:'reported'}:{})}));
 return {code,name:security(code).name,day,period:'day',rows,indicators:barsToIndicators(bars),
  gapBefore:bars[0]!==all[0],dataQuality:{tradeDate:day,source:sourceOf(book),priceBasis:'unadjusted',
   securityIdentity:'matched',learningEligible:false,receivedAt:null,quoteAt:null,
   amountMethod:rows.every(r=>r.amount!=null)?'reported':null,amountUnit:'CNY'}};
}
function nextReview(book,scan){
 const next=nextDate(scan.day);
 const signals=new Map(scan.market.map(r=>[r.code,r]));
 const comparisons=scan.signalCodes.map(code=>{
  const s=signals.get(code),bar=next&&book.stocks.get(code)?.find(b=>b.date===next);
  return {code,name:s.name,day:scan.day,price:s.price,next,stage:s.signal.stage,
   reasons:s.signal.reasons.map(x=>x.label),risks:s.signal.risks,
   close:bar?.close??null,open:bar?.open??null,changePct:bar?relative(bar.close,s.price):null,
   openGapPct:bar?relative(bar.open,s.price):null};
 });
 return {day:scan.day,next,comparisons,count:scan.count,assessed:scan.assessed,status:scan.status,
  observed:comparisons.filter(x=>x.close!=null).length};
}
function createPersonalDaily(file,{clock=Date.now}={}){
 let archive,local,version;
 const scanned=new Map();
 function cached(b,d){
  const key=b.kind+'/'+b.version+'/'+d;
  if(!scanned.has(key)){
   const value=scanDay(b,d);
   while(scanned.size>=4)scanned.delete(scanned.keys().next().value);
   scanned.set(key,value);
  }
  return scanned.get(key);
 }
 function read(options={}){
  const now=clock(),{kind,day,code,view='scan',version:expected}=options;
  check([undefined,'archive','local'].includes(kind)&&['scan','chart','review'].includes(view),'不支持的日线操作');
  // A damaged local file must never silently substitute the packaged history.
  // An explicit request for the archive stays independent.
  if(kind!=='archive'){
   const input=readLocal(file);
   if(!local||version!==input.version){
    local=localBook(input,now);
    version=input.version;
   }
  }
  const useArchive=kind==='archive'||kind==null&&!local?.stocks.size;
  if(useArchive&&!archive)archive=archiveBook(now);
  const b=useArchive?archive:local;
  const chosen=day??b.dates.at(-1);
  check(!expected||expected===b.version,'档案已经更新，请刷新后重试');
  check(chosen&&tradeDay(chosen)&&/^\d{4}-\d\d-\d\d$/.test(chosen)&&closeAt(chosen)<=now,'没有已收盘的可核实交易日');
  check(!b.latestImport||b.latestImport<=now,'本机时间早于导入，日线待核实');
  const identity={ok:true,kind:b.kind,version:b.version,source:sourceOf(b),day:chosen,importedAt:b.latestImport};
  if(view==='chart'){
   check(!!kind&&!!expected&&!!day,'个股图表须指定同一档案及日期');
   return {...identity,...chartFor(b,code,chosen)};
  }
  const scan=cached(b,chosen);
  if(view==='review'){
   check(!!kind&&!!expected&&!!day,'请先读取当日日线');
   const prior=b.dates.filter(d=>d<chosen).at(-1);
   const previous=prior&&nextDate(prior)===chosen?nextReview(b,cached(b,prior)):null;
   return {...identity,previous,selected:nextReview(b,scan)};
  }
  return {...identity,...scan,days:b.dates,localVersion:version??null,
   localAvailable:local?local.stocks.size>0:null,nameDay:'2026-12-29',priceBasis:'unadjusted'};
 }
 return {read,importFiles(input){
  const result=mergeBatch(file,input,clock());
  local=null;version=null;
  scanned.clear();
  return {ok:true,...result};
 }};
}
module.exports={createPersonalDaily,scanDay,chartFor,nextReview,upTo};
