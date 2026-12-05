'use strict';
// Immutable, point-in-time signal snapshots and retrospective research outcomes.
// NO auto-weight changes, brokerage orders or live alerts.
const crypto=require('node:crypto');
const {validateHistoricalBars,validateHistoricalBarStructure,hasQuoteConflict}=require('./feed-quality');
const {barOwnersMatch}=require('./kline-bar-validation');
const {readProducerIdentity}=require('./signal-pool-lifecycle');
const {assessDailyBarFinality,aShareCalendarDate}=require('../core/a-share-calendar');
const {createTradingCalendar}=require('../core/trading-calendar');
const {readResearchCalendar,symbolExchange,observedTime}=require('../core/research-calendar-source');
const DATE=/^\d{4}-\d{2}-\d{2}$/;
function dateOk(d){return typeof d==='string'&&DATE.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&
 new Date(Date.parse(d+'T00:00:00Z')).toISOString().slice(0,10)===d;}
const fingerprint=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const horizons=[1,3,5,10];
const instant=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const own=(x,k)=>x!=null&&Object.hasOwn(x,k);
const codeOf=x=>String(x?.symbol??x?.code??'');
const identityOK=(x,code)=>[x?.symbol,x?.code].every(v=>v==null||String(v)===code);
const dateList=xs=>Array.isArray(xs)&&xs.length>0&&xs.length<=10000&&Array.from(xs).every((d,i)=>dateOk(d)&&(!i||d>xs[i-1]));
const bad=x=>!!x&&(hasQuoteConflict(x)||['retracted','withdrawn','revoked','invalidated','superseded','simulated','synthetic','mock','fixture','testSample','stale','expired'].some(k=>own(x,k)&&x[k]!==false)||
 ['retractedAt','revokedAt','supersededAt','invalidatedAt'].some(k=>x[k]!=null)||
 ['status','evidenceStatus','quoteStatus','mode'].some(k=>typeof x[k]==='string'&&/^(?:retracted|withdrawn|revoked|invalidated|superseded|conflict|stale|expired|simulation|simulated|synthetic|mock|fixture)$/i.test(x[k].trim())));
const versionLabel=x=>typeof x==='string'&&x.trim().length>0&&x.length<=160;
const ruleIds=xs=>Array.isArray(xs)&&xs.length>0&&xs.length<=100&&xs.every(x=>typeof x==='string'&&x.trim().length>0&&x.length<=70)&&new Set(xs).size===xs.length;
const legacyId=(code,date,label,names)=>fingerprint({code,date,strategyVersion:label,names}).slice(0,32);
const signalId=(code,date,label,names,producer)=>producer===null?legacyId(code,date,label,names):
 fingerprint({code,date,strategyLabel:label,names,strategyEvidence:producer}).slice(0,32);
// Local integrity, not a signature or an externally certified receipt.
function validSignalBinding(e){
 if(!['strategyLabel','strategyEvidence','strategyEvidenceStatus','signalFingerprint'].some(k=>own(e,k)))return true;
 const producer=readProducerIdentity(e.strategyEvidence);
 if(!own(e,'strategyEvidence')||producer===false||JSON.stringify(producer)!==JSON.stringify(e.strategyEvidence)||
  !versionLabel(e.strategyLabel)||!ruleIds(e.names)||JSON.stringify(e.names)!==JSON.stringify([...e.names].sort())||
  e.signalCount!==e.names.length||e.strategyVersion!==(producer?.version??e.strategyLabel)||
  e.strategyEvidenceStatus!==(producer?.configHash?'producer-config-bound':producer?'producer-version-only':'legacy-unbound')||
  e.id!==signalId(e.code,e.date,e.strategyLabel,e.names,producer))return false;
 const {signalFingerprint,...body}=e;
 return typeof signalFingerprint==='string'&&/^[a-f0-9]{64}$/.test(signalFingerprint)&&signalFingerprint===fingerprint(body);
}
function freezeCalendar(d,tradeDates){
 if(tradeDates===undefined)return null;
 const i=tradeDates.indexOf(d);
 return {basis:'declared-calendar-frozen-with-signal',calendarFingerprint:fingerprint(tradeDates),sessions:i<0?[]:tradeDates.slice(i,i+11),independentlyVerified:false};
}
function validCalendar(c,d){
 return c&&c.basis==='declared-calendar-frozen-with-signal'&&/^[a-f0-9]{64}$/.test(c.calendarFingerprint||'')&&c.independentlyVerified===false&&
  Array.isArray(c.sessions)&&c.sessions.length<=11&&(!c.sessions.length||dateList(c.sessions)&&c.sessions[0]===d);
}
function timestamp(v){
 if(instant(v))return v;
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(v)||!dateOk(v.slice(0,10)))return null;
 const n=observedTime(v);return instant(n)?n:null;
}
function barProblem(b,stock,code,now){
 if(!identityOK(b,code)||!barOwnersMatch(stock,[b])||bad(b)||bad(stock)||bad(stock.feed)||bad(b.quality)||b.suspended===true||b.status==='suspended'||b.tradable===false||b.corporateAction===true||
    b.complete===false||b.closed===false||b.isClosed===false||own(b,'final')&&b.final!==true||!(b.volume>0))return 'contradictory-or-ineligible-bar';
 const times=[[stock,'observedAt'],[stock,'receivedAt'],[stock.feed,'timestamp'],...['observedAt','sourceTimestamp','knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt','recordedAt'].map(k=>[b,k])];
 for(const [row,k] of times){
  if(!own(row,k))continue;
  const t=timestamp(row[k]);
  if(t===null||t>now||!assessDailyBarFinality(b.date,{observedAt:t,now}).usable)return 'invalid-or-unfinished-original-receipt';
 }
 const recorded=timestamp(b.recordedAt),observed=timestamp(b.observedAt),source=timestamp(b.sourceTimestamp);
 if(['knownAt','firstKnownAt','availableAt','receivedAt','retrievedAt'].some(k=>own(b,k)&&(recorded!==null&&timestamp(b[k])>recorded||observed!==null&&timestamp(b[k])<observed||source!==null&&timestamp(b[k])<source))||
    recorded!==null&&(observed!==null&&recorded<observed||source!==null&&recorded<source)||
    source!==null&&observed!==null&&source>observed)return 'contradictory-original-receipt-order';
 return null;
}
const keyOf=a=>JSON.stringify([a.signalId,a.horizon]);
function summarizeOutcomes(outcomes){
 const metrics={};
 for(const days of horizons){
  const group=outcomes.filter(o=>o.horizon===days);
  metrics[days]={evaluated:group.length,averageReturnPct:group.length?
   +(group.reduce((s,x)=>s+x.returnPct,0)/group.length).toFixed(4):null,
   winRate:group.length?+(100*group.filter(x=>x.returnPct>0).length/group.length).toFixed(2):null,
   meanAdversePct:group.length?+(group.reduce((s,x)=>s+x.maxAdversePct,0)/group.length).toFixed(4):null};
 }
 return metrics;
}
function freezeSignals({items=[],stocks=[],journal=[],now=Date.now(),strategyVersion='v6-research-only',tradeDates}={}){
 if(!Array.isArray(items)||items.length>10000||!Array.isArray(stocks)||stocks.length>10000||
  !Array.isArray(journal)||journal.length>300000||!instant(now)||!versionLabel(strategyVersion)||tradeDates!==undefined&&!dateList(tradeDates))throw TypeError('研究日志输入或交易日历无效');
 const today=new Date(now+8*3600000).toISOString().slice(0,10),byCode=new Map(),duplicates=new Set();
 for(const s of stocks){const code=codeOf(s);if(!/^\d{6}$/.test(code))continue;if(!identityOK(s,code)||byCode.has(code)){duplicates.add(code);continue;}byCode.set(code,s);}
 const known=new Set(),boundScopes=new Set();
 for(const old of journal){
  if(!old||typeof old.id!=='string'||known.has(old.id)||!validSignalBinding(old))throw Error('原冻结信号身份或指纹无效，保留原档案');
  known.add(old.id);
  if(old.strategyEvidence)boundScopes.add(legacyId(old.code,old.date,old.strategyLabel,old.names));
 }
 const itemCounts=new Map();for(const item of items){const code=codeOf(item);if(/^\d{6}$/.test(code))itemCounts.set(code,(itemCounts.get(code)||0)+1);}
 const added=[];
 for(const item of items){
  const code=String(item?.symbol||''),stock=byCode.get(code),bars=stock?.bars;
  if(!/^\d{6}$/.test(code)||duplicates.has(code)||itemCounts.get(code)!==1||!identityOK(item,code)||!identityOK(item?.patterns,code)||bad(item)||bad(item.quality)||bad(item.patterns)||bad(stock)||bad(stock?.feed)||!Array.isArray(bars)||bars.length<2||!item?.patterns?.usable)continue;
  const checked=validateHistoricalBars(bars,{requireDates:true});
  if(!checked.usable||!barOwnersMatch(stock,bars)||bars.some(b=>!identityOK(b,code)||bad(b)||bad(b.quality)))continue;
  // A declared mixed price basis cannot be archived as a single original price.
  const bases=[stock.priceBasis,...bars.map(b=>b.priceBasis)].filter(v=>v!=null);
  if(bases.some(v=>typeof v!=='string'||!v.trim())||new Set(bases).size>1)continue;
  const end=bars.at(-1),date=end.date;
  if(!dateOk(date)||date>today||!Number.isFinite(end.close)||end.close<=0||item.quality?.usable!==true||
   own(item.quality,'fresh')&&item.quality.fresh!==true||
   item.patternDate!=null&&item.patternDate!==date||item.quality.barDate!=null&&item.quality.barDate!==date)continue;
  if(stock.feed?.source!=null&&stock.feed.source!==item.quality.source||
   own(stock.feed,'timestamp')&&stock.feed.timestamp!==item.quality.timestamp)continue;
  if(!assessDailyBarFinality(date,{observedAt:item.quality.timestamp,now}).usable||barProblem(end,stock,code,now))continue;
  if(!Array.isArray(item.patterns?.matched))continue;
  const names=item.patterns.matched.filter(x=>x?.status==='matched'&&x.side==='bullish').map(x=>x.id);
  if(!ruleIds(names))continue;
  names.sort();
  const producer=readProducerIdentity(item.strategy);
  if(producer===false||item.lifecycle!=null&&(
   item.lifecycle.symbol!==code||item.lifecycle.dataStatus!=='observed-research-only'||
   item.lifecycle.lastSeen!==date||JSON.stringify(readProducerIdentity(item.lifecycle.strategyEvidence))!==JSON.stringify(producer)))continue;
  const observedAt=item.quality.timestamp;
  if(typeof observedAt!=='number'||!Number.isFinite(observedAt)||observedAt<=0||observedAt>now)continue;
  // Event key is stable across replays. Never include user portfolio or broker details.
  const scope=legacyId(code,date,strategyVersion,names);
  const id=signalId(code,date,strategyVersion,names,producer);
  // A legacy record has no pack identity. Avoid inventing another sample
  // during migration or when the producer identity disappears.
  if(known.has(id)||known.has(scope)||producer===null&&boundScopes.has(scope))continue;
  known.add(id);if(producer!==null)boundScopes.add(scope);
  const body={id,schemaVersion:1,code,date,strategyVersion:producer?.version??strategyVersion,
   strategyLabel:strategyVersion,strategyEvidence:producer,
   strategyEvidenceStatus:producer?.configHash?'producer-config-bound':producer?'producer-version-only':'legacy-unbound',
   names,signalCount:names.length,price:end.close,
   source:String(item.quality.source||'unknown').slice(0,80),observedAt,frozenAt:now,
   evaluationCalendar:freezeCalendar(date,tradeDates),priceBasis:typeof stock.priceBasis==='string'?stock.priceBasis:null,
   researchOnly:true,blockedBySafety:!!item.blockedBySafety,
   riskCount:item.patterns?.riskCount||0,issuerRiskClues:item.issuerEvidence?.riskClues?.length||0,
   issuerVerified:false,scoreBonus:0};
  added.push({...body,signalFingerprint:fingerprint(body)});
 }
 return {schemaVersion:1,mode:'research-only',asOf:now,added,journal:[...journal,...added],
  canTrade:false,note:'按信号发生时点冻结，不用未来价格判定是否入池；研究日志不含持仓隐私'};
}
function evaluateForwardOutcomes({journal=[],stocks=[],now=Date.now(),maxSignals=100000,calendarByExchange}={}){
 if(!Array.isArray(journal)||journal.length>maxSignals||!Array.isArray(stocks)||stocks.length>20000||!instant(now))throw TypeError('研究结果输入无效');
 const today=aShareCalendarDate(now),calendars=new Map(),indexed=new Map(),badCodes=new Set();
 for(const stock of stocks){
  const code=codeOf(stock),rows=stock?.bars;
  if(!/^\d{6}$/.test(code))continue;
  if(!identityOK(stock,code)||indexed.has(code)||badCodes.has(code)||!Array.isArray(rows)||rows.length<2||rows.some(b=>!dateOk(b?.date))){
   indexed.delete(code);badCodes.add(code);continue;
  }
  const visible=rows.filter(x=>dateOk(x.date)&&x.date<=today);
  // Preserve a structurally valid disputed bar so the exact frozen horizon
  // receives an explicit blocked receipt, not a misleading missing-history result.
  if(!validateHistoricalBarStructure(visible,{requireDates:true}).usable){badCodes.add(code);continue;}
  indexed.set(code,{stock,rows:visible,byDate:new Map(visible.map((r,i)=>[r.date,i]))});
 }
 function calendarFor(code){
  let exchange;
  try{exchange=symbolExchange(code);}catch{return null;}
  if(!exchange)return null;
  if(!calendars.has(exchange)){
   let entry=null;
   try{
    const explicit=calendarByExchange!==undefined;
    const data=explicit?calendarByExchange?.[exchange]:
     readResearchCalendar({asOf:now,symbol:code,calendarFile:process.env.V6_TRADING_CALENDAR_FILE||undefined}).calendar;
    if(data?.exchange===exchange)entry={calendar:createTradingCalendar(data),basis:explicit?
     'caller-declared-calendar-unverified':'observed-research-calendar-unverified'};
   }catch{}
   calendars.set(exchange,entry);
  }
  return calendars.get(exchange);
 }
 const outcomes=[],attempts=[],idCounts=new Map();
 for(const e of journal)idCounts.set(e?.id,(idCounts.get(e?.id)||0)+1);
 for(const e of journal){
  if(!e||typeof e.id!=='string'||!e.id||e.id.length>128||!/^\d{6}$/.test(e.code||'')||!dateOk(e.date))throw Error('研究原信号身份无效或重复，保留原档案');
  const data=indexed.get(e.code),rows=data?.rows,stock=data?.stock,at=data?.byDate.get(e.date),fixed=e.evaluationCalendar!=null;
  if(fixed&&!validCalendar(e.evaluationCalendar,e.date))throw Error('原冻结评价日历无效');
  const entry=fixed?null:calendarFor(e.code);
  const exchangeSessions=[];
  if(entry && e.date>=entry.calendar.metadata.from && e.date<=entry.calendar.metadata.to && entry.calendar.isOpen(e.date)){
   let next=e.date;
   for(let i=0;i<horizons.at(-1);i++){
    next=entry.calendar.next(next);
    if(!next)break;
    exchangeSessions.push(next);
   }
  }
  for(const days of horizons){
   const sessions=fixed?e.evaluationCalendar.sessions.slice(1,days+1):exchangeSessions.slice(0,days);
   const targetDate=sessions.length===days?sessions.at(-1):null;
   const common={signalId:e.id,code:e.code,date:e.date,horizon:days,targetDate,horizonBasis:fixed?'frozen-calendar-declared':'exchange-trading-sessions'};
   const add=(status,reason,outcome=null)=>attempts.push({...common,status,reason,outcome});
   if(idCounts.get(e.id)!==1||!validSignalBinding(e)||!assessDailyBarFinality(e.date,{observedAt:e.observedAt,now}).usable||
      own(e,'frozenAt')&&(!instant(e.frozenAt)||e.frozenAt<e.observedAt||e.frozenAt>now)||!instant(e.observedAt)||e.observedAt>now||e.date>today||!Number.isFinite(e.price)||e.price<=0||bad(e)){add('blocked','invalid-original-signal');continue;}
   if(!targetDate){add('unknown',fixed?'calendar-incomplete-at-freeze':'exchange-calendar-unknown');continue;}
   if(targetDate>today){add('pending','fixed-target-not-yet-due');continue;}
   if(Math.max(e.observedAt,e.frozenAt??e.observedAt)>=Date.parse(targetDate+'T09:30:00+08:00')){add('blocked','late-signal-observation');continue;}
   if(!rows||at===undefined){add('unknown',badCodes.has(e.code)?'conflicting-or-invalid-history':'missing-baseline-history');continue;}
   if(rows[at].close!==e.price){add('blocked','frozen-baseline-price-conflict');continue;}
   if(typeof stock.feed?.source==='string'&&e.source&&e.source!=='unknown'&&stock.feed.source!==e.source||
      e.priceBasis!=null&&stock.priceBasis!=null&&e.priceBasis!==stock.priceBasis){add('blocked','original-source-or-price-basis-conflict');continue;}
   const window=sessions.map(d=>rows[data.byDate.get(d)]);
   if(window.length!==days||window.some(b=>!b)){add('unknown','missing-fixed-session-bar');continue;}
   if([rows[at],...window].some(b=>e.priceBasis!=null&&b.priceBasis!=null&&b.priceBasis!==e.priceBasis||
      stock.priceBasis!=null&&b.priceBasis!=null&&b.priceBasis!==stock.priceBasis)){
     add('blocked','original-source-or-price-basis-conflict');continue;
   }
   if(!assessDailyBarFinality(targetDate,{observedAt:now,now}).usable){add('pending','target-not-yet-closed');continue;}
   if(window.some(b=>b.suspended===true||b.status==='suspended'||!(b.volume>0))){add('blocked','suspended-or-empty-session');continue;}
   const problem=[rows[at],...window].map(b=>barProblem(b,stock,e.code,now)).find(Boolean);
   if(problem){add('blocked',problem);continue;}
   const future=window.at(-1),low=Math.min(...window.map(x=>x.low)),high=Math.max(...window.map(x=>x.high));
   const outcome={signalId:e.id,code:e.code,date:e.date,exitDate:targetDate,horizon:days,
    returnPct:+((future.close/e.price-1)*100).toFixed(4),maxAdversePct:+((low/e.price-1)*100).toFixed(4),maxFavorablePct:+((high/e.price-1)*100).toFixed(4),
    evidence:'historical-close, pre-cost',horizonBasis:common.horizonBasis,
    originalReceiptCertified:false,priceWindowFingerprint:fingerprint([rows[at],...window].map(b=>[b.date,b.open,b.high,b.low,b.close,b.volume,b.priceBasis??null])),
    providerVerified:false,independentEffectVerified:false,canTrade:false};
   if(![outcome.returnPct,outcome.maxAdversePct,outcome.maxFavorablePct].every(Number.isFinite)){add('blocked','nonfinite-outcome');continue;}
   outcomes.push(outcome);add('observed',null,outcome);
  }
 }
 const coverage=Object.fromEntries(horizons.map(h=>{const rs=attempts.filter(x=>x.horizon===h);return [h,{expected:rs.length,observed:rs.filter(x=>x.status==='observed').length,pending:rs.filter(x=>x.status==='pending').length,unknown:rs.filter(x=>x.status==='unknown').length,blocked:rs.filter(x=>x.status==='blocked').length}];}));
 const metrics=summarizeOutcomes(outcomes);
 for(const h of horizons){
  const counts={total:coverage[h].expected,pending:coverage[h].pending,calendarUnknown:0,missingOrSuspended:0,invalid:0,lateObservation:0};
  for(const a of attempts){
   if(a.horizon!==h||a.status==='observed'||a.status==='pending')continue;
   if(['calendar-incomplete-at-freeze','exchange-calendar-unknown'].includes(a.reason))counts.calendarUnknown++;
   else if(['suspended-or-empty-session','missing-fixed-session-bar'].includes(a.reason))counts.missingOrSuspended++;
   else if(a.reason==='late-signal-observation')counts.lateObservation++;
   else counts.invalid++;
  }
  Object.assign(metrics[h],counts);
 }
 const calendarEvidence=[...calendars].map(([exchange,e])=>({exchange,basis:e?.basis??'unknown',metadata:e?.calendar.metadata??null}));
 return {mode:'research-only',asOf:now,outcomes,metrics,calendarEvidence,horizonBasis:'exchange-trading-sessions',attempts,coverage,horizons,prospectiveCertified:false,canTrain:false,canTrade:false,
  limitations:['未经交易费用、流动性和涨跌停可成交性模拟','未通过独立样本外对照，不得据此自动修改正式评分',
   '无冻结日历的旧信号按所属交易所日历复算，缺日历记未知；当前时间只用于历史日期截止检查，不代替原始回执','未知和失败保留，不计为零收益']};
}
// Keep receipts inside the original six-linkage state, not a second research
// store. Hashes check local consistency, not an externally signed timestamp.
const MAX_RECEIPTS=100000;
function validAttempt(a){
 return a&&typeof a.signalId==='string'&&a.signalId.length>0&&a.signalId.length<=128&&/^\d{6}$/.test(a.code||'')&&dateOk(a.date)&&horizons.includes(a.horizon)&&
  ['observed','pending','unknown','blocked'].includes(a.status)&&['frozen-calendar-declared','legacy-bar-count-unverified','exchange-trading-sessions'].includes(a.horizonBasis)&&
  (a.targetDate===null||dateOk(a.targetDate)&&a.targetDate>a.date)&&
  (a.status==='observed'?a.reason===null&&a.outcome&&a.outcome.signalId===a.signalId&&a.outcome.code===a.code&&a.outcome.date===a.date&&
   a.outcome.horizon===a.horizon&&a.outcome.exitDate===a.targetDate&&a.outcome.horizonBasis===a.horizonBasis&&
   a.outcome.canTrade===false&&a.outcome.providerVerified===false&&a.outcome.independentEffectVerified===false&&a.outcome.originalReceiptCertified===false&&
   /^[a-f0-9]{64}$/.test(a.outcome.priceWindowFingerprint||'')&&[a.outcome.returnPct,a.outcome.maxAdversePct,a.outcome.maxFavorablePct].every(Number.isFinite):
   typeof a.reason==='string'&&a.reason.length>0&&a.outcome===null);
}
function inspectOutcomeReceipts(records){
 if(!Array.isArray(records)||records.length>MAX_RECEIPTS)throw Error('原结果回执容量或结构无效');
 const latest=new Map(),first=new Map(),firstInBasis=new Map(),changed=new Set(),currentConflicts=new Set();let lastAsOf=0,lastRecorded=0;
 for(const r of records){
  if(!r||r.schemaVersion!==1||!validAttempt(r.attempt)||!instant(r.asOf)||!instant(r.recordedAt)||r.asOf>r.recordedAt||r.asOf<lastAsOf||r.recordedAt<lastRecorded)
   throw Error('原结果回执结构或时点无效，保留原档案');
  const {fingerprint:seal,...body}=r,key=keyOf(r.attempt),old=latest.get(key);
  if(seal!==fingerprint(body)||r.previousFingerprint!==(old?.fingerprint??null)||old&&fingerprint(old.attempt)===fingerprint(r.attempt))
   throw Error('原结果回执修订链校验失败，保留原档案');
  if(old&&(old.attempt.code!==r.attempt.code||old.attempt.date!==r.attempt.date||(old.attempt.horizonBasis!==r.attempt.horizonBasis&&
     !(old.attempt.horizonBasis==='legacy-bar-count-unverified'&&r.attempt.horizonBasis==='exchange-trading-sessions'))||
    r.attempt.horizonBasis==='frozen-calendar-declared'&&old.attempt.targetDate!==r.attempt.targetDate))
   throw Error('原冻结评价范围冲突，保留原档案');
  // A migrated session window starts a separate comparison. Earlier receipts
  // remain in the original chain and in the historical first-observed summary.
  if(old&&old.attempt.horizonBasis!==r.attempt.horizonBasis){
   firstInBasis.delete(key);currentConflicts.delete(key);
  }
  if(r.attempt.status==='observed'){
   if(!first.has(key))first.set(key,r.attempt.outcome);
   const initial=firstInBasis.get(key);
   if(!initial)firstInBasis.set(key,r.attempt.outcome);
   else if(fingerprint(initial)!==fingerprint(r.attempt.outcome)){
    currentConflicts.add(key);changed.add(key);
   }
  }
  latest.set(key,r);lastAsOf=r.asOf;lastRecorded=r.recordedAt;
 }
 return {latest,first,changed,currentConflicts,lastAsOf,lastRecorded};
}
function appendOutcomeReceipts(previous,attempts,{asOf,recordedAt=Date.now()}={}){
 const old=inspectOutcomeReceipts(previous);
 if(!Array.isArray(attempts)||attempts.length>MAX_RECEIPTS||!instant(asOf)||!instant(recordedAt)||asOf>recordedAt||asOf<old.lastAsOf||recordedAt<old.lastRecorded)throw Error('结果回执时点或数量无效');
 const records=previous.slice(),seen=new Set();
 for(const a of attempts){
  if(!validAttempt(a))throw Error('当前结果尝试无效');
  const key=keyOf(a);if(seen.has(key))throw Error('当前结果尝试重复');seen.add(key);
  const prior=old.latest.get(key);
  if(prior&&fingerprint(prior.attempt)===fingerprint(a))continue;
  const body={schemaVersion:1,asOf,recordedAt,previousFingerprint:prior?.fingerprint??null,attempt:JSON.parse(JSON.stringify(a))};
  records.push({...body,fingerprint:fingerprint(body)});
  if(records.length>MAX_RECEIPTS)throw Error('结果回执达到容量上限，保留原档案');
 }
 const final=inspectOutcomeReceipts(records),latest=[...final.latest.values()].map(r=>r.attempt);
 const stable=latest.filter(a=>a.status==='observed'&&!final.currentConflicts.has(keyOf(a))).map(a=>a.outcome);
 return {records,summary:{basis:'first-local-archive-not-original-forward-certification',receiptCount:records.length,added:records.length-previous.length,
  expected:latest.length,firstObserved:final.first.size,revisedObserved:final.changed.size,currentStableObserved:stable.length,
  pending:latest.filter(a=>a.status==='pending').length,unknown:latest.filter(a=>a.status==='unknown').length,blocked:latest.filter(a=>a.status==='blocked').length,
  firstObservedMetrics:summarizeOutcomes([...final.first.values()]),currentNonconflictingMetrics:summarizeOutcomes(stable),
  independentEffectVerified:false,prospectiveCertified:false,canTrain:false,canTrade:false}};
}
module.exports={freezeSignals,evaluateForwardOutcomes,horizons,appendOutcomeReceipts,inspectOutcomeReceipts};
