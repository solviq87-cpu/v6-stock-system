'use strict';
// The legacy auction snapshot is NOT an original provider quote; its day is
// calculated at receipt/capture time. Never fabricate quoteAt or "live" status.
// Keep this projection independent of data fetching, sending and learning.
const {candidateRiskVeto}=require('./candidate-entry-receipt');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {watchQuoteBatch}=require('./quote-batch-watch');
const {retainableQuote,quoteMeasureFields,quoteConstraints,quoteConstraintsBlock,nestedScreeningVeto,negativeQuoteDeclaration}=require('./quote-observation-view');
const {validResearchContext,sameResearchBatch}=require('./market-research-context');
const DAY=/^\d{8}$/;
const validTime=t=>Number.isSafeInteger(t)&&t>0&&t<=8e15;
const isoDay=s=>s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8);
function validDay(s){
 if(typeof s!=='string'||!DAY.test(s))return false;
 const d=isoDay(s),t=Date.parse(d+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===d;
}
const chinaDay=t=>new Date(t+28800000).toISOString().slice(0,10).replaceAll('-','');
const MINUTE=(s)=>{
  if(typeof s!=='string')return null;
  const m=/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if(!m)return null;
  const h=+m[1],min=+m[2],sec=+(m[3]||0);
  return h<=23&&min<=59&&sec<=59?h*60+min+sec/60:null;
};
function auditAuctionResonanceBasis({auction,stockSnapshotAt,now,calendarDay,expectedDay,stockSnapshotDay}={}){
  const base={status:'unknown',reason:'原始竞价来源/日期待核验',auctionDay:null,
    stockSnapshotDay:validDay(stockSnapshotDay)?stockSnapshotDay:null,
    capturedAt:null,providerQuoteAt:null,verifiedLive:false,
    executedAmountCertified:false,eligibleForAuctionEvidence:false,
    phase:null,stale:true};
  if(!validTime(now)||!validDay(calendarDay)||!validDay(expectedDay)||
     !validTime(stockSnapshotAt)||
     stockSnapshotAt>now||!base.stockSnapshotDay)
    return {...base,reason:'行情快照接收时点或交易日不可信，不能拼接竞价证据'};
  const a=auction&&typeof auction==='object'?auction:null;
  const day=validDay(a?.date)?a.date:null;
  if(!day)return {...base,status:'no-auction-evidence',reason:'没有带归属交易日的竞价快照'};
  const phase=Number.isInteger(a.phase)?a.phase:null;
  const tm=MINUTE(a.time);
  const phaseMatches=phase===1?(tm!==null&&tm>=555&&tm<560):
    phase===2?(tm!==null&&tm>=560&&tm<565):
    phase===3?(tm!==null&&tm>=565&&tm<570):false;
  const common={...base,auctionDay:day,phase,capturedAt:null};
  if(day!==calendarDay||day!==expectedDay||day!==stockSnapshotDay)
    return {...common,status:'stale-auction-snapshot',
      reason:'竞价日与北京时间当前日期、目标交易日或全市场快照日不一致；禁止跨日拼接'};
  // Even mutually agreeing labels must match the actual receipt/current day.
  // The legacy phase label is not an authenticated provider capture timestamp.
  if(chinaDay(now)!==calendarDay||chinaDay(stockSnapshotAt)!==stockSnapshotDay)
    return {...common,status:'stale-auction-snapshot',reason:'竞价日期标签与实际北京时间不符；禁止跨日拼接'};
  const labelledAt=tm===null?null:Date.parse(isoDay(day)+'T00:00:00+08:00')+Math.round(tm*60000);
  if(a.publishedAt!=null&&(!validTime(a.publishedAt)||!validTime(a.signalObservedAt)||
      a.publishedAt>now||a.signalObservedAt>a.publishedAt||a.signalObservedAt>stockSnapshotAt||
      Math.floor(a.signalObservedAt/1000)*1000!==labelledAt||chinaDay(a.publishedAt)!==day))
    return {...common,status:'unverifiable-auction-phase',reason:'观察、发布和行情批次时点不一致'};
  if(!phaseMatches||labelledAt===null||labelledAt>stockSnapshotAt||labelledAt>now)
    return {...common,status:'unverifiable-auction-phase',
      reason:'竞价阶段与快照时刻不对应，或由盘中累计行情补算；不能作为竞价证据'};
  return {...common,status:'same-day-capture-unverified',stale:false,
    ...(a.publishedAt!=null?{capturedAt:a.signalObservedAt,publishedAt:a.publishedAt,
      ...(a.legacyTime?{restoredTiming:true}:{})}:{}),
    eligibleForAuctionEvidence:true,
    reason:a.publishedAt!=null?'系统观察时间和发布时点已分列，逐股开盘字段另查，非实时确认。':
      '日期与竞价窗口相符，但仅有系统快照归属日；逐票原始报价和9:25成交额仍未经认证'};
}
function finalOpeningEvidence(row,day,now){
 if(!validDay(day)||!validTime(now)||typeof row?.code!=='string'||!/^\d{6}$/.test(row.code)||row?.auctionEvidenceKind!=='provider-opening-field-before-continuous'||
    !['eastmoney','tencent'].includes(row.quoteSource)||!validTime(row.quoteAt)||!validTime(row.receivedAt)||
    !Number.isFinite(row.price)||row.price<=0||!Number.isFinite(row.auctionAmount)||row.auctionAmount<=0||
    !Number.isFinite(row.auctionPct)||row.sourceConflict||row.quoteSourceConflict||row.conflict||
    row.code!==row.fourteenAuctionEvidence?.code||row.simulated||row.synthetic||row.fixture||row.mock)return null;
 const cutoff=Date.parse(isoDay(day)+'T09:25:00+08:00'),continuous=cutoff+300000;
 if(row.quoteAt<cutoff||row.quoteAt>row.receivedAt||row.receivedAt>=continuous||row.receivedAt>now)return null;
 const original=row.fourteenAuctionEvidence;
 // This is an opening observation only. Both the stored projection and
 // underlying receipt must still describe the same admissible market tick.
 if(!original||!sameResearchBatch(row,original)||![row,original].every(tick=>retainableQuote(tick)&&
    validResearchContext(tick,isoDay(day),now)&&!quoteMeasureFields(tick).amountStatus&&!tick.fieldIssues?.f6&&
    (tick.tradeDate==null||tick.tradeDate===isoDay(day))&&
    (tick.halt===undefined||tick.halt===false)&&(tick.suspended===undefined||tick.suspended===false)))return null;
 if(original.quoteAt!==row.quoteAt||original.receivedAt!==row.receivedAt||original.quoteSource!==row.quoteSource||
    original.price!==row.price||original.amount!==row.auctionAmount||original.pct!==row.auctionPct||
    /mock|synthetic|fixture|simulat|histor|import/i.test(original.quoteMode||''))return null;
 return {code:row.code,price:row.price,quoteAt:row.quoteAt,receivedAt:row.receivedAt,source:row.quoteSource,amount:row.auctionAmount};
}
// An old observation with no per-security receipt remains descriptive.
// A declared opening that fails its own check cannot quietly fall back to
// a legacy score. The separate sector screen may still admit that stock.
function auctionScreenRows(auction,basis,now){
 const rows=new Map(),disputed=new Set();
 if(!basis.eligibleForAuctionEvidence||!Array.isArray(auction?.strong))return {rows,disputed};
 const day=basis.auctionDay,at=auction.signalObservedAt??now;
 const sourceOK=validTime(at)&&at<=now&&validResearchContext(auction,isoDay(day),now);
 for(const row of auction.strong){
  const code=row?.code;
  if(typeof code!=='string'||!/^\d{6}$/.test(code)||disputed.has(code))continue;
  const bound=basis.phase===3&&(row.fourteenAuctionEvidence!=null||
    row.auctionEvidenceKind==='provider-opening-field-before-continuous'||
    auction.coverageScope==='same-session-provider-opening-fields');
  if(!sourceOK||rows.has(code)||!validResearchContext(row,isoDay(day),at)||
     quoteConstraintsBlock(quoteConstraints(row),now)||
     bound&&quoteConstraintsBlock(quoteConstraints(row.fourteenAuctionEvidence),now)||
     !sameResearchBatch(auction,row)||row.score!=null&&!Number.isFinite(row.score)||
     row.auctionPct!=null&&!Number.isFinite(row.auctionPct)||
     row.auctionAmount!=null&&(!Number.isFinite(row.auctionAmount)||row.auctionAmount<0)||
     bound&&!finalOpeningEvidence(row,day,at)){
   rows.delete(code);disputed.add(code);
  }else rows.set(code,row);
 }
 return {rows,disputed};
}
function auctionStockAllowed(row,now,publishedAt,baseResearch){
 const limits=quoteConstraints(row);
 return !candidateRiskVeto(row)&&!marketEvidenceAdverse(row)&&!negativeQuoteDeclaration(row,{expiredInstant:baseResearch})&&
  !nestedScreeningVeto(row)&&!quoteConstraintsBlock(limits,now)&&!(limits.quoteAvailableAt>(publishedAt??now));
}
// Recheck the originals at the two publication boundaries, never inside
// the per-security score loop. In-place mutations do not change S.stocks.
function bindAuctionInputs(auction,stocks,sectors,limits,roles){
 return watchQuoteBatch([auction,stocks,sectors,limits,roles]);
}
// Older writers labelled the pool when enrichment completed. Keep that
// label for audit. Recover observation time only from the immutable original
// opening receipts, never from the file mtime or today's clock.
function restoredAuctionClock(archive,now=Date.now()){
 const a=archive?.auction,observed=a?.signalObservedAt,saved=archive?.at;
 if(!validTime(now)||!validTime(observed)||!validTime(saved)||observed>saved||saved>now||
    a.publishedAt!=null||a.phase!==3||a.coverageScope!=='same-session-provider-opening-fields'||
    !validDay(a.date)||chinaDay(saved)!==a.date||chinaDay(observed)!==a.date||
    !Array.isArray(a.strong)||!a.strong.length||new Set(a.strong.map(r=>r?.code)).size!==a.strong.length)return a;
 const cutoff=Date.parse(isoDay(a.date)+'T09:25:00+08:00'),label=MINUTE(a.time);
 if(label===null||label<570||cutoff+Math.round((label-565)*60000)>saved||
    observed<cutoff||observed>=cutoff+300000||
    !a.strong.every(row=>finalOpeningEvidence(row,a.date,observed)))return a;
 return {...a,time:new Date(observed+28800000).toISOString().slice(11,19),legacyTime:a.time,publishedAt:saved};
}
// A count of opening rows cannot prove that the scanned securities were
// present. Keep only the membership of this original capture in memory.
// An old archive cannot acquire coverage by being read again.
const openingScope=new WeakMap();
function rememberOpeningScope(auction,valid){
 if(!Array.isArray(valid)||!valid.length||auction.validCount!==valid.length)return;
 const codes=new Set(valid.map(x=>x.code));
 if(codes.size!==valid.length||valid.some(r=>typeof r.code!=='string'||!/^\d{6}$/.test(r.code)))return;
 const {date,phase,signalObservedAt,publishedAt,strong}=auction;
 const intact=watchQuoteBatch([strong]);
 openingScope.set(auction,stocks=>auction.date===date&&auction.phase===phase&&phase===3&&
  auction.signalObservedAt===signalObservedAt&&auction.publishedAt===publishedAt&&auction.strong===strong&&
  auction.validCount===codes.size&&auction.coverageScope==='same-session-provider-opening-fields'&&
  auction.newGateUnknown===0&&intact()&&stocks.every(x=>codes.has(x.code)));
}
function auctionCountComplete({auction,basis,stocks,inputs,boardMember,disputed,screening,sourceAt,sourceVersion,now}){
 if(!stocks.length||screening.unjudged||disputed.size||!basis.eligibleForAuctionEvidence||basis.stale||
    !validTime(sourceAt)||sourceAt>now||typeof sourceVersion!=='string'||!/^[a-f0-9]{64}$/.test(sourceVersion)||
    !openingScope.get(auction)?.(stocks))return false;
 const codes=new Set(stocks.map(s=>s.code));
 return codes.size===stocks.length&&inputs.every(s=>typeof s?.code==='string'&&/^\d{6}$/.test(s.code))&&
  inputs.filter(s=>boardMember(s.code)).length===codes.size&&stocks.every(s=>validTime(s.quoteAt)&&validTime(s.receivedAt)&&
   s.quoteAt<=s.receivedAt&&s.receivedAt<=sourceAt&&chinaDay(s.quoteAt)===basis.stockSnapshotDay);
}
module.exports={rememberOpeningScope,auctionCountComplete,auctionStockAllowed,auctionScreenRows,bindAuctionInputs,auditAuctionResonanceBasis,finalOpeningEvidence,restoredAuctionClock};
