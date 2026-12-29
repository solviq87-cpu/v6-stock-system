'use strict';
// Original _shortline.js scoring without provider requests.
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {nextDay,tradeDay}=require('../core/learning-outcome-integrity');
const {BASE_QUOTE_MAX_AGE_MS}=require('../core/quote-observation-view');
const {visibleUntil,archiveUntil,shortlineBinding,rowObservation,watchShortline}=require('../core/shortline-screening-receipt');
const {sameResearchBatch}=require('../core/market-research-context');
const {sealTime}=require('../core/shortline-structure');
/**
 * 计算强势股正反馈率：昨日涨停股中今日仍涨停的比例（真实赚钱效应）。
 * @param {Array} todayPool 今日涨停池
 * @param {Array} yesterdayPool 昨日涨停池
 * @returns {number|null} 0~1，判不出返回 null（不硬判）
 */
function strongPositiveRate(todayPool, yesterdayPool) {
  if (!Array.isArray(todayPool) || !Array.isArray(yesterdayPool)) return null;
  if (!yesterdayPool.length) return null;
  const todayCodes = new Set(todayPool.map(z => z.code));
  let positive = 0;
  for (const z of yesterdayPool) {
    if (todayCodes.has(z.code)) positive++;
  }
  return positive / yesterdayPool.length;
}

/**
 * 情绪周期定位（120天回测验证：修复期次日55%涨/亢奋期42%涨）。
 * @param {number|null} sp 强势股正反馈率
 * @param {number} limitDown 今日跌停数
 */
function sentimentCycle(sp, limitDown) {
  if (sp == null) {
    if (limitDown >= 20) return { stage: "冰点/退潮", advice: "谨慎", tone: "bad" };
    return { stage: "震荡/观察", advice: "观察", tone: "warn" };
  }
  if (sp >= 0.25) return { stage: "亢奋期", advice: "回避/减仓（追高风险大）", tone: "bad" };
  if (sp >= 0.10) return { stage: "修复期", advice: "可做（赚钱效应温和恢复）", tone: "good" };
  return { stage: "冰点期", advice: "谨慎（赚钱效应弱）", tone: "warn" };
}

/**
 * 趋势择时：指数是否站上20日线（弱择时，回测验证最优的市场过滤器）。
 * @param {Array} idxKlines 指数日K线（升序）
 */
function trendTiming(idxKlines) {
  if (!Array.isArray(idxKlines) || idxKlines.length < 21) return { pass: null, note: "指数数据不足" };
  const closes = idxKlines.map(k => k.close);
  const ma20 = closes.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const last = closes[closes.length - 1];
  return {
    pass: last > ma20,
    last, ma20: +ma20.toFixed(2),
    note: last > ma20 ? "指数站上20日线" : "指数在20日线下方（弱势）",
  };
}

/**
 * 短线候选股：复用精选池，叠加亢奋期高位股回避。
 * @param {Object} S 全局状态
 * @param {string} stage 情绪周期阶段
 */
function shortlineBoards(row,q,day,finishedAt){
  // Use only this quote's reviewed count. A previous close or a rolling
  // N-day statistic cannot establish the current consecutive-board height.
  const proof=row.boardRiskEvidence;
  const values=[row.boards,row.lianban].filter(v=>v!=null);
  if(proof?.schemaVersion===1&&proof.code===q.code&&Array.isArray(proof.evidence)&&
     Number.isSafeInteger(proof.reviewedAt)&&proof.reviewedAt>=q.receivedAt&&proof.reviewedAt<=finishedAt){
    for(const e of proof.evidence){
      if(e?.basis==='same-original-quote-limitUpCount'&&e.tradeDate===day&&e.source===q.quoteSource&&
        e.sourceObservedAt===q.quoteAt&&e.knownAt===q.receivedAt&&e.atLeast===false&&
        q.streakCont!==false&&e.consecutiveLimitUps===q.limitUpCount)values.push(e.consecutiveLimitUps);
    }
  }
  const value=values[0];
  return Number.isSafeInteger(value)&&value>=0&&values.every(v=>v===value)?value:null;
}
function shortlineCandidates(S,stage,day,now,stageUntil){
  const receipt=S.candidateScanReceipt;
  const primary=Array.isArray(S.candidatePool)&&S.candidatePool.length;
  const pool=primary?S.candidatePool:S.preselect?.items;
  const binding=primary?receipt:S.preselect;
  const result={candidates:[],excluded:null,unjudged:null,source:null,bound:false};
  const bindingUntil=shortlineBinding(S,pool,binding,day,now);
  if(bindingUntil==null)return result;
  const quotes=new Map();
  for(const q of S.stocks)if(q?.code)quotes.set(q.code,quotes.has(q.code)?null:q);
  const seen=new Set(),duplicates=new Set();
  for(const row of pool){
    if(seen.has(row?.code))duplicates.add(row?.code);
    seen.add(row?.code);
  }
  Object.assign(result,{bound:true,submitted:pool.length,qualified:0,truncated:0,excluded:0,unjudged:0,source:primary?'candidatePool':'preselect'});
  result.snapshotVersion=S.stocksVersion;
  result.stockSnapshotAt=S.stocksAt;
  result.finishedAt=binding.finishedAt;
  result.validUntil=Math.min(bindingUntil,stageUntil??Infinity);
  result.reasons={};
  const heightExclusions=[];
  const skip=(reason,key='unjudged')=>{
    result[key]++;
    result.reasons[reason]=(result.reasons[reason]||0)+1;
  };
  for(const [index,row] of pool.entries()){
    const q=quotes.get(row?.code);
    if(!q||typeof q.code!=='string'||!/^\d{6}$/.test(q.code)||duplicates.has(q.code)){
      skip('identity');continue;
    }
    const observation=rowObservation(q,row,binding,day,now);
    if(observation.reason){skip(observation.reason);continue;}
    // All adjudicated candidates affect the counts, including those not
    // returned after ranking. A ten-row page cannot extend the receipt.
    result.validUntil=Math.min(result.validUntil,observation.validUntil);
    const boards=shortlineBoards(row,q,day,binding.finishedAt);
    if(stage==='亢奋期'||stage==null){
      if(boards==null||stage==null&&boards>=3){skip('board');continue;}
      if(boards>=3){
        heightExclusions.push({code:q.code,originalRank:index+1,boards,tradeDate:day,evidenceAt:binding.finishedAt,
          quoteSource:q.quoteSource,quoteAt:q.quoteAt,receivedAt:q.receivedAt,
          validUntil:Math.min(observation.validUntil,bindingUntil,stageUntil??Infinity)});
        skip('height','excluded');continue;
      }
    }
    result.qualified++;
    if(result.candidates.length>=10){
      result.truncated++;
      (result.omittedRanks??=[]).push(index+1);
      continue;
    }
    result.candidates.push({evidenceAt:binding.finishedAt,originalRank:index+1,shortlineSource:result.source,
      validUntil:Math.min(observation.validUntil,bindingUntil,stageUntil??Infinity),code:q.code,name:q.name,price:q.price,pct:q.pct,
      quoteAt:q.quoteAt,receivedAt:q.receivedAt,quoteSource:q.quoteSource,tradeDate:day,boards,
      score:Number.isFinite(row.score)?row.score:null,prob:Number.isFinite(row.prob)?row.prob:null,
      sector:row.sector||row.industry||'',reason:row.reason||row.why||(Array.isArray(row.paths)?row.paths.filter(x=>typeof x==='string').join('、'):''),
      canNotify:false,canTrade:false,selectionRisk:'短线研究观察，需独立核价和风险复核。'});
  }
  // Only the submitted list is covered. An empty upstream list, risk
  // uncertainty or a partial assessment does not certify a zero.
  if(heightExclusions.length===pool.length&&stage==='亢奋期'&&
     (binding.evidenceMissing==null||binding.evidenceMissing===0))result.heightExclusions=heightExclusions;
  return result;
}

function shortlineResult(S,day,prior,packet,now){
  const book=packet?.pool?.value,seal=book?.sealed;
  const validClock=t=>Number.isSafeInteger(t)&&t<=now&&now-t<=BASE_QUOTE_MAX_AGE_MS&&aShareCalendarDate(t)===day;
  const rows=seal?.records;
  const poolAt=packet?.pool?.receivedAt;
  const poolUntil=validClock(poolAt)&&Array.isArray(rows)?visibleUntil([packet.pool,book,seal,...rows],day,poolAt,now):null;
  const aligned=poolUntil!=null&&seal?.complete===true&&seal.tradeDate===day&&
    seal.scope==='同花顺沪深主板、创业板和科创板池'&&seal.source==='同花顺涨停聚焦'&&
    Array.isArray(rows)&&rows.length>0&&rows.length===seal.totalCount&&sameResearchBatch(packet.pool,book,seal,...rows)&&
    rows.every(x=>typeof x.symbol==='string'&&/^\d{6}$/.test(x.symbol)&&
      /^\d{2}:\d{2}:\d{2}$/.test(x.lastSealTime)&&sealTime(x.lastSealTime)===x.lastSealTime&&
      (x.firstSealTime==null||typeof x.firstSealTime==='string'&&sealTime(x.firstSealTime)===x.firstSealTime&&x.firstSealTime<=x.lastSealTime)&&
      Date.parse(day+'T'+x.lastSealTime+'+08:00')<=packet.pool.receivedAt)&&
    new Set(rows.map(x=>x.symbol)).size===rows.length;
  const priorUntil=prior&&tradeDay(prior.day)?archiveUntil([prior],prior.day,now):null;
  const matched=aligned&&priorUntil!=null&&nextDay(prior.day)===day&&prior.source===seal.source&&prior.scope===seal.scope&&
    typeof prior.sha256==='string'&&/^[a-f0-9]{64}$/.test(prior.sha256)&&
    Number.isSafeInteger(prior.knownAt)&&prior.knownAt>=Date.parse(prior.day+'T15:10:00+08:00')&&prior.knownAt<=now&&Array.isArray(prior.codes)&&prior.codes.length>0&&
    prior.codes.every(code=>typeof code==='string'&&/^\d{6}$/.test(code))&&new Set(prior.codes).size===prior.codes.length;
  const common=matched?prior.codes.filter(code=>rows.some(x=>x.symbol===code)):[];
  const rate=matched?strongPositiveRate(rows.map(x=>({code:x.symbol})),prior.codes.map(code=>({code}))):null;
  const down=aligned&&Number.isSafeInteger(book.down)&&book.down>=0?book.down:null;
  const cycle=rate!=null||down>=20?sentimentCycle(rate,down):{stage:null,advice:'缺同口径封板池，周期待核验',tone:'warn'};
  const index=packet?.index,indexAt=index?.receivedAt;
  const bars=Array.isArray(index?.value)?index.value.slice(-21):null;
  // A day-labelled bar may have been delivered later. Bound all declared
  // observations by the original index receipt, never by the UI clock.
  const indexEvidence=row=>row&&archiveUntil([row],row.date,indexAt)!=null&&
    (row.sourceAt==null||Number.isSafeInteger(row.sourceAt)&&row.sourceAt>0&&row.sourceAt<=indexAt);

  const indexReady=['tencent-index','sina-index'].includes(index?.source)&&validClock(indexAt)&&
    visibleUntil([index],day,indexAt,now)!=null&&
    (index.sourceAt==null||Number.isSafeInteger(index.sourceAt)&&index.sourceAt>0&&index.sourceAt<=indexAt)&&
    bars?.length===21&&bars.at(-1)?.date===day&&
    bars.every((r,i)=>indexEvidence(r)&&Number.isFinite(r.close)&&r.close>0&&tradeDay(r.date)&&(!i||nextDay(bars[i-1].date)===r.date));
  const timing=indexReady?{...trendTiming(bars),through:day,source:packet.index.source,receivedAt:packet.index.receivedAt,
    observations:bars.map(({date,close})=>({date,close}))}:
    {pass:null,note:'未取得连续至今日的上证指数日线'};
  const stageUntil=aligned?Math.min(poolUntil,matched?priorUntil:Infinity,poolAt+BASE_QUOTE_MAX_AGE_MS):null;
  const {candidates,...screening}=shortlineCandidates(S,cycle.stage,day,now,stageUntil);
  const zero=matched&&screening.heightExclusions?.length>0;
  return {strongPositiveRate:rate,cycle,timing,candidates,screening,generatedAt:now,
    snapshotDay:day.replaceAll('-',''),completeForScope:zero,canNotify:false,canTrade:false,liveCertified:false,
    ...(zero?{scope:'shortline-published-candidates',ran:true,judged:true,totalScanned:screening.submitted,count:0,zeroHitsVerified:true}:{}),
    evidence:matched?{source:seal.source,scope:seal.scope,day,priorDay:prior.day,priorCount:prior.codes.length,
      currentCount:rows.length,continued:common,down,receivedAt:packet.pool.receivedAt,
      priorKnownAt:prior.knownAt,archiveHash:prior.sha256}:null,sourceErrors:[...(packet?.errors||[]),
      ...(!aligned?[{source:'ths',reason:!book?'current-pool-unavailable':'current-pool-invalid'}]:[]),
      ...(!prior?[{source:'archive',reason:'previous-pool-unavailable'}]:aligned&&!matched?[{source:'archive',reason:'scope-mismatch'}]:[]),
      ...(!indexReady?[{source:'sh000001',reason:'index-window-incomplete'}]:[])],
    note:screening.bound?'来自同批研究候选，未认证交易信号。':'没有可核对的同批精选或预选记录，入选数量待核验。'};
}

module.exports={shortlineResult,strongPositiveRate,sentimentCycle,trendTiming};
