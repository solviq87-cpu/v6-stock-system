'use strict';
// Immutable, point-in-time signal snapshots and retrospective research outcomes.
// NO auto-weight changes, brokerage orders or live alerts.
const crypto=require('node:crypto');
const {validateHistoricalBars}=require('./feed-quality');
const {assessDailyBarFinality}=require('../core/a-share-calendar');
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
const bad=x=>!!x&&(['retracted','withdrawn','revoked','invalidated','superseded','conflict','sourceConflict'].some(k=>[true,1,'true','1','是'].includes(x[k]))||
 ['retractedAt','revokedAt','supersededAt','invalidatedAt'].some(k=>x[k]!=null)||
 ['status','evidenceStatus'].some(k=>typeof x[k]==='string'&&/^(?:retracted|withdrawn|revoked|invalidated|superseded|conflict|stale|expired)$/i.test(x[k].trim())));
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
 const n=Date.parse(v);return instant(n)?n:null;
}
function barProblem(b,stock,code,now){
 if(!identityOK(b,code)||bad(b)||bad(stock)||b.suspended===true||b.tradable===false||b.corporateAction===true||
    b.closed===false||b.isClosed===false||own(b,'final')&&b.final!==true||!(b.volume>0))return 'contradictory-or-ineligible-bar';
 const times=[[stock,'observedAt'],[stock,'receivedAt'],[stock.feed,'timestamp'],...['observedAt','knownAt','availableAt','receivedAt','recordedAt'].map(k=>[b,k])];
 for(const [row,k] of times){
  if(!own(row,k))continue;
  const t=timestamp(row[k]);
  if(t===null||t>now||!assessDailyBarFinality(b.date,{observedAt:t,now}).usable)return 'invalid-or-unfinished-original-receipt';
 }
 const recorded=timestamp(b.recordedAt),observed=timestamp(b.observedAt);
 if(['knownAt','availableAt','receivedAt'].some(k=>own(b,k)&&(recorded!==null&&timestamp(b[k])>recorded||observed!==null&&timestamp(b[k])<observed))||
    recorded!==null&&observed!==null&&recorded<observed)return 'contradictory-original-receipt-order';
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
  !Array.isArray(journal)||journal.length>300000||!instant(now)||tradeDates!==undefined&&!dateList(tradeDates))throw TypeError('研究日志输入或交易日历无效');
 const today=new Date(now+8*3600000).toISOString().slice(0,10),byCode=new Map(),duplicates=new Set();
 for(const s of stocks){const code=codeOf(s);if(!/^\d{6}$/.test(code))continue;if(!identityOK(s,code)||byCode.has(code)){duplicates.add(code);continue;}byCode.set(code,s);}
 const known=new Set(journal.map(x=>x.id).filter(x=>typeof x==='string'));
 const added=[];
 for(const item of items){
  const code=String(item?.symbol||''),stock=byCode.get(code),bars=stock?.bars;
  if(!/^\d{6}$/.test(code)||duplicates.has(code)||!identityOK(item,code)||bad(item)||!Array.isArray(bars)||bars.length<2||!item?.patterns?.usable)continue;
  const checked=validateHistoricalBars(bars,{requireDates:true});
  if(!checked.usable)continue;
  const end=bars.at(-1),date=end.date;
  if(!dateOk(date)||date>today||!Number.isFinite(end.close)||end.close<=0||!item.quality?.usable)continue;
  if(!assessDailyBarFinality(date,{observedAt:item.quality.timestamp,now}).usable||barProblem(end,stock,code,now))continue;
  const names=(item.patterns?.matched||[]).filter(x=>x?.status==='matched'&&x.side==='bullish')
    .map(x=>String(x.id||'')).filter(Boolean).sort();
  if(!names.length)continue;
  const observedAt=item.quality.timestamp;
  if(typeof observedAt!=='number'||!Number.isFinite(observedAt)||observedAt<=0||observedAt>now)continue;
  // Event key is stable across replays. Never include user portfolio or broker details.
  const id=fingerprint({code,date,strategyVersion,names}).slice(0,32);
  if(known.has(id))continue;
  known.add(id);
  added.push({id,schemaVersion:1,code,date,strategyVersion,
   names,signalCount:names.length,price:end.close,
   source:String(item.quality.source||'unknown').slice(0,80),observedAt,
   evaluationCalendar:freezeCalendar(date,tradeDates),priceBasis:typeof stock.priceBasis==='string'?stock.priceBasis:null,
   researchOnly:true,blockedBySafety:!!item.blockedBySafety,
   riskCount:item.patterns?.riskCount||0,issuerRiskClues:item.issuerEvidence?.riskClues?.length||0,
   issuerVerified:false,scoreBonus:0});
 }
 return {schemaVersion:1,mode:'research-only',asOf:now,added,journal:[...journal,...added],
  canTrade:false,note:'按信号发生时点冻结，不用未来价格判定是否入池；研究日志不含持仓隐私'};
}
function evaluateForwardOutcomes({journal=[],stocks=[],now=Date.now(),maxSignals=100000}={}){
 if(!Array.isArray(journal)||journal.length>maxSignals||!Array.isArray(stocks)||stocks.length>20000||!instant(now))throw TypeError('研究结果输入无效');
 const today=new Date(now+8*3600000).toISOString().slice(0,10),indexed=new Map(),badCodes=new Set();
 for(const stock of stocks){
  const code=codeOf(stock),rows=stock?.bars;
  if(!/^\d{6}$/.test(code))continue;
  if(!identityOK(stock,code)||indexed.has(code)||badCodes.has(code)||!Array.isArray(rows)||rows.length<2||!validateHistoricalBars(rows,{requireDates:true}).usable){
   indexed.delete(code);badCodes.add(code);continue;
  }
  const visible=rows.filter(x=>dateOk(x.date)&&x.date<=today);
  indexed.set(code,{stock,rows:visible,byDate:new Map(visible.map((r,i)=>[r.date,i]))});
 }
 const outcomes=[],attempts=[],ids=new Set();
 for(const e of journal){
  if(!e||typeof e.id!=='string'||!e.id||e.id.length>128||ids.has(e.id)||!/^\d{6}$/.test(e.code||'')||!dateOk(e.date))throw Error('研究原信号身份无效或重复，保留原档案');
  ids.add(e.id);
  const data=indexed.get(e.code),rows=data?.rows,stock=data?.stock,at=data?.byDate.get(e.date),fixed=e.evaluationCalendar!=null;
  if(fixed&&!validCalendar(e.evaluationCalendar,e.date))throw Error('原冻结评价日历无效');
  for(const days of horizons){
   const sessions=fixed?e.evaluationCalendar.sessions.slice(1,days+1):null;
   const targetDate=fixed?(sessions.length===days?sessions.at(-1):null):rows&&at!==undefined?rows[at+days]?.date??null:null;
   const common={signalId:e.id,code:e.code,date:e.date,horizon:days,targetDate,horizonBasis:fixed?'frozen-calendar-declared':'legacy-bar-count-unverified'};
   const add=(status,reason,outcome=null)=>attempts.push({...common,status,reason,outcome});
   if(!instant(e.observedAt)||e.observedAt>now||e.date>today||!Number.isFinite(e.price)||e.price<=0||bad(e)){add('blocked','invalid-original-signal');continue;}
   if(fixed&&!targetDate){add('unknown','calendar-incomplete-at-freeze');continue;}
   if(fixed&&targetDate>today){add('pending','fixed-target-not-yet-due');continue;}
   if(!rows||at===undefined){add('unknown',badCodes.has(e.code)?'conflicting-or-invalid-history':'missing-baseline-history');continue;}
   if(rows[at].close!==e.price){add('blocked','frozen-baseline-price-conflict');continue;}
   if(typeof stock.feed?.source==='string'&&e.source&&e.source!=='unknown'&&stock.feed.source!==e.source||
      e.priceBasis!=null&&stock.priceBasis!=null&&e.priceBasis!==stock.priceBasis){add('blocked','original-source-or-price-basis-conflict');continue;}
   if(!targetDate){add('unknown','legacy-horizon-not-established');continue;}
   const window=fixed?sessions.map(d=>rows[data.byDate.get(d)]):rows.slice(at+1,at+days+1);
   if(window.length!==days||window.some(b=>!b)){add('unknown','missing-fixed-session-bar');continue;}
   if(!assessDailyBarFinality(targetDate,{observedAt:now,now}).usable){add('pending','target-not-yet-closed');continue;}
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
 return {mode:'research-only',asOf:now,outcomes,metrics:summarizeOutcomes(outcomes),attempts,coverage,horizons,prospectiveCertified:false,canTrain:false,canTrade:false,
  limitations:['未经交易费用、流动性和涨跌停可成交性模拟','未通过独立样本外对照，不得据此自动修改正式评分',
   '旧信号没有冻结交易日历，仅按已提供K线行数观察；当前时间只用于历史日期截止检查，不代替原始回执','未知和失败保留，不计为零收益']};
}
// Keep receipts inside the original six-linkage state, not a second research
// store. Hashes check local consistency, not an externally signed timestamp.
const MAX_RECEIPTS=100000;
function validAttempt(a){
 return a&&typeof a.signalId==='string'&&a.signalId.length>0&&a.signalId.length<=128&&/^\d{6}$/.test(a.code||'')&&dateOk(a.date)&&horizons.includes(a.horizon)&&
  ['observed','pending','unknown','blocked'].includes(a.status)&&['frozen-calendar-declared','legacy-bar-count-unverified'].includes(a.horizonBasis)&&
  (a.targetDate===null||dateOk(a.targetDate)&&a.targetDate>a.date)&&
  (a.status==='observed'?a.reason===null&&a.outcome&&a.outcome.signalId===a.signalId&&a.outcome.code===a.code&&a.outcome.date===a.date&&
   a.outcome.horizon===a.horizon&&a.outcome.exitDate===a.targetDate&&a.outcome.horizonBasis===a.horizonBasis&&
   a.outcome.canTrade===false&&a.outcome.providerVerified===false&&a.outcome.independentEffectVerified===false&&a.outcome.originalReceiptCertified===false&&
   /^[a-f0-9]{64}$/.test(a.outcome.priceWindowFingerprint||'')&&[a.outcome.returnPct,a.outcome.maxAdversePct,a.outcome.maxFavorablePct].every(Number.isFinite):
   typeof a.reason==='string'&&a.reason.length>0&&a.outcome===null);
}
function inspectOutcomeReceipts(records){
 if(!Array.isArray(records)||records.length>MAX_RECEIPTS)throw Error('原结果回执容量或结构无效');
 const latest=new Map(),first=new Map(),changed=new Set();let lastAsOf=0,lastRecorded=0;
 for(const r of records){
  if(!r||r.schemaVersion!==1||!validAttempt(r.attempt)||!instant(r.asOf)||!instant(r.recordedAt)||r.asOf>r.recordedAt||r.asOf<lastAsOf||r.recordedAt<lastRecorded)
   throw Error('原结果回执结构或时点无效，保留原档案');
  const {fingerprint:seal,...body}=r,key=keyOf(r.attempt),old=latest.get(key);
  if(seal!==fingerprint(body)||r.previousFingerprint!==(old?.fingerprint??null)||old&&fingerprint(old.attempt)===fingerprint(r.attempt))
   throw Error('原结果回执修订链校验失败，保留原档案');
  if(old&&(old.attempt.code!==r.attempt.code||old.attempt.date!==r.attempt.date||old.attempt.horizonBasis!==r.attempt.horizonBasis||
    r.attempt.horizonBasis==='frozen-calendar-declared'&&old.attempt.targetDate!==r.attempt.targetDate))
   throw Error('原冻结评价范围冲突，保留原档案');
  if(r.attempt.status==='observed'){
   const initial=first.get(key);
   if(!initial)first.set(key,r.attempt.outcome);
   else if(fingerprint(initial)!==fingerprint(r.attempt.outcome))changed.add(key);
  }
  latest.set(key,r);lastAsOf=r.asOf;lastRecorded=r.recordedAt;
 }
 return {latest,first,changed,lastAsOf,lastRecorded};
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
 const stable=latest.filter(a=>a.status==='observed'&&!final.changed.has(keyOf(a))).map(a=>a.outcome);
 return {records,summary:{basis:'first-local-archive-not-original-forward-certification',receiptCount:records.length,added:records.length-previous.length,
  expected:latest.length,firstObserved:final.first.size,revisedObserved:final.changed.size,currentStableObserved:stable.length,
  pending:latest.filter(a=>a.status==='pending').length,unknown:latest.filter(a=>a.status==='unknown').length,blocked:latest.filter(a=>a.status==='blocked').length,
  firstObservedMetrics:summarizeOutcomes([...final.first.values()]),currentNonconflictingMetrics:summarizeOutcomes(stable),
  independentEffectVerified:false,prospectiveCertified:false,canTrain:false,canTrade:false}};
}
module.exports={freezeSignals,evaluateForwardOutcomes,horizons,appendOutcomeReceipts,inspectOutcomeReceipts};
