'use strict';
// f70ee237 washTrendScan 18777–19041. Detached, immutable inputs only.
const {washVsDistribute,relayWashOf,accumulateOf}=require('./wash-factors');
const Repair=require('./repair-input'),RepairPatterns=require('../strategy/repair-pattern-research');
const A=require('../../analysis');
const {sectorHeat,sectorOfStock,capTooSmall,reviewSnapshotFields,aKillOf}=require('./auction-common');
const {fundsNumber}=require('./relay-factors');
const {validResearchContext}=require('../core/market-research-context');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {retainableQuote}=require('../core/quote-observation-view');
function datedQuote(row,day,batchAt){
 return Number.isSafeInteger(row.quoteAt)&&Number.isSafeInteger(row.receivedAt)&&
  row.quoteAt<=row.receivedAt&&row.receivedAt<=batchAt&&aShareCalendarDate(row.quoteAt)===day&&
  (row.vendorQuoteAt==null||row.vendorQuoteAt===row.quoteAt)&&retainableQuote(row)&&validResearchContext(row,day,batchAt);
}
function clearedNews(news,code,day,now){
 return news?.code===code&&news.status==='available'&&news.canRecommend===true&&Array.isArray(news.matches)&&
  Number.isSafeInteger(news.checkedAt)&&news.checkedAt<=now&&aShareCalendarDate(news.checkedAt)===day&&
  validResearchContext(news,day,now);
}
function evaluateWash(S,now){
 const unavailable={items:[],status:'unavailable',missing:['同日板块、资金流水、日线修复依据和资讯风险']};
 if(!S.stocks?.length||!S.flowByCode?.size||!S.newsRisk?.size)return unavailable;
 const day=S.day,normalizedDay=day,sourceBatch=S.stocks,sourceAt=S.stocksAt;
 if(!Number.isSafeInteger(sourceAt)||sourceAt>now||aShareCalendarDate(sourceAt)!==day)return unavailable;
 const WASH_TREND_MAX_SCAN=48,board='all',inTrade=true,interactive=true;
 let validUntil=Infinity;
    const wash=require('../core/wash-scan-evidence');
    const batch=wash.readWashBatch(sourceBatch||[],board,sourceAt??now);
    const stocks=batch.stocks.filter(s=>{
      if(typeof s.name==='string'&&s.name.trim()&&Number.isFinite(s.price)&&s.price>0)return !A.isJunkName(s.name);
      if(batch.inBoard(s.code))batch.missing.add(s.code);
      return false;
    });
    const gaps=new Map(),coldCodes=new Set();
    const missing=(s,reason)=>{if(!gaps.has(s.code))gaps.set(s.code,reason);};
    for(const code of batch.missing)gaps.set(code,'quote');
    const continuous=inTrade&&require('../core/market-snapshot-quote-time').chinaMarketWindowHint(now).continuousTradingWindowHint;
    const {baseQuoteEligibility,BASE_QUOTE_MAX_AGE_MS,quoteScreenMeasures}=require('../core/quote-observation-view');
    const stale=new Set(),measures=new Map();
    if(continuous)validUntil=require('../core/market-snapshot-quote-time').continuousDeadline(now);
    for(const s of stocks){
      measures.set(s,quoteScreenMeasures(s));
      const eligibility=continuous?baseQuoteEligibility(s,now,sourceAt??now):null;
      if(!datedQuote(s,day,sourceAt)||wash.contrary(s,s.code,sourceAt)||continuous&&!eligibility.screeningEligible)stale.add(s.code);
      else if(continuous)validUntil=Math.min(validUntil,eligibility.validUntil??Infinity,s.quoteAt+BASE_QUOTE_MAX_AGE_MS);
    }
    const {candidateRiskVeto}=require('../core/candidate-entry-receipt');
    const screenReady=s=>{
      const m=measures.get(s);
      if(m&&!stale.has(s.code)&&[m.pct,m.turnover,m.amount].every(Number.isFinite))return !candidateRiskVeto(s);
      missing(s,'quote');return false;
    };
    const mktAvgPct = stocks.length&&!stale.size&&!batch.counts.ambiguousSymbols&&!batch.counts.invalidIdentifiers&&
      stocks.every(s=>Number.isFinite(measures.get(s).pct)) ?
      +(stocks.reduce((a,s)=>a+s.pct,0)/stocks.length).toFixed(2) : null;
    const panicDay = Number.isFinite(mktAvgPct) && mktAvgPct <= -2;      // kt：情绪极端（恐慌）日——板块闸放开让避险股可进池
    const items = [];
    let judged = 0, keptFlow = 0, nHeatTight = 0, nBroker = 0;
    const readSectors=()=>{
      const groups=new Map(),limits=new Map(),leaders=new Map();
      const sameDay=value=>String(value||'').replace(/-/g,'')===day.replace(/-/g,'');
      if(sameDay(S.ztDay)){
        const pool=new Set(S.ztPool);
        for(const row of pool)if(row?.code&&row.sector&&row.sector!=='未知')limits.set(row.code,row);
        for(const [name,rows] of Object.entries(S.ztBySector||{})){
          if(!Array.isArray(rows)||!rows.length||!rows.every(r=>pool.has(r)&&r?.sector===name))continue;
          groups.set(name,rows.length);
        }
      }
      if(sameDay(S.sectorsDay))for(const row of S.sectors||[]){
        if(row.leaderCode&&!leaders.has(row.leaderCode))leaders.set(row.leaderCode,row);
      }
      const evidence={groups,limits,leaders,industry:S.industry??null};
      const heats=new Map();
      return s=>{
        const sec=sectorOfStock(s,S,now,evidence)||'未知';
        if(!heats.has(sec))heats.set(sec,sectorHeat(sec,S,now,evidence));
        return {sec,h:heats.get(sec)};
      };
    };
    const facts=new Map(),readSector=readSectors(),sectorReasons=new Map();
    const sectorFor=s=>{
      if(!facts.has(s))facts.set(s,readSector(s));
      return facts.get(s);
    };
    const sectorsCurrent=()=>{
      if(!facts.size)return true;
      const current=readSectors();
      for(const [s,prior] of facts){
        const {sec,h}=current(s);
        if(sec!==prior.sec||h?.rank!==prior.h?.rank||h?.ztN!==prior.h?.ztN||
           h?.hot!==prior.h?.hot||h?.unknown!==prior.h?.unknown)return false;
      }
      return true;
    };
    const _hotEnough = s => {
      const {sec,h}=sectorFor(s);
      if (/证券|券商|期货|多元金融/.test(sec)) return false;    // ks：证券类恒排除（恐慌日也不放行）
      if (panicDay) return true;                                  // kt：恐慌日板块闸放开（避险板块可进池）
      if(h?.hot||Number.isFinite(h?.rank)&&h.rank<=50)return true;
      if(!h||h.unknown||!Number.isFinite(h.rank)||mktAvgPct==null){
        missing(s,'sector');
        sectorReasons.set(s.code,sec==='未知'?'membership':!Number.isFinite(h?.rank)?'heat':'market');
      }
      else coldCodes.add(s.code);
      return false;   // ko/kp：前50/有涨停
    };
    const belowCap=new Set();
    const meetsCap=s=>{
      if(!Number.isFinite(measures.get(s)?.floatCap)){missing(s,'quote');return false;}
      if(capTooSmall(s)){belowCap.add(s.code);return false;}
      return true;
    };
    const candidates = [];
    for (const s of stocks) {
      const c = String(s.code || '');
      if (board === 'main') { if (!(c.startsWith('00') || c.startsWith('60'))) continue; }
      else if (board === 'gem') { if (!c.startsWith('30')) continue; }
      else if (!(c.startsWith('00') || c.startsWith('60') || c.startsWith('30'))) continue;
      if(!screenReady(s))continue;
      const pct = s.pct;
      const turnover = +(s.turnover || 0);
      const amount = +(s.amount || 0);
      if (pct > -0.5 || pct < -5.5) continue;                 // 当日须回调（洗盘发生在回踩日）
      if (amount < 1e8) continue;                             // 成交活跃才有参考性
      if (turnover < 1.5 || turnover > 18) continue;          // 换手率温和（放量砸盘更像出货）
      if (!meetsCap(s)) continue;
      { const sec0 = sectorFor(s).sec;
        if (/证券|券商|期货|多元金融/.test(sec0)) { nBroker++; continue; }   // ks：证券类单独计数
        if (!_hotEnough(s)) continue; }          // kw：板块闸前移，深判位不浪费在冷门票上
      candidates.push(s);
    }
    candidates.sort((a, b) => (+b.amount || 0) - (+a.amount || 0));
    const shortlist = candidates.slice(0, WASH_TREND_MAX_SCAN);
    const accCands = [];
    for (const s of stocks) {
      const c = String(s.code || '');
      if (board === 'main') { if (!(c.startsWith('00') || c.startsWith('60'))) continue; }
      else if (board === 'gem') { if (!c.startsWith('30')) continue; }
      else if (!(c.startsWith('00') || c.startsWith('60') || c.startsWith('30'))) continue;
      if(!screenReady(s))continue;
      const pct = s.pct, turnover = +(s.turnover || 0), amount = +(s.amount || 0);
      if (pct < -6 || pct > 2) continue;                  // 吸筹日不要求回调（横盘/微跌都是吸筹场景）
      if (amount < 1.5e8 || turnover < 1 || turnover > 15) continue;
      if (!meetsCap(s)) continue;
      if (!_hotEnough(s)) continue;          // kw：同上
      if (shortlist.indexOf(s) >= 0) continue;
      accCands.push(s);
    }
    accCands.sort((a, b) => (+b.amount || 0) - (+a.amount || 0));

 const deepList=Repair.continueRepairCandidates(stocks,shortlist.concat(accCands.slice(0,30)),S.repairSignals||[]);
    const scheduled=new Set(deepList.map(s=>s.code));
    const eligible=new Set([...candidates,...accCands].map(s=>s.code));
    const checks=[],undatedFunds=new Set();
    for(const s of [...candidates,...accCands])if(!scheduled.has(s.code))missing(s,'deferred');

 function judgeOne(s){
  const news=S.newsRisk?.get(s.code);
  if(!clearedNews(news,s.code,day,now)){missing(s,'news');return;}
  const negativeNews=!!news.matches?.length;
  const {sec:_sec,h:_heat}=sectorFor(s);
  const snapshot=S.klines.get(s.code),rows=snapshot?.rows;
  const readMeta={snapshot,targetDate:day,cacheLayer:'disk'},evaluatedAt=now;
  if(!wash.originalHistory(s.code,rows,readMeta,now)||candidateRiskVeto(s)||
     [snapshot,...rows].some(r=>r.sourceAt!=null&&(!Number.isSafeInteger(r.sourceAt)||
       r.sourceAt<=0||r.sourceAt>snapshot.receivedAt))){missing(s,'history');return;}
  const input=Repair.repairInputFromCachedBars({stock:s,rows,readMeta,now,previousSignal:S.repairSignals?.find(r=>r.code===s.code)});
  const repairSignal=RepairPatterns.evaluateRepairPattern(input);
        if (!eligible.has(s.code)||negativeNews || s.suspended || A.isJunkName(s.name)) return;
        if(!meetsCap(s))return;
        if(rows.length<15||repairSignal.state==='insufficient_evidence'){missing(s,'history');return;}
        if(!screenReady(s))return;
        if (repairSignal.state === 'weakening' || repairSignal.state === 'insufficient_evidence' ||
            repairSignal.lifecycle !== 'active' || repairSignal.independentRisks.length || repairSignal.riskBucket !== 'ordinary-trend') return;
        const tail = rows.slice(-30);
        const beforeFlow=wash.deepKey(rows,readMeta);
        checks.push(()=>wash.originalHistory(s.code,rows,readMeta,evaluatedAt)&&beforeFlow===wash.deepKey(rows,readMeta));
        const flowRec = S.flowByCode?.get(s.code);

        const checkedAt=now;
        const timed=wash.originalFunds(flowRec,s.code,normalizedDay,checkedAt);
        const fl=timed||(!interactive&&wash.undatedResearchFunds(flowRec,s.code,normalizedDay,checkedAt));
        if(!fl||(!Number.isFinite(fl.today)||!Number.isFinite(fl.mainPct))&&
           !(Number.isFinite(fl.today)&&fl.today>2e6||Number.isFinite(fl.mainPct)&&fl.mainPct>0.8)){
          missing(s,'funds');return;
        }
        const original=wash.deepKey(null,null,flowRec);
        if(!timed)undatedFunds.add(s.code);
        const verify=timed?wash.originalFunds:wash.undatedResearchFunds;
        checks.push(()=>!!verify(flowRec,s.code,normalizedDay,checkedAt)&&original===wash.deepKey(null,null,flowRec));
        judged++;
        if (!(fl && (fl.today > 2e6 || fl.mainPct > 0.8))) return;   // ⛔ 核心前提：主力净流入未撤（大单在）；kt：3e6/1%→2e6/0.8% 适度放宽治池小
        keptFlow++;
        const w = washVsDistribute(tail, flowRec, day);   // kj：归属日传给 freshness 校验（周末数据=最后交易日，不判陈旧）
        const rw = relayWashOf(rows.slice(-120), day, { mktAvgPct, turnover: +s.turnover || 0, sectorHot: !!(_heat && _heat.hot), sectorZtN: _heat ? _heat.ztN : 0, capYi: s.floatCap / 1e8 });
        let signal = '', wScore = 0, wReasons = null, wStruct = null, wBreak = null;
        if (w.verdict === 'wash' || rw.verdict === 'relay-wash' || rw.verdict === 'probable') {   // kt：probable 也准入治池小
          signal = '洗盘';
          wScore = Math.max(w.score || 0, rw.score || 0);
          const wR = w.verdict === 'wash' ? (w.reasons || []).filter(r => r.side === 'wash').map(r => r.text) : [];
          const rR = (rw.reasons || []).filter(r => r.side === 'relay').slice(0, 3).map(r => r.text);
          wReasons = [...rR, ...wR].slice(0, 5);          // 中继模型证据排前面（用户短线口径优先）
          wStruct = { volRatio: rw.volRatio != null ? rw.volRatio : w.volRatio, aboveMa: w.aboveMa, maUp: w.maUp, rangePos: w.rangePos };
          wBreak = rw.breakout && rw.breakout.fired ? rw.breakout : null;   // 放量站上5/10日线=洗盘结束信号
        } else {
          const flowHist = S.flowHistory?.get(s.code);            // kq：近12日资金流（多日吸筹判定，惰性只在吸筹路径拉取）

          const acc = accumulateOf(tail, flowRec, day, { flowHist, capYi: s.floatCap / 1e8, turnover: +s.turnover || 0 });
          if (acc.verdict === 'accumulate') {
            signal = '吸筹'; wScore = acc.score;
            wReasons = (acc.reasons || []).filter(r => r.side === 'accumulate').map(r => r.text);
            wStruct = { volRatio: acc.volRatio, rangePos: acc.rangePos, upDnRatio: acc.upDnRatio };
          }
        }
        if (!signal) return;                              // 两道硬闸门都没过 → 不进池
        if (signal === '洗盘' && !_heat.hot && !panicDay) { nHeatTight++; return; }   // ko/kt：洗盘收紧热门（恐慌日放开避险）
        const _ak = aKillOf(tail);
        if (_ak) (wReasons = wReasons || []).push(`⚠️ 近10日 A杀形态：急涨 +${_ak.rise}% 后回撤 ${_ak.dd}%——上方套牢盘重，反弹空间受制`);
        const _chipAll = (typeof A.chipPeakOf === 'function') ? A.chipPeakOf(rows, {price: s.price, priceBasis: 'unadjusted', historicalPriceBasis: (S.klines.get(s.code)?.priceBasis||S.klines.get(s.code)?.adjust||null)}) : null;
        if (_chipAll) (wReasons = wReasons || []).push('🧱 筹码：' + _chipAll.chipText);
        const _volAll = (typeof A.volTenOf === 'function') ? A.volTenOf(rows) : null;
        if (_volAll) { (wReasons = wReasons || []).push('📊 十日量能：' + _volAll.text); if (_volAll.usable && _volAll.verdict === 'bad') wScore = Math.max(0, wScore - 2); }
        return {
          ...reviewSnapshotFields(s,S,now),
          ...(!timed?{canTrade:false,canNotify:false,researchOnly:true,baseAnalysisAllowed:false}:{}),
          washInputs:{code:s.code,price:s.price,pct:s.pct,turnover:s.turnover,amount:s.amount,floatCap:s.floatCap,
            bars:rows.length,firstDay:rows[0].date,lastDay:rows.at(-1).date,historyReceivedAt:readMeta.snapshot.receivedAt,
            signalId:repairSignal.signalId,checkedAt,flowAt:fl.sourceTimestamp??null,flowReceivedAt:fl.retrievedAt??null},
          code: s.code, name: s.name, price: +s.price || 0, pct: +s.pct || 0,
          score: wScore, signal, sector: _sec, sectorLabel: _heat ? _heat.short : '',
          mainPct: fl.mainPct != null ? fl.mainPct : null, mainInflow: fundsNumber(fl.today), flowSrc: fl.source || '',
          relayScore: rw.score || 0, breakout: wBreak || null, aKill: _ak,
          ...(wStruct || {}),
          reasons: wReasons || [], repairSignal,
        };

 }
 for(const stock of deepList){
  try{const row=judgeOne(stock);if(row)items.push(row);}
  catch{missing(stock,'error');}
 }
 if(!sectorsCurrent()||!batch.current()||!checks.every(check=>check()))return unavailable;
 items.sort((a,b)=>(b.score-a.score)||(b.mainInflow-a.mainInflow));
 const partial=gaps.size||stale.size||!S.coverageComplete;
 return {items,status:partial?'partial':'complete',missing:partial?unavailable.missing:[],validUntil,judged};
}
module.exports={evaluateWash};
