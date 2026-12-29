'use strict';
// f70ee237 server.js 16727–17045: the scanner consumes the original auction
// witness, including its disputed rows and coverage. Storage and notification
// remain the responsibility of the single owner scheduler.
const A=require('../../analysis');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {verifiedBoardCoverage,reconcile,policyNames}=require('./ranked-roster');
const {tradeDay}=require('../core/settled-calendar');
const {continuousDeadline}=require('../core/market-snapshot-quote-time');
const {annotateSignalConditions}=require('./relay-factors');
const {buildZTRoleMap}=require('./relay-theme');
const {captureAuction,auctionPhase}=require('./auction-capture');
const {capTooSmall,sectorOfStock,reviewSnapshotFields,scoreSmoothOf}=require('./auction-common');
const {scanAbnormalMove,intradayStrongScan,enrich}=require('./auction-intraday');
const blocked=reason=>({status:'unavailable',missing:[reason],count:null,items:[]});
const empBucketOf = p => p >= 75 ? '75+' : p >= 65 ? '65-74' : p >= 55 ? '55-64' : p >= 45 ? '45-54' : '<45';
function empNdProb(prob, type, S) {
  if (prob == null || !isFinite(prob)) return null;
  if (type !== 'auczt') return null; // 目前只支持 auczt 双口径
  const t = S.empTable||{};
  const b = empBucketOf(prob);
  const v = t['auczt-nd|' + b];
  if (!v || v.locked) return null;
  return v.rate;
}
function maxDrawdown(values) {
  if (!values.length) return null;
  let max = values[0], min = values[0], dd = 0;
  for (const v of values) {
    if (v > max) { max = v; min = v; }
    else if (v < min) { min = v; }
    if (max !== 0) dd = Math.max(dd, (max - min) / Math.abs(max));
  }
  return dd;
}

function auctionResonanceScan(S,now){
  const max=20,board='all';
  const fmtYuan = v => {
    if (!Number.isFinite(v)) return '待核验';
    const n = v;
    if (Math.abs(n) >= 1e8) return (n / 1e8).toFixed(1) + '亿';
    if (Math.abs(n) >= 1e4) return Math.round(n / 1e4) + '万';
    return Math.round(n) + '';
  };
  const sourceBatch=S.stocks, sourceAt=S.stocksAt, sourceVersion=S.stocksVersion;
  const auction=S.auction,sectors=S.sectors;
  const limitPool=S.ztPool,roles=S.ztBySector;
  const {chinaMarketWindowHint}=require('../core/market-snapshot-quote-time');
  const {BASE_QUOTE_MAX_AGE_MS,QUOTE_NOTIFY_MAX_AGE_MS,quoteConstraints,publicationQuote}=require('../core/quote-observation-view');
  const marketWindow=chinaMarketWindowHint(now);

  const baseResearch=marketWindow.continuousTradingWindowHint;
  let validUntil=baseResearch?continuousDeadline(now):Infinity;
    const {auctionScreenRows,bindAuctionInputs,auctionStockAllowed,auctionCountComplete}=require('../core/auction-resonance-basis');
    const inputs=Array.isArray(sourceBatch)?sourceBatch:[];
    const researchInputs=baseResearch?require('../core/candidate-scan-coverage').quantUniverse(inputs,now,{publicationAt:sourceAt,baseResearch}).stocks:inputs;
    const boardMember=code=>board==='main'?A.isMainBoard(code):board==='gem'?A.isGEM(code):A.isMainOrGEM(code);
    const nameOf=policyNames(S.roster,sourceAt);
    const seen=new Set(),duplicates=new Set();
    for(const row of inputs)if(seen.has(row?.code))duplicates.add(row?.code);else seen.add(row?.code);
    const stocks = researchInputs.filter(s => {
      if (!s || !s.code || !s.name || !Number.isFinite(s.price) || s.price <= 0) return false;
      if(duplicates.has(s.code)||s.imported||s.readOnlyBackup||S.roster&&!S.roster.codes.has(s.code)||
        !baseResearch&&!publicationQuote(s,S.day,sourceAt)||
        !auctionStockAllowed(s,now,sourceAt,baseResearch))return false;
      return boardMember(s.code);
    });

    if (!stocks.length) return blocked('缺本批次可用竞价行情');
    const hist=S.sectorHistory||{},today=S.day.replaceAll('-','');
    const histDays = Object.keys(hist).filter(d => /^\d{8}$/.test(d)&&d <= today&&Array.isArray(hist[d])).sort();
    const day5 = histDays.slice(-5);

    const sectorRank = new Map((S.sectors || []).map((s, i) => [s.name, i + 1]));
    const topSectorNames = new Set((S.sectors || []).slice(0, 20).map(s => s.name));
    const auctionEvidence = require('../core/auction-resonance-basis').auditAuctionResonanceBasis({
      auction:S.auction,stockSnapshotAt:sourceAt,now,
      calendarDay:require('../core/news-china-clock').newsChinaClock(now).dayKey,
      expectedDay:today,stockSnapshotDay:sourceAt?aShareCalendarDate(sourceAt).replaceAll('-',''):''
    });
    const {rows:aucMap,disputed}=auctionScreenRows(auction,auctionEvidence,now);
    const inputsCurrent=bindAuctionInputs(auction,sourceBatch,sectors,limitPool,roles);
    const roleOf = buildZTRoleMap(S);

    const candidates = [];
    const screening={policy:0,unjudged:0,outside:0};
    for (const s of stocks) {
      if (A.isJunkName(nameOf(s))||capTooSmall(s)){screening.policy++;continue;}
      const auc = aucMap.get(s.code);
      if(!Number.isFinite(s.floatCap)||s.floatCap<=0||s.floatCapConflict||
         s.floatCapUnit!=null&&s.floatCapUnit!=='CNY'||Number.isFinite(s.mktcap)&&s.mktcap<s.floatCap){
        screening.unjudged++;continue;
      }
      const resolved=sectorOfStock({code:s.code,name:s.name},S,now);
      const sector=resolved&&resolved!=='未知'?resolved:s.sector||'';
      if(!auc){
        if(disputed.has(s.code)&&(!Number.isFinite(s.pct)||Math.abs(s.pct)<2||!topSectorNames.has(sector))){
          screening.unjudged++;continue;
        }
        if(!Number.isFinite(s.pct)){screening.unjudged++;continue;}
        if(Math.abs(s.pct)<2){screening.outside++;continue;}
        if(!sector||sector==='未知'||!topSectorNames.size){screening.unjudged++;continue;}
        if(!topSectorNames.has(sector)){screening.outside++;continue;}
      }
      candidates.push({ stock: s, auc, sector });
    }
    const recent=stock=>Number.isSafeInteger(stock.quoteAt)&&stock.quoteAt>0&&stock.quoteAt<=now&&
      now-stock.quoteAt<=QUOTE_NOTIFY_MAX_AGE_MS;
    for(const stock of stocks){
      const deadline=quoteConstraints(stock).validUntil??Infinity;
      validUntil=Math.min(validUntil,deadline);
      if(baseResearch)validUntil=Math.min(validUntil,stock.quoteAt+BASE_QUOTE_MAX_AGE_MS);
      else if(recent(stock))validUntil=Math.min(validUntil,stock.quoteAt+QUOTE_NOTIFY_MAX_AGE_MS);
    }
    if(aucMap.size){
      validUntil=Math.min(validUntil,quoteConstraints(auction).validUntil??Infinity);
      for(const entry of aucMap.values())for(const row of [entry,entry.fourteenAuctionEvidence]){
        if(row)validUntil=Math.min(validUntil,quoteConstraints(row).validUntil??Infinity);
      }
    }
    const scored = candidates.map(({ stock, auc, sector }) => {
      const code = stock.code, name = stock.name;
      const sectorRow = sector&&sector!=='未知'&&(S.sectors || []).find(s => s.name === sector);
      const rank = sectorRow ? (sectorRank.get(sector) || 999) : 999;

      const secHist = day5.map(d => (hist[d] || []).find(h => h.name === sector) || null);
      const flows = secHist.map(row => row?.mainInflow);
      const inflow5d = flows.length === 5 && flows.every(Number.isFinite) ? flows.reduce((sum,v) => sum + v, 0) : null;
      const lastThree = flows.slice(-3);
      const drawdown3d = lastThree.length === 3 && lastThree.every(Number.isFinite) ? maxDrawdown(lastThree) : null;
      const opening = auctionEvidence.phase === 3
        ? require('../core/auction-resonance-basis').finalOpeningEvidence(auc,auctionEvidence.auctionDay,now) : null;

      let score = 0;
      const reasons = [];

      if (auc) {
        score += Math.min(45, (auc.score || 0) * 0.9);
        reasons.push(`竞价得分 ${auc.score}`);
      }

      if (sectorRow) {
        if (rank <= 3) { score += 18; reasons.push(`板块「${sector}」强度 TOP3 · 净流入 ${fmtYuan(sectorRow.mainInflow)}`); }
        else if (rank <= 5) { score += 12; reasons.push(`板块「${sector}」强度 TOP5 · 净流入 ${fmtYuan(sectorRow.mainInflow)}`); }
        else if (rank <= 10) { score += 6; reasons.push(`板块「${sector}」强度 TOP10`); }
        else { score += 2; reasons.push(`板块「${sector}」强度第 ${rank} 名`); }
      } else {
        reasons.push(!sector||sector==='未知'?'板块归属待核验':!sectorRank.size?'板块强度榜缺失':`板块「${sector}」未进入当前强度榜`);
      }

      if (inflow5d !== null) {
        score += Math.min(15, Math.max(0, inflow5d / 1e9 * 0.5));
        reasons.push(`近5日板块净流入 ${fmtYuan(inflow5d)}`);
      }

      if (drawdown3d != null && drawdown3d > 0) {
        score -= Math.min(10, drawdown3d * 10);
        reasons.push(`近3日板块资金回撤 ${(drawdown3d * 100).toFixed(1)}%`);
      }

      const gain = auc ? auc.auctionPct : Number.isFinite(stock.pct) ? stock.pct : null;
      if (Number.isFinite(gain)) {
        score += Math.min(12, Math.max(0, gain * 2));
        reasons.push(`${auc ? '竞价' : '盘中'}涨幅 ${gain.toFixed(2)}%`);
      }

      if (auc && auc.auctionAmount) {
        reasons.push(`竞价额 ${fmtYuan(auc.auctionAmount)}`);
      }

      const role = roleOf.get(code);
      if (role && role.role) {
        const labels = { leader: '龙头', deputy: '龙二', mid: '中军', follow: '跟风' };
        score += role.role === 'leader' ? 8 : role.role === 'deputy' ? 5 : role.role === 'mid' ? 3 : 1;
        reasons.push(`题材梯队：${labels[role.role] || role.role}`);
      }

      score = Math.max(0, Math.min(100, Math.round(score)));
      const _sm=scoreSmoothOf(code,score,S,now);
      const probToday = (auc && S.auction && S.auction.ztProbMap && S.auction.ztProbMap[code])
        ? S.auction.ztProbMap[code].prob : null;
      const probNd = (probToday != null) ? empNdProb(probToday, 'auczt', S) : null;
      const conditionMetadata={};
      annotateSignalConditions(conditionMetadata,'auctionResonanceScan',[
        ['auction-or-sector','匹配竞价或强板块的原组合',Number(!!auc||topSectorNames.has(sector)),1,'>='],
        ...(!auc?[['sector-only-return','无竞价时绝对涨幅门',Math.abs(+stock.pct||0),2,'>=']]:[])],
        ['AUCTION_SCORE_ROLE_AND_SCORE_SMOOTH_INTERNALS_NOT_EXPANDED','HISTORICAL_SECTOR_MEMBERSHIP_AVAILABILITY_NOT_CERTIFIED','CHIP_VOL_PATTERN_FOLLOWUP_NOT_EXPANDED'],
        {board,auctionBasis:auctionEvidence,auctionInput:auc||null,sectorRank:rank,sectorRow:sectorRow||null,
          sectorHistory:secHist,inflow5d,drawdown3d,gain,role:role||null,rawCompositeScore:score,smoothed:_sm,maxResults:max,
          scoreRules:{auctionWeight:0.9,auctionCap:45,sectorRankSteps:[[3,18],[5,12],[10,6]],inflowWeight:0.5/1e9,inflowCap:15,drawdownWeight:10,drawdownCap:10,gainWeight:2,gainCap:12}},now);

      return {
        ...reviewSnapshotFields(stock,S,now),
        ...(baseResearch?{quoteUse:'base-research-only',canTrade:false,canNotify:false}:{}),
        code, name,
        sector,
        auctionPct: auc ? auc.auctionPct : null,
        risk: Array.isArray(auc?.risk)?auc.risk.slice():[],
        factors: Array.isArray(auc?.factors)?auc.factors.slice():[],
        auctionScore:auc?.score??null,
        ...conditionMetadata,
        auctionInputStatus: opening ? 'provider-opening-field' : auc ? 'auction-snapshot-unverified' : 'sector-only',
        auctionEvidenceStatus: opening ? 'provider-opening-field-before-continuous' : auc ? auctionEvidence.status : 'no-matching-auction-evidence',
        auctionQuoteAt: opening?.quoteAt ?? null, openingEvidence: opening,
        pct: Number.isFinite(stock.pct) ? stock.pct : null,
        price: +stock.price || 0,
        score: _sm.score,
        rawScore: _sm.rawScore,
        trend: _sm.trend,
        trendText: _sm.trendText,
        reasons,
        rank:sectorRow?rank:null,
        ...(!sectorRow||inflow5d===null||drawdown3d===null?
          {selectionRisk:'评分依据不完整，以下项目未计分：'+[!sectorRow&&'板块强度',inflow5d===null&&'近5日净流入',
            drawdown3d===null&&'近3日回撤'].filter(Boolean).join('、')+'。仅供观察。'}:{}),
        inflow5d,
        drawdown3d: drawdown3d != null ? +(drawdown3d * 100).toFixed(1) : null,
        probToday,
        probNd,
        probTodayMeta: {kind: 'model-estimate', target: 'ztToday', calibrationCertified: false},
        probNdMeta: {kind: 'historical-event-frequency', target: 'up3Next', calibrationCertified: false}
      };
    });

    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, max);

    const gaps=enrich(top,S,now,true);
    top.sort((a, b) => b.score - a.score);

    const sealThreshOf = c => A.limitPctOf(c.code, c.name) - 0.6;
    const secAgg = new Map();
    for (const c of scored) {
      if (!c.sector || c.sector === '未知' || !Number.isFinite(c.auctionPct)) continue;
      const g = secAgg.get(c.sector) || { name: c.sector, rank: (c.rank === 999 ? null : c.rank), aucN: 0, sealedN: 0, gainSum: 0, picks: [] };
      const ap = c.auctionPct;
      g.aucN++;
      g.gainSum += ap;
      if (c.auctionPct != null && c.auctionPct >= sealThreshOf(c)) g.sealedN++;
      else if (ap >= 1 && ap <= 6.8 && c.score >= 30) g.picks.push(c);
      secAgg.set(c.sector, g);
    }
    const sectorView = [...secAgg.values()]
      .map(g => {
        const avgGain = +(g.gainSum / g.aucN).toFixed(2);
        return {
        name: g.name, rank: g.rank, aucN: g.aucN, sealedN: g.sealedN,
        avgGain,
        secScore: Math.round(g.aucN * 10 + Math.max(0, avgGain) * 3 + (g.rank ? Math.max(0, 21 - g.rank) : 0) + g.sealedN * 6),
        picks: g.picks.sort((a, b) => b.score - a.score).slice(0, 4).map(p => ({
          code: p.code, name: p.name, score: p.score, auctionPct: p.auctionPct, pct: p.pct, price: p.price,
          probToday: p.probToday, probNd: p.probNd,
          probTodayMeta: p.probTodayMeta, probNdMeta: p.probNdMeta,
          chipPeak: p.chipPeak || null, volTen: p.volTen || null, candlePattern: p.candlePattern || null,
          chipVol: p.chipVol || '',
          reasons: (p.reasons || []).slice(0, 3)
        }))
        };
      })
      .filter(g => g.aucN >= 2 || g.sealedN >= 1)
      .sort((a, b) => b.secScore - a.secScore)
      .slice(0, 4);

    const complete=auctionCountComplete({auction,basis:auctionEvidence,stocks,inputs,boardMember,disputed,screening,sourceAt,sourceVersion,now});

    if(!inputsCurrent()||now>validUntil)return blocked('竞价依据变更或过期');
    const missing=[];
    if(!S.listing||S.listing.missing.length||S.listing.outside.length)missing.push('缺当日完整交易所名册或覆盖');
    if(!auctionEvidence.eligibleForAuctionEvidence)missing.push(auctionEvidence.reason);
    if(auctionEvidence.phase!==3)missing.push('竞价未完成撮合');
    if(!complete)missing.push('缺完整开盘凭证、名册或同一批次覆盖');
    if(S.sectorClockIncomplete)missing.push('板块排名缺可核对的原始资金时钟');
    if(disputed.size)missing.push('逐股开盘依据有冲突');
    if(screening.unjudged)missing.push('有证券无法判定');
    if(gaps)missing.push('部分日线量价或形态无法复核');
    if(top.some(r=>r.selectionRisk))missing.push('板块强度或资金序列不齐');
    if(top.some(r=>r.risk.includes('竞价资金证据待核验')))missing.push('缺竞价大单资金确认');
    if(top.some(r=>!r.openingEvidence))missing.push('部分证券未确认竞价开盘字段');
    return {asOf:now,stockSnapshotAt:sourceAt,stockSnapshotVersion:sourceVersion,
     status:missing.length?'partial':'complete',missing,items:top,auctionEvidence,sectorView,
     count:missing.length?null:top.length,candidateCount:candidates.length||(!missing.length&&complete?0:null),
     validUntil:Number.isFinite(validUntil)?validUntil:null,totalScanned:stocks.length,screening};
}

function evaluateAuction(state,now=Date.now()){
  const time=state?.stocksAt;
  if(state?.imported||state?.readOnlyBackup||marketEvidenceAdverse(state)||!Number.isSafeInteger(now)||now<=0||now>8e15||!tradeDay(state?.day)||
      state.day!==aShareCalendarDate(now)||!Number.isSafeInteger(time)||time<=0||time>now||
      aShareCalendarDate(time)!==state.day||!Array.isArray(state.stocks)||!state.stocks.length||
      !/^[a-f0-9]{64}$/.test(state.stocksVersion)){
    return {auction:blocked('缺已核交易日和竞价批次'),intraday:blocked('缺同批量价、涨速和资金'),
      movement:blocked('缺连续日线和原始行情批次')};
  }
  const current=auctionPhase(now);
  const continuous=continuousDeadline(now)!=null;
  const roster=verifiedBoardCoverage(state.roster,time)?state.roster:null;
  const listing=reconcile(roster,state.stocks,state.day,time);
  const S={...state,roster,listing};
  function isolate(run,label){
    try{
      const result=run();
      // A read-only pool evaluation cannot grant a delivery or learning right.
      for(const row of result.items)Object.assign(row,{
        canTrade:false,canNotify:false,canRecommend:false,learningEligible:false});
      return result;
    }catch{return blocked(label+'原始依据异常，未完成计算');}
  }
  const auction=isolate(()=>{
    // Only the actual in-session source packet may originate a capture.
    // A post-open refresh cannot recreate the opening observation.
    if(current&&current===auctionPhase(time)&&(!S.auction||S.auction.phase!==current||
       S.auction.signalObservedAt<time)){
      const captured=captureAuction(S,time,now);
      if(captured)S.auction=captured;
    }
    if(!S.auction&&!continuous)return blocked('缺当日竞价指示或 9:25 开盘原件');
    return auctionResonanceScan(S,now);
  },'竞价');
  return {auction,
    intraday:continuous?isolate(()=>intradayStrongScan(S,now),'盘中动量'):blocked('非连续竞价时段'),
    movement:isolate(()=>scanAbnormalMove(S,now),'异动')};
}
module.exports={evaluateAuction,auctionResonanceScan};
