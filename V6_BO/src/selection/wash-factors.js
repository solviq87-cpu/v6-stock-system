'use strict';
// f70ee237 server.js 9831–9918,17683–17961. Continuous wash,
// accumulation and distribution use the original thresholds.
const A=require('../../analysis');
const {fundsNumber}=require('./relay-factors');
const {fundsWindowSum}=require('./ranked-score');
function klineMaOf(rows) {
  const one = n => rows.map((r, i) => {
    if (i + 1 < n) return null;
    let s = 0;
    for (let k = i - n + 1; k <= i; k++) {
      if(!Number.isFinite(rows[k].close)||rows[k].close<=0)return null;
      s+=rows[k].close;
    }
    return +(s / n).toFixed(4);
  });
  return { ma5: one(5), ma10: one(10), ma20: one(20), ma60: one(60) };
}
function washVsDistribute(rows, flowRec, dayRef) {
  const n = rows.length;
  if (n < 15) return { verdict: 'unknown', score: 0, reasons: [{ side: 'note', text: `K线仅 ${n} 根（不足 15 根），量价形态判不出` }] };
  const last = rows[n - 1];
  const lastDate = String(last.date || '').replace(/-/g, '');
  const today = String((typeof dayRef === 'string' && dayRef) || '').replace(/-/g, '');
  if (!lastDate || lastDate !== today) {
    return { verdict: 'unknown', score: 0, reasons: [{ side: 'note', text: `K线数据非今日（最新 ${last.date || '无日期'}），陈旧数据不硬判` }] };
  }
  const sample=rows.slice(-20);
  if (sample.some(r=>![r.open,r.close,r.high,r.low].every(v=>Number.isFinite(v)&&v>0) ||
      r.high<Math.max(r.open,r.close)||r.low>Math.min(r.open,r.close)) ||
      rows.slice(-3).some(r=>!Number.isFinite(r.pct))) {
    return {verdict:'unknown',score:null,reasons:[{side:'note',text:'缺少可核实的日线价格、涨跌幅或高低价冲突'}]};
  }
  const cl = last.close, op = last.open, hi = last.high, lo = last.low;
  const pct = last.pct;
  const rng = hi - lo;
  const closePos = rng > 0 ? (cl - lo) / rng : null;                       // 收盘在日内振幅中的位置 0~1
  const bodyPct = cl > 0 ? Math.abs(cl - op) / cl : 0;                     // 实体占比
  const upper = rng > 0 ? (hi - Math.max(op, cl)) / rng : 0;               // 上影占比
  const lower = rng > 0 ? (Math.min(op, cl) - lo) / rng : 0;               // 下影占比
  const vol = rows.map(r => r.volume);
  const windowMean=count=>vol.length>=count&&vol.slice(-count).every(v=>Number.isFinite(v)&&v>=0)?
    vol.slice(-count).reduce((a,b)=>a+b,0)/count:null;
  const v20 = windowMean(20), v5 = windowMean(5);
  const volRatio = v20 > 0 ? v5 / v20 : null;                              // 近5日均量 / 20日均量
  const ma = klineMaOf(rows);
  const ma20 = ma.ma20[n - 1];
  let ma20p = null;
  for (let i = Math.max(0, n - 6); i >= 0; i--) { if (ma.ma20[i] != null) { ma20p = ma.ma20[i]; break; } }
  if (ma20p == null) { for (let i = 0; i < n - 1; i++) { if (ma.ma20[i] != null) { ma20p = ma.ma20[i]; break; } } }
  const maUp = ma20 == null || ma20p == null ? null : ma20 > ma20p;   // null = 判不出，不参与打分
  const aboveMa = ma20 != null && cl > ma20;
  const lows20 = Math.min(...rows.slice(-20).map(r => r.low));
  const highs20 = Math.max(...rows.slice(-20).map(r => r.high));
  const rangePos = highs20 > lows20 ? (cl - lows20) / (highs20 - lows20) : null;  // 现价在 20 日区间中的位置
  const pct3 = rows.slice(-3).reduce((a, r) => a + r.pct, 0);         // 近 3 日累计涨跌 %
  const fl = flowRec && !flowRec.observation && flowRec.data ? flowRec.data : null;                // 资金流缺省不阻塞判定
  const reasons = [];
  let score = 0;
  const pctStr = x => (x >= 0 ? '+' : '') + x.toFixed(1) + '%';
  if (pct3 < 0 && volRatio != null && volRatio < 0.85) { score++; reasons.push({ side: 'wash', text: `近3日跌 ${pctStr(pct3)}，但量能仅为20日均量的 ${Math.round(volRatio * 100)}%——缩量回调，抛压不重` }); }
  if (pct < 0 && closePos != null && closePos > 0.6) { score++; reasons.push({ side: 'wash', text: `当日收跌，却收在日内高点区（${Math.round(closePos * 100)}% 位置）——下方有资金承接` }); }
  if (aboveMa && maUp === true) { score++; reasons.push({ side: 'wash', text: `收盘 ${cl.toFixed(2)} 站稳 20 日线 ${ma20.toFixed(2)} 且均线仍上行——趋势未破` }); }
  if (fl && fl.mainPct > 1) { score++; reasons.push({ side: 'wash', text: `当日主力净流入占比 +${fl.mainPct}%——供应商按订单口径统计为净流入，不能据此识别真实账户意图` }); }
  if (pct < 0 && lower > 1.5 * bodyPct && lower > 0.3 && lower - upper > 0.1) { score++; reasons.push({ side: 'wash', text: '长下影线：价格从日内低位回升；单独不能排除后续卖压' }); }
  if (pct < -1 && volRatio != null && volRatio > 1.3) { score--; reasons.push({ side: 'distribute', text: `放量下跌：跌 ${pctStr(pct)} 而量能是 20 日均量的 ${Math.round(volRatio * 100)}%——量价背离向下` }); }
  if (fl && fl.mainPct < -1) { score--; reasons.push({ side: 'distribute', text: `当日主力净流出占比 ${fl.mainPct}%——大资金在撤` }); }
  if (!aboveMa && ma20 != null && maUp === false) { score--; reasons.push({ side: 'distribute', text: `收盘跌破 20 日线且均线走平/下行——支撑失效` }); }
  if (rangePos != null && rangePos > 0.8 && Math.abs(pct) < 1 && volRatio != null && volRatio > 1.2) { score--; reasons.push({ side: 'distribute', text: `高位放量滞涨：仅 ${pctStr(pct)} 却放着 ${Math.round(volRatio * 100)}% 的量——往上拉不动了` }); }
  if (upper > 1.5 * bodyPct && upper > 0.3 && upper - lower > 0.1 && rangePos != null && rangePos > 0.5) { score--; reasons.push({ side: 'distribute', text: '高位长上影：冲高回落，上方套牢盘在出' }); }
  if (fl && fundsNumber(fl.superNet) !== null && fundsNumber(fl.bigNet) !== null && fl.superNet < 0 && Math.abs(fl.superNet) > Math.abs(fl.bigNet)) { score--; reasons.push({ side: 'distribute', text: '超大单净流出绝对额超过大单净额（订单大小口径）' }); }
  if (typeof A !== 'undefined' && A && typeof A.volTenOf === 'function') {
    const _v10 = A.volTenOf(rows);
    if (_v10?.usable) {
      if (_v10.verdict === 'bad') { score--; reasons.push({ side: 'distribute', text: '十日量能：' + _v10.text }); }
      else if (_v10.verdict === 'warn') { score--; reasons.push({ side: 'distribute', text: '十日量能：' + _v10.text }); }
      else if (_v10.upDnRatio != null && _v10.upDnRatio >= 1.2) { score++; reasons.push({ side: 'wash', text: '近10日上涨日均量/下跌日均量=' + _v10.upDnRatio + '（上涨' + _v10.samples.upDays + '日、下跌' + _v10.samples.downDays + '日），非总量比；仍须核查结构、流动性与市场影响' }); }
    }
  }
  if (!fl) reasons.push({ side: 'note', text: `当日资金流未取到（${(flowRec && flowRec.why) || '未知原因'}），本判定仅基于量价与均线` });
  if (!reasons.some(r => r.side !== 'note')) { score = 0; reasons.push({ side: 'note', text: '量价与均线均无显著指向——无倾向' }); }
  let verdict = 'mixed';
  if (score >= 2) verdict = 'wash';
  else if (score <= -2) verdict = 'distribute';
  return {
    verdict, score,
    volRatio: volRatio == null ? null : +volRatio.toFixed(2),
    volRatioBasis:'trailing-volume-ma5-over-ma20',
    closePos: closePos == null ? null : +closePos.toFixed(2),
    rangePos: rangePos == null ? null : +rangePos.toFixed(2),
    ma20: ma20 == null ? null : +ma20.toFixed(3),
    aboveMa: !!aboveMa, maUp: maUp == null ? null : !!maUp,
    reasons,
  };
}
function accumulateOf(rows, flowRec, dayRef, env) {
  const E = env || {};
  const n = rows.length;
  if (n < 15) return { verdict: 'none', score: 0, reasons: [{ side: 'note', text: `K线仅 ${n} 根，吸筹形态判不出` }] };
  const last = rows[n - 1];
  const lastDate = String(last.date || '').replace(/-/g, '');
  const today = String((typeof dayRef === 'string' && dayRef) || '').replace(/-/g, '');
  if (lastDate && lastDate !== today) {
    return { verdict: 'none', score: 0, reasons: [{ side: 'note', text: `K线数据非本交易日（最新 ${last.date || '无日期'}），陈旧数据不硬判` }] };
  }
    const avgA = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;   // lh：本地均值助手
const num = v => { const x = Number(v); return isFinite(x) ? x : 0; };
  const cl = num(last.close), op = num(last.open), hi = num(last.high), lo = num(last.low);
  const pct = num(last.pct);
  const rng = hi - lo;
  const bodyPct = cl > 0 ? Math.abs(cl - op) / cl : 0;
  const lower = rng > 0 ? (Math.min(op, cl) - lo) / rng : 0;
  const vol = rows.map(r => num(r.volume));
  const clSeries = rows.map(r => num(r.close));
  const v5 = vol.slice(-5).reduce((a, b) => a + b, 0) / 5;
  const v20 = vol.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const volRatio = v20 > 0 ? v5 / v20 : null;                                // 近5日均量/20日均量（地量指标）
  const highs20 = Math.max(...rows.slice(-20).map(r => num(r.high)));
  const lows20 = Math.min(...rows.slice(-20).map(r => num(r.low)));
  const rangePos = highs20 > lows20 ? (cl - lows20) / (highs20 - lows20) : null;   // 20日区间位置（低位指标）
  const offHigh = highs20 > 0 ? (cl / highs20 - 1) * 100 : null;             // 距20日高点 %
  const tail10 = rows.slice(-10);
  const upVol = tail10.filter(r => num(r.pct) > 0.3).map(r => num(r.volume));
  const dnVol = tail10.filter(r => num(r.pct) < -0.3).map(r => num(r.volume));
  const upAvg = upVol.length ? upVol.reduce((a, b) => a + b, 0) / upVol.length : 0;
  const dnAvg = dnVol.length ? dnVol.reduce((a, b) => a + b, 0) / dnVol.length : 0;
  const upDnRatio = upVol.length && dnVol.length && dnAvg > 0 ? upAvg / dnAvg : null;     // 涨日均量/跌日均量（涨放量跌缩量指标）
  const pct3 = rows.slice(-3).reduce((a, r) => a + num(r.pct), 0);
  const vol3 = vol.slice(-3).reduce((a, b) => a + b, 0) / 3;
  const volPrev3 = vol.slice(-6, -3).reduce((a, b) => a + b, 0) / 3;
  const fl = flowRec && !flowRec.observation && flowRec.data ? flowRec.data : null;
  const pctStr = x => (x >= 0 ? '+' : '') + x.toFixed(1) + '%';
  const reasons = [];
  let score = 0;
  let lowOK = false, flowOK = false;
  if (rangePos != null && rangePos < 0.35) { lowOK = true; score++; reasons.push({ side: 'accumulate', text: `股价处20日区间低位（${Math.round(rangePos * 100)}% 位置${offHigh != null ? `、距高点 ${offHigh.toFixed(1)}%` : ''}）——跌透的低位才谈吸筹` }); }
  const capYiE = Number(E.capYi);
  if (isFinite(capYiE) && capYiE > 0 && capYiE < 100) { score++; reasons.push({ side: 'accumulate', text: `流通市值 ${capYiE} 亿——小市值弹性标的` }); }
  if (isFinite(capYiE) && capYiE >= 500) { score--; reasons.push({ side: 'note', text: `流通市值 ${capYiE} 亿——权重股弹性差（-1分）` }); }
  if (volRatio != null && volRatio < 0.75) { score++; reasons.push({ side: 'accumulate', text: `近5日均量仅20日均量的 ${Math.round(volRatio * 100)}%——地量，没人想再卖了` }); }
  if (pct3 < 0 && pct3 > -7 && volPrev3 > 0 && vol3 < volPrev3 * 0.85) { score++; reasons.push({ side: 'accumulate', text: `近3日跌 ${pctStr(pct3)} 但量缩到前三日的 ${Math.round(vol3 / volPrev3 * 100)}%——卖盘枯竭后低位回稳` }); }
  if (upDnRatio != null && upDnRatio > 1.3 && upVol.length >= 2 && dnVol.length >= 2) { score++; reasons.push({ side: 'accumulate', text: `近10日上涨日均量/下跌日均量 = ${upDnRatio.toFixed(1)} 倍（上涨 ${upVol.length} 日、下跌 ${dnVol.length} 日）；不是总量比或真实账户承接证明` }); }
  if (rng > 0 && lower > 1.5 * bodyPct && lower > 0.3) { score++; reasons.push({ side: 'accumulate', text: '长下影线：盘中砸盘被低接，主力护盘成本区' }); }
  const hist = Array.isArray(E.flowHist) ? E.flowHist : [];
  let pos5 = null, sum5 = null, sumLast3 = null, sumPrev3 = null;
  if (fundsWindowSum(hist, 5) !== null) {
    const last5 = hist.slice(-5);
    pos5 = last5.filter(d => d.main > 0).length;
    sum5 = fundsWindowSum(last5, 5);
  }
  if (hist.length >= 6) {
    sumLast3 = fundsWindowSum(hist, 3);
    sumPrev3 = fundsWindowSum(hist.slice(-6, -3), 3);
  }
  const todayFlowOK = !!(fl && (fl.mainPct > 1.5 || fl.today > 5e6));
  const multiFlowOK = pos5 >= 3 && sum5 > 0;                 // 近5日≥3天净入且累计为正
  if (todayFlowOK) { score++; reasons.push({ side: 'accumulate', text: `当日主力净占比 ${fundsNumber(fl.mainPct) === null ? '未知' : fl.mainPct + '%'} · 净入 ${fundsNumber(fl.today) === null ? '未知' : Math.round(fl.today / 1e4) + ' 万'}——资金在低位进场` }); }
  else if (multiFlowOK) { score++; reasons.push({ side: 'accumulate', text: `近5日 ${pos5} 天主力净入、累计 ${sum5 > 0 ? '+' : ''}${Math.round(sum5 / 1e4)} 万——多日持续吸筹，非单日脉冲` }); }
  if (sumLast3 !== null && sumPrev3 !== null && sumLast3 > 0 && sumPrev3 <= 0) { score++; reasons.push({ side: 'accumulate', text: '近3日主力净流入由负转正——吸筹启动信号' }); }
  const pctByDate = new Map(rows.map(r => [String(r.date), num(r.pct)]));
  const altN = hist.slice(-10).filter(d => { const p = pctByDate.get(String(d.date)); return p != null && p < -0.5 && fundsNumber(d.main) !== null && d.main > 0; }).length;
  if (altN >= 2) { score++; reasons.push({ side: 'accumulate', text: `近10日中 ${altN} 个回调日主力净入——洗盘/吸筹交替进行，边洗边吸` }); }
  const vAvg5b = avgA(vol.slice(-6, -1));
  let firstSurge = false;
  for (let i = Math.max(1, n - 10); i < n; i++) {
    const r0 = rows[i];
    if (+r0.pct >= 2 && +r0.pct <= 6 && +r0.volume > vAvg5b * 1.5) {
      const seg = clSeries.slice(Math.max(0, i - 4), i + 1), m5i = seg.reduce((a, b) => a + b, 0) / seg.length;
      if (+r0.close >= m5i) { firstSurge = true; break; }
    }
  }
  if (firstSurge) { score++; reasons.push({ side: 'accumulate', text: '低位首根放量阳线站稳短期均线——吸筹启动典型信号（调研共识）' }); }
  let pitRecover = false;
  for (let i = Math.max(1, n - 10); i < n - 1; i++) {
    if (+rows[i].pct <= -4) { const drop = -(+rows[i].pct); const rec = (cl / num(rows[i].close) - 1) * 100; if (rec > 0 && rec >= drop * 0.8) { pitRecover = true; break; } }
  }
  if (pitRecover) { score++; reasons.push({ side: 'accumulate', text: '挖坑后快速收复失地——「黄金坑」吸筹确认（坑底有量更佳）' }); }
  const toE = Number(E.turnover);
  if (isFinite(toE) && toE >= 3 && toE <= 8) { score++; reasons.push({ side: 'accumulate', text: `当日换手 ${toE.toFixed(2)}% 处 3-8% 理想区——不太冷清也不过度活跃（调研共识）` }); }   // lu：toE 未格式化曾显示 5.96696%
  const vAvg20b = avgA(vol.slice(-20));
  const dubious = rows.slice(-5).some(r => vAvg20b > 0 && +r.volume > vAvg20b * 2 && Math.abs(+r.pct) < 2);
  if (dubious) { score--; reasons.push({ side: 'note', text: '近5日出现巨量窄幅（量超20日均2倍而涨跌<2%）——对倒嫌疑，-1分（日线近似口径）' }); }
  flowOK = todayFlowOK || multiFlowOK;
  const pct5sum = rows.slice(-5).reduce((a, r) => a + num(r.pct), 0);
  if (pct5sum <= -8) { score -= 2; reasons.push({ side: 'note', text: `近5日累计 ${pct5sum.toFixed(1)}%，下降趋势净入有「边砸边接」嫌疑（-2分）` }); }
  if (!fl && !hist.length) reasons.push({ side: 'note', text: `当日资金流未取到（${(flowRec && flowRec.why) || '未知原因'}），资金证据缺失不判吸筹` });
  let verdict = 'none';
  if (score >= 3 && lowOK && flowOK) verdict = 'accumulate';
  else if (score >= 3) reasons.push({ side: 'note', text: `形态 ${score} 分但缺${!lowOK ? '「低位」' : ''}${!flowOK ? '「资金证据」' : ''}前提——不硬判吸筹` });
  return { verdict, score, rangePos: rangePos == null ? null : +rangePos.toFixed(2), volRatio: volRatio == null ? null : +volRatio.toFixed(2), upDnRatio: upDnRatio == null ? null : +upDnRatio.toFixed(2), reasons };
}

function relayWashOf(rows, dayRef, env) {
  const E = env || {};
  const mkNone = t => ({ verdict: 'none', score: 0, breakout: { fired: false, level: '', text: '' }, reasons: [{ side: 'note', text: t }] });
  const n = rows.length;
  if (n < 35) return mkNone(`K线仅 ${n} 根（不足 35 根），中继形态判不出`);
  const last = rows[n - 1];
  const lastDate = String(last.date || '').replace(/-/g, '');
  const today = String((typeof dayRef === 'string' && dayRef) || '').replace(/-/g, '');
  if (lastDate && lastDate !== today) return mkNone(`K线数据非本交易日（最新 ${last.date || '无'}），陈旧数据不硬判`);
  const num = v => { const x = Number(v); return isFinite(x) ? x : 0; };
  const cl = num(last.close), hi = num(last.high), lo = num(last.low), op = num(last.open), pct = num(last.pct);
  const vols = rows.map(r => num(r.volume));
  const cls = rows.map(r => num(r.close));
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const vPrev5x = avg(vols.slice(-6, -1));
  const liangBi = vPrev5x > 0 ? vols[n - 1] / vPrev5x : null;                 // 量比（对前5日，不含当日）
  const ma = klineMaOf(rows);
  const ma5 = ma.ma5[n - 1], ma10 = ma.ma10[n - 1], ma20 = ma.ma20[n - 1];
  const isBreakDay = ma5 != null && cl > ma5 && pct > 0.5
    && ((liangBi != null && liangBi > 1.5) || vols[n - 1] > vPrev5x * 1.4);
  const vend = isBreakDay ? n - 1 : n;
  const vs = vols.slice(0, vend);
  const v3 = avg(vs.slice(-3)), vPre3 = avg(vs.slice(-6, -3)), vPre6 = avg(vs.slice(-9, -6));
  const peakVol = Math.max(...vs.slice(-30, -3));                            // 前一波上涨峰值量（不含近3日）
  const shrinkRatio = peakVol > 0 ? v3 / peakVol : null;                     // 相对峰值的缩量比例（用户口径）
  const ma30 = cls.slice(-30).reduce((a, b) => a + b, 0) / 30;
  const highs20 = Math.max(...rows.slice(-20).map(r => num(r.high)));
  const lows20 = Math.min(...rows.slice(-20).map(r => num(r.low)));
  const rangePos = highs20 > lows20 ? (cl - lows20) / (highs20 - lows20) : null;
  const offHigh = highs20 > 0 ? (cl / highs20 - 1) * 100 : null;
  const amp = r => { const h = num(r.high), l = num(r.low); return l > 0 ? (h - l) / l * 100 : 0; };
  const amp5 = avg(rows.slice(-5).map(amp)), amp20 = avg(rows.slice(-20).map(amp));
  const trs = rows.map((r, i) => { if (!i) return num(r.high) - num(r.low); const pc = num(rows[i - 1].close); return Math.max(num(r.high) - num(r.low), Math.abs(num(r.high) - pc), Math.abs(num(r.low) - pc)); });
  const atr5 = avg(trs.slice(-5)), atr20 = avg(trs.slice(-20));
  const wMA10 = (() => {
    const wk = d => { const t = new Date(String(d).replace(/-/g, '/')); if (!isFinite(t)) return '?'; const dd = new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())); const dayNum = dd.getUTCDay() || 7; dd.setUTCDate(dd.getUTCDate() + 4 - dayNum); const y0 = new Date(Date.UTC(dd.getUTCFullYear(), 0, 1)); return dd.getUTCFullYear() + 'W' + Math.ceil((((dd - y0) / 86400000) + 1) / 7); };
    const wmap = new Map();
    for (const r of rows) { const k = wk(r.date); if (!wmap.has(k)) wmap.set(k, []); wmap.get(k).push(num(r.close)); }
    const wc = [...wmap.values()].map(seg => seg[seg.length - 1]);
    return wc.length >= 10 ? avg(wc.slice(-10)) : null;
  })();
  const bollPct = (() => {
    const bw = [];
    for (let i = n - 1; i >= 19 && bw.length < 60; i--) {
      const seg = cls.slice(i - 19, i + 1), m = avg(seg);
      const sd = Math.sqrt(seg.reduce((a, b) => a + (b - m) * (b - m), 0) / 20);
      if (m > 0) bw.push(4 * sd / m);
    }
    if (bw.length < 10) return null;
    const cur = bw[0];
    return bw.filter(w => w < cur).length / bw.length;
  })();
  const emaOf = (arr, p) => { const k = 2 / (p + 1); let e = arr[0]; const out = [e]; for (let i = 1; i < arr.length; i++) { e = arr[i] * k + e * (1 - k); out.push(e); } return out; };
  const e12 = emaOf(cls, 12), e26 = emaOf(cls, 26);
  const dif = e12.map((v, i) => v - e26[i]);
  const hist = dif.map((v, i) => (v - emaOf(dif, 9)[i]) * 2);
  const histNow = hist[n - 1], histPrev = hist[n - 2];
  const mktAvg = Number(E.mktAvgPct);
  const turnover = Number(E.turnover);
  const reasons = [];
  const pct3sum = rows.slice(-3).reduce((a, r) => a + num(r.pct), 0);
  if (rangePos != null && rangePos > 0.7 && offHigh != null && offHigh > -12 && pct3sum <= -5) {
    return mkNone(`高位大幅回调（区间 ${Math.round(rangePos * 100)}% 位、距高点 ${offHigh.toFixed(1)}%、近3日 ${pct3sum.toFixed(1)}%）——更像出货后的地量，非中继洗盘，不硬判`);
  }
  const b1Bits = [];
  if (shrinkRatio != null && shrinkRatio <= 0.65 && shrinkRatio >= 0.35) b1Bits.push(`对前波峰值量缩至 ${Math.round(shrinkRatio * 100)}%`);
  if (vPre3 > 0 && vPre6 > 0 && v3 < vPre3 && vPre3 < vPre6) b1Bits.push(`近3日<前3日<再前3日量（${Math.round(v3)}/${Math.round(vPre3)}/${Math.round(vPre6)}）阶梯萎缩`);
  else if (vPre3 > 0 && v3 < vPre3 * 0.9) b1Bits.push('近3日量较前3日萎缩');
  if (turnover > 0) b1Bits.push(turnover <= 6 ? `当日换手 ${turnover}% 在缩量理想区` : `当日换手 ${turnover}% 偏高（>6%，筹码仍在博弈）`);
  const b1 = shrinkRatio != null && shrinkRatio <= 0.65 && shrinkRatio >= 0.35
    && vPre3 > 0 && v3 < vPre3 && (turnover > 0 ? turnover <= 6 : true);
  if (!b1) return mkNone(`缩量结构不达标（${b1Bits.join('；') || '峰值缩量比缺失'}）——基础项不过关，不硬判`);
  reasons.push({ side: 'relay', text: `缩量结构达标：${b1Bits.join('；')}——成交量收缩，不能单独认定抛压衰竭` });
  const refCl = isBreakDay ? cls[n - 2] : cl;
  const refMa20 = isBreakDay ? ma.ma20[n - 2] : ma20;
  const hold20 = refMa20 != null && refCl >= refMa20 * 0.98;
  const hold30 = ma30 != null && refCl >= ma30 * 0.98;
  const broke3 = (m) => m != null && cls.slice(-3).every(c => c < m * 0.95);
  const effBroke = broke3(ma20) || broke3(ma30);
  const pullbackNoVol = isBreakDay ? true : vols[n - 1] < vPrev5x;
  if (effBroke || !((hold20 && pullbackNoVol) || hold30)) {
    return mkNone(`回踩击穿 20/30 日线支撑区${effBroke ? '（近3日连续有效破位）' : ''}（收 ${refCl.toFixed(2)} vs MA20 ${refMa20 ? refMa20.toFixed(2) : '-'} / MA30 ${ma30.toFixed(2)}）——基础项不过关，不硬判`);
  }
  reasons.push({ side: 'relay', text: `回踩${hold20 ? '20' : '30'}日线（${(hold20 ? refMa20 : ma30).toFixed(2)}）${hold20 && pullbackNoVol ? '、回踩日量未放大（未放量破位）' : ''}出现企稳迹象——均线位置是参考结构，不是真实持仓成本` });
  let score = 2;   // 基础两项 = 入场资格
  if (amp20 > 0 && amp5 < amp20 * 0.8) { score++; reasons.push({ side: 'relay', text: `波动率收敛（近5日均振幅 ${amp5.toFixed(1)}% vs 20日 ${amp20.toFixed(1)}%）——面临方向选择` }); }
  if (bollPct != null && bollPct < 0.20) { score++; reasons.push({ side: 'relay', text: `布林带收口至近60日最低 ${Math.round(bollPct * 100)}% 分位——变盘窗口` }); }
  if (atr20 > 0 && atr5 < atr20 * 0.8) { score++; reasons.push({ side: 'relay', text: `ATR 收敛（近5日 ${atr5.toFixed(2)} vs 20日 ${atr20.toFixed(2)}）——真实波幅压缩` }); }
  if (histNow < 0 && histNow > histPrev) { score++; reasons.push({ side: 'relay', text: 'MACD 绿柱缩短——下行动能衰减（辅助项）' }); }
  const difNow = dif[n - 1];
  if (difNow > 0) { score++; reasons.push({ side: 'relay', text: 'MACD 零轴上方回调——强势洗盘特征（调研共识：出货多在零轴下方）' }); }
  const recIdx = (() => { for (let i = n - 2; i >= Math.max(1, n - 6); i--) { const p0 = rows[i].pct; if (p0 != null && +p0 <= -3) { const rec = (cl / cls[i] - 1) * 100; const drop = -(+p0); if (rec > 0 && rec >= drop * 0.5) return i; } } return -1; })();
  if (recIdx >= 0) { score++; reasons.push({ side: 'relay', text: `急跌快收复：${rows[recIdx].date} 跌 ${rows[recIdx].pct}% 后 ${n - 1 - recIdx} 日内收复过半——洗盘经典形态` }); }
  const lowNow = Math.min(...cls.slice(-10));
  const lowPrev = Math.min(...cls.slice(-40, -10));
  if (lowNow >= lowPrev * 0.99) { score++; reasons.push({ side: 'relay', text: '回踩不破前低（双底/平台结构雏形）——抛压一层比一层轻' }); }
  if (isFinite(mktAvg) && pct >= mktAvg + 1) { score++; reasons.push({ side: 'relay', text: `当日 ${pct >= 0 ? '+' : ''}${pct}% 跑赢全A均值 ${mktAvg}%（+${(pct - mktAvg).toFixed(1)}pt）——当日相对抗跌，不能识别真实持有人` }); }
  if (wMA10 != null && cl >= wMA10 * 0.97) { score++; reasons.push({ side: 'relay', text: '周线仍处上升通道（收盘守住10周均线）——日线信号有周线背书' }); }
  if (ma10 != null && cl >= ma10 && (() => { for (let i = n - 2; i >= Math.max(0, n - 8); i--) if (ma.ma10[i] != null) return ma10 >= ma.ma10[i]; return true; })()) { score++; reasons.push({ side: 'relay', text: '收盘站上10日线且10日线向上——短线强势洗盘形态（调研补充）' }); }
  const _chip = (typeof A.chipPeakOf === 'function') ? A.chipPeakOf(rows) : null;
  if (_chip?.usable) {
    if (_chip.aboveGapPct != null && _chip.aboveGapPct <= 5) { score--; reasons.push({ side: 'note', text: _chip.chipText }); }
    else if (_chip.dense && cl >= _chip.mainPeak * 1.02) { score++; reasons.push({ side: 'relay', text: _chip.chipText }); }
  }
  const capYiR = Number(E.capYi);   // ks/kt：小市值加分、权重股降分（同 accumulateOf 口径）
  if (isFinite(capYiR) && capYiR > 0 && capYiR < 100) { score++; reasons.push({ side: 'relay', text: `流通市值 ${capYiR} 亿——小市值弹性` }); }
  if (isFinite(capYiR) && capYiR >= 500) { score--; reasons.push({ side: 'note', text: `流通市值 ${capYiR} 亿——权重股弹性差（-1分）` }); }
  const dynTh = isFinite(mktAvg) ? (mktAvg >= 1.5 ? 1.7 : mktAvg <= -1 ? 2.0 : 1.9) : 1.9;
  const volVsPeak = peakVol > 0 ? vols[n - 1] / peakVol : null;
  const powered = (liangBi != null && liangBi >= dynTh) || (volVsPeak != null && volVsPeak >= 0.6);
  const rngDay = hi - lo;
  const upperPct = rngDay > 0 ? (hi - Math.max(op, cl)) / rngDay : 0;      // 上影占振幅比
  const closePosDay = rngDay > 0 ? (cl - lo) / rngDay : 1;                 // 收盘在日内位置
  let breakout = { fired: false, level: '', text: '', suspect: false };
  const yellow = ma5 != null && cl > ma5 && pct > 0.5 && ((liangBi != null && liangBi > 1.5) || (volVsPeak != null && volVsPeak >= 0.5));
  const fakeBits = [];
  if (yellow) {
    if (upperPct > 0.35 && closePosDay < 0.55) fakeBits.push(`长上影冲高回落（上影占 ${Math.round(upperPct * 100)}%、收盘在日内 ${Math.round(closePosDay * 100)}% 低位）——突破未守住`);
    if (closePosDay < 0.6 && pct > 3) fakeBits.push('涨幅大而收在日内低位——尾盘偷袭式拉升，突破质量差');
    if (turnover > 0 && turnover > 15) fakeBits.push(`当日换手 ${turnover}% 过高——分歧/对倒嫌疑`);
  }
  const suspect = fakeBits.length > 0;
  const red = yellow && ma10 != null && cl > ma10 && powered && !suspect;
  if (red) {
    const why = (liangBi != null && liangBi >= dynTh)
      ? `量比 ${liangBi.toFixed(1)} ≥ 动态阈值 ${dynTh}（${isFinite(mktAvg) ? (mktAvg >= 1.5 ? '偏热市放宽' : mktAvg <= -1 ? '偏冷市收紧' : '常态') : '常态'}）`
      : `突破量为前波峰值量的 ${Math.round(volVsPeak * 100)}%（个股攻击量回归 ≥60%）`;
    breakout = { fired: true, level: 'red', suspect: false, text: `放量站上5/10日线（${why}）——预设量价修复条件成立，后续走势仍待验证` };
  } else if (yellow) {
    const warn = suspect ? `⚠️假突破嫌疑：${fakeBits.join('；')}——红灯暂缓，等次日站稳确认` : '';
    breakout = { fired: true, level: 'yellow', suspect, text: `放量阳线站上5日线（量比 ${liangBi != null ? liangBi.toFixed(1) : '-'}${volVsPeak != null ? ` · 峰值回归 ${Math.round(volVsPeak * 100)}%` : ''}）——修复候选观察${suspect ? '（存疑）' : '，待站稳10日线及完整量价条件确认'}${warn ? '\n' + warn : ''}` };
  }
  let verdict = 'none';
  if (score >= 6) verdict = 'relay-wash';
  else if (score >= 5) verdict = 'probable';
  return { verdict, score, volRatio: shrinkRatio == null ? null : +shrinkRatio.toFixed(2), bollPct: bollPct == null ? null : +bollPct.toFixed(2), breakout, reasons };
}
module.exports={washVsDistribute,relayWashOf,accumulateOf};
