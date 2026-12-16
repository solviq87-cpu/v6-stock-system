'use strict';

// The native Eastmoney auction reader (Tencent minute fallback, same shape)
// returns indicative one-minute quotes. A
// positive 09:25 observation that agrees with the independently verified daily
// open can confirm the opening gap. It has no buyer-side or matched-amount feed.
const CN=8*3600000;
const positive=x=>Number.isFinite(x)&&x>0;
const clock=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const invalidFlags=['sourceConflict','quoteSourceConflict','conflict','retracted','withdrawn','revoked','invalidated','superseded','expired','mock','simulated','synthetic','fixture'];
const invalidTimes=['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt','quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'];
const bad=r=>invalidFlags.some(k=>Object.hasOwn(r,k)&&r[k]!==false)||invalidTimes.some(k=>r[k]!=null)||
 ['evidenceStatus','quoteStatus','auctionStatus','auctionEvidenceStatus'].some(k=>typeof r[k]==='string'&&/^(?:conflict(?:ing)?|retracted|withdrawn|revoked|invalidated|superseded|expired|simulat(?:ed|ion)|mock|synthetic|fixture|demo|paper|backtest)$/i.test(r[k].trim()));
const adjusted=r=>['priceBasis','adjust','adjustment'].some(k=>r[k]!==undefined&&r[k]!=='unadjusted')||
 (r.priceAdjustment!==undefined&&(!r.priceAdjustment||typeof r.priceAdjustment!=='object'||r.priceAdjustment.mode!=='unadjusted'));
const matches=(r,code,day)=>r&&(r.symbol==null||r.symbol===code)&&(r.code==null||r.code===code)&&(r.tradeDate==null||r.tradeDate===day);
const wall=t=>new Date(t+CN).toISOString().slice(0,16).replace('T',' ');

function attachAuctionObservation(snapshot, ticks, now) {
  if(!snapshot||!clock(now)||typeof snapshot.code!=='string'||!/^\d{6}$/.test(snapshot.code)||typeof snapshot.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.day)||!Array.isArray(snapshot.bars)||!Array.isArray(snapshot.evidence)||!snapshot.stock)return false;
  const {code,day}=snapshot,opening=Date.parse(day+'T09:25:00+08:00'),closing=Date.parse(day+'T15:00:00+08:00');
  if(!clock(opening)||!clock(closing)||now<opening||wall(opening)!==day+' 09:25'||!matches(snapshot.stock,code,day)||bad(snapshot.stock)||adjusted(snapshot.stock))return false;
  const dailyRows=snapshot.bars.filter(b=>b?.code===code&&b.date===day&&b.role==='stock'&&b.period==='日K');
  const daily=dailyRows.length===1?dailyRows[0]:null;
  const cutoff=snapshot.latestClosed===true?now:Math.min(now,closing);
  if(!daily||!matches(daily,code,day)||bad(daily)||adjusted(daily)||daily.priceBasis!=='unadjusted'||!positive(daily.open)||
      !clock(daily.knownAt)||daily.knownAt<opening||daily.knownAt>cutoff||
      !['eastmoney-auction','tencent-auction'].includes(ticks?.quoteSource)||ticks.tradeDate!==day||
      (ticks.symbol!=null&&ticks.symbol!==code)||(ticks.code!=null&&ticks.code!==code)||
      bad(ticks)||adjusted(ticks)||!positive(ticks.preClose)||!clock(ticks.receivedAt)||ticks.receivedAt>cutoff||
      !Array.isArray(ticks.bars)||!ticks.bars.length||ticks.bars.length>11)return false;
  if(ticks.quoteSource==='tencent-auction'&&(!clock(ticks.preCloseQuoteAt)||ticks.preCloseQuoteAt>ticks.receivedAt||
      wall(ticks.preCloseQuoteAt).slice(0,10)!==day||ticks.code!==code))return false;
  const minutes=new Set();
  for(const row of ticks.bars){
    if(!matches(row,code,day)||bad(row)||adjusted(row)||(row.source!=null&&row.source!==ticks.quoteSource)||!clock(row.quoteAt)||row.quoteAt>ticks.receivedAt||
        !/^09:(?:1[5-9]|2[0-5])$/.test(row.t)||wall(row.quoteAt)!==day+' '+row.t||
        minutes.has(row.t)||!positive(row.price))return false;
    minutes.add(row.t);
  }
  const final=ticks.bars.find(row=>row.t==='09:25');
  if(!final||!positive(final.vol)||Math.abs(final.price-daily.open)>0.000001)return false;
  const gap=Math.round(10000*(final.price/ticks.preClose-1))/100;
  if(!Number.isFinite(gap)||!clock(snapshot.observedAtMs)||snapshot.observedAtMs>now)return false;
  const knownAt=Math.max(ticks.receivedAt,daily.knownAt);
  const evidence={code,day,source:ticks.quoteSource,preClose:ticks.preClose,auctionPrice:final.price,
    ...(ticks.quoteSource==='tencent-auction'?{preCloseQuoteAt:ticks.preCloseQuoteAt}:{}),
    dailyOpen:daily.open,quoteAt:final.quoteAt,receivedAt:ticks.receivedAt,knownAt,auctionGap:gap};
  snapshot.stock.auctionGap=gap;
  snapshot.stock.auctionEvidence=evidence;
  // The historical bar keeps its original publication time. Evidence arriving
  // later is available only through the timestamped current V6 observation.
  const barCut=Date.parse(String(daily.availableAt||'').replace(' ','T')+':00+08:00');
  if(knownAt<=barCut){
    daily.auctionGap=gap;
    daily.auctionEvidence=evidence;
  }
  snapshot.observedAtMs=Math.max(snapshot.observedAtMs,knownAt);
  snapshot.observedAt=wall(snapshot.observedAtMs);
  snapshot.evidence.push((ticks.quoteSource==='tencent-auction'?'腾讯':'东财')+' '+day+' 09:25 竞价价格 '+final.price+' 元与未复权日开盘相符，竞价涨幅 '+gap+'%，竞价记录接收于 '+wall(ticks.receivedAt));
  return true;
}
module.exports={attachAuctionObservation};
