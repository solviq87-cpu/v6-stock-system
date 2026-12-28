'use strict';
const {marketEvidenceAdverse} = require('./market-evidence-quality');
const {analyzeMarketBreadth} = require('./market-breadth');
const {aShareCalendarDate, isAShareCalendarDate} = require('./a-share-calendar');
const {readBoundedJsonEvidence} = require('./bounded-evidence-json');
const path = require('node:path');
const fs = require('node:fs');

// The observed roster is not historical membership proof. A missing security
// stays in the denominator even if a different vendor has no closing quote.
function auditClose(roster, quotes, day) {
  if (!isAShareCalendarDate(day) || day > aShareCalendarDate(Date.now())) throw Error('交易日期无效');
  const codes = new Set(roster.entries.map(x => x.code));
  if (!roster.rosterComplete || codes.size !== roster.coverage.expectedTotal ||
      codes.size !== roster.entries.length || !codes.size) throw Error('名册分母不完整');
  const byCode = new Map();
  for (const row of quotes) {
    if (!codes.has(row.code) || byCode.has(row.code)) throw Error('代码越界或重复');
    byCode.set(row.code,row);
  }
  const omitted = {}, stocks = [];
  const closeAt = Date.parse(day + 'T15:00:00+08:00');
  for (const code of codes) {
    const q = byCode.get(code);
    if (!q) omitted[code] = 'no-quote';
    else if (!Number.isSafeInteger(q.quoteAt) || q.quoteAt < closeAt || q.quoteAt >= closeAt + 9*3600000 ||
        q.tradeDate !== day || !Number.isSafeInteger(q.receivedAt) ||
        q.receivedAt < q.quoteAt || q.receivedAt > Date.now()) omitted[code] = 'wrong-day-or-clock';
    else if (!Number.isFinite(q.volume) || q.volume <= 0) omitted[code] = 'no-volume';
    else if (marketEvidenceAdverse(q) || q.quoteSource !== 'tencent' || !Number.isFinite(q.pct) ||
        !Number.isFinite(q.price) || q.price <= 0 || !Number.isFinite(q.preClose) || q.preClose <= 0 ||
        Math.abs(q.pct) > 100 || Math.abs((q.price/q.preClose-1)*100-q.pct) > 0.02)
      omitted[code] = 'invalid-or-incomparable';
    else stocks.push({...q, pctChange:q.pct, canTrade:false, canNotify:false});
  }
  const snapshot = {date:day,source:'tencent',universeSize:codes.size,stocks};
  const breadth = analyzeMarketBreadth(snapshot);
  // This endpoint supplies no certified limit flags. Do not publish zero.
  const summary = {...breadth, limitUp:null, limitDown:null,
    rosterAt:roster.fetchedAt, rosterSource:roster.source, fullMarketVerified:false,
    omittedCount:Object.keys(omitted).length, canTrade:false, canNotify:false};
  return {summary,omitted,snapshot};
}

// Preserve the archive's original percentages and validation. A one-cent
// move on a high-priced share may be rounded to 0.00% by the provider.
// Use the signed return only in closed-session descriptive projections.
function closeReturn(row) {
  if (row.pct !== 0 || row.priceBasis !== 'unadjusted' || row.price === row.preClose) return row;
  const price = Math.round(row.price * 100), reference = Math.round(row.preClose * 100);
  if (!Number.isSafeInteger(price) || !Number.isSafeInteger(reference) ||
      price / 100 !== row.price || reference / 100 !== row.preClose ||
      reference <= 0 || Math.abs(price - reference) * 20000 > reference) return row;
  return {...row,pctChange:(price - reference) * 100 / reference};
}

// Keep this out of sharedMarketRead: it also supplies executable decisions.
// Only aggregate fields may be projected to the historical display.
// A cache hit must retain the bounded reader's no-symlink policy, even
// when a parent alias resolves to the very same archive inode.
function closeArchiveStamp(file) {
  const st = fs.lstatSync(file,{bigint:true});
  const pinned = process.env.V6_LOCAL_READONLY_MARKET === '1';
  if (!st.isFile() || (pinned && (st.mode & 0o777n) !== 0o600n))
    throw Error('收盘原件类型或权限不符');
  for (let dir=path.dirname(path.resolve(file)); dir!==path.dirname(dir); dir=path.dirname(dir)) {
    if (!fs.lstatSync(dir).isDirectory()) throw Error('收盘原件目录无效');
  }
  return [pinned,st.dev,st.ino,st.mode,st.nlink,st.size,st.mtimeNs,st.ctimeNs].join(':');
}
function available(b,now=Date.now()) {
  return b.knownAt<=now && (!b.omissionReview || b.omissionReview.knownAt<=now);
}
let lastRead;
function localCloseBreadth(state, directory) {
  const day = state?.closeSession?.day;
  if (!directory || !isAShareCalendarDate(day) || state.marketClock?.trading !== false ||
      state.trading === true || state.closeSession.archiveOnlyRead !== true) return null;
  try {
    const file = path.resolve(directory, day + '.json');
    const key = closeArchiveStamp(file)+file;
    const pinned = process.env.V6_LOCAL_READONLY_MARKET === '1';
    if (lastRead?.key === key) return available(lastRead.value) ? lastRead.value : null;
    const {raw,data:{roster, snapshot, summary, excludedQuotes = []}} = readBoundedJsonEvidence(file,
      {maxBytes:12*1024*1024,rejectPublic:true,localOnly:true,requireMode600:pinned});
    // Only a pinned post-session reconstruction matching a previously recorded
    // exchange membership may enter review. This is never a live listing.
    const exchange=roster.source==='exchange-roster';
    if(pinned && !exchange)return null;
    if(exchange){
      const receipt=require('../../config/close-membership-receipts.json')[day];
      if(!receipt||roster.observedAfterSession!==true||roster.canTrade!==false||roster.canNotify!==false||
         roster.securitiesSha256!==receipt.membershipSha256||receipt.originalReceiptAt>roster.fetchedAt||
         summary.rosterSource!==roster.source||summary.rosterAt!==roster.fetchedAt||
         require('node:crypto').createHash('sha256').update(raw).digest('hex')!==receipt.archiveSha256)return null;
    }
    if ([snapshot,summary,roster].some(x=>marketEvidenceAdverse(x)) || snapshot.date !== day || snapshot.source !== 'tencent' || (!exchange && roster.source !== 'sina-hs_a') ||
        roster.entries.length > 6000 || roster.entries.length < 4000 ||
        !Number.isSafeInteger(roster.fetchedAt) || roster.fetchedAt <= 0 || roster.fetchedAt > Date.now() ||
        roster.entries.some(r => !/^\d{6}$/.test(r.code)) ||
        summary.canTrade !== false || summary.canNotify !== false || summary.fullMarketVerified !== false)
      return null;
    const quotes = [...snapshot.stocks,...excludedQuotes];
    const {summary:b,snapshot:verified,omitted} = auditClose(roster,quotes,day);
    const byCode = new Map(verified.stocks.map(q => [q.code,q]));
    if (!b.usable || b.observed !== snapshot.stocks.length || b.omittedCount !== excludedQuotes.length ||
        !['date','source','observed','universeSize','observedAmount','amountObserved','up','down','flat']
          .every(k => summary[k] === b[k]) ||
        snapshot.stocks.some(q => !byCode.has(q.code) || q.canTrade !== false || q.canNotify !== false ||
          q.priceBasis !== 'unadjusted' || q.amountUnit !== 'CNY' || q.pctChange !== q.pct)) return null;
    // An excluded quote can arrive after the last usable one. Keep this
    // diagnostic separate from the historical market and strategy clocks.
    const reasons = {};
    for (const reason of Object.values(omitted)) reasons[reason]=(reasons[reason]||0)+1;
    const omissionReview = excludedQuotes.length && excludedQuotes.every(q=>
      Number.isSafeInteger(q.receivedAt)&&q.receivedAt>0&&q.receivedAt<=Date.now()) ?
      Object.freeze({scope:'close-omissions-only',day,knownAt:Math.max(roster.fetchedAt,...excludedQuotes.map(q=>q.receivedAt)),
        total:b.omittedCount,reasons:Object.freeze(reasons),canTrade:false,canNotify:false}) : null;
    if (excludedQuotes.some(q=>q.receivedAt>Date.now())) return null;
    const directional = analyzeMarketBreadth({...verified,stocks:verified.stocks.map(closeReturn)});
    if (!directional.usable || directional.observed !== b.observed) return null;
    const value = Object.freeze({kind:'local-close-breadth',omissionReview,day,scope:'沪深北 A 股有量样本',
      source:exchange?'腾讯收盘行情 · 交易所名册（盘后核对）':'腾讯收盘行情 · 新浪名册',observed:b.observed,total:b.universeSize,
      adv:directional.up,dec:directional.down,flat:directional.flat,upLimit:null,downLimit:null,
      amountYuan:b.amountObserved === b.observed ? b.observedAmount : null,
      quoteAt:Math.max(...snapshot.stocks.map(q => q.quoteAt)),
      knownAt:Math.max(roster.fetchedAt,...snapshot.stocks.map(q => q.receivedAt)),
      fullMarketVerified:false,canTrade:false,canNotify:false});
    if (!available(value)) return null;
    lastRead = {key,value,byCode,rosterCodes:Object.freeze(roster.entries.map(e=>e.code)),breadthScore:directional.breadthScore,qualifiedObserved:b.qualifiedObserved};
    return value;
  } catch { return null; }
}
// Provide only identity checks and aggregates to the local review adapter.
// Never expose the raw market or any personal request data in the public state.
function localReviewContext(state, directory) {
  const breadth = localCloseBreadth(state,directory);
  if (!breadth || lastRead.value !== breadth) return null;
  const {byCode,breadthScore,qualifiedObserved} = lastRead;
  return {breadth,breadthScore,qualifiedObserved,rosterCodes:lastRead.rosterCodes,observations(){return byCode.values();},
    minuteReference(code){
      const q=byCode.get(code);
      if(!q||q.priceBasis!=='unadjusted'||![q.open,q.high,q.low,q.price].every(n=>Number.isFinite(n)&&n>0)||
         q.low>Math.min(q.open,q.price)||q.high<Math.max(q.open,q.price))return null;
      return {...q,source:q.quoteSource,date:q.tradeDate,knownAt:q.receivedAt,close:q.price};
    },agrees(row) {
    const original=byCode.get(row.code);
    return !!original && ['tradeDate','price','pct','volume','volumeUnit','quoteAt','quoteSource','name',
      'priceBasis','turnover','floatCap'].every(field=>row[field]===original[field]);
  }};
}
// Resolve only the server's active closed session. The client can bind a
// prior receipt, never supply prices, advance the clock or select a file.
function observeCloseRegime(state,directory,payload){
  const clock=state?.marketClock,now=Date.now();
  if(!payload?.closeReceipt||Object.keys(payload).length!==1||
     clock?.nextOpenAt!=null&&(!Number.isSafeInteger(clock.nextOpenAt)||now>=clock.nextOpenAt))return null;
  const ctx=localReviewContext(state,directory);
  if(!ctx)return null;
  const b=ctx.breadth;
  const keys=['day','quoteAt','knownAt','total','observed','adv','dec','flat'];
  if(keys.some(k=>payload.closeReceipt[k]!==b[k])||Object.keys(payload.closeReceipt).length!==keys.length||
     b.knownAt>now||b.quoteAt>b.knownAt)return null;
  const snapshot={date:b.day,source:'tencent',universeSize:b.total,stocks:Array.from(ctx.observations(),closeReturn)};
  const analysis=require('./observed-market-regime').classifyObservedMarket(snapshot,{asOf:now,describeReturns:true});
  const r=analysis.breadth;
  if(!r||r.observed!==b.observed||r.up!==b.adv||r.down!==b.dec||r.flat!==b.flat)return null;
  // A historical observation is never a live decision, even at the closing bell.
  return {ok:true,verifiedLive:false,historicalOnly:true,canTrade:false,canNotify:false,canTrain:false,
    closeReceipt:payload.closeReceipt,asOf:now,analysis:{usable:false,regime:null,weights:null,
      reason:'仅核对历史收盘宽度，不参与盘中判断',breadth:{...r,limitUp:b.upLimit,limitDown:b.downLimit,
        decisionUsable:false,decisionBreadthScore:null,decisionMissingReason:'historical-close-only'}}};
}
module.exports = {closeArchiveStamp,auditClose,localCloseBreadth,localReviewContext,observeCloseRegime};
