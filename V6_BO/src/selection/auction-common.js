'use strict';
// f70ee237 V6_BO/server.js 230, 359, 4517, 5564–5610, 8669–8798,
// 17965–18019. Shared by the original ranking and sector consumers.
// Inputs belong to a single publication. No mutable server-wide cache.
const A=require('../../analysis');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay,nextDay}=require('../core/settled-calendar');
const {fundsNumber}=require('./relay-factors');
const {GEO_BOARD_RE,BOARD_BLACKLIST,BOARD_BLACK_RE}=require('./relay-sectors');

function previousDay(day){
 const start=Date.parse(day+'T12:00:00+08:00');
 if(!Number.isFinite(start))return null;
 for(let i=1;i<=30;i++){
  const previous=aShareCalendarDate(start-i*86400000);
  if(tradeDay(previous))return nextDay(previous)===day?previous:null;
 }
 return null;
}
function reviewSnapshotFields(row,S,now) {
  const history=S.klines?.get?.(row?.code);
  return {...require('../core/recommendation-evidence-review').reviewQuoteSnapshotFields(row,now),
   boardRiskEvidence:require('../core/recommendation-board-risk').assessRecommendationBoardRisk(row,{
    history,now,isTradeDay:d=>tradeDay(aShareCalendarDate(+d)),
    previousTradeDay:d=>previousDay(aShareCalendarDate(+d))})};
}
function fundsRounded(value, digits = 0) {
  const n = fundsNumber(value); return n === null ? null : Number(n.toFixed(digits));
}
function calibratedProb(p) {
  if (p == null) return p;
  return Number.isFinite(p) ? Math.min(97, Math.max(5, p)) : null;
}
const NUM_NEUTRAL = {
  score:       { label: '评分',        neutral: 50, why: '50 分是中位，取不到时不加分也不减分' },
  profitRatio: { label: '获利盘%',     neutral: 50, why: '⛔ 全市场获利盘中位约 50%；给 0 = 全员套牢，是最差档不是中性' },
  mainPct:     { label: '主力净占比%', neutral: 0,  why: '无流入无流出，0 即中性' },
  zt90:        { label: '90日涨停数',  neutral: 0,  why: '没有涨停基因是常态，0 即中性' },
  turnover:    { label: '换手率%',     neutral: 0,  why: '取不到时按无换手数据计，不加分' },
  gap:         { label: '距涨停点数',   neutral: 8,  why: '⛔ gap=0 是「已封板」= 概率最高档，不能当兜底；全市场个股距涨停中位约 8~9 点' },
  auctionScore: { label: '竞价分',      neutral: 50, why: '竞价分取不到走中位 50；原式直接当 0 分算，涨停概率被压到基准 18%' }
};
function numNeutral(key, raw) {
  const d = NUM_NEUTRAL[key];
  if (!d) { console.error('[numNeutral] 未登记的字段: ' + key); return Number(raw) || 0; }
  if (raw != null && Number.isFinite(Number(raw))) return Number(raw);
  return d.neutral;
}
function numGap(code, name, pctRaw) {
  if (pctRaw == null) return NUM_NEUTRAL.gap.neutral;
  const pct = Number(pctRaw);
  if (!Number.isFinite(pct)) return NUM_NEUTRAL.gap.neutral;
  let lim = 10;
  try { const v = Number(A.limitPctOf(code, name)); if (Number.isFinite(v) && v > 0) lim = v; } catch (e) { lim = 10; }
  const g = +(lim - pct).toFixed(1);
  return Number.isFinite(g) ? g : NUM_NEUTRAL.gap.neutral;
}
function numGapRaw(code, name, pctRaw) {
  if (pctRaw == null) return null; // 同上：null 是「没取到」，不是「涨 0%」
  const pct = Number(pctRaw);
  if (!Number.isFinite(pct)) return null;
  let lim = 10;
  try { const v = Number(A.limitPctOf(code, name)); if (Number.isFinite(v) && v > 0) lim = v; } catch (e) { lim = 10; }
  const g = +(lim - pct).toFixed(1);
  return Number.isFinite(g) ? g : null;
}
function capTooSmall(s) { return !!(s && s.floatCap > 0 && +(s.floatCap / 1e8) < 40); }
function aKillOf(rows) {
  if (!rows || rows.length < 8) return null;
  const seg = rows.slice(-10);
  let peak = 0, peakI = -1;
  for (let k = 0; k < seg.length; k++) { const c = +seg[k].close || 0; if (c > peak) { peak = c; peakI = k; } }
  if (peakI < 2 || peak <= 0) return null;
  const base3 = +seg[Math.max(0, peakI - 3)].close || peak;
  const rise3 = (peak / base3 - 1) * 100;
  const lastC = +seg[seg.length - 1].close || 0;
  const dd = (lastC / peak - 1) * 100;
  if (rise3 >= 15 && dd <= -12) return { rise: +rise3.toFixed(1), dd: +dd.toFixed(1) };
  return null;
}
function scoreSmoothOf(code, raw, S, now) {
  // The original dryRun branch consumes only an earlier, committed EMA.
  let e=S.scoreSmooth?.get?.(code);
  if(e&&(!Number.isSafeInteger(e.at)||e.at<=0||e.at>=now||!Number.isFinite(e.ema)||
   !Array.isArray(e.hist)||e.hist.length>5||!e.hist.every(Number.isFinite)))e=null;
  if (e) e = {...e,hist:Array.isArray(e.hist)?e.hist.slice():[]};
  if (!e || now - e.at > 30 * 60 * 1000) e = { ema: raw, hist: [raw], at: now };
  else {
    e.ema = +(0.55 * raw + 0.45 * e.ema).toFixed(1);
    e.hist.push(e.ema); if (e.hist.length > 5) e.hist.shift();
    e.at = now;
  }
  const h = e.hist;
  let trend = 'flat', trendText = '持续性：样本积累中';
  if (h.length >= 3) {
    const d = h[h.length - 1] - h[0];
    if (d >= 3) { trend = 'rising'; trendText = `持续性：近${h.length}次扫描 ${h[0]}→${h[h.length-1]} 分，惯性增强`; }
    else if (d <= -3) { trend = 'falling'; trendText = `持续性：近${h.length}次扫描 ${h[0]}→${h[h.length-1]} 分，动能衰减`; }
    else trendText = `持续性：近${h.length}次扫描走平（${h[0]}→${h[h.length-1]}）`;
  }
  return { score: Math.round(Math.max(0, Math.min(100, e.ema))), rawScore: raw, trend, trendText };
}

function boardsOf(code,S) {
  const c = S.stockBoards?.get?.(code);
  if (!c || !c.boards) return null;
  const arr = c.boards.filter(b => b.name && b.name.length >= 2 &&
    !BOARD_BLACKLIST.some(k => b.name.includes(k)) && !BOARD_BLACK_RE.test(b.name) &&
    !GEO_BOARD_RE.test(b.name));
  return arr.length ? arr : null;
}
function sectorOfStock(stock, S, now=S.stocksAt, evidence=S.sectorEvidence) {
  try {
    const _ind = evidence?.groups ? evidence.industry : S.industry;
    if (_ind && stock.code && _ind[stock.code]) return _ind[stock.code];
  } catch (e) {}
  const zt = evidence?.groups ? evidence.limits.get(stock.code) : S.ztPool?.find(z => z.code === stock.code);
  if (zt && zt.sector) return zt.sector;
  const sec = evidence?.groups ? evidence.leaders.get(stock.code) : S.sectors?.find(x => x.leaderCode === stock.code);
  if (sec) return sec.name;
  try {
    if (S.secStocks && S.secStocks.size) {
      const hits = [];
      for (const [nm, c] of S.secStocks) {
        if (c && Array.isArray(c.list) && c.list.some(x => x && x.code === stock.code)) hits.push(nm);
      }
      const top = pickTopSector(hits, S, now, evidence);
      if (top) return top;
      if (hits.length) return hits[0];
    }
  } catch {}
  try {
    const bs = boardsOf(stock.code,S);
    if (bs && bs.length) {
      const rk = sectorRankMap(S,now);
      const inRank = bs.map(b => b && b.name).filter(n => n && rk.has(n));
      const known = pickTopSector(inRank, S, now, evidence) || inRank[0] || null;
      const good = bs.find(b => b.name && !GEO_BOARD_RE.test(b.name));
      const nm = known || (good && good.name) || null;
      if (nm) return nm;
    }
  } catch {}
  return '未知';
}
function sectorRankMap(S,now=S.stocksAt){
  const rows=S.sectors,day=String(S.sectorsDay||'').replace(/-/g,'');
  const m=new Map(),byName=new Map(),byCode=new Map(),conflicts=new Set();

  try{
    if(day===aShareCalendarDate(now)?.replace(/-/g,'')&&Array.isArray(rows)){
      const {fundsObservationView}=require('../core/quote-observation-view');
      for(const row of rows){
        if(typeof row?.name!=='string'||!row.name.trim())continue;
        const name=row.name,code=typeof row.code==='string'&&row.code.trim()?row.code:null,v=fundsObservationView(row,now);
        const validDate=[row.tradeDate,row.sourceTradeDate].every(d=>d==null||typeof d==='string'&&d.replace(/-/g,'')===day);
        const value=code&&validDate?v.analysisValue:null;
        const key=JSON.stringify([code,v.source,value,v.quoteAt,v.receivedAt,v.unit,v.mode]);
        const prior=byName.get(name);
        if(prior&&prior.key!==key)conflicts.add(name);
        if(!prior)byName.set(name,{name,key,value,at:v.quoteAt});
        if(code){const other=byCode.get(code);if(other&&other!==name){conflicts.add(name);conflicts.add(other);}byCode.set(code,name);}
      }
      [...byName.values()].filter(r=>r.value!==null&&!conflicts.has(r.name))
        .sort((x,y)=>y.value-x.value||x.name.localeCompare(y.name))
        .forEach((r,i)=>{m.set(r.name,i+1);});
    }
  }catch{m.clear();}
  return m;
}
function pickTopSector(names, S, now, evidence=S.sectorEvidence) {
  if (!Array.isArray(names) || !names.length) return null;
  const rk = sectorRankMap(S,now);
  let best = null, bz = -1, br = Infinity;
  for (const nm of names) {
    if (!nm) continue;
    const ztN = evidence?.groups ? (evidence.groups.get(nm) || 0) : (S.ztBySector && S.ztBySector[nm]) ? S.ztBySector[nm].length : 0;
    const r = rk.get(nm);
    const rr = (r == null ? Infinity : r);
    if (ztN > bz || (ztN === bz && rr < br)) { best = nm; bz = ztN; br = rr; }
  }
  if (bz <= 0 && br === Infinity) return null;
  return best;
}
function sectorHeat(sec, S, now=S.stocksAt, evidence=S.sectorEvidence) {
  if (!sec || sec === '未知') return { hot: false, cold: true, unknown: true, ztN: 0, rank: null, label: '❄️ 冷门·板块未知', short: '❄️冷门' };
  const n = evidence?.groups ? (evidence.groups.get(sec) || 0) : (S.ztBySector && S.ztBySector[sec] ? S.ztBySector[sec].length : 0);
  const rank = sectorRankMap(S,now).get(sec) || null;
  const hot = n > 0 || (rank != null && rank <= 25);
  if (hot) return { hot: true, cold: false, unknown: false, ztN: n, rank, label: n > 0 ? `🔥 ${sec}·${n}只涨停` : `🔥 ${sec}·资金第${rank}`, short: n > 0 ? `🔥主线·${n}只涨停` : `🔥热门·资金第${rank}` };
  return { hot: false, cold: true, unknown: false, ztN: 0, rank, label: `❄️ 冷门·${sec}${rank ? '·资金第' + rank : ''}`, short: '❄️冷门' };
}

module.exports={capTooSmall,sectorOfStock,sectorHeat,sectorRankMap,boardsOf,pickTopSector,
 reviewSnapshotFields,scoreSmoothOf,aKillOf,numNeutral,numGapRaw,numGap,calibratedProb,
 fundsNumber,fundsRounded,previousDay};
