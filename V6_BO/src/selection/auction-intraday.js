'use strict';
// f70ee237 server.js 9297–9428, 16959–16984, 17093–17257,
// 17319–17642. Consume only this publication. Never refresh a supplier from
// a scoring loop. Missing original histories are surfaced for reconciliation.
const A=require('../../analysis');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {continuousDeadline}=require('../core/market-snapshot-quote-time');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {nextDay}=require('../core/settled-calendar');
const {intradayMoveEvidence,dailyMoveObservation,closingMoveConflict}=require('../core/abnormal-move-evidence');
const {dailySecurityIdentity,dailyProviderRowsValid,dailyKlineMetadataValid,
 dailyKlineResearchEvidenceValid}=require('../core/kline-source-continuity');
const {capTooSmall,sectorHeat,sectorOfStock,fundsNumber,fundsRounded,numNeutral,numGapRaw,
 calibratedProb,previousDay,scoreSmoothOf,reviewSnapshotFields}=require('./auction-common');

function historyAt(S,code,now){
 const k=S.klines?.get?.(code),rows=k?.rows;
 if(!Array.isArray(rows)||!rows.length||k.adjust!=='qfq'||k.frequency!=='1d'||!['em','tx','ths'].includes(k.src)||
   !Number.isSafeInteger(k.receivedAt)||k.receivedAt<=0||
   k.receivedAt>now||aShareCalendarDate(k.receivedAt)<rows.at(-1)?.date||
   dailySecurityIdentity(k,code)!=='matched'||!dailyKlineMetadataValid(k,{expectedBasis:'qfq'})||
   !dailyProviderRowsValid(rows,now)||[k,...rows].some(r=>marketEvidenceAdverse(r)||r.imported||r.readOnlyBackup||
   r.knownAt!=null&&(!Number.isSafeInteger(r.knownAt)||r.knownAt<=0||r.knownAt>k.receivedAt)||
   r.receivedAt!=null&&(!Number.isSafeInteger(r.receivedAt)||r.receivedAt<=0||r.receivedAt>k.receivedAt)))return null;
 return k;
}
function enrich(top,S,now,auction){
 let gaps=0;
 for(const it of top){
  try{
   const k=historyAt(S,it.code,now),rows=k?.rows;
   if(!rows||rows.length<15||!dailyKlineResearchEvidenceValid(k,{observedAt:k.receivedAt,now})){
    gaps++;continue;
   }
   const chip=A.chipPeakOf(rows,{price:it.price,priceBasis:'unadjusted',historicalPriceBasis:k.priceBasis||k.adjust||null});
        const vol = (typeof A.volTenOf === 'function') ? A.volTenOf(rows) : null;
        const pat = auction && (typeof A.candlePatternOf === 'function') ? A.candlePatternOf(rows) : null;
        if (chip) { it.reasons.push(chip.chipText); if (chip.usable && chip.aboveGapPct != null && chip.aboveGapPct <= 5) it.score = Math.max(0, it.score - 2); else if (chip.usable && chip.dense && (!auction||chip.mainPeak) && it.price >= chip.mainPeak * 1.02) it.score = Math.min(100, it.score + 2); }
        if (vol) { it.reasons.push('十日量能：' + vol.text); if (vol.usable && vol.verdict === 'bad') it.score = Math.max(0, it.score - 4); else if (vol.usable && vol.verdict === 'warn') it.score = Math.max(0, it.score - 2); }
        if (pat && pat.names && pat.names.length) it.reasons.push('K线形态：' + pat.text);
        it.chipPeak = chip || null;
        it.volTen = vol || null;
        it.candlePattern = pat || null;
        it.chipVol = [chip ? chip.chipText : '', vol ? vol.text : '', pat ? pat.text : ''].filter(Boolean).join('；');

  }catch{gaps++;}
 }
 return gaps;
}
function abMoveThreshold(code) {
  const c = String(code || '');
  if (c.startsWith('30') || c.startsWith('68')) return 30;                    // 创业板 / 科创板
  if (c.startsWith('8') || c.startsWith('4') || c.startsWith('92')) return 40; // 北交所
  return 20;                                                                   // 沪深主板 / 中小板
}
function abMoveCandidate(s){
  return s&&s.name&&Number.isFinite(s.price)&&s.price>0&&
      !s.sourceConflict&&!s.simulated&&!s.suspended&&!s.halt&&!A.isJunkName(s.name)&&!capTooSmall(s);
}
function abMoveInputGuard(stocks){
  if(stocks.some(s=>s?.quoteAt!=null||s?.receivedAt!=null))
    return require('../core/quote-batch-watch').watchQuoteBatch(stocks);
  const original=JSON.stringify(stocks);
  return ()=>JSON.stringify(stocks)===original;
}
function abMoveResult(code,start,end){
  const gain=(end-start)/start*100;
  const threshold=abMoveThreshold(code),nearThr=threshold*0.8;
  if(!Number.isFinite(gain)||gain<nearThr)return null;
  return {gain:+gain.toFixed(2),threshold,nearThr,status:gain>=threshold?'top':'near'};
}

function scanAbnormalMove(S,now){
 const universe=S.stocks,quoteInputsCurrent=abMoveInputGuard(universe);
 const unique=new Map();
 for(const s of universe)if(typeof s?.code==='string'&&/^\d{6}$/.test(s.code))unique.set(s.code,unique.has(s.code)?null:s);
 const nameOf=require('./ranked-roster').policyNames(S.roster,S.stocksAt);
 const stocks=[...unique.values()].filter(s=>abMoveCandidate(s)&&!A.isJunkName(nameOf(s)));
 const items=[],gaps=new Set();
 let evaluated=0,validUntil=Infinity;
 if(!S.listing||S.listing.missing.length||S.listing.outside.length)gaps.add('缺交易所名册或同日行情覆盖');
 if(unique.size!==universe.length)gaps.add('证券重复或代码无效');
 const continuous=at=>continuousDeadline(at)!=null;
 const publicationAt=S.stocksAt;
 const settlement=Date.parse(S.day+'T15:10:00+08:00');
 for(const s of stocks){
  if(marketEvidenceAdverse(s)||s.imported||s.readOnlyBackup||S.roster&&!S.roster.codes.has(s.code)||
     !(Number.isFinite(s.floatCap)&&s.floatCap>0)||s.floatCapConflict||s.floatCapUnit!=null&&s.floatCapUnit!=='CNY'||
     s.receivedAt!=null&&(!Number.isSafeInteger(s.receivedAt)||s.receivedAt>publicationAt||s.receivedAt<s.quoteAt)){
    gaps.add('缺可核对的证券、流通市值或行情时点');continue;
  }
  const k=historyAt(S,s.code,now);
  if(!k){gaps.add('缺同股、同口径且有原始回执的日线');continue;}
  const rows=k.rows,endDay=S.day;
  const audit={source:k.src,receivedAt:k.receivedAt};
  let tick=null;
  if(rows.at(-1).date===endDay){
   const segment=rows.slice(-4);
   if(segment.length!==4||segment.some((r,i)=>i&&nextDay(segment[i-1].date)!==r.date)||
      closingMoveConflict(s,k,now)||now>=settlement&&k.receivedAt<settlement){
    gaps.add('相邻交易日、收盘口径或结算时点不符');continue;
   }
   const view=dailyMoveObservation(k,s,publicationAt,now);
   if(view.reason||!view.inputsCurrent()){gaps.add('日线依据异常或已撤销');continue;}
   const until=Math.min(view.until??Infinity,k.receivedAt<settlement?settlement-1:Infinity,
    continuous(now)?k.receivedAt+300000-1:Infinity);
   if(now>until){gaps.add('异动端点过期');continue;}
   if(Number.isFinite(until))audit.until=until;
  }else{
   tick=intradayMoveEvidence(s,k,{now,publicationAt,watch:true,previous:previousDay,continuous});
   if(!tick?.start||!tick.inputsCurrent()||tick.endDay!==S.day||tick.expiresAt<now){
    gaps.add('缺同日端点或连续三日已结算日线');continue;
   }
  }
  if(s.tradeDate!=null&&s.tradeDate!==endDay||s.quoteAt!=null&&(!Number.isSafeInteger(s.quoteAt)||
    s.quoteAt<=0||s.quoteAt>now||aShareCalendarDate(s.quoteAt)!==endDay)){
   gaps.add('报价与异动日期不一致');continue;
  }
  const r0=tick?.start||rows.at(-4),endPrice=tick?.endPrice??rows.at(-1).close;
  validUntil=Math.min(validUntil,tick?.expiresAt??audit.until??Infinity);
  evaluated++;
      const result=abMoveResult(s.code,r0.close,endPrice);
      if(!result)continue;
      items.push({
        code: s.code, name: s.name,
        price:s.price,pct:Number.isFinite(s.pct)?s.pct:null,
        ...reviewSnapshotFields(s,S,now), evidenceDay:endDay,
        historyEvidence:{startDay:r0.date,endDay,startClose:r0.close,endClose:tick?null:endPrice,
          ...(tick?{endBasis:'intraday-quote',endPrice,endQuoteAt:s.quoteAt,endSource:s.quoteSource,
            historyThrough:tick.historyThrough,expiresAt:tick.expiresAt}:{endBasis:'daily-bar',...(audit.until!=null?{expiresAt:audit.until}:{})}),
          source:audit.source||null,receivedAt:audit.receivedAt||null},
        ...result,
        reasons:['近 3 个交易日累计涨幅 '+result.gain+'%，'+(result.status==='top'?'达到':'接近')+result.threshold+'% 异动线'],
        days: 3,
        sector: sectorOfStock(s,S,now) || s.sector || ''
      });
    }
    items.sort((a, b) => b.gain - a.gain);

 if(!quoteInputsCurrent())return {status:'unavailable',missing:['异动依据已变更'],count:null,items:[]};
 if(!evaluated)gaps.add('无可核对的异动端点');
 return {status:!evaluated?'insufficient':gaps.size?'partial':'complete',items:items.slice(0,100),
  missing:[...gaps],count:gaps.size?null:items.length,validUntil:Number.isFinite(validUntil)?validUntil:null,
  scanCoverage:{eligible:stocks.length,evaluated,fullMarketCertified:false}};
}
function rankedPoolSectors(rows,S,now) {
  const groups=new Map();
  for(const row of rows){
    const name=typeof row.sector==='string'?row.sector.trim():'';
    if(!name||/^(未知|其他|暂无|待核验|行业待核实|未分类|全A|全市场|[-—]+)$/.test(name))continue;
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name).push(row);
  }
  const ranked=[],pool=S.ztPool,meta=S.ztReviewPoolMeta;
  const day=new Date(now+28800000).toISOString().slice(0,10).replace(/-/g,'');
  const sameDay=S.ztDay===day&&Array.isArray(pool);
  const current=new Set(sameDay?pool:[]);
  const reviewCodes=new Set(Array.isArray(S.ztReviewPool)?S.ztReviewPool.map(x=>x?.code):[]);
  const complete=sameDay&&meta?.providerComplete===true&&String(meta.tradeDate).replace(/-/g,'')===day&&
    meta.status==='ready'&&meta.partial===false&&meta.heldSourceRecordCount===0&&
    Array.isArray(meta.sources)&&meta.sources.length===2&&meta.sources.every(x=>x.status==='available'&&x.providerComplete===true)&&
    meta.rowCount===pool.length&&meta.uniqueCount===pool.length&&pool.length>0&&
    reviewCodes.size===pool.length&&new Set(pool.map(x=>x?.code)).size===pool.length&&
    pool.every(x=>x?.sector&&x.sector!=='未知'&&S.ztBySector?.[x.sector]?.includes(x)&&reviewCodes.has(x.code));
  for(const [name,members] of groups){
    if(!members.every(row=>Number.isFinite(row.pct)))continue;
    const n=members.length,heat=sectorHeat(name,S,now)||{},hot=heat.hot===true;
    if(typeof heat.hot!=='boolean')continue;
    const rank=Number.isSafeInteger(heat.rank)&&heat.rank>0&&String(S.sectorsDay||'').replace(/-/g,'')===day?heat.rank:null;
    const group=S.ztBySector?.[name];
    const matched=sameDay&&Array.isArray(group)&&group.length>0&&group.every(x=>x?.sector===name&&current.has(x));
    if(hot?!(matched||rank!==null&&rank<=25):!(complete&&rank>25&&!group?.length))continue;
    const heatEvidence={day,rank,limitCount:matched?group.length:complete?0:null};
    const avgPct=+(members.reduce((sum,row)=>sum+row.pct,0)/n).toFixed(2);
    const secScore=Math.round(n*10+Math.max(0,avgPct)*3+(hot?15:0));
    if(!Number.isSafeInteger(secScore))continue;
    ranked.push({name,n,avgPct,rank:hot?rank:null,hot,secScore,heatEvidence,
      picks:members.slice(0,4).map(({code,name,score,pct,trend,hitIds})=>
        ({code,name,score,pct,trend,...(hitIds?{hitIds}:{})}))});
  }
  return ranked.sort((a,b)=>b.secScore-a.secScore).slice(0,4);
}

function bindMomentumInputs(batch,state){
  const {candidatePool,sectors,ztPool,ztBySector}=state;
  const same=require('../core/quote-batch-watch').watchQuoteBatch([batch,candidatePool,sectors,ztPool,ztBySector]);
  return ()=>state.candidatePool===candidatePool&&state.sectors===sectors&&state.ztPool===ztPool&&state.ztBySector===ztBySector&&same();
}

function intradayStrongScan(S,now){
 const day=S.day,sourceBatch=S.stocks,sourceAt=S.stocksAt;
 const board='all',max=20,session={trading:true},internal=false,baseResearch=true;
 const {roster,listing}=S;
  const {quoteConstraints,quoteConstraintsBlock,quoteScreenMeasures,mainFlowAtTick,observedPercentOnly,nativeSpeedEvidence,baseProviderQuoteEvidence,BASE_QUOTE_MAX_AGE_MS,QUOTE_NOTIFY_MAX_AGE_MS}=require('../core/quote-observation-view');
    const currentInputs=bindMomentumInputs(sourceBatch,S);
    let inputs=sourceBatch||[],validUntil=baseResearch?require('../core/market-snapshot-quote-time').continuousDeadline(now):Infinity,rejected=0,momentumScope=null;
    if(session.trading){
      const {quantUniverse}=require('../core/candidate-scan-coverage');
      const outside=listing?new Set(listing.outside):null;
      const outsideRows=outside?.size?inputs.reduce((n,r)=>n+Number(outside.has(r?.code)),0):0;
      const universe=quantUniverse(inputs,now,{publicationAt:sourceAt,live:true,baseResearch,outside});
      inputs=universe.stocks;
      rejected=universe.counts.receivedRows-inputs.length-outsideRows;
      momentumScope={day,rosterHash:listing?.sha256??null,expectedListed:listing?.listed??null,
        listedWithoutSource:listing?.missing.length??null,outsideListing:listing?.outside.length??null,outsideRows:listing?outsideRows:null,
        receivedRows:universe.counts.receivedRows,invalidQuote:rejected,eligibleQuotes:inputs.length,
        missingInputs:null,fullMarketCertified:false,zeroHitsVerified:false};
      for(const row of inputs)validUntil=Math.min(validUntil,quoteConstraints(row).validUntil??Infinity,row.quoteAt+(baseResearch?BASE_QUOTE_MAX_AGE_MS:QUOTE_NOTIFY_MAX_AGE_MS));
    }
    const policyName=require('./ranked-roster').policyNames(roster,sourceAt);
    const {candidateRiskVeto}=require('../core/candidate-entry-receipt');
    const stocks=inputs.filter(s=>s&&s.code&&s.name&&s.price>0&&!candidateRiskVeto(s)&&!A.isJunkName(policyName(s)));

    if(!stocks.length)return {status:'unavailable',count:null,missing:['缺可核的同期报价或名册'],items:[],momentumScope};
    const candidateIdx = new Map((S.candidatePool || []).map(c => [c.code, c]));
    const candidates = [];
    const pendingInputs=[],excludedBy={pct:0,speed:0,turnover:0,amount:0,floatCap:0};
    let missingInputs=0,inScope=0,ruleExcluded=0,undetermined=0,missingSpeed=0;
    for (const s of stocks) {
      const c = String(s.code || '');
      if (board === 'main' && !(c.startsWith('00') || c.startsWith('60'))) continue;
      if (board === 'gem' && !c.startsWith('30')) continue;
      if (!(c.startsWith('00') || c.startsWith('60') || c.startsWith('30'))) continue;
      inScope++;
      const {pct,turnover,amount,floatCap}=quoteScreenMeasures(s);
      const speedLimits=s.speedEvidence&&quoteConstraints({...s.speedEvidence,quoteSource:'eastmoney'});
      const rejectedSpeed=speedLimits&&(quoteConstraintsBlock(speedLimits,now)||speedLimits.quoteAvailableAt>(sourceAt??now));
      const speedObservation = rejectedSpeed?null:!session.trading ? require('../core/quote-observation-view').providerQuoteEvidence(s,'speed',now) :
        baseResearch ? baseProviderQuoteEvidence(s,'speed',now,sourceAt) : nativeSpeedEvidence(s,now,sourceAt);
      if(speedObservation&&speedLimits?.validUntil!=null)validUntil=Math.min(validUntil,speedLimits.validUntil);
      const speed = speedObservation?.value ?? null;

      const incomplete=[pct,speed,turnover,amount,floatCap].some(value=>value===null);
      if(incomplete)missingInputs++;
      const failure=pct!==null&&(pct<2||pct>=8)?'pct':speed!==null&&speed<0?'speed':
        turnover!==null&&(turnover<2||turnover>15)?'turnover':amount!==null&&amount<2e8?'amount':
        floatCap!==null&&floatCap<35e8?'floatCap':null;
      if(failure){excludedBy[failure]++;ruleExcluded++;continue;}
      if(incomplete){
        undetermined++;
        if(speed===null)missingSpeed++;
        if(baseResearch)pendingInputs.push({code:c,name:s.name,quoteAt:s.quoteAt,receivedAt:s.receivedAt,
          quoteSource:s.quoteSource,missing:Object.entries({pct,speed,turnover,amount,floatCap}).filter(([,v])=>v===null).map(([k])=>k)});
        continue;
      }

      candidates.push({stock:s,speedObservation});
    }

    if(momentumScope)Object.assign(momentumScope,{missingInputs,excludedBy,
      ...(baseResearch?{validUntil,pendingInputs}:{}),
      policyExcluded:inputs.length-stocks.length,outsideBoard:stocks.length-inScope,
      inScope,ruleExcluded,undetermined,missingSpeed,qualified:candidates.length});
    const scored = candidates.map(({stock:s,speedObservation}) => {
      const speed=speedObservation.value;
      const code = s.code, name = s.name;
      const pct = fundsNumber(s.pct);
      const turnover = fundsNumber(s.turnover);
      const amount = fundsNumber(s.amount);
      const useFunds = session.trading && mainFlowAtTick(s,now);
      const displayPct = session.trading&&!internal&&!useFunds ? observedPercentOnly(s,now) : null;
      const mainPct = useFunds ? fundsNumber(s.mainPct) : null;
      const mainInflow = useFunds ? fundsNumber(s.mainInflow) : null;
      if (useFunds||displayPct!==null) validUntil = Math.min(validUntil,s.fundsSourceTimestamp+QUOTE_NOTIFY_MAX_AGE_MS);
      const capYi = s.floatCap > 0 ? +(s.floatCap / 1e8).toFixed(1) : 0;
      const sector = sectorOfStock(s,S,now) || s.sector || '';
      const heat = sectorHeat(sector,S,now);
      const poolItem = candidateIdx.get(code);
      const gapToLimit = numGapRaw(code, name, pct);

      let score = 0;
      const reasons = [];

      const pctScore = Math.min(22, Math.max(0, (pct - 2) * 4));
      score += pctScore;
      reasons.push(`涨幅 ${pct.toFixed(2)}%`);

      const speedScore = Math.min(18, Math.max(0, speed * 10));
      score += speedScore;
      if (speed >= 0.3) reasons.push(`涨速 ${speed.toFixed(2)}%`);

      let turnoverScore = 0;
      if (turnover >= 3 && turnover <= 10) turnoverScore = 12;
      else if (turnover >= 2 && turnover < 3) turnoverScore = 6;
      else if (turnover > 10 && turnover <= 15) turnoverScore = 8;
      score += turnoverScore;
      reasons.push(`换手 ${turnover.toFixed(1)}%`);

      const amountYi = amount / 1e8;
      const amountScore = Math.min(12, Math.max(0, Math.log10(Math.max(1, amountYi)) * 6));
      score += amountScore;
      reasons.push(`成交 ${amountYi.toFixed(1)}亿`);

      const mainScore = mainPct === null ? 0 : Math.min(18, Math.max(0, mainPct * 1.2));
      score += mainScore;
      if (mainPct > 0) reasons.push(`主力净占比 ${mainPct.toFixed(1)}%`);
      if (mainInflow > 1e7) reasons.push(`主力净流入 ${(mainInflow / 1e8).toFixed(1)}亿`);

      let sectorScore = 0;
      if (heat && heat.hot) {
        sectorScore = heat.ztN > 0 ? 15 : 10;
        reasons.push(heat.short);
      } else if (heat && heat.cold) {
        sectorScore = -5;
        reasons.push(heat.short);
      }
      score += sectorScore;

      let gapScore = 0;
      if (gapToLimit != null && gapToLimit > 0) {
        gapScore = Math.min(8, Math.max(0, (8 - gapToLimit) * 1.5));
        score += gapScore;
        reasons.push(`距涨停 ${gapToLimit.toFixed(1)}%`);
      }

      if (s.floatCap > 500e8) score -= 4;

      score = Math.max(0, Math.min(100, Math.round(score)));
      const _sm2 = scoreSmoothOf(code,score,S,now);

      const prob = +calibratedProb(A.limitUpProbability({
        score: numNeutral('score', poolItem ? poolItem.score : null),
        mainPct: numNeutral('mainPct', mainPct),
        profitRatio: numNeutral('profitRatio', poolItem ? poolItem.profitRatio : null),
        zt90: numNeutral('zt90', poolItem ? poolItem.zt90 : null),
        sectorZT: heat ? (heat.ztN || 0) : 0,
        gap: numNeutral('gap', gapToLimit),
        turnover: numNeutral('turnover', turnover),
        inflowStreakMin: 0
      }) * 100).toFixed(0);

      return {
        ...reviewSnapshotFields(s,S,now),
        ...(baseResearch?{quoteUse:'base-research-only',canTrade:false,canNotify:false}:{}),
        code, name,
        price: +s.price || 0,
        pct: +pct.toFixed(2),
        speed: +speed.toFixed(2),speedObservation,
        turnover: +turnover.toFixed(1),
        amount,
        mainPct: fundsRounded(mainPct??displayPct, 1),
        ...(displayPct!==null?{fundsPercentOnly:true,canNotify:false,canTrade:false}:{}),
        ...(useFunds||displayPct!==null?{fundsSource:s.fundsSource,fundsMethod:s.fundsMethod,
          fundsSourceTimestamp:s.fundsSourceTimestamp,fundsRetrievedAt:s.fundsRetrievedAt,fundsUnit:s.fundsUnit}:{}),
        mainInflow: mainInflow === null ? null : Math.round(mainInflow),
        sector,
        score: _sm2.score,
        rawScore: _sm2.rawScore,
        trend: _sm2.trend,
        trendText: _sm2.trendText,
        prob,
        gapToLimit,
        capYi,
        reasons
      };
    });

    scored.sort((a, b) => (b.score - a.score) || (b.prob - a.prob));
    const top = scored.slice(0, max);

    const incompleteHistory=enrich(top,S,now,false);
    top.sort((a,b)=>b.score-a.score);
    if(now>validUntil||!currentInputs())return {status:'unavailable',count:null,missing:['盘中批次已过期或变更'],items:[]};
    const missing=[];
    if(!roster?.sha256||momentumScope.listedWithoutSource||momentumScope.outsideListing)missing.push('名册或当日覆盖不齐');
    if(rejected||missingInputs||!inScope)missing.push('部分量价、可核涨速、流通市值或换手记录不齐');
    if(incompleteHistory)missing.push('部分日线、筹码和十日量能缺失');
    if(top.some(r=>r.mainInflow==null||r.mainPct==null))missing.push('缺少同批资金确认');
    if(top.some(r=>!r.sector||r.sector==='未知'))missing.push('部分板块未知');
    return {status:missing.length?'partial':'complete',missing,items:top,count:missing.length?null:candidates.length,
     asOf:now,validUntil,stockSnapshotAt:sourceAt,stockSnapshotVersion:S.stocksVersion,
     momentumScope,sectorView:rankedPoolSectors(top,S,now)};
}
module.exports={enrich,scanAbnormalMove,intradayStrongScan,rankedPoolSectors};
