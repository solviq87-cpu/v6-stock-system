'use strict';
// f70ee237 server.js 2194, 23118–23266, 23341–23486. Keep the two
// original point adjustments and output caps distinct. State, clock,
// eligibility trace and model calibration are scoped to this scan.
const A=require('../../analysis');
const OvernightGapRisk=require('../core/overnight-gap-risk-evaluation');
const {classifySectorRoles,themeStrengthOf,isMainlineStock}=require('./relay-theme');
const {researchFundsFields,overnightGapRiskOf,annotateSignalConditions}=require('./relay-factors');
const ZT_INFER_PUSH_PROB = 55;        // 一进二 / 连板 的「涨停推断」推送阈值（概率刻度 15~92，≥55 才推）
function scanYiEr(state,trace,fusedProb,now) {
  const historical=state.historicalOnly===true;
  const ztAll = state.ztPool || [];
  // ⛔ jn 轮（2026-10-21）：涨停池是市场真相口径，含 ST 封板股（东财/同花顺接口侧都按名排除 ST，
  //    靠 deriveLimitUpMissed 从全A快照补）；但推荐侧维持 jj 轮既定口径 —— ST 不进选股/推送
  //    （与 scanZtPre 同款理由：风险警示股的形态与次日连板规律不适用于本模型）。
  const pool = ztAll.filter(z => z.limitUpCount === 1 && z.streakCont !== false && !A.isJunkName(z.name));
  if (!pool.length) return [];
  const beta = state.beta;
  const marketMood = (beta != null && beta <= -1.5) ? -4 : (beta != null && beta >= 1.5) ? 3 : 0;
  const out = [];
  for (const z of pool) {
    const k = state.klines.get(z.code);
    if(trace&&!k){trace.set(z.code,{status:'unknown',reason:'缺少同股同日可比日线'});continue;}
    const flags = k && k.rows ? A.reviewFlags(k.rows, z.price) : null;
    const sectorZT = (state.ztBySector[z.sector] || []).length;
    // Keep the model’s finite fallback private. Evidence requires a reported numerator and valid denominator.
    const _amt = Number(z.amount), _seal = Number(z.sealAmount);
    const _sr = _amt > 0 ? _seal / _amt : 0;
    const sealRatio = isFinite(_sr) ? Math.min(_sr, 1.5) : 0;
    const observedSeal = Number.isFinite(z.sealAmount)&&_seal>=0?_seal:null;
    const observedRatio = observedSeal!=null&&Number.isFinite(z.amount)&&_amt>0?sealRatio:null;
    // gm 轮：封单强度比 = 封单额/流通市值（%）—— 打板第一因子，模型内已计入，这里只作依据展示
    const _fcN = Number(z.floatCap);
    const sealStrength = (_fcN > 0 && observedSeal!=null) ? +(_seal / _fcN * 100).toFixed(2) : null;
    let prob = A.nextDayLimitProb({
      limitUpCount: 1, sealRatio, sealStrength, breakCount: z.breakCount ?? null, firstSeal: z.firstSeal || null,
      sectorZT, turnover: z.turnover, aboveMa5: flags ? flags.aboveMa5 : false,
      // gq 轮（I6/M4/V13 市值分档 + I7 位置分档实证后接入）：单位亿；缺 floatCap 传 0 = 不判
      capYi: (Number(z.floatCap) || 0) / 1e8,
      rangePos: flags ? flags.rangePos : null,
      // gr 轮（缩量/市场极热/断板反包三因子实证后接入）：缺数据传 null/0 = 不判
      volRatio: flags ? flags.volRatio : null,
      brkEngulf: flags ? flags.brkEngulf : false,
      mktUpRatio: (state.breadth && state.breadth.upRatio) || null,
      gapUp: flags ? flags.gapUp : null,
      sigDate: flags ? flags.sigDate : null,
      // hf 轮（P11 CCI(14) 实证接入）：缺 kline/flags → null = 不判（落在 50~150 中间档不加不减）
      cci: flags ? flags.cci : null
    });
    const why = [];
    // gm 轮：封单强度比依据（强弱阈值来自实测：>0.5% 强板 / <0.3% 弱板）
    if (sealStrength >= 0.5) why.push('封单强度' + sealStrength + '%·强板');
    else if (sealStrength > 0 && sealStrength < 0.3) why.push('封单强度' + sealStrength + '%·弱板');
    if (z.breakCount === 0) { prob += 8; why.push('硬板无开板'); }
    if (observedSeal >= 1e8) { prob += 6; why.push('封单超1亿'); }
    else if (observedSeal >= 5e7) { prob += 3; why.push('封单超5000万'); }
    const ztArr = state.ztBySector[z.sector] || [];
    const roles = classifySectorRoles(ztArr);
    const role = roles.map.get(z.code);
    if (role === 'leader') { prob += 5; why.push('板块龙头'); }
    else if (role === 'deputy') { prob += 4; why.push('板块龙二'); }
    else if (role === 'mid') { prob += 2; why.push('板块中军'); }
    // gq 轮：市值分档的概率影响已由 nextDayLimitProb 统一计入（≥100亿 -0.5z / ≥500亿 -1.0z，
    //   实测涨停日切片：<100亿 29.5% vs 100-500亿 20.0% vs ≥500亿 13.4%）——
    //   这里只出依据、不再本地加减分，否则同一个因子在模型和本地各罚一次（双重计数）。
    const fc = z.floatCap || 0;
    if (fc >= 5e10) why.push('大盘折价(≥500亿)');
    else if (fc >= 1e10) why.push('偏大盘(≥100亿)');
    else if (fc > 0 && fc < 5e9) why.push('小盘(<50亿)');
    // gq 轮（I7）：中位（半山腰反抽板）是实证最弱档（16.4% vs 顶部 28.2%），模型已罚，这里只出依据
    const _rp2 = flags ? flags.rangePos : null;
    if (_rp2 != null && _rp2 >= 30 && _rp2 <= 70) why.push('半山腰(20日中位)');
    else if (_rp2 != null && _rp2 > 70) why.push('20日新高');
    // hf 轮（P11 CCI(14) 实证接入）：概率影响已由 nextDayLimitProb 统一计入（>150 +0.1z / ≤50 -0.2z，
    //   实测 >150 次日触板 40.1% vs ≤50 31.8%）—— 这里只出依据、不再本地加减分，避免同一因子双重计数
    const _cciY = flags ? flags.cci : null;
    if (_cciY != null && _cciY > 150) why.push('CCI' + _cciY + '·强势');
    else if (_cciY != null && _cciY <= 50) why.push('CCI' + _cciY + '·弱势');
    const to = Number.isFinite(z.turnover) && z.turnover >= 0 ? z.turnover : null;
    if (to >= 3 && to <= 15) { prob += 3; why.push('换手适中'); }
    else if (to > 25) { prob -= 4; why.push('换手过高'); }
    else if (to > 0 && to < 2) { prob -= 2; why.push('换手过低'); }
    if (marketMood !== 0) { prob += marketMood; why.push(marketMood > 0 ? '市场情绪积极' : '市场情绪谨慎'); }
    // ⛔ secPct/secInflow 原依赖 state.sectors（东财BK涨幅榜）与 ztPool 题材名匹配，
    //    实测 20 个题材只有 2 个能对上 → 这两项恒不触发，属死代码。
    //    改为主线聚合资金（secStrength.inflowSum），见下方主线强度段。
    if (sectorZT >= 5) { prob += 4; why.push('板块效应强'); }
    else if (sectorZT >= 3) { prob += 2; why.push('板块热度尚可'); }
    if (_amt >= 5e8) { prob += 2; why.push('个股高活跃'); }
    const snap = state.stockIndex?.get(z.code)??(state.stocks || []).find(s => s.code === z.code);
    const _funds = researchFundsFields(snap,now,z.researchEvidence?.tradeDate||state.ztDay||null);
    const _mainPct = _funds.mainPct;
    if (snap && _funds.fundsScoreEligible && _mainPct > 0) { prob += 2; why.push('供应商资金占比正向'); }
    // Positive news classification does not change the probability estimate.
    // ⛔ 主线强度接入（2026-10-08 重构）：主线强则票强，主线弱则个体难独活
    //    按主线聚合统计，不再被「电池/电池技术/储能概念/锂电池概念」多个板块名拆散
    const secStrength = themeStrengthOf(z,{state,now,closedDay:historical?state.ztDay:null});
    // ⛔ ge 轮：主流板块硬闸门（用户要求「有依据、基于主流板块、不瞎推」）
    //    弱主线的 −3 分软惩罚不够，改成硬门槛：非主流板直接落选，不在主流里不接力。
    const _ml = isMainlineStock(z, secStrength,state);
    if (!_ml.ok) {
      trace?.set(z.code,{status:secStrength.incomplete?'unknown':'excluded',reason:_ml.reason});
      continue;
    }
    if (secStrength.score >= 60) { prob += 4; why.push(`${secStrength.theme}主线强度${secStrength.score}·强`); }
    else if (secStrength.score >= 40) { prob += 1; why.push(`${secStrength.theme}主线强度${secStrength.score}·中`); }
    // ⛔ 弱主线已被上面的 isMainlineStock 硬闸门挡掉（continue 在前），到这里的都是强/中
    if (secStrength.inflowSum >= 1e8) { prob += 2; why.push('主线资金涌入'); }
    why.push('主流·' + _ml.reason);   // ge 轮：把"为什么推它"写在依据里，不瞎推
    prob = Math.max(15, Math.min(92, Math.round(prob)));
    const _ogr=overnightGapRiskOf(z,flags,state,historical,undefined,undefined,now);
    if(OvernightGapRisk.riskOverridesOpportunity(_ogr)){
     trace?.set(z.code,{status:'excluded',score:prob,reason:'独立次日低开风险否决'});
     continue;
    }
    const _fz = fusedProb(z.code, z.name, k.rows, 'yier', prob,undefined,historical);
    const useProb = _fz.prob;
    if (!Number.isFinite(useProb)||useProb < ZT_INFER_PUSH_PROB) {
      trace?.set(z.code,Number.isFinite(useProb)?{status:'excluded',score:useProb,reason:'未达原排序门槛'}:
        {status:'unknown',reason:'模型未返回有效排序值'});
      continue;
    }
    trace?.set(z.code,{status:'capped',score:useProb,reason:'达到门槛，未进入原榜展示名额'});
    // CONDITION_EVIDENCE_BEGIN
    const conditionMetadata={};
    annotateSignalConditions(conditionMetadata,'scanYiEr',[
      ['first-board','原首板分组',z.limitUpCount,1,'==='],['mainline','原主线判断',Number(_ml.ok),1,'==='],
      ['ranking-floor','实际研究排序门',useProb,ZT_INFER_PUSH_PROB,'>=']],
      ['NEXT_DAY_LIMIT_REVIEW_FLAGS_MAINLINE_AND_ROLE_INTERNALS_NOT_EXPANDED','NEWS_SUPPORT_AND_HISTORY_POINT_IN_TIME_NOT_FULLY_FROZEN'],
      {rawBoard:{limitUpCount:z.limitUpCount,amount:z.amount,sealAmount:z.sealAmount,floatCap:z.floatCap,turnover:z.turnover,breakCount:z.breakCount,firstSeal:z.firstSeal},
        evaluationBars:k?.rows||null,sealRatio:observedRatio,sealStrength,flags,beta,marketMood,sectorZT,role:role||null,mainFlowInput:_funds,
        secStrength,mainlineDecision:_ml,modelAfterLocalAdjustments:prob,ranking:_fz,
        scoreBranchThresholds:{noBreak:0,seal:[5e7,1e8],turnover:[2,3,15,25],sectorCount:[3,5],amount:5e8,mainPercent:0,themeScore:[40,60],themeInflow:1e8}},now);
    // CONDITION_EVIDENCE_END
    out.push({
      // ⛔ 复盘模块加固（2026-10-28）：同一类炸点（pct 缺失抛 TypeError）在这两处卡片构建器里
      //    也有 —— 虽然外面有 try 兜底（只丢这一张卡、不丢整条复盘），但用户侧就是「卡片突然空了」，
      //    服务端只留一行 console。判不出就显式 null（前端 sign(null) 显示 '-'），绝不拿 0 冒充。
      code: z.code, name: z.name, price: z.price, level: 1, targetLevel: 2,
      pct: (z.pct != null && isFinite(Number(z.pct))) ? +Number(z.pct).toFixed(1) : null,
      sector: z.sector, sectorZT, sealRatio: observedRatio==null?null:+observedRatio.toFixed(2), sealStrength,
      breakCount: z.breakCount ?? null, sealAmount: observedSeal,
      turnover: z.turnover ?? null, floatCap: z.floatCap ?? null, role: role ?? null,
      ..._funds,
      prob, fused: useProb, delta: _fz.delta, src: _fz.src || '',
      probKind: _fz.modelKind, fusedKind: _fz.valueKind, eventTarget: _fz.target, calibrationCertified: false, _fz,
      researchEvidence: require('../core/recommendation-evidence-review').projectResearchEvidence(z,z.researchEvidence,now),
      why: why.join('·') || '首板基础分',
      // CONDITION_EVIDENCE_BEGIN
      ...conditionMetadata,overnightRisk:_ogr,
      // CONDITION_EVIDENCE_END
      sectorStrength: secStrength,
      mainline: true, mainlineBasis: _ml.reason,   // ge 轮：主流板块闸门依据（前端显「主流板块」徽标）
    });
  }
  out.sort((a, b) => b.fused - a.fused || String(a.code).localeCompare(String(b.code)));
  return out.slice(0, 8);   // ⛔ 2026-10-09：候选扩到8（原5），面板卡片与推送都能多覆盖几只一进二
}
function scanLianbanRelay(state,trace,fusedProb,now) {
  const historical=state.historicalOnly===true;
  const ztAll = state.ztPool || [];
  const knownHeights = ztAll.filter(z=>Number.isSafeInteger(z.limitUpCount)&&z.limitUpCount>0&&z.streakCont!==false).map(z=>z.limitUpCount);
  const observedMax = knownHeights.length ? Math.max(...knownHeights) : null;
  const maxLb = knownHeights.length === ztAll.length ? observedMax : null;
  const beta = state.beta;
  const marketMood = (beta != null && beta <= -1.5) ? -4 : (beta != null && beta >= 1.5) ? 3 : 0;
  const out = [];
  for (const level of [2, 3]) {
    const pool = ztAll.filter(z => z.limitUpCount === level && z.streakCont !== false && !A.isJunkName(z.name));   // jn 轮：ST 只进池不进推荐（同 scanYiEr）
    if (!pool.length) continue;
    for (const z of pool) {
      const k = state.klines.get(z.code);
      if(trace&&!k){trace.set(z.code,{status:'unknown',reason:'缺少同股同日可比日线'});continue;}
      const flags = k && k.rows ? A.reviewFlags(k.rows, z.price) : null;
      const sectorZT = (state.ztBySector[z.sector] || []).length;
      // Keep the model’s finite fallback private. Evidence requires a reported numerator and valid denominator.
      const _amt = Number(z.amount), _seal = Number(z.sealAmount);
      const _sr = _amt > 0 ? _seal / _amt : 0;
      const sealRatio = isFinite(_sr) ? Math.min(_sr, 1.5) : 0;
      const observedSeal = Number.isFinite(z.sealAmount)&&_seal>=0?_seal:null;
      const observedRatio = observedSeal!=null&&Number.isFinite(z.amount)&&_amt>0?sealRatio:null;
      // gm 轮：封单强度比 = 封单额/流通市值（%）—— 打板第一因子，模型内已计入，这里只作依据展示
      const _fcN = Number(z.floatCap);
      const sealStrength = (_fcN > 0 && observedSeal!=null) ? +(_seal / _fcN * 100).toFixed(2) : null;
      let prob = A.nextDayLimitProb({
        limitUpCount: level, sealRatio, sealStrength, breakCount: z.breakCount ?? null, firstSeal: z.firstSeal || null,
        sectorZT, turnover: z.turnover, aboveMa5: flags ? flags.aboveMa5 : false,
        // gq 轮（I6/M4/V13 市值分档 + I7 位置分档实证后接入）：单位亿；缺 floatCap 传 0 = 不判
        capYi: (Number(z.floatCap) || 0) / 1e8,
        rangePos: flags ? flags.rangePos : null,
        // gr 轮（缩量/市场极热/断板反包三因子实证后接入）：缺数据传 null/0 = 不判
        volRatio: flags ? flags.volRatio : null,
        brkEngulf: flags ? flags.brkEngulf : false,
        mktUpRatio: (state.breadth && state.breadth.upRatio) || null,
        gapUp: flags ? flags.gapUp : null,
        sigDate: flags ? flags.sigDate : null,
        // hf 轮（P11 CCI(14) 实证接入）：缺 kline/flags → null = 不判（落在 50~150 中间档不加不减）
        cci: flags ? flags.cci : null
      });
      prob -= (level - 1) * 3; // 连板越高自然衰减
      const why = [];
      if (z.breakCount === 0) { prob += 6; why.push('硬板'); }
      if (observedSeal >= 1e8) { prob += 4; why.push('封单超1亿'); }
      // gm 轮：封单强度比依据（强弱阈值来自实测：>0.5% 强板 / <0.3% 弱板；概率影响已在模型内，这里不重复加减）
      if (sealStrength >= 0.5) why.push('封单强度' + sealStrength + '%·强板');
      else if (sealStrength > 0 && sealStrength < 0.3) why.push('封单强度' + sealStrength + '%·弱板');
      const ztArr = state.ztBySector[z.sector] || [];
      const roles = classifySectorRoles(ztArr);
      const role = roles.map.get(z.code);
      if (role === 'leader') { prob += 4; why.push('龙头'); }
      else if (role === 'deputy') { prob += 3; why.push('龙二'); }
      // gq 轮：市值分档的概率影响已由 nextDayLimitProb 统一计入（≥100亿 -0.5z / ≥500亿 -1.0z）——
      //   与一进二同款改法：本地只出依据不加减分，避免同一因子双重计数
      const fc = z.floatCap || 0;
      if (fc >= 5e10) why.push('大盘折价(≥500亿)');
      else if (fc >= 1e10) why.push('偏大盘(≥100亿)');
      else if (fc > 0 && fc < 5e9) why.push('小盘(<50亿)');
      // gq 轮（I7）：中位（半山腰反抽板）实证最弱档，模型已罚，这里只出依据
    const _rp3 = flags ? flags.rangePos : null;
    if (_rp3 != null && _rp3 >= 30 && _rp3 <= 70) why.push('半山腰(20日中位)');
    else if (_rp3 != null && _rp3 > 70) why.push('20日新高');
    // hf 轮（P11 CCI(14) 实证接入）：概率影响已在模型内，这里只出依据（同一因子不双重计数）
    const _cciL = flags ? flags.cci : null;
    if (_cciL != null && _cciL > 150) why.push('CCI' + _cciL + '·强势');
    else if (_cciL != null && _cciL <= 50) why.push('CCI' + _cciL + '·弱势');
      const to = Number.isFinite(z.turnover) && z.turnover >= 0 ? z.turnover : null;
      if (to >= 3 && to <= 15) { prob += 2; why.push('换手适中'); }
      else if (to > 25) { prob -= 3; why.push('换手过高'); }
      if (marketMood !== 0) { prob += marketMood; why.push(marketMood > 0 ? '情绪积极' : '情绪谨慎'); }
      // ⛔ 同理：secPct/secInflow 依赖的 state.sectors 与题材名对不上，恒不触发 → 改为主线聚合资金
      if (sectorZT >= 5) { prob += 3; why.push('板块强'); }
      if (_amt >= 5e8) { prob += 2; why.push('高活跃'); }
      const snap = state.stockIndex?.get(z.code)??(state.stocks || []).find(s => s.code === z.code);
      const _funds = researchFundsFields(snap,now,z.researchEvidence?.tradeDate||state.ztDay||null);
      const _mainPct = _funds.mainPct;
      if (snap && _funds.fundsScoreEligible && _mainPct > 0) { prob += 2; why.push('供应商资金占比正向'); }
      // Positive news classification does not change the probability estimate.
      if (level >= 3 && observedMax < 7) { prob -= 10; why.push(maxLb===null?'已知板位未达7板·谨慎':'高度不足·谨慎'); }
      if (level >= 3 && maxLb===null) why.push('市场最高板待核验·仅研究');
      // ⛔ 主线强度接入（2026-10-08 重构）：按主线聚合，不再被多个板块名拆散
      const secStrength = themeStrengthOf(z,{state,now,closedDay:historical?state.ztDay:null});
      // ⛔ ge 轮：主流板块硬闸门（用户要求「有依据、基于主流板块、不瞎推」）
      //    二进三本就吃板块联动，非主流板的票更要拦掉，否则就是瞎接力。
      const _ml = isMainlineStock(z, secStrength,state);
      if (!_ml.ok) {
        trace?.set(z.code,{status:secStrength.incomplete?'unknown':'excluded',reason:_ml.reason});
        continue;
      }
      if (secStrength.score >= 60) { prob += 3; why.push(`${secStrength.theme}主线强度${secStrength.score}·强`); }
      else if (secStrength.score >= 40) { prob += 1; why.push(`${secStrength.theme}主线强度${secStrength.score}·中`); }
      // ⛔ 弱主线已被上面的 isMainlineStock 硬闸门挡掉（continue 在前），到这里的都是强/中
      if (secStrength.inflowSum >= 1e8) { prob += 2; why.push('主线资金涌入'); }
      why.push('主流·' + _ml.reason);   // ge 轮：把"为什么推它"写在依据里，不瞎推
      prob = Math.max(15, Math.min(92, Math.round(prob)));
      const _ogrL=overnightGapRiskOf(z,flags,state,historical,undefined,undefined,now);
      if(OvernightGapRisk.riskOverridesOpportunity(_ogrL)){
       trace?.set(z.code,{status:'excluded',score:prob,reason:'独立次日低开风险否决'});
       continue;
      }
      const _fz = fusedProb(z.code, z.name, k.rows, 'lianban', prob,undefined,historical);
      const useProb = _fz.prob;
      if (!Number.isFinite(useProb)||useProb < ZT_INFER_PUSH_PROB) {
        trace?.set(z.code,Number.isFinite(useProb)?{status:'excluded',score:useProb,reason:'未达原排序门槛'}:
          {status:'unknown',reason:'模型未返回有效排序值'});
        continue;
      }
      trace?.set(z.code,{status:'capped',score:useProb,reason:'达到门槛，未进入原榜展示名额'});
        // CONDITION_EVIDENCE_BEGIN
      const conditionMetadata={};
      annotateSignalConditions(conditionMetadata,'scanLianbanRelay',[
        ['board-level','原连板分组',z.limitUpCount,level,'==='],['mainline','原主线判断',Number(_ml.ok),1,'==='],
        ['ranking-floor','实际研究排序门',useProb,ZT_INFER_PUSH_PROB,'>=']],
        ['NEXT_DAY_LIMIT_REVIEW_FLAGS_MAINLINE_AND_ROLE_INTERNALS_NOT_EXPANDED','NEWS_SUPPORT_AND_HISTORY_POINT_IN_TIME_NOT_FULLY_FROZEN'],
        {level,maxLb,rawBoard:{limitUpCount:z.limitUpCount,amount:z.amount,sealAmount:z.sealAmount,floatCap:z.floatCap,turnover:z.turnover,breakCount:z.breakCount,firstSeal:z.firstSeal},
          evaluationBars:k?.rows||null,sealRatio:observedRatio,sealStrength,flags,beta,marketMood,sectorZT,role:role||null,mainFlowInput:_funds,
          secStrength,mainlineDecision:_ml,modelAfterLocalAdjustments:prob,ranking:_fz,
          scoreBranchThresholds:{noBreak:0,seal:1e8,turnover:[3,15,25],sectorCount:5,amount:5e8,mainPercent:0,marketHeight:7,themeScore:[40,60],themeInflow:1e8}},now);
      // CONDITION_EVIDENCE_END
      out.push({
        // ⛔ 复盘模块加固（2026-10-28）：同一类炸点（pct 缺失抛 TypeError）在这两处卡片构建器里
      //    也有 —— 虽然外面有 try 兜底（只丢这一张卡、不丢整条复盘），但用户侧就是「卡片突然空了」，
      //    服务端只留一行 console。判不出就显式 null（前端 sign(null) 显示 '-'），绝不拿 0 冒充。
      code: z.code, name: z.name, price: z.price,
      pct: (z.pct != null && isFinite(Number(z.pct))) ? +Number(z.pct).toFixed(1) : null,
        sector: z.sector, sectorZT, sealRatio: observedRatio==null?null:+observedRatio.toFixed(2), sealStrength,
        breakCount: z.breakCount ?? null, sealAmount: observedSeal,
        turnover: z.turnover ?? null, floatCap: z.floatCap ?? null, role: role ?? null,
        ..._funds,
        prob, fused: useProb, delta: _fz.delta, src: _fz.src || '',
        probKind: _fz.modelKind, fusedKind: _fz.valueKind, eventTarget: _fz.target, calibrationCertified: false, _fz,
      researchEvidence: require('../core/recommendation-evidence-review').projectResearchEvidence(z,z.researchEvidence,now),
        why: why.join('·') || '连板基础分',
        // CONDITION_EVIDENCE_BEGIN
        ...conditionMetadata,overnightRisk:_ogrL,
        // CONDITION_EVIDENCE_END
        level, targetLevel: level + 1, maxLb,
        sectorStrength: secStrength,
        mainline: true, mainlineBasis: _ml.reason,   // ge 轮：主流板块闸门依据（前端显「主流板块」徽标）
      });
    }
  }
  out.sort((a, b) => b.fused - a.fused || String(a.code).localeCompare(String(b.code)));
  return out.slice(0, 6);
}

module.exports={scanYiEr,scanLianbanRelay};
