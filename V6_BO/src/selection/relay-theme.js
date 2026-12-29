'use strict';
// f70ee237 server.js 7000–7041, 7320–7337, 22703–22785, 22809–22857.
// One caller-owned snapshot. Never use a prior day's cached role.
const {GEO_BOARD_RE,BOARD_BLACKLIST}=require('./relay-sectors');
const {fundsNumber}=require('./relay-factors');
function boardHeight(row) {
  if (row?.streakCont === false || !Number.isSafeInteger(row?.limitUpCount)) return null;
  return row.limitUpCount > 0 || (row.limitUpCount === 0 && row.strong === true) ? row.limitUpCount : null;
}
function computeMainlineFor(S,now=Date.now()) {
  if (!S.ztPool.length) return null;
  const stats = Object.create(null);
  for (const z of S.ztPool) {
    // 主线必须是行业/题材，地域板块（长江三角/浙江板块…）与泛概念黑名单一律不算
    // （兜底：sectorOfStock 已过滤过一层，这里再挡一次，防止别的路径绕过来）
    const sec0 = z.sector || '';
    // ⚠️ 2026-10-02 修：原来空 sector 会造出一个名为 '' 的分组，把当天全部涨停票
    //    塞进同一个"主线"里 —— 同花顺兜底源（无行业字段）下就是「 52只」这种废主线。
    //    归不出的票宁可不入主线，也不能编一条假主线。
    if (!sec0 || sec0 === '未知') continue;
    if (GEO_BOARD_RE.test(sec0) || (typeof BOARD_BLACKLIST !== 'undefined' && BOARD_BLACKLIST.indexOf(sec0) >= 0)) continue;
    const g = stats[z.sector] = stats[z.sector] || { sector: z.sector, count: 0, maxLb: 0, lbSum: 0, stocks: [] };
    g.count++;
    const lb = boardHeight(z);
    if (lb === null) {
      g.lbSum = g.maxLb = null;
    } else if (g.lbSum !== null) {
      g.lbSum += lb;
      if (lb > g.maxLb) g.maxLb = lb;
    }
    g.stocks.push({ name: z.name, code: z.code, lb, prob: null });
  }
  const flow = new Map((S.sectors || []).map(s => [s.name, fundsNumber(s.mainInflow)]));
  const arr = Object.values(stats);
  for (const g of arr) {
    g.stocks.sort((a, b) => b.lb - a.lb);
    g.inflow = flow.get(g.sector) ?? null;
  }
  // A group with unknown height can displace a complete group. Preserve all
  // rows for inspection but do not publish a fabricated cross-group Top 5.
  if (arr.some(g => g.lbSum === null)) return { time: new Date(now).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai'}),
    sourceDay:S.ztDay, items:[], incompleteGroups:arr, reason:'连续板位不全，主线排名待核验' };
  // 主线强度 = 涨停家数×2 + 连板总高度（板块资金流可用时作参考展示）
  arr.sort((a, b) => (b.count * 2 + b.lbSum) - (a.count * 2 + a.lbSum));
  return { time: new Date(now).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai'}), sourceDay:S.ztDay, items: arr.slice(0, 5) };
}
function buildZTRoleMap(S) {
  const roleOf = new Map();
  if(S.ztPoolSourceStatus&&S.ztGroupingSource!==S.ztPoolSourceStatus)return roleOf;
  try {
    for (const [sec, arr] of Object.entries(S.ztBySector || {})) {
      if(!Array.isArray(arr))continue;
      const { map } = classifySectorRoles(arr);
      // ⛔ secZTDay 必须跟着 secZT 一起带出去：数量词和它所数的那批涨停不能分开走，
      //    否则下游拿到一个裸数字，只能靠猜（猜的结果就是写死"昨日"）。
      for (const z of arr) {
        if(!z?.code)continue;
        roleOf.set(z.code,roleOf.has(z.code)?{role:null,lb:null,secZTDay:S.ztDay||''}:
          {role:map.get(z.code)??null,lb:boardHeight(z),secZT:arr.length,secZTDay:S.ztDay||'',sector:sec});
      }
    }
  } catch {roleOf.clear();}
  return roleOf;
}
const THEME_RULES = [
  { key: '电池·储能', kw: ['固态电池', '钠离子', '锂电池', '锂电', '磷酸铁锂', '锌锰电池', '储能', '电池'] },
  { key: '光伏', kw: ['光伏', '硅料', 'HJT', '钙钛矿'] },
  { key: '创新药', kw: ['创新药', '仿制药', '抗生素', '疫苗'] },
  { key: '化工', kw: ['甲醇', '化工', '生物柴油', '涤纶', '有机硅'] },
  { key: '油气', kw: ['油运', '油气', '天然气', 'LNG', '可燃冰', '页岩气'] },
  { key: '算力·存储', kw: ['算力', '存储', '半导体', '光刻胶', 'PCB'] },
];

// 主线归并唯一出口：涨停原因优先（当日真实驱动），板块名兜底（reason 为空时仍能归并）
function themeKeyOf(z) {
  const sec = (z && z.sector) || '';
  const why = (z && z.reason) || '';
  for (const r of THEME_RULES) for (const kw of r.kw) if (why.indexOf(kw) >= 0) return r.key;
  for (const r of THEME_RULES) for (const kw of r.kw) if (sec.indexOf(kw) >= 0) return r.key;
  return sec || '未知';
}
// 题材词 → 主线：与 themeKeyOf 共用同一份 THEME_RULES（2026-10-09 补），
// 命中词表归到主线 key，否则保留细分题材名（车路协同/低空智联这类非主线题材）。
// ⛔ 绝不允许再写第二份词表 —— es 轮教训就是两套命名对不上，恒失败且不报错。
function themeOfSec(sec) {
  if (!sec) return '未知';
  for (const r of THEME_RULES) for (const kw of r.kw) if (sec.indexOf(kw) >= 0) return r.key;
  return sec;
}

// 主线强度（供一进二/连板接力选股：主线强则票强，主线弱则个体难独活）
function themeStrengthOf(z,{closedDay=null,state,now=Date.now()}={}) {
  const theme = themeKeyOf(z);
  const ztAll = state.ztPool || [];
  const arr = theme && theme !== '未知' ? ztAll.filter(x => themeKeyOf(x) === theme) : [];
  const n = arr.length;
  if (!n) return { score: 0, grade: '弱', theme, sectorZT: 0, maxLb: 1, roleScore: 0, sealSum: 0, inflowSum: null };
  if (arr.some(x=>boardHeight(x)===null)) return { score:null, grade:null, theme, sectorZT:n, maxLb:null,
    roleScore:null, sealSum:null, inflowSum:null, incomplete:true, reason:'连续板位不全' };
  // ① 梯队规模（40）：主线涨停家数 —— 梯队有多宽，才是「强不强的直接证据」；按主线合并后统计，不再被板块名拆散
  const scaleScore = n >= 15 ? 40 : n >= 10 ? 32 : n >= 6 ? 24 : n >= 4 ? 16 : n >= 2 ? 8 : 3;
  // ② 梯队完整度（20）：龙头 + 龙二（+中军）齐全 = 主线有人气有承接，不是孤军
  const roles = classifySectorRoles(arr);
  let roleScore = 0;
  if (roles.leader && roles.deputy) roleScore = n >= 3 ? 20 : 12;
  else if (roles.leader) roleScore = n >= 3 ? 8 : 5;
  // ③ 连板高度（20）：主线最高板决定空间高度
  const maxLb = Math.max(...arr.map(x => x.limitUpCount));
  const heightScore = maxLb >= 5 ? 20 : maxLb >= 4 ? 16 : maxLb >= 3 ? 12 : maxLb >= 2 ? 6 : 0;
  // ④ 封单强度（10）：主线封单总额 —— 真金白银的承接力度
  let sealSum = 0;
  for (const x of arr) sealSum += Number(x.sealAmount) || 0;
  const sealScore = sealSum >= 5e8 ? 10 : sealSum >= 2e8 ? 7 : sealSum >= 1e8 ? 4 : sealSum >= 5e7 ? 2 : 0;
  // ⑤ 资金（10）：主线成分主力净流入合计（从个股快照聚合，不依赖那套对不上的板块榜）
  //    建一次索引再查，避免每只成分都全表 find（state.stocks 约5000只 × 每轮数十次调用）
  const {baseMainFlowAtTick,quoteRecordId,retainableQuote,mainFlowAtTick}=require('../core/quote-observation-view');
  const {aShareCalendarDate}=require('../core/a-share-calendar');
  const {normalizeDay}=require('../core/limit-reason-evidence');
  const day=normalizeDay(state.ztDay);
  const close=day&&closedDay===day?Date.parse(day+'T15:00:00+08:00'):null;
  let inflowSum = 0;
  const sIdx=state.stockIndex||new Map();
  if(!state.stockIndex)for(const row of state.stocks||[])sIdx.set(row.code,sIdx.has(row.code)?null:row);
  const memberCodes=new Set();
  for (const x of arr) {
    const s = sIdx.get(x.code);
    if(!day||!s||s.stale===true||memberCodes.has(x.code)||
      x.tradeDate!=null&&normalizeDay(x.tradeDate)!==day||
      !Number.isSafeInteger(s.quoteAt)||aShareCalendarDate(s.quoteAt)!==day){
      inflowSum=null;
      break;
    }
    const received=Math.max(s.receivedAt,s.fundsRetrievedAt);
    const datedClose=s.quoteAt===close&&received<=now&&quoteRecordId(s)&&retainableQuote(s)&&mainFlowAtTick(s,received);
    if(!datedClose&&!baseMainFlowAtTick(s,now)){
      inflowSum=null;
      break;
    }
    memberCodes.add(x.code);
    inflowSum += s.mainInflow;
  }
  const fundScore = inflowSum >= 5e8 ? 10 : inflowSum >= 2e8 ? 7 : inflowSum >= 5e7 ? 4 : inflowSum > 0 ? 2 : 0;
  const score = scaleScore + roleScore + heightScore + sealScore + fundScore;
  const grade = score >= 60 ? '强' : score >= 40 ? '中' : '弱';
  return { score, grade, theme, sectorZT: n, maxLb, roleScore, sealSum, inflowSum,
           scaleScore, heightScore, sealScore, fundScore };
}
function isMainlineStock(z, secStrength, state) {
  if (secStrength.incomplete) return {ok:false, reason:'连续板位不全，主线强度待核验'};
  const ml = (state.mainline && state.mainline.items) || [];
  const theme = secStrength.theme;
  // 主判据：个股归并后的主线恰好在当日主流板块榜上（同主线涨停家数最多、连板最高）
  const hit = ml.find(m => m.sector && m.sector !== '未知' && (m.sector === theme || m.sector === z?.sector));
  if (hit) return { ok: true, reason: `${theme}(当日主流·同主线涨停${hit.count}只·最高${hit.maxLb}板)` };
  // 兜底：主线强度达中档(>=40)也算够主流，避免 Top5 边界上的强主线被误杀（但弱主线绝不许蒙混）
  if (secStrength.score >= 40) return { ok: true, reason: `${theme}·主线强度${secStrength.score}·中(准主流)` };
  return { ok: false, reason: `${theme}·主线强度${secStrength.score}·弱(非主流)` };
}
function classifySectorRoles(arr) {
  const map = new Map();
  if (!arr || !arr.length) return { map, leader: null, mid: null, deputy: null };
  // 连板高度：涨停池≥1板；扩展的题材强势股显式0板（未涨停但带动性强，同样可评龙一/龙二/中军）
  const lbOf = boardHeight;
  if (arr.some(x=>!x?.code||lbOf(x)===null)||new Set(arr.map(x=>x.code)).size!==arr.length) return {map, leader:null, mid:null, deputy:null, incomplete:true};
  // Ordering in the provider response is not a measure of sector leadership.
  function uniqueBest(rows, byHeight) {
    if (!rows.length) return null;
    const height = byHeight ? Math.max(...rows.map(lbOf)) : null;
    const peers = byHeight ? rows.filter(x => lbOf(x) === height) : rows;
    if (peers.length === 1) return peers[0];
    if (peers.some(x => !Number.isFinite(x.amount) || x.amount <= 0)) return null;
    const max = Math.max(...peers.map(x => x.amount));
    const winners = peers.filter(x => x.amount === max);
    return winners.length === 1 ? winners[0] : null;
  }
  const leader = uniqueBest(arr, true);
  if (!leader) return {map, leader, mid:null, deputy:null, incomplete:true};
  map.set(leader.code, 'leader');
  const seconds = arr.filter(x => x !== leader && lbOf(x) >= 2);
  const deputy = uniqueBest(seconds, true);
  if (seconds.length && !deputy) return {map, leader, mid:null, deputy, incomplete:true};
  if (deputy) map.set(deputy.code, 'deputy');
  const rest = arr.filter(x => x !== leader && x !== deputy);
  const mid = uniqueBest(rest, false);
  if (rest.length && !mid) return {map, leader, mid, deputy, incomplete:true};
  for (const x of rest) map.set(x.code, x === mid ? 'mid' : 'follow');
  return { map, leader, mid, deputy };
}

// f70ee237 server.js 22539–22661. Enrichment data are read exclusively
// from this publication. No board fetch or in-place edit of the input pool.
function groupLimits(S,now){
 const A=require('../../analysis');
 const {reasonMatchesDay}=require('../core/limit-reason-evidence');
 const {boardsOf}=require('./auction-common');
 const zt=S.ztPool.map(z=>({...z,reason:reasonMatchesDay(z,S.day)&&
  (z.reasonReceivedAt==null||z.reasonReceivedAt<=now)?z.reason:''}));
 const REASON_STOP = /(业绩|营收|利润|净利|扭亏|预增|预减|预盈|预亏|增长|下滑|上涨|中标|订单|签约|回购|增持|减持|注销|配售|融资|定增|并购|重组|投资|投产|扩产|产能|出口|海外|外销|H股|A股|转板|摘帽|更名|国资|国企|央企|划转|处置|诉讼|仲裁|处罚|立案|调查|退市|风险|分红|派息|送转|高送转|次新|新股|破发|解禁|质押|担保|担保人|董事长|总经理|实控人|股东|控股权|合并|分拆|停牌|复牌|涨停|连板|首板|封单|炸板|渠道|船队|集采|仿创)/;
 const reasonThemes = z => {
   const why = String(z.reason || '').trim().replace(/["'“”‘’「」『』]/g, '');
   if (!why) return [];
   return why.split(/[+＋、,，;；]/).map(t => t.trim())
     .filter(t => t && t.length >= 2 && t.length <= 12 && !REASON_STOP.test(t));
 };
 const boardStat = Object.create(null); // 题材热度：该题材当日涨停家数（越多说明越像主线题材）
 for (const z of zt) {
   for (const b of (boardsOf(z.code,S) || [])) {
     if (!boardStat[b.name]) boardStat[b.name] = { zt: 0, pct: b.pct || 0 };
     boardStat[b.name].zt++;
   }
   for (const t of reasonThemes(z)) {
     const tk = themeOfSec(t);
     if (!boardStat[tk]) boardStat[tk] = { zt: 0, pct: 0 };
     boardStat[tk].zt++;
   }
 }
 const tooBroad = nm => ((boardStat[nm] || { zt: 0 }).zt) > zt.length * 0.4;
 const secPct = new Map((S.sectors || []).map(x => [x.name, +(x.pct || 0).toFixed(2)]));
 const heatOf = nm => {
   const st = boardStat[nm];
   if (!st) return 0;
   return st.zt * 10 + Math.max(secPct.get(nm) || st.pct || 0, 0);
 };
 const ztCodes = new Set(zt.map(z => z.code));
 const themeActive = new Set(); // 当日有成员涨停的自定义题材
 for (const [code, th] of Object.entries(S.themeMap || {})) {
   if (code === '_note') continue;
   if (ztCodes.has(code)) themeActive.add(th);
 }
 const bySec = Object.create(null);
 for (const z of zt) {
   const isDelisting = A.isDelistingName(z.name);
   const tm = (S.themeMap || {})[z.code];
   if (tm && themeActive.has(tm)) z.sector = tm;      // ① 人工共识题材（优先）
   else if (!isDelisting) {                            // ②③ 自动纠偏（退市整理期股不走这条，见上）
     const rts = reasonThemes(z);
     let themed = false;
     if (rts.length) {
       const hotRt = rts.filter(t => (boardStat[themeOfSec(t)] || { zt: 0 }).zt >= 2);
       if (hotRt.length) {
         z.themes = rts;                                     // 细分题材词（前端展示多题材）
         const best = hotRt.sort((a, b) => (boardStat[themeOfSec(b)].zt - boardStat[themeOfSec(a)].zt))[0];
         z.sector = themeOfSec(best);                        // 主线口径（下游聚合兼容）
         themed = true;
       }
     }
     if (!themed) {
       const bs = boardsOf(z.code,S);
       if (bs && bs.length) {
         const best = [...bs].sort((a, b) => heatOf(b.name) - heatOf(a.name))[0];
         if (A.canOverrideSector({
           name: z.name, board: best.name,
           ztCount: (boardStat[best.name] || { zt: 0 }).zt,
           heatBest: heatOf(best.name), heatCur: heatOf(z.sector), tooBroad: tooBroad(best.name)
         })) z.sector = best.name;
       }
     }
   }
   z.sector = themeOfSec(z.sector);
   if(z.sector==='未知')continue; // Missing sector labels are not a common theme.
   (bySec[z.sector] = bySec[z.sector] || []).push(z);
 }
 const state={...S,ztPool:zt,ztBySector:bySec,ztGroupingSource:S.ztPoolSourceStatus};
 state.mainline=computeMainlineFor(state,now);
 return state;
}
module.exports={classifySectorRoles,boardHeight,buildZTRoleMap,themeStrengthOf,themeKeyOf,
 computeMainlineFor,isMainlineStock,themeOfSec,groupLimits};
