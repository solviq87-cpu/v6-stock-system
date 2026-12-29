'use strict';
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const fs=require('node:fs');
const path=require('node:path');
const {execFile}=require('node:child_process');
const {closingReceiptOK}=require('../core/closing-market-receipt');
const {watchQuoteBatch}=require('../core/quote-batch-watch');
const {quoteConstraints,quoteChangePercent,quoteConstraintsBlock,positiveTradeVolume,quoteTurnoverPercent,closePublicationWindow,providerQuoteEvidence,baseMainFlowAtTick,observedPercentOnly,baseQuoteEligibility,BASE_QUOTE_MAX_AGE_MS,quoteObservationView,quoteMeasureFields,retainableQuote,QUOTE_NOTIFY_MAX_AGE_MS}=require('../core/quote-observation-view');
const dayAt=at=>new Date(at+28800000).toISOString().slice(0,10);
const {readRoster,exchangeCapital,policyNames,reconcile,verifiedBoardCoverage}=require('../selection/ranked-roster');
// Recompute on whole shares rather than a rounded market value. These
// are two different denominators. Neither replaces the vendor report.
function exchangeTurnover(m,roster){
 const stamp=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
 if(!m||m.source!=='tencent'||m.scope!=='market-close'||m.retrospective!==true||
    m.canTrade!==false||m.canTrain!==false||m.canNotify!==false||!stamp(m.checkedAt)||
    !stamp(m.availableAt)||m.availableAt>m.checkedAt||!Number.isSafeInteger(m.volumeShares)||
    m.volumeShares<=0||m.turnoverUnit!=='percent'||m.turnover!==null&&(!Number.isFinite(m.turnover)||m.turnover<0))return null;
 const close=Date.parse(m.tradeDate+'T15:00:00+08:00');
 if(!closingReceiptOK(m,m.availableAt,m.code)||!stamp(close)||m.availableAt<close||
    m.volumeConflict||m.volumeUnitConflict||m.turnoverConflict||m.fieldIssues?.f5||m.fieldIssues?.f8||
    m.volumeStatus!=null&&m.volumeStatus!=='reported'||
    m.quoteAt!=null&&(!stamp(m.quoteAt)||m.quoteAt<close||dayAt(m.quoteAt)!==m.tradeDate)||
    m.receivedAt!=null&&(!stamp(m.receivedAt)||m.receivedAt<(m.quoteAt??close))||
    m.publishedAt!=null&&(!stamp(m.publishedAt)||m.publishedAt<(m.receivedAt??m.quoteAt??close))||
    m.historyReceivedAt!=null&&(!stamp(m.historyReceivedAt)||m.historyReceivedAt<close||m.historyReceivedAt>m.availableAt))return null;
 const capital=exchangeCapital(roster,m.code,m.tradeDate,m.availableAt);
 if(!capital)return null;
 return compareShares(capital,m.volumeShares,m.turnover,m.availableAt);
}
// Match the whole-share ratio's half-up rounding at the reported decimal
// precision. Multiplying a binary float by 100 can turn 1.005 into 100.499…
// Values in this interval have a non-exponential decimal representation.
function reportedHundredths(rate){
 if(rate<0.005)return 0n;
 if(rate>Number.MAX_SAFE_INTEGER)return null;
 const [whole,part='']=String(rate).split('.');
 return BigInt(whole)*100n+BigInt((part+'00').slice(0,2))+(part[2]>='5'?1n:0n);
}
function compareShares(capital,volumeShares,turnover,availableAt){
 const den=BigInt(capital.floatShares);
 const hundredths=(BigInt(volumeShares)*10000n+den/2n)/den;
 if(!Number.isSafeInteger(Number(hundredths)))return null;
 return {...capital,volumeShares,recomputedTurnover:Number(hundredths)/100,
    comparison:turnover===null?'missing':reportedHundredths(turnover)===hundredths?'consistent':'different',
    availableAt:Math.max(availableAt,capital.receivedAt),canTrade:false,canNotify:false,canTrain:false};
}

// Private archive reads can also compare an intraday observation at its
// own cutoff. A later closing batch cannot inherit an intraday volume.
function quoteTurnover(roster,row,batchAt){
 const cap=exchangeCapital(roster,row?.code,row?.tradeDate,batchAt);
 if(!cap||row.quoteSource!=='tencent'||row.priceBasis!=='unadjusted'||row.imported||
    !Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||!Number.isSafeInteger(row.receivedAt)||
    row.quoteAt>row.receivedAt||row.receivedAt>batchAt||batchAt>MAX_MARKET_INSTANT||
    dayAt(batchAt)!==roster.day||dayAt(row.quoteAt)!==roster.day||
    !retainableQuote(row)||quoteConstraintsBlock(quoteConstraints(row),batchAt))return null;
 const close=Date.parse(roster.day+'T15:00:00+08:00');
 if(batchAt>=close&&row.quoteAt<close)return null;
 return compareQuoteShares(cap,row,quoteMeasureFields(row),batchAt);
}
function compareQuoteShares(cap,row,m,batchAt){
 if(!closingReceiptOK(row,batchAt,row.code)||row.fieldIssues?.f5||
    !Number.isSafeInteger(m.volumeShares)||m.volumeShares<=0||m.volumeUnitConflict||
    row.halt||row.suspended||row.tradable===false||quoteTurnoverPercent(row)===null)return null;
 return compareShares(cap,m.volumeShares,row.turnover,batchAt);
}

function observeExchangeClose(roster,summary,row,m,batchAt){
 if(summary.provider!=='tencent'||row.tradeDate!==roster.day||row.priceBasis!=='unadjusted'||
    row.symbol!=null&&row.symbol!==row.code||row.quoteAt<Date.parse(roster.day+'T15:00:00+08:00')||
    dayAt(batchAt)!==roster.day||row.invalidated||row.retracted||row.imported)return;
 const cap=exchangeCapital(roster,row.code,roster.day,batchAt);
 if(!cap)return;
 // A BSE denominator belongs to its page. Never present the first
 // page's hash or receipt time as the provenance of the entire market.
 const out=summary[cap.source==='bse'?'bseTurnover':'szseTurnover']??={source:cap.source,scope:cap.scope,sourceHash:cap.sourceHash,
    tradeDate:cap.tradeDate,receivedAt:cap.receivedAt,availableAt:Math.max(batchAt,cap.receivedAt),
    observed:0,consistent:0,different:0,zeroVolume:0,unavailable:0};
 if(cap.source==='bse'){
  const pages=out.pages??=[];
  if(!pages.some(p=>p.sourceHash===cap.sourceHash))pages.push({sourceHash:cap.sourceHash,receivedAt:cap.receivedAt});
  if(pages.length>1)out.sourceHash=null;
  out.receivedAt=Math.max(out.receivedAt,cap.receivedAt);
 }
 out.observed++;
 if(m.volumeShares===0&&!m.volumeUnitConflict){out.zeroVolume++;return;}
 const check=compareQuoteShares(cap,row,m,batchAt);
 if(check)out[check.comparison]++;else out.unavailable++;
}

function observeMeasurements(sources,row,q,batchAt,roster,base,observeBoard){
 const provider=['tencent','eastmoney','sina','ths','ifind','itick'].includes(q.quoteSource)?q.quoteSource:'other';
 let summary=sources.get(provider);
 if(!summary){
  const continuous=require('../core/market-snapshot-quote-time').chinaMarketWindowHint(batchAt).continuousTradingWindowHint;
  summary={provider,dated:0,staleOnArrival:0,expiredWhileWaiting:0,inWindowAtBatch:0,fields:{},zeroVolume:[],volumeUnits:{},
   baseAtPublication:continuous?{within10m:0,staleOnArrival:0,expiredWhileWaiting:0,other:0}:null,
   closeWindow:!continuous&&dayAt(batchAt)===roster.day&&batchAt>=Date.parse(roster.day+'T15:10:00+08:00')?
    {baseOnly:0,within15s:0,ineligible:0}:null,earliest:q.quoteAt,latest:q.quoteAt};
  sources.set(provider,summary);
 }
 summary.dated++;
 summary.earliest=Math.min(summary.earliest,q.quoteAt);
 summary.latest=Math.max(summary.latest,q.quoteAt);
 if(q.receivedAt-q.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS)summary.staleOnArrival++;
 else if(batchAt-q.quoteAt>QUOTE_NOTIFY_MAX_AGE_MS)summary.expiredWhileWaiting++;
 else summary.inWindowAtBatch++;
 const m=require('../core/stock-measurements').quoteNumbers(row);
 const {amountStatus}=m;
 observeBoard?.(summary,row,m);
 if(m.volumeShares!=null)summary.volumeUnits[m.volumeUnit]=(summary.volumeUnits[m.volumeUnit]||0)+1;
 if(m.volumeShares===0)summary.zeroVolume.push({code:row.code,quoteAt:q.quoteAt,receivedAt:q.receivedAt,
  zeroAmount:amountStatus==='reported'&&m.amount===0,
  invalidPrices:['open','high','low'].filter(k=>Number.isFinite(row[k])&&row[k]<=0)});
 function field(name,value,issue){
  const counts=summary.fields[name]??={present:0,zero:0,missing:0,invalid:0,estimated:0,conflict:0};
  const state=issue||(value==null?'missing':!Number.isFinite(value)?'invalid':value===0?'zero':'present');
  counts[state]++;
 }
 for(const k of ['preClose','open','high','low']){
  const v=row[k];
  field(k,v,Number.isFinite(v)&&v<=0?'invalid':null);
 }
 field('volumeShares',m.volumeShares,m.volumeUnitConflict||row.volumeConflict===true||row.volumeStatus==='conflict'?'conflict':
   row.volumeStatus==='estimated'||row.volumeStatus==='estimate'?'estimated':row.volume!=null&&m.volumeShares==null?'invalid':null);
 field('amountYuan',row.amount,amountStatus==='estimate'?'estimated':amountStatus==='conflict'?'conflict':
   amountStatus==='reported'||amountStatus==='missing'?null:'invalid');
 field('turnover',row.turnover,m.turnoverStatus==='conflict'?'conflict':m.turnoverStatus==='estimated'?'estimated':
   row.turnover!=null&&quoteTurnoverPercent(row)===null?'invalid':null);
 field('pct',row.pct,m.pctStatus==='conflict'?'conflict':m.pctStatus==='estimated'?'estimated':
   m.pctStatus==='invalid'?'invalid':null);
 field('price',row.price);
 field('floatCap',row.floatCap,m.floatCapStatus==='conflict'?'conflict':m.floatCapStatus==='estimated'?'estimated':
   row.floatCap!=null&&m.floatCap==null?'invalid':null);
 field('mktcap',row.mktcap,row.mktcapConflict===true||row.mktcapStatus==='conflict'?'conflict':
   row.mktcapStatus==='estimate'||row.mktcapStatus==='estimated'?'estimated':
   row.mktcap!=null&&(m.mktcap==null||row.mktcapUnit!=null&&row.mktcapUnit!=='CNY'||
     row.mktcapStatus!=null&&row.mktcapStatus!=='reported')?'invalid':null);
 // A field's presence, original clock and permission to use it for
 // screening are different facts. Never promote these counts to signals.
 if(summary.closeWindow){
  const close=closePublicationWindow(row,batchAt);
  summary.closeWindow[!close?'ineligible':close.instantAtPublication==='stale'?'baseOnly':'within15s']++;
 }
 if(summary.baseAtPublication){
  summary.baseAtPublication[base.screeningEligible?'within10m':base.missingReason!=='base-window-expired'?'other':
    q.receivedAt-q.quoteAt>BASE_QUOTE_MAX_AGE_MS?'staleOnArrival':'expiredWhileWaiting']++;
 }
 const details=summary.screeningFields??={};
 const attribution=summary.screeningAttribution??={};
 const flow=base.screeningEligible&&row.mainInflow!=null&&baseMainFlowAtTick(row,batchAt);
 for(const [key,sourceField] of [['speed','f22'],['fiveMinuteChangePct','f11'],['volumeRatio','f10'],
   ['mainInflow','f62'],['mainPct','f184']]){
  const counts=details[key]??={missing:0,noVerifiedField:0,invalid:0,unverified:0,notEligible:0,zero:0,present:0};
  const origin=attribution[key]??={native:0,supplemented:0};
  if(row.fieldIssues?.[sourceField]||row[key]!=null&&(!Number.isFinite(row[key])||
     key==='volumeRatio'&&row[key]<0||key==='mainPct'&&Math.abs(row[key])>100)){
   counts.invalid++;continue;
  }
  if(row[key]==null){
   if(key==='speed'&&row.speedStatus==='no-verified-field')counts.noVerifiedField++;
   else counts.missing++;
   continue;
  }
  if(!base.screeningEligible){counts.notEligible++;continue;}
  const valid=key==='mainInflow'?flow:key==='mainPct'?flow||observedPercentOnly(row,batchAt,'base-analysis')!==null:
    providerQuoteEvidence(row,key,batchAt,BASE_QUOTE_MAX_AGE_MS);
  counts[!valid?'unverified':row[key]===0?'zero':'present']++;
  // The supported f-fields all originate at Eastmoney. A supplement
  // never becomes a native observation of the carrier price provider.
  if(valid)origin[valid.supplemented||row.quoteSource!=='eastmoney'?'supplemented':'native']++;
 }
 observeExchangeClose(roster,summary,row,m,batchAt);
 // Legacy breadth consumes the sign alone. Retain that path without
 // counting a declared estimate, conflict, or a contradictory unit.
 return positiveTradeVolume(row,m);
}
// Count only a dated, actually acquired batch. The archive can arrive after
// the batch for a retrospective display; a frozen scan uses reconcile's cutoff.
function quoteCounts(roster,rows,batchAt){
 const byCode=new Map(),conflicts=new Set();
 for(const row of rows){
  if(!roster.codes.has(row?.code))continue;
  if(byCode.has(row.code))conflicts.add(row.code);
  else byCode.set(row.code,row);
 }
 const absentCodes=[...roster.codes].filter(code=>!byCode.has(code)).sort();
 const totals={matched:byCode.size,absent:absentCodes.length,conflict:0,unknown:0,priorDay:0,dated:0,
  rising:0,falling:0,flat:0,changeUnknown:0};
 const times=[],sources=new Map(),baseTimes=[],earlyLimits=[],observeBoard=verifiedBoardCoverage(roster,batchAt);
 for(const [code,row] of byCode){
  const q=quoteObservationView(row,batchAt);
  if(conflicts.has(code)||q.missingReason==='conflicting-quote-evidence'){totals.conflict++;continue;}
  if(!retainableQuote(row)||quoteConstraintsBlock(quoteConstraints(row),batchAt)||!q.quoteSource||!q.quoteAt||!q.receivedAt||q.receivedAt>batchAt||q.quoteAt>q.receivedAt||
     !Number.isFinite(row.price)||row.price<=0||[row.mode,row.quoteMode,row.quoteSource].some(v=>/mock|fixture|synthetic|simulat/i.test(v))||
     [row.simulated,row.fixture,row.mock,row.synthetic].includes(true)){totals.unknown++;continue;}
  if(dayAt(q.quoteAt)!==roster.day){totals.priorDay++;continue;}
  totals.dated++;times.push(q.quoteAt);
  const base=baseQuoteEligibility(row,batchAt);
  if(base.eligible||base.missingReason==='base-window-expired'){
   baseTimes.push(q.quoteAt);
   // Keep the actual timestamp untouched. A provider may end validity
   // before the age limit, but cannot extend the ten-minute window.
   if(base.validUntil<q.quoteAt+BASE_QUOTE_MAX_AGE_MS)earlyLimits.push({quoteAt:q.quoteAt,until:base.validUntil});
  }
  const traded=observeMeasurements(sources,row,q,batchAt,roster,base,observeBoard);
  if(quoteChangePercent(row)===null||!traded||row.suspended===true||row.halt===true||row.tradable===false)totals.changeUnknown++;
  else if(row.pct>0)totals.rising++;else if(row.pct<0)totals.falling++;else totals.flat++;
 }
 return {totals,absentCodes,earlyLimits,baseTimes:baseTimes.sort((a,b)=>a-b),times:times.sort((a,b)=>a-b),measurements:[...sources.values()]};
}

// One existing provider batch per acquisition. Remember failed identities so a
// persistent gap cannot monopolize the whole source budget each time.
function baseCounts(times,expected,batchAt,now,earlyLimits=[]){
 const {chinaMarketWindowHint}=require('../core/market-snapshot-quote-time');
 const session=chinaMarketWindowHint(now);
 if(now<batchAt||dayAt(now)!==dayAt(batchAt)||!session.continuousTradingWindowHint||
    session.window!==chinaMarketWindowHint(batchAt).window)return null;
 let lo=0,hi=times.length;
 while(lo<hi){const mid=(lo+hi)>>>1;if(times[mid]<now-BASE_QUOTE_MAX_AGE_MS)lo=mid+1;else hi=mid;}
 // An invalid receipt within ten minutes is unverified. Keep the original
 // expired field solely for observations older than the age limit.
 let denied=0;
 for(const {quoteAt,until} of earlyLimits)if(until<now&&quoteAt>=now-BASE_QUOTE_MAX_AGE_MS)denied++;
 return {expected,eligible:times.length-lo-denied,expired:lo,unverified:expected-times.length+denied,
   checkedAt:now,maxAgeMs:BASE_QUOTE_MAX_AGE_MS};
}
function createListingSupplement(){
 let prior=null,attempts=new Map();
 return async function supplement(roster,rows,read,now=Date.now()){
  if(!roster||dayAt(now)!==roster.day||roster.receivedAt>now||roster.changes?.status==='differences-pending'||!Array.isArray(rows)||!rows.length)return rows;
  if(roster!==prior){prior=roster;attempts=new Map();}
  const supplied=new Set(rows.map(row=>row?.code)),batch=[];
  for(const code of roster.codes){
   if(supplied.has(code)){attempts.delete(code);continue;}
   const last=attempts.get(code);
   if(last&&now-last.at<900000)continue;
   if(batch.length<60)batch.push(code);
  }
  if(batch.length){
   // An earlier round may return after a replacement roster or a primary
   // refresh. Only the owner of the original missing-code slot may fill it.
   const slots=attempts,ticket={at:now},digest=roster.sha256;
   for(const code of batch)slots.set(code,ticket);
   try{
    const requested=new Set(batch),received=new Map();
    for(const row of await read(batch)){
     if(!requested.has(row?.code))continue;
     received.set(row.code,received.has(row.code)?null:row);
    }
    if(attempts!==slots||digest!==roster.sha256||roster.changes?.status==='differences-pending')return rows;
    for(const [code,row] of received){
     if(slots.get(code)!==ticket||!roster.codes.has(code))continue;
     if(row?.quoteSource!=='tencent'||!Number.isSafeInteger(row.quoteAt)||!Number.isSafeInteger(row.receivedAt)||
       row.receivedAt<now||row.receivedAt<row.quoteAt||row.receivedAt>8e15||row.quoteAt<=0||
       dayAt(row.receivedAt)!==roster.day||dayAt(row.quoteAt)!==roster.day||
       row.tradeDate!=null&&row.tradeDate!==roster.day||!retainableQuote(row)||
       !Number.isFinite(row.price)||row.price<=0)continue;
     attempts.set(code,{at:now,row:{...row,listingSupplement:true,baseAnalysisAllowed:undefined,canTrade:false,canNotify:false}});
    }
   }catch(error){if(error?.code==='MARKET_RESTRICTED')throw error;if(attempts!==slots||digest!==roster.sha256)return rows;}
  }
  const extra=[];
  for(const entry of attempts.values())if(entry.row&&entry.at<=now&&roster.codes.has(entry.row.code)&&!supplied.has(entry.row.code)){
   const q=entry.row,age=Math.max(now,q.receivedAt)-q.quoteAt;
   extra.push({...q,quoteFreshness:age>15000?'stale':'recent-unverified',quoteMode:'public-observation',
    quoteMissingReason:age>15000?'stale':'research-only'});
  }
  return extra.length?[...rows,...extra]:rows;
 };
}

function announcementSummary(inventory,roster,now){
 if(inventory?.day!==roster.day||inventory.source!=='eastmoney-suspension-announcements'||!Number.isSafeInteger(inventory.receivedAt)||
   inventory.receivedAt>now||!Array.isArray(inventory.rows)||!inventory.sources?.length)return null;
 const codes=new Set();
 for(const row of inventory.rows){
  if(!roster.codes.has(row.code)||!row.from)continue;
  const start=row.from.slice(0,10),end=row.to?.slice(0,10);
  if(start<=roster.day&&(!end||end>=roster.day)&&(!row.expectedResume||row.expectedResume>roster.day||end===roster.day))codes.add(row.code);
 }
 return {source:inventory.source,receivedAt:inventory.receivedAt,datedReportRows:inventory.rows.length,
  overlappingListed:codes.size,codes:[...codes].sort(),scope:'reported-suspension-intervals',tradableCount:null};
}

// Driven by the existing market timer. A completed daily acquisition is immutable.
function createExchangeRoster(app){
 const root=path.join(app,'data','exchange-roster');
 let snapshot=null,lastAttempt=0,inFlight=false,cachedBatch=null,checkedDay=null,checkedAt=0;
 let notices=null,noticeAttempt=0,noticePending=false,noticeFile='';
 let readNoticeAt=0,readNoticeKey='';
 function readNotices(roster,now){
  const close=now>=Date.parse(roster.day+'T15:00:00+08:00');
  const files=close?['suspension-close.json','suspension-session.json']:['suspension-session.json'];
  const key=roster.day+files[0];
  if(key!==readNoticeKey||now-readNoticeAt>=60000){
   readNoticeAt=now;readNoticeKey=key;
   for(const name of files){
    try{
     const saved=JSON.parse(fs.readFileSync(path.join(root,roster.day,name),'utf8'));
     if(announcementSummary(saved,roster,now)){notices=saved;break;}
    }catch{}
   }
  }
  return announcementSummary(notices,roster,now);
 }
 function refreshNotices(roster,now){
  const day=roster.day,minute=Math.floor((now+28800000)/60000)%1440;
  const file=path.join(root,day,minute>=900?'suspension-close.json':'suspension-session.json');
  if(noticePending||noticeFile===file&&now-noticeAttempt<3600000)return;
  noticeAttempt=now;noticeFile=file;
  try{const saved=JSON.parse(fs.readFileSync(file,'utf8'));if(announcementSummary(saved,roster,now)){notices=saved;return;}}catch{}
  noticePending=true;
  require('../core/public-stock-status-evidence').fetchSuspensionInventory(day).then(data=>{
   const temp=file+'.'+require('node:crypto').randomUUID()+'.tmp';
   try{
    fs.writeFileSync(temp,JSON.stringify(data),{flag:'wx',mode:0o600});
    try{fs.linkSync(temp,file);notices=data;}
    catch(error){if(error.code!=='EEXIST')throw error;notices=JSON.parse(fs.readFileSync(file,'utf8'));}
   }finally{try{fs.unlinkSync(temp);}catch{}}
  }).catch(()=>console.warn('[名册] 本交易日停复牌披露待核验')).finally(()=>{noticePending=false;});
 }
 function loadDay(day){
  if(snapshot?.day!==day&&(checkedDay!==day||Date.now()-checkedAt>=10000)){
   checkedDay=day;checkedAt=Date.now();snapshot=readRoster(root,day);
  }
  return snapshot;
 }
 function forDay(day){
  const value=loadDay(day);
  return value?.changes?.status==='differences-pending'?null:value;
 }
 function refresh(session,now=Date.now(),{listingOnly=false}={}){
  const day=dayAt(now);
  if(!session.openDay||session.day!==day.replaceAll('-','')||session.minute<8*60)return;
  // Check durable evidence on the existing market timer, outside quote reads.
  if(snapshot?.day===day&&now-checkedAt>=600000){
   snapshot=readRoster(root,day);checkedDay=day;checkedAt=now;
   if(!snapshot)lastAttempt=0;
  }
  const roster=loadDay(day);
  // The ordinary collector runs outside the JS market governor. A local
  // archive may be re-read, but its absence cannot authorize a download.
  if(process.env.V6_LOCAL_READONLY_MARKET==='1')return;
  if(roster){if(!listingOnly)refreshNotices(roster,now);return;}
  if(inFlight||now-lastAttempt<3600000)return;
  inFlight=true;lastAttempt=now;
  execFile(process.env.V6_MODEL_PYTHON||'python3',['-I','-B',path.join(app,'scripts','exchange-roster.py'),root,'--recover'],{timeout:240000},error=>{
   inFlight=false;checkedDay=null;
   if(error||!loadDay(day))console.warn('[名册] 当日交易所名册未完成，挂牌分母待核验');
  });
 }
 function display(day,rows,batchAt,now){
  const roster=loadDay(day);
  if(!roster||roster.receivedAt>now)return null;
  const delta=roster.changes;
  if(delta?.status==='differences-pending')return {day,receivedAt:roster.receivedAt,listed:null,reportedListed:roster.codes.size,
   sha256:roster.sha256,changes:delta,identity:{...roster.identity}};
  const result={day,receivedAt:roster.receivedAt,listed:roster.codes.size,changes:delta,byBoard:roster.counts,sha256:roster.sha256,
   identity:{...roster.identity},announcements:readNotices(roster,now)};
  if(!Array.isArray(rows)||!rows.length||!Number.isSafeInteger(batchAt)||batchAt>now||dayAt(batchAt)!==day)return result;
  if(cachedBatch?.rows!==rows||cachedBatch.at!==batchAt||cachedBatch.roster!==roster||!cachedBatch.inputsCurrent())
   cachedBatch={rows,at:batchAt,roster,inputsCurrent:watchQuoteBatch(rows),...quoteCounts(roster,rows,batchAt)};
  const {times,totals,baseTimes}=cachedBatch;
  let lo=0,hi=times.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(times[mid]<now-15000)lo=mid+1;else hi=mid;}
  return {...result,quotes:{...totals,absentCodes:[...cachedBatch.absentCodes],measurements:structuredClone(cachedBatch.measurements),
   batchAt,evaluatedAt:now,base10m:baseCounts(baseTimes,roster.codes.size,batchAt,now,cachedBatch.earlyLimits),within15s:times.length-lo,olderThan15s:lo}};
 }
 return {forDay,refresh,display};
}
// Explicit research reads use only the committed generation. Import and
// historical routes cannot supply or extend the lifetime of these rows.
function observePublishedRegime(state,roster,session,payload,now=Date.now()){
 const a=state.marketAcquisition,l=a?.listings,p=payload?.marketReceipt;
 const {chinaMarketWindowHint}=require('../core/market-snapshot-quote-time');
 const window=chinaMarketWindowHint(now);
 if(!p||Object.keys(payload).length!==1||Object.keys(p).length!==3||
    !/^[a-f0-9]{64}$/.test(p.snapshotVersion)||!/^[a-f0-9]{64}$/.test(p.rosterSha256)||
    !roster?.identity?.verifiedMembership||!session?.trading||!session.openDay||!window.continuousTradingWindowHint||
    session.day!==roster.day.replaceAll('-','')||dayAt(now)!==roster.day||
    !l||l.day!==roster.day||l.expected!==roster.codes.size||l.receivedAt!==roster.receivedAt||
    a.captureSession?.status!=='continuous'||a.captureSession.endWindow!==window.window||
    a.canTrade!==false||a.canNotify!==false||a.fullMarketCertified!==false||
    p.rosterSha256!==roster.sha256||a.rosterSha256!==roster.sha256||
    p.snapshotVersion!==state.stocksVersion||a.snapshotVersion!==state.stocksVersion||
    p.publishedAt!==a.publishedAt||a.stockSnapshotAt!==state.stocksAt||
    !(l.receivedAt<=a.startedAt&&a.startedAt<=state.stocksAt&&state.stocksAt<=a.publishedAt&&
      a.publishedAt<=now&&now-a.publishedAt<=600000)||!Array.isArray(state.stocks))return null;
 const {currentMarketRows}=require('../core/market-breadth');
 const members=state.stocks.filter(r=>roster.codes.has(r?.code));
 const {rows,quality}=currentMarketRows(members,now);
 const stocks=rows.filter(r=>r.receivedAt>=a.startedAt&&r.receivedAt<=state.stocksAt&&
   r.tradeDate===roster.day&&r.priceBasis==='unadjusted'&&['tencent','eastmoney','sina'].includes(r.quoteSource)&&
   (r.pctChange==null||r.pctChange===r.pct)).map(r=>({...r,pctChange:r.pct}));
 const providers=[...new Set(stocks.map(r=>r.quoteSource))].sort();
 const snapshot={source:providers.join('+')||'no-qualified-source',date:roster.day,
   startedAt:new Date(a.startedAt).toISOString(),retrievedAt:new Date(state.stocksAt).toISOString(),universeSize:l.expected,stocks};
 const analysis=require('../core/observed-market-regime').classifyObservedMarket(snapshot,{asOf:now,describeReturns:true});
 if(!analysis.breadth||analysis.usable||analysis.regime!=null||analysis.weights!=null)return null;
 return {ok:true,verifiedLive:false,canTrade:false,canNotify:false,canTrain:false,
  marketReceipt:p,asOf:now,providers,matched:quality.uniqueSymbols,missing:l.expected-quality.uniqueSymbols,
  outside:state.stocks.length-members.length,excluded:quality.excluded,unbound:rows.length-stocks.length,analysis};
}
module.exports={policyNames,observePublishedRegime,quoteTurnover,exchangeCapital,exchangeTurnover,baseCounts,createExchangeRoster,reconcile,readRoster,quoteCounts,createListingSupplement,announcementSummary};
