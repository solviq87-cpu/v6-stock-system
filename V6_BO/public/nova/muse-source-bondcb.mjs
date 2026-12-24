// muse-source-bondcb.mjs — 可转债/债券收益率/REITs/商品期货联动 隔离适配器（纯计算，无网络）
// 2026-12-19 wave4 核查结论固化：
// - 集思录：站方明示无官方API、未授权第三方接口、抓取违规封号不退费 → 禁止接入（见 SOURCE_REGISTRY）。
// - 宁稳网/CCREITS：无公开授权API文档/额度（CCREITS API需注册，配额以账户中心为准）→ 不接。
// - 可用路径=复用既有腾讯/新浪/东财报价通道取转债/REITs/期货价格（同上游、非官方、限频沿用
//   各源适配器），条款字段（转股价/强赎触发价等）来自东财数据中心类公开表（同东财上游），
//   溢价/双低/强赎计数在本模块自算并标注 computed；已公告强赎只能以公告为准，本模块不推断。
// - 国债收益率：中债(中央结算)/财政部曲线与中国货币网(CFETS)收盘曲线均为日频收盘后发布
//   （约17:15-17:30），无公开授权实时API/额度；盘中利率联动只能用国债期货价格proxy并标注。
// - 缺失一律 null，不填零；条款参数缺失时强赎计数返回 null，禁止默认套用130%/15/30。

import { payloadRejection } from './muse-wiring-state.mjs';
export const SOURCE_REGISTRY = Object.freeze([
  { id:'jisilu', name:'集思录', kind:'cb', authorized:false, usable:false,
    reason:'站方明示未提供官方API、未授权第三方接口，抓取违规封号；仅可人工浏览参照' },
  { id:'ninwin', name:'宁稳网', kind:'cb', authorized:false, usable:false,
    reason:'无公开API文档/授权/额度，页面抓取需cookie反爬；不接' },
  { id:'eastmoney-datacenter-cb', name:'东财数据中心可转债一览', kind:'cb-terms', authorized:false, usable:'reuse-only',
    reason:'与既有东财适配器同上游(IP风控)，提供转股价/转股价值/溢价/强赎触发价等条款字段；非独立源' },
  { id:'tencent-sina-quote', name:'腾讯/新浪报价', kind:'cb-reits-price', authorized:false, usable:'reuse-only',
    reason:'转债(11/12开头)与REITs(508/180开头)按场内证券代码复用既有批量报价；同上游非新源' },
  { id:'chinabond-yield', name:'中债/财政部国债收益率曲线', kind:'yield-curve', authorized:'public-daily', usable:'daily-only',
    reason:'中央结算编制、工作日约17:30发布3M-30Y；网页公开查询，无授权实时API/额度公布' },
  { id:'chinamoney-cfets', name:'中国货币网收盘收益率曲线', kind:'yield-curve', authorized:'public-daily', usable:'daily-only',
    reason:'CFETS工作日17:15发布收盘曲线；首页活跃券收益率实时展示但无授权API/额度' },
  { id:'ccreits', name:'CCREITS公募REITs平台', kind:'reits', authorized:false, usable:false,
    reason:'公开页免登录，API/MCP需注册且配额未公开；上游为TDX/新浪/东财聚合，非独立源' },
  { id:'sina-futures', name:'新浪期货主力连续', kind:'futures', authorized:false, usable:'reuse-only',
    reason:'nf_/RB0类主力连续实时价与日K，与既有新浪同上游；延迟与限频未官方公布' },
  { id:'futures-exchanges-eod', name:'五家期货交易所官方日行情', kind:'futures-eod', authorized:'public-daily', usable:'daily-only',
    reason:'上期/大商/郑商/中金/广期(+上期能源)收盘后日行情/持仓排名免费公开；无免费盘中API' },
]);

const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;

/** 代码分类：仅按代码段初筛，最终以证券主数据为准。 */
export function classifyCode(code) {
  const c = String(code ?? '').trim().toUpperCase().replace(/^(SH|SZ|BJ)/, '');
  if (/^(110|111|113|118)\d{3}$/.test(c)) return { kind:'convertible-bond', market:'SH' };
  if (/^(123|127|128)\d{3}$/.test(c)) return { kind:'convertible-bond', market:'SZ' };
  if (/^508\d{3}$/.test(c)) return { kind:'reits', market:'SH' };
  if (/^180\d{3}$/.test(c)) return { kind:'reits', market:'SZ' };
  if (/^(TS|TF|T|TL)\d{4}$/.test(c)) return { kind:'treasury-futures', market:'CFFEX' };
  return { kind:'unknown', market:null };
}

/** 转股价值=100/转股价*正股价；溢价率=转债价/转股价值-1(%)；双低=价+溢价率*100。computed标注。 */
export function cbPremium(input = {}) {
  if (payloadRejection(input)) return { ok:false, conversionValue:null, premiumPct:null, doubleLow:null, basis:'computed', reason:'payload-rejected' };
  const { cbPrice, stockPrice, conversionPrice } = input ?? {};
  const p=num(cbPrice), s=num(stockPrice), k=num(conversionPrice);
  if (p===null||s===null||k===null||k<=0||s<=0) return { ok:false, conversionValue:null, premiumPct:null, doubleLow:null, basis:'computed', reason:'missing-input' };
  const conversionValue = 100/k*s;
  const premiumPct = (p/conversionValue-1)*100;
  return { ok:true, conversionValue, premiumPct, doubleLow:p+premiumPct, basis:'computed',
           formula:'conversionValue=100/conversionPrice*stockPrice; premiumPct=(cbPrice/conversionValue-1)*100' };
}

/**
 * 强赎条件计数：terms 必须由条款/公告显式提供 {triggerRatioPct, windowDays, requiredDays}，
 * closes 为正股收盘价序列(旧→新)且须与 conversionPrices 同长或给单一 conversionPrice。
 * 只判“条件计数”，不判“已公告强赎”（公告状态须另行以公告为准）。
 */
export function cbRedeemCountdown({ closes, conversionPrice, conversionPrices, terms } = {}) {
  if (!terms || num(terms.triggerRatioPct)===null || !Number.isInteger(terms.windowDays) || !Number.isInteger(terms.requiredDays))
    return { ok:false, satisfiedDays:null, remainingDays:null, conditionMet:null, reason:'terms-missing-no-default-assumed' };
  if (!Array.isArray(closes) || closes.length < terms.windowDays)
    return { ok:false, satisfiedDays:null, remainingDays:null, conditionMet:null, reason:'insufficient-closes' };
  const win = closes.slice(-terms.windowDays);
  let satisfied = 0;
  for (let i=0;i<win.length;i++) {
    const close=num(win[i]);
    const k = Array.isArray(conversionPrices) ? num(conversionPrices[conversionPrices.length-terms.windowDays+i]) : num(conversionPrice);
    if (close===null||k===null||k<=0) return { ok:false, satisfiedDays:null, remainingDays:null, conditionMet:null, reason:'missing-close-or-conversion-price' };
    if (close >= k*terms.triggerRatioPct/100) satisfied++;
  }
  return { ok:true, satisfiedDays:satisfied, requiredDays:terms.requiredDays, windowDays:terms.windowDays,
           remainingDays:Math.max(0, terms.requiredDays-satisfied), conditionMet:satisfied>=terms.requiredDays,
           basis:'computed-from-closes-and-terms', announcedRedemption:null,
           note:'conditionMet仅为条款计数，不等于发行人已公告强赎' };
}

/** 收益率曲线归一：points=[{tenorYears,yieldPct}]，curveDate必填；利差bp自算；日频非实时。 */
export function yieldCurveSummary(input = {}) {
  if (payloadRejection(input)) return { ok:false, reason:'payload-rejected', realtime:false };
  const { curveDate, points, source } = input ?? {};
  if (!curveDate || !Array.isArray(points) || !points.length)
    return { ok:false, reason:'missing-curve-date-or-points', realtime:false };
  const clean = points.map(p=>({tenorYears:num(p.tenorYears), yieldPct:num(p.yieldPct)}))
                      .filter(p=>p.tenorYears!==null&&p.yieldPct!==null)
                      .sort((a,b)=>a.tenorYears-b.tenorYears);
  if (!clean.length) return { ok:false, reason:'no-valid-points', realtime:false };
  const at = y => clean.find(p=>Math.abs(p.tenorYears-y)<1e-9)?.yieldPct ?? null;
  const y2=at(2), y10=at(10), y30=at(30);
  return { ok:true, source:source??null, curveDate, realtime:false, frequency:'daily-after-close',
           points:clean, y2, y10, y30,
           spread10y2yBp:(y2!==null&&y10!==null)?(y10-y2)*100:null,
           spread30y10yBp:(y10!==null&&y30!==null)?(y30-y10)*100:null, basis:'computed-spread' };
}

/** REITs折溢价：净值多为季报口径，必须带navDate并报年龄，禁止冒充实时净值。 */
export function reitsDiscount({ price, navPerShare, navDate, asOfDate } = {}) {
  const p=num(price), nav=num(navPerShare);
  if (p===null||nav===null||nav<=0||!navDate) return { ok:false, discountPct:null, reason:'missing-price-nav-or-navdate' };
  let navAgeDays=null;
  if (asOfDate) { const d=(Date.parse(asOfDate)-Date.parse(navDate))/86400000; if (Number.isFinite(d)) navAgeDays=Math.round(d); }
  return { ok:true, discountPct:(p/nav-1)*100, navDate, navAgeDays, basis:'computed',
           note:'负值=折价；净值为披露口径非实时，年龄过大时仅作参照' };
}

/** 商品期货→A股板块联动映射（proxy参照，非因果/非信号）。 */
export const FUTURES_LINKAGE = Object.freeze({
  RB:{name:'螺纹钢', sectors:['钢铁','建筑']}, HC:{name:'热轧卷板', sectors:['钢铁','汽车','家电']},
  CU:{name:'铜', sectors:['有色金属','电网设备']}, AL:{name:'铝', sectors:['有色金属']},
  AU:{name:'黄金', sectors:['贵金属']}, AG:{name:'白银', sectors:['贵金属','光伏']},
  SC:{name:'原油', sectors:['石油石化','航运','航空']}, M:{name:'豆粕', sectors:['饲料','养殖']},
  C:{name:'玉米', sectors:['饲料','种业']}, SA:{name:'纯碱', sectors:['光伏玻璃','化工']},
  FG:{name:'玻璃', sectors:['建材','光伏']}, LC:{name:'碳酸锂', sectors:['锂电池','新能源车']},
  SI:{name:'工业硅', sectors:['光伏','有机硅']}, I:{name:'铁矿石', sectors:['钢铁','矿业']},
  JM:{name:'焦煤', sectors:['煤炭','钢铁']}, J:{name:'焦炭', sectors:['煤炭','钢铁']},
});
export function futuresLinkage(symbol) {
  const s=String(symbol??'').trim().toUpperCase().replace(/0$/,'').replace(/\d{3,4}$/,'');
  const hit=FUTURES_LINKAGE[s];
  return hit ? { ok:true, symbol:s, ...hit, basis:'proxy-reference-only' }
             : { ok:false, symbol:s||null, sectors:null, reason:'unmapped-symbol' };
}
