'use strict';

const finite = value => typeof value === 'number' && Number.isFinite(value);
const own=(row,key)=>row!=null&&Object.prototype.hasOwnProperty.call(row,key);
const record=row=>row!=null&&typeof row==='object'&&!Array.isArray(row);
const BASIS=new Set(['qfq','hfq','unadjusted']);
const DAILY=new Set(['1d','day','daily','日K','101',101]);
const {assessDailyBarFinality,aShareCalendarDate,isAShareCalendarDate:validDate,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const safeClock=v=>Number.isSafeInteger(v)&&v>0&&v<=MAX_MARKET_INSTANT;
function declaredBasis(row){
  const values=['adjust','adjustment','priceBasis'].filter(k=>own(row,k)&&row[k]!=null).map(k=>row[k]);
  if(own(row,'priceAdjustment')&&row.priceAdjustment!=null)
    values.push(record(row.priceAdjustment)?row.priceAdjustment.mode:undefined);
  return values;
}

function indexBars(bars, source) {
  if (!Array.isArray(bars)) throw new Error(`${source} K线必须是数组`);
  const indexed = new Map();
  for (const bar of bars) {
    if (!bar || !validDate(bar.date)) throw new Error(`${source} K线日期无效`);
    if (indexed.has(bar.date)) throw new Error(`${source} 存在重复交易日: ${bar.date}`);
    if (![bar.open, bar.high, bar.low, bar.close].every(finite) ||
        [bar.open, bar.high, bar.low, bar.close].some(price => price <= 0) ||
        bar.high < Math.max(bar.open, bar.close, bar.low) ||
        bar.low > Math.min(bar.open, bar.close)) {
      throw new Error(`${source} K线价格关系无效: ${bar.date}`);
    }
    if (!Number.isSafeInteger(bar.volume) || bar.volume < 0) throw new Error(`${source} K线成交量无效: ${bar.date}`);
    for(const flag of ['isST','suspended','tradable']){
      if(own(bar,flag)&&bar[flag]!=null&&typeof bar[flag]!=='boolean')
        throw new Error(`${source} K线风险状态无效: ${bar.date} ${flag}`);
    }
    if(bar.suspended===true&&(bar.volume!==0||bar.tradable===true))
      throw new Error(`${source} K线停牌与成交或可交易状态冲突: ${bar.date}`);
    indexed.set(bar.date, bar);
  }
  return indexed;
}

/**
 * Audits continuity when a historical K-line feed changes provider.
 * expectedDates must come from the exchange trading calendar, never weekdays guessed locally.
 * It deliberately refuses silent provider mixing when price basis diverges.
 */
function auditKlineSourceContinuity({ primaryBars, fallbackBars, expectedDates, primaryName = 'primary', fallbackName = 'fallback', maxCloseDivergencePct = 1 } = {}) {
  if (!Array.isArray(expectedDates) || expectedDates.length === 0 || !expectedDates.every(validDate)) {
    throw new Error('必须提供有效的交易所预期交易日期');
  }
  for (let i = 1; i < expectedDates.length; i++) {
    if (expectedDates[i] <= expectedDates[i - 1]) throw new Error('预期交易日期必须严格递增且无重复');
  }
  if (!finite(maxCloseDivergencePct) || maxCloseDivergencePct < 0 || maxCloseDivergencePct > 20) {
    throw new Error('价格差异阈值无效');
  }
  const primary = indexBars(primaryBars || [], primaryName);
  const fallback = indexBars(fallbackBars || [], fallbackName);
  const supplied=[...primary.values(),...fallback.values()];
  if(primary.size&&fallback.size&&primaryName===fallbackName)
    throw new Error('主备来源标识重复');
  if(!dailyKlineMetadataValid({rows:supplied}))
    throw new Error('跨数据源K线周期或复权口径冲突');
  const declaredCount=supplied.filter(bar=>declaredBasis(bar).length>0).length;
  const knownBasis=declaredCount?supplied.flatMap(declaredBasis)[0]:null;
  const priceBasisEvidence={status:declaredCount===0?'unknown':declaredCount===supplied.length?'declared-consistent':'partial',
    declaredBasis:knownBasis,declaredCount,total:supplied.length,scope:'all-supplied-bars',verified:false};
  const rows = [];
  const gaps = [];
  const sourceSwitches = [];
  let lastSource = null;
  for (const date of expectedDates) {
    const p = primary.get(date);
    const f = fallback.get(date);
    if (!p && !f) { gaps.push(date); continue; }
    if (p && f) {
      const divergence = Math.abs(p.close - f.close) / Math.max(p.close, f.close) * 100;
      if (divergence > maxCloseDivergencePct) {
        throw new Error(`跨数据源收盘价差异超过阈值: ${date} (${divergence.toFixed(4)}%)`);
      }
      for(const flag of ['isST','suspended','tradable']){
        if(typeof p[flag]==='boolean'&&typeof f[flag]==='boolean'&&p[flag]!==f[flag])
          throw new Error(`跨数据源K线风险状态冲突: ${date} ${flag}`);
      }
      if((p.volume===0)!==(f.volume===0))
        throw new Error(`跨数据源K线零成交状态冲突: ${date}`);
    }
    const source = p ? primaryName : fallbackName;
    const bar = p || f;
    if (lastSource && lastSource !== source) sourceSwitches.push({ date, from: lastSource, to: source });
    rows.push({ ...bar, date, source, fallbackUsed: !p });
    lastSource = source;
  }
  const unexpectedDates = [...primary.keys(), ...fallback.keys()].filter(date => !expectedDates.includes(date)).sort();
  return {
    status: gaps.length ? 'incomplete' : 'continuous',
    complete: gaps.length === 0,
    expectedCount: expectedDates.length,
    acceptedCount: rows.length,
    gaps,
    unexpectedDates,
    sourceSwitches,
    priceBasisEvidence,
    bars: rows,
    verifiedLive: false,
    canTrade: false,
    warning: '连续性审计不证明行情源真实或已授权；交易放行仍需独立来源与实时性验证'
  };
}

// A request key or a cache filename is not a provider declaration. A row
// may inherit a declared snapshot identity, never the other way around.
function dailySecurityIdentity(snapshot,expectedCode,rows=snapshot?.rows){
  const declared=snapshot?.code??snapshot?.symbol;
  if(declared==null)return 'missing';
  if(typeof declared!=='string'||!/^\d{6}$/.test(declared)||
     expectedCode!==undefined&&declared!==expectedCode||!Array.isArray(rows))return 'conflict';
  const matches=x=>record(x)&&(x.code==null||x.code===declared)&&(x.symbol==null||x.symbol===declared);
  return matches(snapshot)&&rows.every(matches)?'matched':'conflict';
}

// Legacy caches may lack explicit metadata; never accept explicitly incompatible metadata.
function dailyKlineMetadataValid(snapshot,{expectedBasis=null,rows=snapshot?.rows}={}){
  if(!record(snapshot)||expectedBasis!=null&&!BASIS.has(expectedBasis)||
     rows!=null&&!Array.isArray(rows))return false;
  const basis=new Set(expectedBasis==null?[]:[expectedBasis]);
  for(const row of [snapshot,...(rows||[])]){
    if(!record(row))return false;
    for(const value of declaredBasis(row)){
      if(!BASIS.has(value))return false;
      basis.add(value);
      if(basis.size>1)return false;
    }
    if(['frequency','period'].some(k=>own(row,k)&&row[k]!=null&&!DAILY.has(row[k])))return false;
  }
  return true;
}
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {historicalReceiptOK}=require('./historical-market-receipt');
// A tail may still be forming. Availability and withdrawal, however, apply
// to the entire source snapshot, including a page sliced before that tail.
function dailyEvidenceAvailable(row,cutoff){
  if(!record(row)||!safeClock(cutoff)||marketEvidenceAdverse(row))return false;
  return ['knownAt','firstKnownAt','firstObservedAt','priceKnownAt','amountKnownAt','availableAt','recordedAt','retrievedAt'].every(k=>
    row[k]==null||safeClock(row[k])&&row[k]<=cutoff);
}
// A per-bar first observation is distinct from the time the whole series
// arrived. Never promote a file timestamp or a batch receipt to bar evidence.
function firstDailyObservation(bar,cutoff){
  const at=bar?.firstObservedAt;
  if(at==null)return 'missing';
  if(!safeClock(at)||!safeClock(cutoff)||at>cutoff||
     !assessDailyBarFinality(bar.date,{observedAt:at,now:cutoff}).usable)return 'invalid';
  return aShareCalendarDate(at)===bar.date?'sameDay':'late';
}
// The pool may observe a forming tail. Never let an unbound disk file,
// a withdrawn row or a future receipt enter ranking or displace valid data.
function poolDailySnapshot(snapshot,code,targetDate,now=Date.now()){
  const at=snapshot?.receivedAt;
  if(!safeClock(at)||at>now||!safeClock(now)||!validDate(targetDate)||
     !/^\d{6}$/.test(code)||dailySecurityIdentity(snapshot,code)!=='matched'||
     typeof snapshot.src!=='string'||!snapshot.src.trim()||snapshot.adjust!=='qfq'||
     !dailyEvidenceAvailable(snapshot,at)||!dailyProviderRowsValid(snapshot.rows,at)||
     snapshot.rows.at(-1).date>targetDate||!dailyKlineMetadataValid(snapshot,{expectedBasis:'qfq'}))return null;
  return snapshot.rows.every(row=>dailyEvidenceAvailable(row,at)&&
    (row.receivedAt==null||safeClock(row.receivedAt)&&row.receivedAt<=at))?snapshot:null;
}
// A usable older snapshot can hold more sessions than a supplier's new window.
// Keep it intact, including its receipt clock, until a replacement covers as much.
function dailyKlineCoversMore(prior,next,{code,targetDate,now=Date.now()}={}){
  if(!Array.isArray(prior?.rows))return false;
  const last=prior.rows.at(-1)?.date;
  if(!last||last>targetDate)return false;
  const nextRows=Array.isArray(next?.rows)?next.rows:[];
  const nextLast=nextRows.at(-1)?.date;
  const losesCoverage=last>nextLast||prior.rows.length>nextRows.length||
    last===nextLast&&prior.receivedAt>next.receivedAt;
  // A malformed response cannot establish replacement coverage at any length.
  if(!losesCoverage&&dailyProviderRowsValid(nextRows,now))return false;
  const expectedCode=/^\d{6}$/.test(code)?code:undefined;
  if(dailySecurityIdentity(prior,expectedCode)==='conflict'||
    !dailyKlineMetadataValid(prior,{expectedBasis:expectedCode?'qfq':null})||
    !dailyProviderRowsValid(prior.rows,now))return false;
  const receivedAt=prior.receivedAt;
  if(receivedAt!=null&&(!safeClock(receivedAt)||receivedAt>now))return false;
  return [prior,...prior.rows].every(row=>receivedAt==null?!marketEvidenceAdverse(row):dailyEvidenceAvailable(row,receivedAt));
}
// Provider daily rows can still be displayed intraday. Only the research
// adapters call this gate, so an explicit unfinished original observation
// cannot become a completed sample merely because the cache was refreshed.
function dailyKlineResearchEvidenceValid(snapshot,{rows=snapshot?.rows,observedAt,now=Date.now()}={}){
  if(!record(snapshot)||!Array.isArray(rows)||!rows.length||
     !safeClock(observedAt)||!safeClock(now)||observedAt>now)return false;
  const entries=[[snapshot,rows.at(-1)?.date],...rows.map(row=>[row,row?.date])];
  for(const [row,date] of entries){
    if(!dailyEvidenceAvailable(row,observedAt)||!historicalReceiptOK(row,observedAt,{bar:row!==snapshot})||!validDate(date)||
       row!==snapshot&&firstDailyObservation(row,observedAt)==='invalid')return false;
    if(['complete','finalized'].some(k=>own(row,k)&&row[k]!=null&&row[k]!==true))return false;
    for(const key of ['observedAt','receivedAt']){
      if(!own(row,key)||row[key]==null)continue;
      const stamp=row[key];
      if(!safeClock(stamp)||stamp>observedAt||
         !assessDailyBarFinality(date,{observedAt:stamp,now}).usable)return false;
    }
  }
  return true;
}
// One research command shares a bounded calendar-label cache. Its cutoff uses
// the ORIGINAL observation, never cache access time or file modification time.
// Old undated caches may supply prior-day research, not a current-day outcome.
function createSettledDailyResearchFilter(now=Date.now()){
  const dates=new Map();
  const valid=date=>{if(dates.has(date))return dates.get(date);const ok=validDate(date);if(dates.size<4096)dates.set(date,ok);return ok;};
  const cutoff=observedAt=>{
    if(!safeClock(now))return null;
    if(observedAt!=null&&(!safeClock(observedAt)||observedAt>now))return null;
    const day=aShareCalendarDate(observedAt??now);
    return assessDailyBarFinality(day,{observedAt,now}).usable?day:
      new Date(Date.parse(day+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  };
  return snapshot=>{
    if(!record(snapshot)||!Array.isArray(snapshot.rows)||!dailyKlineMetadataValid(snapshot))return [];
    const observations=['receivedAt','observedAt'].filter(k=>snapshot[k]!=null).map(k=>snapshot[k]);
    const original=observations.length?Math.min(...observations):now;
    if(!dailyEvidenceAvailable(snapshot,original))return [];
    const ends=(observations.length?observations:[undefined]).map(cutoff);
    if(ends.some(day=>day==null))return [];
    const end=ends.reduce((a,b)=>a<b?a:b);
    let previous=null,excluded=false;
    const rows=[];
    for(const row of snapshot.rows){
      if(!record(row)||!valid(row.date))return [];
      if(previous!=null&&row.date<=previous)return [];
      previous=row.date;
      if(row.date>end||!dailyEvidenceAvailable(row,original)||['complete','finalized'].some(k=>own(row,k)&&row[k]!=null&&row[k]!==true)||
        row===snapshot.rows.at(-1)&&['complete','finalized'].some(k=>own(snapshot,k)&&snapshot[k]!=null&&snapshot[k]!==true)){excluded=true;continue;}
      if(['observedAt','receivedAt'].some(k=>own(row,k)&&row[k]!=null&&
        (!safeClock(row[k])||row[k]>now||observations.some(stamp=>row[k]>stamp)||!assessDailyBarFinality(row.date,{observedAt:row[k],now}).usable))){excluded=true;continue;}
      // Removing an interior observation must not turn a later day's return
      // into the immediately-next-bar label of the legacy engine.
      if(excluded)return [];
      rows.push(row);
    }
    return rows;
  };
}
function dailyProviderRowsValid(rows,now=Date.now()){
  if(!Array.isArray(rows)||!rows.length||!safeClock(now)||
     !dailyKlineMetadataValid({rows}))return false;
  const today=aShareCalendarDate(now);
  return rows.every((bar,i)=>bar&&validDate(bar.date)&&bar.date<=today&&(!i||bar.date>rows[i-1].date)&&
    [bar.open,bar.high,bar.low,bar.close].every(x=>finite(x)&&x>0)&&
    bar.high>=Math.max(bar.open,bar.close,bar.low)&&bar.low<=Math.min(bar.open,bar.close)&&finite(bar.volume)&&bar.volume>=0);
}
// Compare prices in millionths of a yuan. A difference of exactly half
// a cent must fail in either order, even if binary subtraction rounds down.
function sameQuotedPrice(a,b){
 if(!finite(a)||!finite(b))return false;
 const x=Math.round(a*1e6),y=Math.round(b*1e6);
 return a>0&&b>0&&Number.isSafeInteger(x)&&Number.isSafeInteger(y)&&
   x/1e6===a&&y/1e6===b&&Math.abs(x-y)<5000;
}
// Chart prices have at most six decimals. Scale each operand before
// subtracting so that exact half basis points round away from zero.
function chartPercent(upper,lower,base){
 const scaled=[upper,lower,base].map(n=>Math.round(n*1e6));
 if(!scaled.every((x,i)=>Number.isSafeInteger(x)&&x/1e6===[upper,lower,base][i])||scaled[2]<=0)return null;
 const [a,b,d]=scaled.map(BigInt),delta=a-b;
 const hundredths=((delta<0n?-delta:delta)*20000n+d)/(2n*d);
 return Number(delta<0n?-hundredths:hundredths)/100;
}

// No exchange-reference field is implied. The adjacent supplied bar can
// precede a suspension or a gap. Display and study consumers independently
// require their own calendar continuity and finality before use.
function dailyProviderChanges(rows){
 return rows.map((row,i)=>{
  const previous=rows[i-1]?.close;
  const usable=[previous,row.close,row.high,row.low].every(v=>finite(v)&&v>0)&&row.low<=row.close&&row.close<=row.high;
  return {...row,changeBasis:usable?'previous-reported-bar':null,
   chg:usable?+(row.close-previous).toFixed(6):null,
   pct:usable?chartPercent(row.close,previous,previous):null,
   amp:usable?chartPercent(row.high,row.low,previous):null};
 });
}
module.exports = { firstDailyObservation,sameQuotedPrice,poolDailySnapshot,dailySecurityIdentity,dailyEvidenceAvailable,dailyKlineCoversMore,chartPercent,dailyProviderChanges,auditKlineSourceContinuity, validCalendarDate: validDate,dailyKlineMetadataValid,dailyProviderRowsValid,dailyKlineResearchEvidenceValid,createSettledDailyResearchFilter };
