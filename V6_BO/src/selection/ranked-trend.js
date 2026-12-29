'use strict';
// f70ee237 V6_BO/server.js 6750–6899 and 6970–6976. Keep the original
// trend and steady-run predicates separate. Both consume the same t2 list.
const A=require('../../analysis');
const {annotateSignalConditions:annotate}=require('./relay-factors');
const {winLabel,winShort,signTxt}=require('./ranked-common');
const {numGapRaw,numNeutral,calibratedProb,sectorOfStock,reviewSnapshotFields}=require('./auction-common');
const {currentThsSnapshot}=require('../core/ths-snapshot-evidence');
function trendPools(S,now,{ranked,t2}){
  const thsTrend=S.thsTrend,tradeKey=S.day;
  const annotateSignalConditions=(...args)=>annotate(...args,now);
  const sectorZTCountFor=stock=>S.ztBySector?.[sectorOfStock(stock,S,now)]?.length??0;
  const trend = [];
  const syRaw = [];
  const {compareTrend}=require('../core/trend-pool-order');
  const trendRej = { cap: 0, jumpy: 0, other: 0 };
  for (const { s, k } of t2) {
    const thsRow = thsTrend && thsTrend.get(s.code);
    const thsF = thsRow?.code===s.code&&thsRow.source==='ths'&&thsRow.upstream==='ths'&&
      thsRow.fundsMethod==='vendor-active-order-estimate'&&thsRow.providerTradeDate===tradeKey&&
      thsRow.sourceTimestamp===null&&currentThsSnapshot(thsRow,now)&&Number.isFinite(thsRow.netAmt)?thsRow:null;
    const trendFunds=require('../core/fund-history-cache').trendFundWindow(S.fundDays.get(s.code),s,k.rows,now);
    const t = A.trendPoolCheck({ rows: require('../core/kline-score-rows').reportedAmountRows(k.rows,k,2), fundDays: trendFunds, price: s.price, mainInflow: s.mainInflow, thsNetAmt: thsF?.netAmt??null, floatCap: s.floatCap, code: s.code, name: s.name });
    if (t && !t.ok && (t.capOk === false || t.jumpy)) {
      if (t.capOk === false) trendRej.cap++;
      if (t.jumpy) trendRej.jumpy++;
    }
    if (t && t.steadyRun) syRaw.push({
      ...reviewSnapshotFields(s,S,now),
      code: s.code, name: s.name, price: s.price, pct: +(+s.pct).toFixed(2),
      yang8: t.yang8, sum8: t.sum8, runMax: t.runMax, capYi: t.capYi, capOk: t.capOk, amp20: t.amp20,
      dd60: t.dd60, r20: t.r20, trendScore: t.trendScore, aboveMa20: t.aboveMa20,
      jumpy: !!t.jumpy, jumpWhy: t.jumpWhy, inTrend: !!(t && t.ok), sector: sectorOfStock(s,S,now)
    });
    if (t && t.ok) {
      const poolItem = ranked.items.find(c => c.code === s.code);
      const gapToLimit = numGapRaw(s.code, s.name, s.pct); // 面板/文案用：取不到是 null（显示 '-'），不编数
      const ztInSec = (() => { try { return sectorZTCountFor(s); } catch { return 0; } })();
      const probRaw = A.limitUpProbability({
        score: numNeutral('score', poolItem ? poolItem.score : null),
        mainPct: numNeutral('mainPct', s.mainPct),
        profitRatio: numNeutral('profitRatio', poolItem ? poolItem.profitRatio : null),
        zt90: numNeutral('zt90', poolItem ? poolItem.zt90 : null),
        sectorZT: ztInSec, gap: numNeutral('gap', gapToLimit),
        turnover: numNeutral('turnover', s.turnover), inflowStreakMin: 0
      });
      const prob = +calibratedProb(probRaw * 100).toFixed(0);
      const mainPctTxt = Number.isFinite(s.mainPct) ? `占成交${(+s.mainPct).toFixed(1)}%` : null;
      const streakTxt = (Number.isFinite(s.inflowStreakMin) && s.inflowStreakMin > 0) ? `连续${s.inflowStreakMin}分钟净流入` : null;
      const fundDetail = [mainPctTxt, streakTxt].filter(Boolean).join('·');
      const fundTxt = t.fund3dSum != null
        ? `近3日主力净流入${Math.round(t.fund3dSum)}万${fundDetail ? '（' + fundDetail + '）' : ''}`
        : t.source === 'ths' ? `同花顺外内盘主动净买估算${Number.isFinite(t.thsNetAmt)? Math.round(t.thsNetAmt / 1e4)+'万':'待核'}（独立条件，不计作主力净额）`
        : (t.proxy ? '缺少可核验的直接资金记录，按量价代理判断' : '当日主力净流入为正');
      const r20Txt = t.r20 == null ? '中期数据不足' : `近20日${t.r20 >= 0 ? '+' : ''}${t.r20}%`;
      let shape;
      const atNewHigh = t.dd60 <= 2 && (t.r20 || 0) > 15;
      if (t.steadyRun)
        shape = `📶 连续小阳稳步抬升（最长连涨${t.runMax}天，近8日${t.yang8}根小阳、累计${signTxt(t.sum8)}${t.sum8}%）`;
      else if (t.channel === 'V反')
        shape = `🚀 V 型起涨，今日涨幅 ${t.todayPct}%，${t.volRatio != null ? '成交额为前 5 日平均成交额的 ' + t.volRatio + ' 倍' : '成交额倍数待核'}，从低位拉起，站上20日线${t.ma20}，距60日高仍回撤${t.dd60}%（趋势刚转强）`;
      else if (atNewHigh)
        shape = `🚀 突破走主升：创${winLabel('hi60', t.hi60Win)}新高（回撤仅${t.dd60}%${winShort('hi60', t.hi60Win)}），${r20Txt}，均线${t.partBull ? '多头' : '待确认'}排列`;
      else if (t.aboveMa60 === true && t.dd60 <= 8 && (t.r20 || 0) > 0)
        shape = `多头排列主升：现价在20/60日线之上，${r20Txt}，距${winLabel('hi60', t.hi60Win)}高点仅${t.dd60}%${winShort('hi60', t.hi60Win)}（几乎没被砸过，趋势里最强的一档）`;
      else if (t.aboveMa60 === true && t.dd60 > 15)
        shape = `回踩后再起：仍站20/60日线，但距${winLabel('hi60', t.hi60Win)}高点已回撤${t.dd60}%${winShort('hi60', t.hi60Win)} —— 中途整理，不属最强一档`;
      else if (t.aboveMa60 === true)
        shape = `中长趋势向上：站稳20/60日线（20日线${t.ma20}），${r20Txt}，距${winLabel('hi60', t.hi60Win)}高点${t.dd60}%${winShort('hi60', t.hi60Win)}`;
      else if (t.aboveMa60 === false)
        shape = `中期刚转强：站上20日线${t.ma20}，但仍在60日线${t.ma60}下方、距${winLabel('hi60', t.hi60Win)}高点${t.dd60}%${winShort('hi60', t.hi60Win)} —— 修复中的反弹，还不是完整多头`;
      else shape = `沿5日线${t.ma5up ? '上行' : '走平'}运行、现价乖离${t.dev >= 0 ? '+' : ''}${t.dev}%`;
      if (!t.steadyRun && t.smallYang) shape = `📶 小阳线为主（近8日${t.yang8}根小阳、累计${signTxt(t.sum8)}${t.sum8}%）—— ${shape}`;
      if (t.dev != null && t.dev < -1) shape += `，现价回踩到5日线下方${Math.abs(t.dev).toFixed(1)}%`;
      else if (t.dev != null && t.dev > 2) shape += `，现价偏离5日线${signTxt(t.dev)}${t.dev.toFixed(1)}%（短线偏热，追高需等回踩）`;
      const sec2 = sectorOfStock(s,S,now);
      const secArr2 = (S.ztBySector || {})[sec2] || [];
      const mlIdx = ((S.mainline && S.mainline.items) || []).findIndex(m => m.sector === sec2);
      let logicTxt = '';
      if (sec2 && sec2 !== '未知') {
        const _ztT2 = S.ztDay===tradeKey.replaceAll('-','')?'今日':'';
        logicTxt = `｜上涨逻辑: ${sec2}` +
          (secArr2.length ? `（板块${_ztT2}${secArr2.length}只涨停${mlIdx >= 0 ? ' · 主线第' + (mlIdx + 1) : ''}）` : S.ztBySector?`（板块${_ztT2}无涨停，属个股独立行情）`:'（同日板块涨停记录缺失）');
      }
      if (t.zt60 >= 1) logicTxt += `${logicTxt ? '；' : '｜上涨逻辑: '}${winLabel('zt60', t.zt60Win)}内${t.zt60}次涨停${winShort('zt60', t.zt60Win)}（有涨停基因）`;
      const techBits = [];
      if (t.kdj) techBits.push(t.kdj.txt);
      if (t.fenxing && t.fenxing.last) techBits.push(`缠论${t.fenxing.last}${t.fenxing.lastPrice}${t.fenxing.above ? '（已站上）' : '（仍受压）'}`);
      if (t.volPrice && t.volPrice.kind) techBits.push(`量价·${t.volPrice.kind}`);
      const techTxt = techBits.length ? `｜技术指标: ${techBits.join('、')}` : '';
      const why = `${shape}，叠加${fundTxt}${logicTxt}${techTxt}`;
      trend.push({
      ...reviewSnapshotFields(s,S,now),
        code: s.code, name: s.name, price: s.price, pct: s.pct,
        turnover:s.turnover,floatCap:s.floatCap,candidateFlow:s.candidateFlow,mainInflow:s.mainInflow,mainPct:s.mainPct,
        ma5: t.ma5, dev: t.dev, fund3dSum: t.fund3dSum,
        trendEvidence:{code:s.code,quoteAt:s.quoteAt,computedAt:now,channel:t.channel,
          historyThrough:k.rows.at(-1)?.date,historyReceivedAt:k.receivedAt,historySource:k.src,
          proxy:t.proxy,days:trendFunds?.map(r=>({date:r.date,main:r.main,source:r.source||r.upstream,
            retrievedAt:r.retrievedAt,sourceTimestamp:r.sourceTimestamp,unit:'CNY'}))??null},
        ma20: t.ma20, ma60: t.ma60, aboveMa20: t.aboveMa20, aboveMa60: t.aboveMa60,
        dd60: t.dd60, r20: t.r20, trendScore: t.trendScore,
        capYi: t.capYi, amp20: t.amp20, swingDays: t.swingDays,
        yang8: t.yang8, sum8: t.sum8, runMax: t.runMax, smallYang: t.smallYang, steadyRun: t.steadyRun,
        thsNetAmt: t.thsNetAmt == null ? null : t.thsNetAmt, fundSource: t.source,
        ...(t.source==='ths'&&thsF?{activeNetAmt:thsF.netAmt,activePct:thsF.activePct,
          providerUpdatedAt:thsF.providerUpdatedAt,providerTimePrecision:thsF.providerTimePrecision,
          providerTradeDate:thsF.providerTradeDate,retrievedAt:thsF.retrievedAt,sourceTimestamp:null}:{}),
        prob, gapToLimit, sector: sectorOfStock(s,S,now), why,
        kdj: t.kdj, fenxing: t.fenxing, volPrice: t.volPrice, channel: t.channel,
        trendScoreHint: t.trendScoreHint,
        flags: [t.ma5up ? '5日线上行' : null, t.gentle ? '温和震荡' : null,
          t.channel ? `通道·${t.channel}` : null,
          t.channel === 'V反' ? `成交额${t.volRatio != null ? '为前 5 日平均的 ' + t.volRatio + ' 倍' : '倍数待核'}` : null,
          t.kdj ? t.kdj.txt : null,
          t.volPrice && t.volPrice.kind ? `量价·${t.volPrice.kind}` : null,
          t.fenxing && t.fenxing.last ? `缠论${t.fenxing.last}` : null,
          t.aboveMa20 ? '站上20日线' : null,
          t.aboveMa60 === true ? '站上60日线' : t.aboveMa60 === false ? '60日线下方(修复中)' : null,
          t.dd60 <= 8 ? '几乎没回撤' : null,
          t.capYi != null ? `流通市值${t.capYi >= 1000 ? (t.capYi / 1000).toFixed(1) + '千亿' : t.capYi + '亿'}` : null,
          t.steadyRun ? `📶连涨${t.runMax}天` : (t.smallYang ? '📶小阳为主' : null),
          t.amp20 != null ? `日均振幅${t.amp20}%` : null,
          t.source === 'ths' ? '资金流入(同花顺主动净买)' : t.proxy ? '量价代理(缺直接资金证据)' : t.fund3dSum != null ? '三日主力净流入' : '当日主力流入'].filter(Boolean)
      });
      annotateSignalConditions(trend[trend.length-1],'rebuildPool.trend',[
        ['price','原行价格',s.price,0,'>'],['kline-count','趋势判断K线数量',k.rows.length,5,'>=']],
        ['ANALYSIS_TREND_POOL_CHECK_INTERNAL_CHANNEL_OR_GATES_NOT_EXPANDED','LIMIT_UP_PROBABILITY_INTERNALS_NOT_EXPANDED'],
        {evaluationBars:k.rows,trendResult:t,price:s.price,mainInflow:s.mainInflow,thsNetAmt:thsF?thsF.netAmt:null,floatCap:s.floatCap,probRaw});
    }
  }
  trend.sort((a, b) => compareTrend(a,b));
  const {items:syKeep,rejected}=require('../core/trend-pool-order').smallYangBoard(syRaw);

  const missing=[...ranked.missing];
  if(t2.some(({k})=>k.rows.length<25))missing.push('趋势体检样本不足');
  const status=!t2.length?'insufficient':missing.length?'partial':'complete';
  return {trend:{items:trend,missing,status,rejected:trendRej},
    smallyang:{items:syKeep.slice(0,15),missing,status,total:syRaw.length,kept:syKeep.length,rejected}};
}
module.exports={trendPools};
