'use strict';
// f70ee237 server.js 16257–16651. Consume the original daily objects already
// read by the owner worker. No file access or second publication cache.
const A=require('../../analysis');
const {candidateRiskVeto}=require('../core/candidate-entry-receipt');
const {
  sameQuotedPrice,createSettledDailyResearchFilter}=require('../core/kline-source-continuity');
const {capTooSmall,previousDay,reviewSnapshotFields,scoreSmoothOf,sectorOfStock}=require('./auction-common');
const {listedDaysAgo,winLabel,winShort}=require('./ranked-common');
const {tradeDay:measureSession}=require('../core/settled-calendar');
const {BASE_QUOTE_MAX_AGE_MS,QUOTE_NOTIFY_MAX_AGE_MS,quoteConstraints}=require('../core/quote-observation-view');
const {continuousDeadline}=require('../core/market-snapshot-quote-time');

function history(s,k,day,priorSession,now,settled){
    if(!k)return {s};
    const code=s.code,invalid={s,invalid:true};
    const rows=k.rows,last=rows.at(-1).date;
    if(last!==day&&last!==priorSession)return invalid;
    const expiredTail=last===day&&Number.isSafeInteger(k.receivedAt)&&now-k.receivedAt>=20*60000;
    if(expiredTail&&rows.at(-2)?.date!==priorSession)return invalid;
    const previousOnly=(last===priorSession||expiredTail);
    const usable=expiredTail?rows.slice(0,-1):rows;
    if(previousOnly){
      if(!Number.isSafeInteger(s.quoteAt)||s.quoteAt>now||!Number.isSafeInteger(k.receivedAt)||
        k.tradeDate!=null&&k.tradeDate!==last||s.tradeDate!=null&&s.tradeDate!==day||
        k.receivedAt>s.quoteAt||k.observedAt>s.quoteAt||k.adjust!=='qfq'||k.frequency!=='1d'||
        !['ths','tx','em'].includes(k.src)||k.volumeUnit!=='lots'||k.sharesPerLot!==100||
        !sameQuotedPrice(usable.at(-1).close,s.preClose)||settled(k).length!==usable.length)return invalid;
    }
    if(k.receivedAt!=null&&new Date(k.receivedAt+28800000).toISOString().slice(0,10)<last)return invalid;
    if(previousOnly&&rows.some(r=>r.receivedAt>s.quoteAt))return invalid;
    if(expiredTail)k={...k,rows:usable};
    return {s,k,storage:'memory',previousOnly,expiredTail,
      expiresAt:last===day&&!expiredTail&&k.receivedAt?k.receivedAt+20*60000-1:null};
}
function confirmedLotsAtPrice(q,k,day,now){
  const {dailyEvidenceAvailable,sameQuotedPrice}=require('../core/kline-source-continuity');
  const {quoteMeasureFields}=require('../core/quote-observation-view');
  const {aShareCalendarDate}=require('../core/a-share-calendar');
  const bar=k?.rows?.at(-1);
  if(!bar||bar.date!==day||k.code!==q.code||k.adjust!=='qfq'||q.priceBasis!=='unadjusted'||
     !Number.isSafeInteger(q.quoteAt)||q.quoteAt<=0||q.quoteAt>now||aShareCalendarDate(q.quoteAt)!==day||
     k.observedAt>k.receivedAt||bar.observedAt>k.receivedAt||bar.receivedAt>k.receivedAt||
     !Number.isSafeInteger(k.receivedAt)||k.receivedAt<=0||k.receivedAt>now||aShareCalendarDate(k.receivedAt)!==day||
     !sameQuotedPrice(q.price,bar.close)||!sameQuotedPrice(q.preClose,k.rows.at(-2)?.close)||
     !Number.isFinite(q.pct)||
     !(Number.isFinite(q.preClose)&&q.preClose>0)||
     q.pct>0&&q.price<=q.preClose||q.pct<0&&q.price>=q.preClose)return null;
  for(const x of [k,bar]){
    if(!dailyEvidenceAvailable(x,now)||x.receivedAt>now||x.observedAt>now||
       x.tradeDate!=null&&x.tradeDate!==day||x.suspended===true||x.tradable===false||
       x.volumeUnitConflict||x.volumeUnit!=null&&x.volumeUnit!=='lots'||
       x.sharesPerLot!=null&&x.sharesPerLot!==100)return null;
  }
  const shares=quoteMeasureFields(q).volumeShares;
  if(!(shares>0)||k.volumeUnit!=='lots'||!(bar.volume>0))return null;
  const daily=bar.reportedVolumeShares??quoteMeasureFields({...bar,volumeUnit:'lots'}).volumeShares;
  if(!Number.isSafeInteger(daily)||daily<=0||
     bar.reportedVolumeShares!=null&&Math.round(daily/100)!==bar.volume)return null;
  if(shares!==daily&&(shares<daily||k.receivedAt>=q.quoteAt))return null;
  return shares/100;
}
function positiveThreeThrough(rows,day,live) {
  if(!Array.isArray(rows)||!rows.length)return false;
  const end=rows.length-(live&&rows.at(-1).date===day?1:0);
  if(end<3)return false;
  return rows.slice(end-3,end).every(r=>r.date<=day&&(!live||r.date<day)&&
    r.closed!==false&&!r.suspended&&r.tradable!==false&&Number.isFinite(r.pct)&&r.pct>0);
}

// The top twenty and the full matches view consume the same ranked rows.
function quantPicksScan(S,now,{session,baseResearch,policyName,listing,gaps}){
    const sourceAt=S.stocksAt,sourceVersion=S.stocksVersion,universe=S.stocks;
    const mainline=S.mainline,limitDay=S.ztDayProbed===true?S.ztDay:null;
    let validUntil=baseResearch?continuousDeadline(now):Infinity;
    const {aShareCalendarDate:quantDay,MAX_MARKET_INSTANT:quantMaxAt}=require('../core/a-share-calendar');
    const {quantUniverse,quantCoverage,twoDayTurnover}=require('../core/candidate-scan-coverage');
    const {stocks,counts,day}=quantUniverse(universe,now,{publicationAt:sourceAt,live:session.trading,baseResearch,outside:listing?new Set(listing.outside):null});
    for(const stock of stocks){
      const cutoff=quoteConstraints(stock).validUntil;
      if(cutoff!=null){
        validUntil=Math.min(validUntil,cutoff);
      }
      if(session.trading){
        validUntil=Math.min(validUntil,stock.quoteAt+(baseResearch?BASE_QUOTE_MAX_AGE_MS:QUOTE_NOTIFY_MAX_AGE_MS));
      }
    }
    counts.expectedListed=listing?.listed??null;
    counts.listedWithoutSource=listing?.missing.length??null;
    counts.outsideListing=listing?.outside.length??null;
    counts.rosterHash=listing?.sha256??null;
    counts.stockSnapshotAt=Number.isSafeInteger(sourceAt)&&sourceAt>0&&sourceAt<=now?sourceAt:null;
    counts.stockSnapshotVersion=counts.stockSnapshotAt&&typeof sourceVersion==='string'&&/^[a-f0-9]{64}$/.test(sourceVersion)?sourceVersion:null;
    const t2List = [];
    const priorSession=previousDay(day);
    const sameDayMainline=limitDay===day.replaceAll('-','')&&mainline?.sourceDay===limitDay;
    const hotSectors = new Set((sameDayMainline?mainline.items||[]:[]).slice(0, 5).map(x => x && x.sector).filter(Boolean));
    const hotSectorsReady = hotSectors.size > 0;
    const ztBySec = S.ztBySector || {};
    const pending = [];
    let expiredTailsRemoved=0;
    const excluded=new Map();
    for(const s of stocks){
      if(candidateRiskVeto(s)||s.imported||s.readOnlyBackup||s.sourceConflict||
        A.isJunkName(policyName(s))||capTooSmall(s))excluded.set(s,'excludedByPolicy');
      else if(!Number.isSafeInteger(s.quoteAt)||quantDay(s.quoteAt)!==day||
        !Number.isSafeInteger(s.receivedAt)||s.receivedAt<s.quoteAt||s.receivedAt>sourceAt||
        typeof s.quoteSource!=='string'||!s.quoteSource.trim())excluded.set(s,'invalidQuote');
    }

    const settled=createSettledDailyResearchFilter(now);
    for(const s of stocks){
      const {k,storage,invalid,previousOnly,expiredTail,expiresAt}=history(s,S.klines.get(s.code),day,priorSession,now,settled);
      if(expiresAt!=null)validUntil=Math.min(validUntil,expiresAt);
      const code=s.code,rows=k?.rows;
      const t2d=rows?twoDayTurnover(s,rows,day):null;
      if(t2d!==null)t2List.push({code,t2d});
      if(excluded.has(s)){counts[excluded.get(s)]++;continue;}
      if (invalid) {counts.invalidHistory++;continue;}
      if (!rows) {counts.missingHistory++;continue;}
      if(expiredTail)expiredTailsRemoved++;
      const last=rows.at(-1);
      const {price,pct,turnover}=s;
      counts.evaluated++;
      if(pct==null)counts.missingPct++;
      if(turnover==null)counts.missingTurnover++;
      if(!Number.isSafeInteger(s.quoteAt)||s.quoteAt<=0||s.quoteAt>quantMaxAt||
         s.quoteAt>sourceAt||quantDay(s.quoteAt)!==day)counts.missingQuoteTime++;
      if(typeof s.quoteSource!=='string'||!s.quoteSource.trim())counts.missingQuoteSource++;
      if(rows.length<90)counts.shortHistory++;
      if(t2d===null)counts.missingTurnoverRank++;
      const {profitRatio,profitRatioBasis}=require('../core/quote-comparison').profitEvidence(s,rows);
      const floatCap = s.floatCap;
      const listed = s.listedDate ? listedDaysAgo(s.listedDate,now) : null;
      const conditions=require('../core/quant-history-conditions').quantHistoryConditions(rows,pct,previousOnly?null:turnover);
      const {ma5,turnoverRatio}=conditions;
      const ma60 = Number.isFinite(last.ma60)&&last.ma60>0?last.ma60:(rows.length >= 60 ? rows.slice(-60).reduce((a, r) => a + r.close, 0) / 60 : null);
      const limitWindow=rows.slice(-90);
      const limitHistoryReady=limitWindow.every(r=>Number.isFinite(r.pct));
      const zt90 = limitWindow.filter(r => A.isLimitUp(code, s.name, r.pct)).length;
      const up3=positiveThreeThrough(rows,day,session.trading);
      const volRecent = rows.slice(-3).filter(r => r.volume > 0);
      const volPrev = rows.slice(-6, -3).filter(r => r.volume > 0);
      const liveLots=previousOnly?null:confirmedLotsAtPrice(s,k,day,now);
      const confirmedVolume=liveLots!==null;
      const liveConditions=!confirmedVolume||liveLots===last.volume?conditions:
        require('../core/quant-history-conditions').quantHistoryConditions(
          [...rows.slice(-21,-1),{...last,volume:liveLots}],pct,turnover);
      const volumeHistoryReady=confirmedVolume&&volRecent.length>0&&volPrev.length>0&&
        Number.isFinite(conditions.volume5)&&Number.isFinite(conditions.high20)&&conditions.high20>0&&
        rows.slice(-6).every(r=>Number.isFinite(r.volume)&&r.volume>=0);
      const volExpand = volRecent.length && volPrev.length &&
        (volRecent.reduce((a, r) => a + r.volume, 0) / volRecent.length) > (volPrev.reduce((a, r) => a + r.volume, 0) / volPrev.length);
      const sector = sectorOfStock({ code, name: s.name },S,now);
      const secName = (sector && sector !== '未知') ? sector : '';
      const secZT = (ztBySec[secName] || []).length;
      if(!Number.isFinite(profitRatio))counts.missingProfitRatio++;
      if(!Number.isFinite(turnoverRatio))counts.missingTurnoverRatio++;
      if(!Number.isFinite(floatCap)||floatCap<=0)counts.missingFloatCap++;
      if(!secName)counts.missingSector++;
      if(!volumeHistoryReady)counts.missingVolumeHistory++;
      if(!limitHistoryReady)counts.missingLimitHistory++;
      if(!Number.isSafeInteger(s.receivedAt)||s.receivedAt<=0||s.receivedAt<s.quoteAt||s.receivedAt>sourceAt)counts.missingReceiptTime++;
      if(!(floatCap>0)||!Number.isFinite(pct))continue;
      const hit = [];
      if (
        up3 &&
        pct > 0 && pct <= 7 &&
        profitRatio != null && profitRatio >= 0.7 &&
        t2d!==null &&
        zt90 >= 2 &&
        (listed == null || listed >= 30)
      ) {
        hit.push({ id: 1, text: `条件1：3连阳·涨幅${pct.toFixed(2)}%·获利盘${(profitRatio * 100).toFixed(0)}%·两日换手前100·${winLabel('zt90', rows.length)}窗口${zt90}次涨停${winShort('zt90', rows.length)}·上市${listed != null ? Math.round(listed) + '天' : '日未获取'}` });
      }
      if (confirmedVolume && conditions.shrink && liveConditions.shrink) {
        hit.push({ id: 2, text: `条件2：缩量上涨·换手率倍数${turnoverRatio != null ? turnoverRatio : '-'}·${previousOnly?'前一交易日收盘':session.trading?'未收盘日线价':'日线价'}${last.close.toFixed(2)} 守五日线${ma5.toFixed(2)}` });
      }
      if (conditions.moderate) {
        hit.push({ id: 3, text: `条件3：涨幅${pct.toFixed(2)}%·换手率倍数${turnoverRatio}·换手${turnover.toFixed(2)}%` });
      }
      if (conditions.expansion) {
        hit.push({ id: 4, text: `条件4：换手率倍数${turnoverRatio}·换手${turnover.toFixed(2)}%·涨幅${pct.toFixed(2)}%` });
      }
      if (
        floatCap > 30e8 && floatCap < 500e8 &&
        turnover > 3 &&
        price > 2.5 &&
        ma60 != null && +last.close >= ma60 * 0.995 &&
        confirmedVolume && volExpand &&
        (volRecent.reduce((a,r)=>a+r.volume,0)-last.volume+liveLots)/volRecent.length >
          volPrev.reduce((a,r)=>a+r.volume,0)/volPrev.length &&
        hotSectors.has(secName) &&
        secZT >= 1
      ) {
        hit.push({ id: 5, text: `条件5：流通${(floatCap / 1e8).toFixed(1)}亿·换手${turnover.toFixed(2)}%·股价${price.toFixed(2)}·站上60日线·板块${secName}热前5·同板块${secZT}只涨停` });
      }
      if (confirmedVolume && price >= s.preClose && pct >= 0 && conditions.breakout && liveConditions.breakout) {
        hit.push({ id: 6, text: `条件6：均线多头(MA5>10>20)+放量突破20日新高——起涨形态（调研共识）·换手率倍数${turnoverRatio != null ? turnoverRatio : '-'}` });
      }
      if (hit.length) {
        const {adjustment:_raw,description:_chipVol}=require('../core/quant-history-conditions')
          .quantAdjustment(A,rows,price,k.priceBasis||k.adjust||k.adjustment||null);
        const measures=require('../core/quote-comparison').stockMeasurements(s,k,
          {now,session:measureSession,withLevels:false});
        const qratio=measures.volRatio;
        pending.push({
          ...measures,
          ...reviewSnapshotFields(s,S,now),
          ...(baseResearch?{quoteUse:'base-research-only',canTrade:false,canNotify:false}:{}),
          historyStorage:storage,historyReceivedAt:k.receivedAt??null,
          ...(previousOnly?{historySource:k.src,historyScope:'previous-settled-session'}:
            session.trading&&last.date===day&&['tx','em','ths'].includes(k.src)?
              {historySource:k.src,historyScope:'forming-session'}:{}),
          code, name: s.name,
          price, pct, turnover, turnoverRatio, volRatio: qratio, historyThrough:last.date,
          chipVol: _chipVol,
          scoreAdjustment:_raw,
          profitRatio,profitRatioBasis,
          floatCap,
          sector: secName,
          hit
        });
      }
    }
    if(baseResearch&&stocks.length&&Number.isFinite(validUntil))counts.baseResearchUntil=validUntil;
    t2List.sort((a,b)=>b.t2d-a.t2d);
    const top100=new Set(t2List.slice(0,100).map(x=>x.code));
    const out=[];
    for(const {scoreAdjustment,...row} of pending){
      if(row.hit[0]?.id===1&&!top100.has(row.code)){
        row.hit.shift();
      }
      if(!row.hit.length)continue;
      const sm=scoreSmoothOf(row.code,require('../core/quant-history-conditions').quantRawScore(row.hit.length,row.pct,scoreAdjustment),S,now);
      out.push({...row,hitIds:row.hit.map(h=>h.id),score:sm.score,rawScore:sm.rawScore,trend:sm.trend,trendText:sm.trendText});
    }
    const seen = new Set();
    const uniq = [];
    for (const x of out) {
      if (seen.has(x.code)) continue;
      seen.add(x.code);
      uniq.push(x);
    }
    uniq.sort((a, b) => b.hit.length - a.hit.length || (b.pct ?? -Infinity) - (a.pct ?? -Infinity));
    const totalScanned=counts.evaluated;
    const scanCoverage=quantCoverage(counts,totalScanned,hotSectorsReady,uniq.length);
    if(!scanCoverage)throw Error('量化扫描分母无法核对');

    const missing=[...gaps];
    if(!hotSectorsReady)missing.push('同日涨停主线前五');
    if(!totalScanned||counts.missingHistory||counts.invalidHistory||counts.shortHistory)missing.push('同股前复权日线及90日窗口');
    if(counts.invalidQuote||counts.missingQuoteTime||counts.missingQuoteSource||counts.missingReceiptTime)
      missing.push('有效原始报价和接收时点');
    if(counts.missingPct||counts.missingVolumeHistory||counts.missingLimitHistory)missing.push('同日量价、历史涨幅');
    if(counts.missingProfitRatio||counts.missingTurnoverRank||counts.missingTurnoverRatio||counts.missingTurnover)
      missing.push('获利盘与换手率排名或倍数');
    if(counts.missingFloatCap||counts.missingSector)missing.push('流通市值或板块归属');
    if(!scanCoverage.completeForScope&&!missing.length)missing.push('全批次覆盖核验');
    const status=!totalScanned?'insufficient':missing.length?'partial':'complete';
    const summary={status,missing,scanCoverage,totalScanned,expiredTailsRemoved,
      validUntil:Number.isFinite(validUntil)?validUntil:null};
    return {quant:{...summary,items:uniq.slice(0,20)},matches:{...summary,items:uniq}};
}
module.exports={quantPicksScan};
