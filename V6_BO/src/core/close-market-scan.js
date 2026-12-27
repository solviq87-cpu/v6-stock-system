'use strict';
const {sameTencentCloseAmount}=require('./public-market');
const {compareTrend,smallYangBoard}=require('./trend-pool-order');
const {quantRawScore,moderatePrice,expansionPrice}=require('./quant-history-conditions');
const {isAShareCalendarDate}=require('./a-share-calendar');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const {calculationBars,matchingVolume,reviewSecurity,comparableHistory}=require('./local-close-review');
const {readContext}=require('./close-stock-context');
const {localReviewContext}=require('./local-close-breadth');
const {quoteRecordId}=require('./quote-observation-view');
const {createHash}=require('node:crypto');
const path=require('node:path');
const A=require('../../analysis');
const {prescreenCandidates,twoDayTurnover}=require('./candidate-scan-coverage');
function prescreen(stocks,day){
 const cutoff=Date.parse(day+'T15:00:00+08:00');
 return prescreenCandidates(stocks.filter(q=>/^(00|60|30|68)\d{4}$/.test(q.code)),{
  tradeDay:day,isJunkName:A.isJunkName,capTooSmall:s=>s.floatCap>0&&s.floatCap<40e8,
  listedDaysAgo:d=>isAShareCalendarDate(d)?Math.floor((cutoff-Date.parse(d+'T00:00:00+08:00'))/86400000):null});
}

const supported=['ths','em','tx'];
const permissions={liveCertified:false,canTrade:false,canNotify:false,decisionUsable:false,historicalOnly:true};
const {conflict:turnoverConflict,resolver}=require('./close-turnover-check');
function evaluate(q,k,day,now,onHistory,onScorer,resolve,contexts){
 const tail=k?.rows?.at(-1);
 const disputed=Number.isFinite(tail?.turnover)&&Number.isFinite(q?.turnover)&&turnoverConflict(tail.turnover,q.turnover);
 const check=disputed?resolve?.(q,k):null;
 const selected=check?{...q,turnover:check.turnover}:q;
 const row=reviewSecurity(selected,k,day,now,supported,bars=>onHistory?.(bars,selected,check));
 if(!row)return null;
 const bars=calculationBars(k.rows,row.volumeCheck),last=bars.at(-1);
 if(['open','high','low'].some(field=>!Number.isFinite(q[field])||last[field]!==q[field])||
   !Number.isFinite(q.turnover)||q.turnover<0||q.turnover>100||
   disputed&&!check)return null;
 if(check?.selectedSource==='tencent'&&row.turnoverRatio!=null){
  // Historical THS float denominators disagree. Do not form a ratio
  // across definitions. A failed price prerequisite is still decisive.
  row.turnoverRatio=null;
  for(const [i,priceMatches] of [[2,moderatePrice],[3,expansionPrice]])
   row.rules[i]={id:i+1,state:priceMatches(q.pct)?'unknown':'miss',reason:'换手率分母不一致，未计算倍数'};
 }
 q=selected;
 const hit=row.rules.filter(x=>x.state==='hit').map(({id,reason})=>({id,text:reason}));
 const rawScore=hit.length?quantRawScore(hit.length,q.pct,row.scoreEvidence.adjustment):null;
 const validWindow=n=>bars.length>=n&&bars.slice(-n).every(b=>Number.isFinite(b.pct));
 const limits=n=>validWindow(n)?bars.slice(-n).filter(b=>A.isLimitUp(q.code,q.name,b.pct)).length:null;
 const profitRatio=A.calcProfitRatio(bars),zt90=limits(90);
 const ma60=bars.length>=60?bars.slice(-60).reduce((sum,b)=>sum+b.close,0)/60:null;
 const volumeSum=values=>values.reduce((sum,b)=>sum+b.volume,0);
 const recentVolume=volumeSum(bars.slice(-3)),priorVolume=volumeSum(bars.slice(-6,-3));
 // Missing rank or industry data matters only if no prerequisite has failed.
 const failsOne=q.pct<=0||q.pct>7?'涨幅不在 (0%,7%]':
  bars.slice(-3).some(b=>Number.isFinite(b.pct)&&b.pct<=0)?'近三日存在非正涨幅':
  profitRatio!=null&&profitRatio<.7?'获利盘不足 70%':zt90!=null&&zt90<2?'90 日涨停不足两次':null;
 const failsFive=q.floatCap>=500e8?'流通市值达到或超过 500 亿元':
  q.turnover<=3?'换手率未超过 3%':q.price<=2.5?'价格未超过 2.5 元':
  ma60!=null&&last.close<ma60*.995?'收盘低于六十日均线的 99.5%':
  recentVolume<=priorVolume?'近三日成交量未超过前三日':null;
 // Keep the arithmetic from the original evaluator. Ranking and sector
 // evidence is resolved only after the whole universe has been observed.
 contexts?.ruleInputs?.set(q.code,{rules:row.rules,failsOne,failsFive,
  volume5:row.volume5,previousVolume:row.previousVolume,cap:q.floatCap,
  risk:row.scoreEvidence.description,chip:row.scoreEvidence.chipUsable,volume:row.scoreEvidence.volumeUsable});
 const unknown=row.rules.filter(x=>x.state==='unknown'&&!(x.id===1&&failsOne)&&!(x.id===5&&failsFive)).map(r=>r.id);
 const context=contexts?readContext(contexts.dirs,q,k,day,now):{};
 const flow=context.funds?.stock;
 if(flow||context.financials)contexts.byCode.set(q.code,context);
 const latest=flow?.records.at(-1);
 const inputs={rows:[...bars.slice(0,-1),{...last,turnover:q.turnover}],pct:q.pct,
   profitRatio,mainPct:latest?.mainNetInflowPct??null,zt90,zt5:limits(5)};
 function score(turnoverRank2d,total){
  const scored=A.scoreStock({...inputs,turnoverRank2d,total});
  return {score:scored.score,basis:scored.basis,turnoverRank2d,
   indicators:Object.entries(scored.detail).filter(([,value])=>value!=='未知').map(([label,value])=>({label,value}))};
 }
 onScorer?.(score);
 return {code:q.code,name:q.name,price:q.price,pct:q.pct,turnover:q.turnover,...(check?{turnoverCheck:check}:{}),volumeLots:tail.volume,
  reportedVolume:q.volume,reportedVolumeUnit:q.volumeUnit,
  volumeShares:row.volumeShares,...(row.volumeCheck?{volumeCheck:row.volumeCheck}:{}),
  ...(!row.volumeCheck&&q.volumeUnit==='lots'&&last.volume!==q.volume?{halfLot:{shares:last.reportedVolumeShares,
   amount:last.amount,quoteAmount:q.amount,amountUnit:'CNY'}}:{}),
  ...(latest?{fundEvidence:{source:flow.source,method:flow.fundsMethod,day:latest.tradeDate,receivedAt:flow.retrievedAt,
   mainPct:latest.mainNetInflowPct,mainInflowYuan:latest.mainNetInflow,rawHash:flow.rawHash}}:{}),
  quoteSource:q.quoteSource,quoteAt:q.quoteAt,receivedAt:q.receivedAt,historySource:k.src,historyThrough:day,
  historyReceivedAt:k.receivedAt,barCount:bars.length,priceBasis:q.priceBasis,historyBasis:k.adjust,
  ma5:row.ma5,ma10:row.ma10,ma20:row.ma20,high20:row.high20,turnoverRatio:row.turnoverRatio,
  hit,unknown,rawScore,adjustment:row.scoreEvidence.adjustment,ma60,profitRatio,zt90,recentVolume,priorVolume,
  positiveThree:bars.slice(-3).every(b=>Number.isFinite(b.pct)&&b.pct>0),
  seasoned:!q.listedDate||isAShareCalendarDate(q.listedDate)&&Date.parse(day)-Date.parse(q.listedDate)>=30*86400000,
  ...score(null,null),...permissions};
}
function explainScanRow(row,input){
 const {rules,failsOne,failsFive,volume5,previousVolume,cap,risk,chip,volume}=input;
 const reasons=rules.map(rule=>{
  const hit=row.hit.find(h=>h.id===rule.id),pending=row.unknown.includes(rule.id);
  let reason=hit?.text||rule.reason;
  if(!hit&&rule.id===1){
   const range=row.marketRankRange;
   reason=failsOne||(!range?'缺可比的两日换手':
    range[0]>100?'两日换手排名在前百之外':
    range[1]>100?'两日换手排名区间跨越前百边界':
    '三连阳、90 日涨停、获利盘或上市时长证据不足');
  }
  if(!hit&&rule.id===5)reason=failsFive||(row.ma60==null?'六十日均线样本不足':
    row.sector?row.sector+' 未进入同批前五主线':'未取得同批主线板块归属');
  if(pending&&rule.id===6)reason='缺前五日有量均值';
  return {id:rule.id,state:hit?'hit':pending?'unknown':'miss',reason};
 });
 return {code:row.code,quoteRecordId:row.quoteRecordId,reasons,previousVolume,volume5,cap,
  chip,volume,risk:risk||'缺少可核对的筹码及量能说明',adjustment:row.adjustment};
}
const barsHash=k=>createHash('sha256').update(JSON.stringify(k)).digest('hex');
function reportedHistory(scan,historyDirs,code){
 if(!/^\d{6}$/.test(code))return null;
 const saved=scan?.reportedBars?.get(code);
 if(!saved)return null;
 const history=readBars(historyDirs[saved.index],code,saved.quote,scan.day);
 if(history.code!==code||history.rows?.at(-1)?.date!==scan.day||barsHash(history)!==saved.hash)
  throw Error('日线归档已变化，请等候下一批核验');
 // This check came from the same sealed scan as the quote and bar hash.
 const turnoverCheck=scan.reconciled?.find(r=>r.code===code&&r.tradeDate===scan.day);
 return {history,turnoverCheck,rows:history.rows,benchmark:scan.benchmark,marketContext:scan.contexts?.get(code),quote:saved.quote,snapshotId:scan.snapshotId,meta:{cacheLayer:'disk',targetDate:scan.day}};
}
// A security outside the quantitative capitalisation screen may still have
// a verified relay history. Do not alter the frozen quantitative ranking.
function reconciledRelayHistory(scan,dirs,q,resolve){
 if(!q||!/^\d{6}$/.test(q.code)||q.tradeDate!==scan.day||!(q.floatCap>0&&q.floatCap<40e8))return null;
 const selected=selectHistory(dirs,q,scan.day,Date.now());
 if(selected){
  const {k}=selected;
  const bars=comparableHistory(q,k,scan.day,Date.now(),supported);
  if(!bars||bars.length<25||!reportedAmounts(k)||
     !matchingVolume(q,k,bars.at(-1)))return null;
  const turnoverCheck=resolve(q,k);
  if(!turnoverCheck)return null;
  return {quote:q,history:k,turnoverCheck,historyHash:barsHash(k)};
 }
 return null;
}
function reportedAmounts(k){
 return k.amountUnit==='CNY'&&k.amountMethod==='reported'&&
        k.rows.every(b=>Number.isFinite(b.amount)&&b.amount>=0&&b.volume>0&&
          (b.amountMethod==null||b.amountMethod==='reported')&&(b.amountStatus==null||b.amountStatus==='reported'));
}
// The THS amount may sit exactly between two whole 万元 ticks. Only
// accept the lower tick with corroborating OHLC and volume and an unchanged
// original price/amount proxy. Never replace either source measurement.
function stableCloseAmountTie(q,k,last){
 if(!/^(00|30|60|68)\d{4}$/.test(q.code)||!Number.isSafeInteger(q.amount)||q.amount%10000!==0||
    last.amount-q.amount!==5000||5000>q.amount*.001||last.amountConflict||k.rows.length<25||
    !Number.isSafeInteger(last.reportedVolumeShares)||last.reportedVolumeShares<=0||
    !matchingVolume(q,k,last)||['open','high','low'].some(key=>!Number.isFinite(q[key])||q[key]!==last[key]))return false;
 const check=rows=>A.trendPoolCheck({rows,price:q.price,code:q.code,name:q.name,floatCap:q.floatCap,
  fundDays:null,mainInflow:null,thsNetAmt:null});
 const original=check(k.rows),alternate=check([...k.rows.slice(0,-1),{...last,amount:q.amount}]);
 return !!original&&!!alternate&&original.fundIn===alternate.fundIn&&original.ok===alternate.ok&&
  original.trendScore===alternate.trendScore;
}
// Apply the same independent receipt check before publication and on replay.
function reportedCloseMatches(q,k,day,now){
 const last=k.rows?.at(-1);
 return !!(comparableHistory(q,k,day,now,['ths'])&&reportedAmounts(k)&&
  q.amountMethod==='reported'&&q.amountUnit==='CNY'&&!q.amountConflict&&
  last.amount>0&&(sameTencentCloseAmount(q.code,q.amount,last.amount)||stableCloseAmountTie(q,k,last)));
}
// Keep the configured order among equally trusted archives. A TX close ×
// volume estimate must not hide an independently confirmed THS close.
// Never skip a failed identity or conflict check to find a passing source.
function pinnedDigest(day,code){
 return /^\d{6}$/.test(code)&&require('../../config/close-membership-receipts.json')[day]?.history?.[code];
}
function selectHistory(dirs,q,day,now){
 // No installed receipt means no permission to probe a local price file.
 if(process.env.V6_LOCAL_READONLY_MARKET==='1'&&!pinnedDigest(day,q.code))return null;
 let estimate=null;
 for(const dir of dirs){
  let k;
  try{k=readBars(dir,q.code,q,day,now);}
  catch(e){if(e.code==='ENOENT')continue;throw e;}
  if(dirs.length>1&&k?.src==='ths'&&k.amountMethod==='reported'){
   // A short listing can still contribute turnover, but cannot replace a full series.
   if(k.rows?.length<21){if(estimate)continue;return {dir,k};}
   if(!reportedCloseMatches(q,k,day,now))
    throw Error('实报日线与独立收盘凭据不一致');
   return {dir,k};
  }
  if(estimate)continue;
  if(dir===dirs.at(-1)||k?.src!=='tx'||k.amountMethod!=='close-times-volume-estimate'||
     !comparableHistory(q,k,day,now,['tx'])||!matchingVolume(q,k,k.rows.at(-1))||
     ['open','high','low'].some(f=>k.rows.at(-1)[f]!==q[f]))return {dir,k};
  estimate={dir,k};
 }
 return estimate;
}
function readBars(dir,code,quote,day,now){
 const pinned=process.env.V6_LOCAL_READONLY_MARKET==='1';
 const expected=pinned&&pinnedDigest(day,code);
 if(pinned&&!expected)throw Error('独立复盘日线与安装时核验原件不符');
 const {raw,data:file}=readBoundedJsonEvidence(path.join(dir,code+'.json'),{maxBytes:2*1024*1024,localOnly:true,rejectPublic:true,requireMode600:true});
 if(pinned&&expected!==createHash('sha256').update(raw).digest('hex'))
  throw Error('独立复盘日线与安装时核验原件不符');
 return require('./ths-close-history').resolveCloseInput(file,code,quote,day,now);
}
// Run away from the HTTP thread. One pass visits every received security;
// unavailable candles are not counted as non-hits or zero-score candidates.
function closeTrendRow(q,k,check){
 const bars=k.rows;
 if(bars.length<25||!bars.slice(-8).every(b=>Number.isFinite(b.pct))||
    !bars.slice(-2).every(b=>Number.isFinite(b.amount)&&b.amount>0))return null;
 // No current or undated funds in a replay. The original model explicitly
 // supports a price/amount proxy when the archived flow window is absent.
 const t=A.trendPoolCheck({rows:bars,price:q.price,code:q.code,name:q.name,floatCap:q.floatCap,
  fundDays:null,mainInflow:null,thsNetAmt:null});
 if(!t)return null;
 return {...permissions,code:q.code,name:q.name,price:q.price,pct:q.pct,quoteAt:q.quoteAt,receivedAt:q.receivedAt,
  quoteSource:q.quoteSource,priceBasis:q.priceBasis,tradeDate:q.tradeDate,quoteRecordId:quoteRecordId(q),
  sector:q.sector||q.industry||null,historySource:k.src,historyReceivedAt:k.receivedAt,historyBars:bars.length,
  turnoverCheck:check||null,amount:bars.at(-1).amount,previousAmount:bars.at(-2).amount,barPct:bars.at(-1).pct,
  yang8:t.yang8,sum8:t.sum8,runMax:t.runMax,steadyRun:t.steadyRun,capYi:t.capYi,amp20:t.amp20,
  dd60:t.dd60,ma5:t.ma5,ma20:t.ma20,ma60:t.ma60,r20:t.r20,trendScore:t.trendScore,
  aboveMa20:t.aboveMa20,jumpy:t.jumpy,capOk:t.capOk,inTrend:t.ok,channel:t.channel,proxy:t.proxy};
}
function trendBoards(set,ranked,rows){
 const trend=[],small=[],rejected={capital:0,volatile:0,shape:0,proxy:0,mid:0};
 let evaluated=0;
 for(const {code} of ranked){
  const x=rows.get(code);
  if(!x)continue;
  evaluated++;
  if(x.steadyRun)small.push(x);
  if(x.inTrend)trend.push(x);
  else if(x.capOk===false)rejected.capital++;
  else if(x.jumpy)rejected.volatile++;
  else if(!x.channel)rejected.shape++;
  else if(!x.proxy)rejected.proxy++;
  else rejected.mid++;
 }
 const sy=smallYangBoard(small);
 trend.sort(compareTrend);
 const board=(items,reasons,limit)=>({matched:items.length,rejected:reasons,items:items.slice(0,limit)});
 return {scope:set.size,evaluated,unjudged:set.size-evaluated,missingTurnover:set.size-ranked.length,
  trend:board(trend,rejected,50),smallyang:board(sy.items,{...sy.rejected,shape:evaluated-small.length},15)};
}
function buildCloseScan(directory,historyDirs,day,now=Date.now(),sectors=null,priorDay=null){
 if(priorDay!==null&&(!isAShareCalendarDate(priorDay)||priorDay>=day))throw Error('前一交易日无效');
 const state={marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}};
 const context=localReviewContext(state,directory);
 if(!context||!historyDirs.length||historyDirs.length>3)throw Error('没有核实的收盘名册或日线目录');
 const {breadth}=context,stocks=[...context.observations()];
 if(stocks.length!==breadth.observed||!stocks.length)throw Error('收盘分母不一致');
 const {set,exclusions}=prescreen(stocks,day);
 const counts={roster:breadth.total,observed:stocks.length,unobserved:breadth.total-stocks.length,
  outsideBoard:0,excludedByPolicy:0,missingCapital:0,missingHistory:0,invalidHistory:0,evaluated:0,
  prescreened:set.size,scored:0,rankingCut:exclusions.rankingCut,matched:0};
 const downside={declines:0,rules:Array.from({length:6},()=>({hits:0,misses:0,unknown:0}))};
 const ruleCoverage=Array.from({length:6},(_,i)=>({id:i+1,hits:0,misses:0,unknown:0}));
 const resolve=resolver(historyDirs,day,now,context.rosterCodes);
 const reconciled=[],contexts={dirs:historyDirs,byCode:new Map(),ruleInputs:new Map()};
 const reportedBars=new Map(),trendRows=new Map();
 const labels=require('./close-labels').closeLabels();
 const allRows=[],turnovers=new Map(),scorers=new Map();
 const candidates=[],items=[],sources={},excluded=[],shortBars=[];let knownAt=Math.max(breadth.knownAt,breadth.omissionReview?.knownAt??0);
 for(const q of stocks){
  const eligible=Number.isFinite(q.floatCap)&&q.floatCap>=40e8&&!A.isJunkName(q.name);
  if(!Number.isFinite(q.floatCap)||q.floatCap<=0)counts.missingCapital++;
  else if(!eligible)counts.excludedByPolicy++;
  let row,invalid=false;
  let selectedHistory;
  try{selectedHistory=selectHistory(historyDirs,q,day,now);}
  catch{invalid=true;}
  if(selectedHistory){
   const {dir,k}=selectedHistory;
   const record=(bars,selected=q,check=null)=>{
    const mean=twoDayTurnover(selected,bars,day),previous=bars.at(-2);
    if((priorDay!==null&&previous?.date!==priorDay)||mean==null||q.turnover>100||previous.turnover>100||previous.suspended===true)return;
    turnovers.set(q.code,{code:q.code,mean,previousDay:previous.date,previousTurnover:previous.turnover,...(check?{currentSource:check.selectedSource}:{}),source:k.src,receivedAt:k.receivedAt});
    knownAt=Math.max(knownAt,k.receivedAt);
   };
   // A capitalisation screen controls eligibility, never stock lookup.
   // Keep original bars and receipt hashes outside the score denominator.
   const retainChart=()=>{
     if(reportedAmounts(k))
      reportedBars.set(q.code,{index:historyDirs.indexOf(dir),hash:barsHash(k),quote:q});
   };
   if(eligible){
    row=evaluate(q,k,day,now,record,score=>{if(set.has(q.code))scorers.set(q.code,score);},resolve,contexts);
    if(!row){
     invalid=true;
     // A short listing can contribute two-day turnover without
     // satisfying the full price-history window. Never pad the series.
     if(k?.rows?.length<21){
      const short=comparableHistory(q,k,day,now,supported,true);
      if(short){
       record(short);
       shortBars.push({code:q.code,bars:short.length});
      }
     }
     const b=k?.rows?.at(-1);
     if(b?.date===day&&k.code===q.code&&k.src==='ths'&&Number.isFinite(b.turnover)&&
        Number.isFinite(q.turnover)&&turnoverConflict(b.turnover,q.turnover))
      excluded.push({code:q.code,quoteTurnover:q.turnover,historyTurnover:b.turnover,prescreened:set.has(q.code)});
    }
    else {
     if(row.turnoverCheck){
      reconciled.push({...row.turnoverCheck,prescreened:set.has(q.code)});
      knownAt=Math.max(knownAt,row.turnoverCheck.receivedAt);
     }
     // Keep verified prices separate from turnover and reported-amount charts.
     // A closing-price estimate never qualifies a stock for reportedBars.
     if(process.env.V6_LOCAL_READONLY_MARKET==='1'&&k.src==='tx'&&k.adjust==='qfq'&&k.amountMethod==='close-times-volume-estimate'){
      row.priceHistory=k.rows.slice(-24).map(({date,open,high,low,close})=>({date,open,high,low,close}));
     }
     labels.add(q,k.rows);
     retainChart();
     if(set.has(q.code)&&reportedBars.has(q.code)){
      const t=closeTrendRow(q,k,row.turnoverCheck);
      if(t)trendRows.set(q.code,t);
     }
    }
   }else{
    const bars=comparableHistory(q,k,day,now,supported,true);
    if(bars){
     record(bars);
     const last=bars.at(-1);
     if(bars.length>=21&&matchingVolume(q,k,last)&&['open','high','low'].every(f=>Number.isFinite(q[f])&&q[f]===last[f])&&
        Number.isFinite(q.turnover)&&q.turnover>=0&&q.turnover<=100&&Number.isFinite(last.turnover)&&
        !turnoverConflict(last.turnover,q.turnover))retainChart();
    }
   }
  }
  if(!eligible)continue;
  if(!row){counts[invalid?'invalidHistory':'missingHistory']++;continue;}
  row.quoteRecordId=quoteRecordId(q);
  allRows.push(row);
  counts.evaluated++;
  sources[row.historySource]=(sources[row.historySource]||0)+1;
  knownAt=Math.max(knownAt,row.historyReceivedAt);
  if(set.has(row.code)&&Number.isFinite(row.score)&&row.basis.avail>0)candidates.push(row);
 }
 // Rule 1 is ranked BEFORE policy exclusions. A known rank outside
 // the top 100 cannot improve when missing inputs arrive.
 const sectorsByCode=new Map();
 if(sectors){
  if(sectors.day!==day||sectors.knownAt>now||sectors.canTrade!==false||sectors.canNotify!==false)throw Error('板块批次不符');
  knownAt=Math.max(knownAt,sectors.knownAt);
  for(const member of sectors.members)sectorsByCode.set(member.code,member.sector);
 }
 const marketRanks=new Map([...turnovers.values()].sort((a,b)=>b.mean-a.mean).map((r,i)=>[r.code,i+1]));
 counts.marketTurnoverInputs=marketRanks.size;
 for(const row of allRows){
  const rank=marketRanks.get(row.code);
  // A roster member without a comparable close is still an unknown rank.
  // Excluding it here can promote a borderline stock into the top 100.
  const worstRank=rank==null?null:rank+counts.roster-marketRanks.size;
  row.turnoverEvidence=turnovers.get(row.code)||null;
  row.marketRankRange=rank?[rank,worstRank]:null;
  if(row.unknown.includes(1)&&rank!=null){
   if(rank>100)row.unknown=row.unknown.filter(id=>id!==1);
   else if(worstRank<=100&&row.positiveThree&&row.zt90>=2&&row.profitRatio>=.7&&row.seasoned){
    row.unknown=row.unknown.filter(id=>id!==1);
    row.hit.unshift({id:1,text:'三连阳，涨幅不超过7%，获利盘至少70%，两日换手前百且90日内至少两次涨停'});
    row.rawScore=quantRawScore(row.hit.length,row.pct,row.adjustment);
   }
  }
  const sector=sectorsByCode.get(row.code);
  if(sector&&row.unknown.includes(5)&&row.ma60!=null){
   row.sector=sector;
   const leader=sectors.top.find(x=>x.sector===sector);
   row.unknown=row.unknown.filter(id=>id!==5);
   if(leader?.count>0){
    row.hit.push({id:5,text:sector+' 位于当日主线前五，封板 '+leader.count+' 只，满足市值、换手、价格、均线和放量条件'});
    row.hit.sort((a,b)=>a.id-b.id);
    row.rawScore=quantRawScore(row.hit.length,row.pct,row.adjustment);
   }
  }
  // Count the original close, including unranked rows, once per rule.
  // These are contemporary exposures, never forward labels or score inputs.
  if(row.pct<0)downside.declines++;
  for(const c of ruleCoverage){
   const group=row.unknown.includes(c.id)?'unknown':row.hit.some(x=>x.id===c.id)?'hits':'misses';
   c[group]++;
   if(row.pct<0)downside.rules[c.id-1][group]++;
  }
  if(row.hit.length)items.push(row);
 }
 // Same stable tie order as the original prescreen, independent of disk order.
 const ranked=[...set.keys()].map(code=>turnovers.get(code)).filter(Boolean).sort((a,b)=>b.mean-a.mean);
 counts.turnoverInputs=ranked.length;
 const ranks=new Map(ranked.map((x,i)=>[x.code,i+1]));
 for(const row of candidates){
  if(ranks.size===set.size)Object.assign(row,scorers.get(row.code)(ranks.get(row.code),ranks.size));
 }
 counts.matched=items.length;counts.scored=candidates.length;
 if(counts.outsideBoard+counts.excludedByPolicy+counts.missingCapital+counts.missingHistory+
    counts.invalidHistory+counts.evaluated!==counts.observed||knownAt>now)throw Error('扫描分母或证据时点无法核对');
 const market={day,source:breadth.source,quoteAt:breadth.quoteAt,knownAt:breadth.knownAt,
  observed:breadth.observed,total:breadth.total,adv:breadth.adv,dec:breadth.dec,flat:breadth.flat};
 if(!counts.evaluated){
  // Never return a zero-hit scan, even when all exclusions reconcile.
  const {roster,observed,unobserved,outsideBoard,excludedByPolicy,missingCapital,missingHistory,invalidHistory}=counts;
  const gap={day,knownAt,market,counts:{roster,observed,unobserved,outsideBoard,excludedByPolicy,
   missingCapital,missingHistory,invalidHistory,evaluated:0}};
  throw Object.assign(Error('收盘复算没有可判定的日线'),{code:'CLOSE_NO_INPUTS',gap});
 }
 items.sort((a,b)=>b.hit.length-a.hit.length||b.pct-a.pct||a.code.localeCompare(b.code));
 candidates.sort((a,b)=>b.score-a.score||b.basis.avail-a.basis.avail||a.code.localeCompare(b.code));
 const totalSignals=items.reduce((sum,x)=>sum+x.hit.length,0);
 const learning=labels.report();
 const indexSource=require('./close-shanghai-index');
 const rawIndex=indexSource.readIndex(historyDirs,day,now,{withVolume:true});
 const {volumes,...priceIndex}=rawIndex||{};
 const benchmark=rawIndex?priceIndex:null;
 if(benchmark)knownAt=Math.max(knownAt,benchmark.retrievedAt);
 const receipts=[];
 for(const [code,context] of contexts.byCode){
  for(const r of [...Object.values(context.financials?.datasets||{}),context.cash,context.funds?.stock].filter(Boolean)){
   const at=r.receivedAt??r.retrievedAt;
   receipts.push([code,r.kind||'flow',r.rawHash,at]);
   knownAt=Math.max(knownAt,at);
  }
 }
 const snapshotId=createHash('sha256').update(JSON.stringify({day,knownAt,market,priorDay,excluded,shortBars,counts,items,candidates,ruleCoverage,sources,learning,sectors,receipts:receipts.length?receipts:undefined,reconciled:reconciled.length?reconciled:undefined,benchmark:benchmark||undefined,reportedBars:[...reportedBars]})).digest('hex').slice(0,24);
 // The display projection is derived from the same batch. It must not
 // alter the persisted identity of scores, quote records, or chart links.
 const explanations=new Map();
 for(const row of new Set([...items,...candidates]))
  explanations.set(row.code,explainScanRow(row,contexts.ruleInputs.get(row.code)));
 const indexPath=indexSource.closeIndexPath(benchmark,volumes,market,priorDay,knownAt);
 return {downside,indexPath,trendBoards:trendBoards(set,ranked,trendRows),day,knownAt,market,snapshotId,priorDay,excluded,shortBars,counts,ruleCoverage,sources,totalSignals,items,candidates,learning,sectors,benchmark,contexts:contexts.byCode,reconciled,reportedBars,explanations};
}
module.exports={reconciledRelayHistory,prescreen,buildCloseScan,evaluate,reportedHistory,readBars,selectHistory,reportedCloseMatches};
