// muse-source-sina-extra.mjs — 新浪行情源深挖隔离适配器（纯字段归一，无网络）
// 核查 2026-12-19（周六，样本为 2026-12-18 收盘后快照），小量公开请求，未绕任何限制。
// 调用方负责取数：须带 Referer: https://finance.sina.com.cn/（不带 hq 域返回 403，
//   背景已知）；hq/newSinaHy 为 GBK 文本，Market_Center/MoneyFlow 为 GBK 标注的 JSON
//   （名称已 \u 转义，UTF-8 解码亦可）。本文件只解析已解码文本/对象。
//
// 已证实（2026-12-19 实测）：
//  报价 hq.sinajs.cn/list=sh600519,sz000001：五档价量（量=股，含 117 股碎股可证）、
//    成交量股/成交额元、日期+时刻。指数五档全 0。无效代码返回空串 ""（不填零）。
//    批量：单请求 250 只、600 只均全量返回（222/600 行非空，其余为空串行），
//    故旧说"200 只上限"当前不成立；官方上限未知，全市场单请求未验（也不应这样打）。
//    chunkCodes 默认 500 为自设保守值（已证 ≥600 可行），非官方承诺。
//    时刻是更新戳非末笔成交：盘后样本 sz000001=16:30:00、sh600519=15:34:58。
//  榜单 Market_Center.getHQNodeData?node=hs_a：num 传 500 只回 100 行（每页上限 100，
//    全市场约 56 页）；hs_a 含北交所 bj 代码。字段仅 20 个（见 NODE_FIELDS），
//    无涨速、无量比、无异动字段。sort 实测可用：changepercent(涨幅榜)/turnoverratio/
//    amount/volume/symbol；sort=speed、sort=volumeratio 不报错、静默回退 symbol 升序
//    ——调用方必须白名单校验 + detectSortFallback 复核，否则拿到假榜单。
//    放量榜：只有 volume/amount/turnoverratio 代理口径，不是量比，须标注 proxy。
//    ticktime 盘后可达 16:29:30（更新戳），无日期。
//  板块 q/view/newSinaHy.php：49 行业聚合（背景已知数），字段=node,名称,家数,均价,
//    涨跌额,涨跌幅%,成交量股,成交额元,领涨代码,领涨涨幅%,领涨价,领涨涨跌额,领涨名；
//    无日期无时刻。成分股走 getHQNodeData?node=new_blhy 等，ticktime 仅时刻、
//    盘后同样漂移到 16:29。板块时点只能由成分 ticktime 推断并标注 inferred，
//    日期绝不编造（无 tradeDate 入参则 asOf=null）。
//  资金流 MoneyFlow（分钟主力不存在，证伪）：
//    ssi_ssfx_flzjtj?daima=sh600519 返回单个聚合快照，无日期无时刻；且与报价不一致
//      （样本 trade=1520.98/volume=3118721 vs 报价收盘 1516.44/3347004），
//      即盘中某时点截断的滞后快照，时点不可知，禁止当实时/分钟序列用。
//    ssl_qsfx_zjlrqs?daima= 返回全历史日级序列（单股 1.1MB，无分页参数已证），
//      调用方须本地截取并注意带宽；ssl_qsfx_lscjfb 为历史日级按 netamount 排序的
//      分布榜（非当日、非分钟）。板块资金 bkzjlr 两种前缀均 Service not found。
//    口径：新浪分类净流入表 r0、r1、r2、r3 依次为超大、大、小、散，阈值未证。
//      netamount 等于四档净额之和。changeratio 为小数
//      （0.0233=2.33%），与 Market_Center.changepercent 百分点不同，归一时分开；
//      curr_capital=流通股本万股（600519 样本 125008 万股勾稽成立）；
//      新浪资金页换手率按 turnover / 100 显示百分点。
//  异动：所探公开端点无异动字段/榜单（证伪范围限于此）；只能本地双快照派生
//    涨速/异动，派生值必须标 derived，不得冒充源字段。
//  K线（背景已知，未复测）：money.finance.sina.com.cn .../CN_MarketData.getKLineData
//    scale=5/30/60/240，字段 day/open/high/low/close/volume(股)。

import { quoteKeyForCode } from './muse-code-normalize.mjs';
import { isStrictDateString, payloadRejection } from './muse-wiring-state.mjs';
export const SINA_META = Object.freeze({
  source: 'sina',
  refererRequired: 'https://finance.sina.com.cn/',
  quoteBatchProvenAtLeast: 600, // 2026-12-19 实测单请求 600 只全回
  quoteBatchOfficialLimit: null,
  defaultChunkSize: 500,
  nodePageMax: 100, // num=500 实测只回 100
  supportedSorts: ['changepercent', 'turnoverratio', 'amount', 'volume', 'symbol', 'trade', 'pricechange', 'per', 'pb', 'mktcap', 'nmc'],
  provenSorts: ['changepercent', 'turnoverratio', 'amount', 'volume', 'symbol'],
  unsupportedSortsSilentFallback: ['speed', 'volumeratio'], // 实测静默回退 symbol 升序
  minuteMoneyFlow: false, // 证伪：只有无时点聚合快照 + 日级序列
  abnormalFeed: false,    // 所探端点无异动字段
  industryAggregateHasTimestamp: false,
});

const num = (v) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (s === '' || s === '-' || s === '--' || /^null$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const posOrNull = (v) => { const n = num(v); return n !== null && n > 0 ? n : null; };

export function toSinaSymbol(code) {
  const s = String(code ?? '').trim().toLowerCase();
  if (/^(sh|sz|bj)\d{6}$/.test(s)) return s;
  const m = /^(\d{6})\.(sh|sz|bj)$/i.exec(s);
  if (m) return m[2].toLowerCase() + m[1];
  if (/^\d{6}$/.test(s)) {
    const key = quoteKeyForCode(s);
    if (key) return key;
    if (/^[69]/.test(s)) return 'sh' + s;
    if (/^[03]/.test(s)) return 'sz' + s;
    if (/^[48]/.test(s)) return 'bj' + s;
  }
  return null;
}

export function chunkCodes(codes, size = SINA_META.defaultChunkSize) {
  if (!Number.isInteger(size) || size <= 0) throw new RangeError('chunk size must be positive integer');
  const seen = new Set(); const valid = []; const invalid = [];
  for (const c of codes ?? []) {
    const s = toSinaSymbol(c);
    if (!s) { invalid.push(c); continue; }
    if (!seen.has(s)) { seen.add(s); valid.push(s); }
  }
  const chunks = [];
  for (let i = 0; i < valid.length; i += size) chunks.push(valid.slice(i, i + size));
  return { chunks, invalid, chunkSize: size, chunkSizeIsOfficialLimit: false };
}

export const buildQuoteUrl = (symbols) =>
  `https://hq.sinajs.cn/list=${symbols.map(toSinaSymbol).filter(Boolean).join(',')}`;
export const buildNodeUrl = ({ node = 'hs_a', page = 1, num: n = 100, sort = 'changepercent', asc = 0 } = {}) => {
  assertSupportedSort(sort);
  const capped = Math.min(Math.max(1, n | 0), SINA_META.nodePageMax);
  return 'https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/' +
    `Market_Center.getHQNodeData?page=${page}&num=${capped}&sort=${sort}&asc=${asc}&node=${node}&_s_r_a=page`;
};

export function assertSupportedSort(sort) {
  if (!SINA_META.supportedSorts.includes(sort)) {
    throw new RangeError(`unsupported sina sort "${sort}": 源会静默回退 symbol 升序，禁止使用（涨速/量比/异动无源字段）`);
  }
  return sort;
}

// 报价文本 -> [{symbol, name, open, prevClose, price, high, low, bid1, ask1,
//   volumeShares, amountYuan, bids[5]{price,volumeShares}, asks[5], date, time, status, ext}]
// 空串行（无效/退市无行情）=> {symbol, missing:['payload']}，数值一律 null 不填零。
export function parseQuoteText(text) {
  const out = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = /hq_str_([a-z]{2}\d{6})="([^"]*)"/.exec(line.trim());
    if (!m) continue;
    const symbol = m[1]; const f = m[2].split(',');
    if (m[2] === '' || f.length < 32) { out.push({ symbol, name: null, price: null, missing: ['payload'] }); continue; }
    if (f[30].length !== 10 || f[31].length !== 8 || !isStrictDateString(`${f[30]}T${f[31]}`)) {
      out.push({symbol, name: f[0] || null, price: null, missing: ['timestamp']});
      continue;
    }
    const level = (i) => ({ volumeShares: num(f[i]), price: posOrNull(f[i + 1]) });
    const suspended = num(f[1]) === 0 && num(f[3]) !== null && num(f[4]) === 0 && num(f[5]) === 0;
    out.push({
      symbol, name: f[0] || null,
      open: posOrNull(f[1]), prevClose: posOrNull(f[2]),
      price: suspended ? null : posOrNull(f[3]),
      high: posOrNull(f[4]), low: posOrNull(f[5]),
      bid1: posOrNull(f[6]), ask1: posOrNull(f[7]),
      volumeShares: num(f[8]), amountYuan: num(f[9]),
      bids: [10, 12, 14, 16, 18].map(level),
      asks: [20, 22, 24, 26, 28].map(level),
      date: /^\d{4}-\d{2}-\d{2}$/.test(f[30]) ? f[30] : null,
      time: /^\d{2}:\d{2}:\d{2}$/.test(f[31]) ? f[31] : null,
      status: f[32] ?? null, ext: f[33] ?? null,
      suspendedOrDelisted: suspended,
      missing: [],
    });
  }
  return out;
}

export const NODE_FIELDS = Object.freeze(['symbol', 'code', 'name', 'trade', 'pricechange',
  'changepercent', 'buy', 'sell', 'settlement', 'open', 'high', 'low', 'volume', 'amount',
  'ticktime', 'per', 'pb', 'mktcap', 'nmc', 'turnoverratio']);

// Market_Center 行归一：volume=股 amount=元 mktcap/nmc=万元->元 changepercent/turnoverratio=百分点
// ticktime 仅时刻无日期（盘后可漂移至 16:29），asOf 需调用方给 tradeDate 才拼，标 inferredDate。
export function normalizeNodeRow(row, { tradeDate = null } = {}) {
  if (!row || typeof row !== 'object' || payloadRejection(row)) return null;
  const missing = [];
  const tick = /^\d{2}:\d{2}:\d{2}$/.test(row.ticktime ?? '') ? row.ticktime : null;
  if (!tick) missing.push('ticktime');
  if (!tradeDate) missing.push('date');
  const wanyuan = (v) => { const n = num(v); return n === null ? null : n * 1e4; };
  return {
    symbol: row.symbol ?? null, code: row.code ?? null, name: row.name ?? null,
    price: posOrNull(row.trade), priceChange: num(row.pricechange),
    changePct: num(row.changepercent), bid1: posOrNull(row.buy), ask1: posOrNull(row.sell),
    prevClose: posOrNull(row.settlement), open: posOrNull(row.open),
    high: posOrNull(row.high), low: posOrNull(row.low),
    volumeShares: num(row.volume), amountYuan: num(row.amount),
    tickTime: tick, per: num(row.per), pb: num(row.pb),
    marketCapYuan: wanyuan(row.mktcap), floatCapYuan: wanyuan(row.nmc),
    turnoverPct: num(row.turnoverratio),
    asOf: tradeDate && tick ? `${tradeDate}T${tick}+08:00` : null,
    asOfDateInferred: Boolean(tradeDate && tick),
    riseSpeedPct: null, volumeRatio: null, // 源无此字段，禁止填零冒充
    missing,
  };
}

// 榜单复核：请求 sort 与返回单调性不符（或 symbol 升序）=> 疑似静默回退。
export function detectSortFallback(rows, sort, asc = 0) {
  if (!Array.isArray(rows) || rows.length < 2) return { fallbackSuspected: false, reason: 'too-few-rows' };
  const vals = rows.map((r) => num(r?.[sort]));
  if (vals.some((v) => v === null)) return { fallbackSuspected: true, reason: `sort-field-missing:${sort}` };
  const mono = vals.every((v, i) => i === 0 || (asc ? vals[i - 1] <= v : vals[i - 1] >= v));
  return { fallbackSuspected: !mono, reason: mono ? 'monotonic-ok' : 'not-monotonic-in-requested-sort' };
}

// 行业聚合文本（newSinaHy.php，已 GBK 解码）-> 行数组。无日期无时刻，asOf 恒 null。
export function parseIndustryText(text) {
  const out = [];
  const re = /"(new_[a-z0-9]+)":"([^"]*)"/g;
  let m;
  while ((m = re.exec(String(text ?? ''))) !== null) {
    const f = m[2].split(',');
    if (f.length < 13) continue;
    out.push({
      node: f[0], name: f[1] || null, constituentCount: num(f[2]),
      avgPrice: num(f[3]), changeAmount: num(f[4]), changePct: num(f[5]),
      volumeShares: num(f[6]), amountYuan: num(f[7]),
      leader: { symbol: f[8] || null, changePct: num(f[9]), price: posOrNull(f[10]),
                priceChange: num(f[11]), name: f[12] || null },
      date: null, time: null, asOf: null, missing: ['date', 'time'],
    });
  }
  return out;
}

// 板块时点推断：只用成分 ticktime 最大值；盘后 >15:00 的戳标 afterHoursStamp，
// 无 tradeDate 不拼 asOf。返回值明确 inferred=true，不得当源时点签收。
export function inferSectorAsOf(constituentRows, { tradeDate = null } = {}) {
  const ticks = (constituentRows ?? []).map((r) => r?.ticktime ?? r?.tickTime)
    .filter((t) => /^\d{2}:\d{2}:\d{2}$/.test(t ?? ''));
  if (!ticks.length) return { asOf: null, maxTickTime: null, inferred: true, missing: ['ticktime'] };
  const maxTickTime = ticks.sort().at(-1);
  return {
    asOf: tradeDate ? `${tradeDate}T${maxTickTime}+08:00` : null,
    maxTickTime, inferred: true,
    afterHoursStamp: maxTickTime > '15:00:00',
    missing: tradeDate ? [] : ['date'],
  };
}

// MoneyFlow 聚合快照（flzjtj）：无时点。quote 入参用于滞后检测（价/量与报价不符）。
export function normalizeMoneyFlowSnapshot(obj, { quote = null } = {}) {
  if (!obj || obj.__ERROR || payloadRejection(obj)) return { error: obj?.__ERRORMSG ?? 'empty-or-rejected', missing: ['payload'] };
  const tier = (k) => ({ inYuan: num(obj[`${k}_in`]), outYuan: num(obj[`${k}_out`]), totalYuan: num(obj[k]) });
  const r0 = tier('r0'); const r1 = tier('r1'); const r2 = tier('r2'); const r3 = tier('r3');
  const net = (t) => (t.inYuan === null || t.outYuan === null ? null : t.inYuan - t.outYuan);
  const netAmountYuan = num(obj.netamount);
  const sumNet = [r0, r1, r2, r3].map(net).reduce((a, b) => (a === null || b === null ? null : a + b), 0);
  const staleSuspected = quote
    ? (posOrNull(obj.trade) !== null && quote.price !== null && Math.abs(posOrNull(obj.trade) - quote.price) > 0.005) ||
      (num(obj.volume) !== null && quote.volumeShares !== null && num(obj.volume) !== quote.volumeShares)
    : null;
  return {
    name: obj.name ?? null, price: posOrNull(obj.trade),
    changePct: num(obj.changeratio) === null ? null : num(obj.changeratio) * 100, // 小数->百分点
    volumeShares: num(obj.volume),
    floatShares: num(obj.curr_capital) === null ? null : num(obj.curr_capital) * 1e4, // 万股->股
    tiers: { r0, r1, r2, r3 }, // 分档阈值未证，仅保留厂商档号
    tierNetYuan: { r0: net(r0), r1: net(r1), r2: net(r2), r3: net(r3) },
    netAmountYuan,
    netCheckOk: sumNet !== null && netAmountYuan !== null
      ? Math.abs(sumNet - netAmountYuan) < 1 : null,
    // 无时点快照与日级接口分开，未证明快照单位前保留原始值。
    mainRatioPct: null, compassRaw: num(obj.r0x_ratio),
    turnoverRaw: num(obj.turnover), turnoverUnit: null,
    date: null, time: null, asOf: null, granularity: 'snapshot-unknown-time',
    staleSuspected, missing: ['date', 'time'],
  };
}

// MoneyFlow 日级序列（zjlrqs/lscjfb 行）：opendate 为交易日；只取最近 limit 条防全历史灌入。
export function normalizeMoneyFlowDaily(rows, { limit = 30 } = {}) {
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, limit).map((r) => ({
    date: /^\d{4}-\d{2}-\d{2}$/.test(r?.opendate ?? '') ? r.opendate : null,
    price: posOrNull(r?.trade),
    changePct: num(r?.changeratio) === null ? null : num(r.changeratio) * 100,
    netAmountYuan: num(r?.netamount),
    netRatio: num(r?.ratioamount),
    tierNetYuan: { r0: num(r?.r0_net), r1: num(r?.r1_net), r2: num(r?.r2_net), r3: num(r?.r3_net) },
    mainRatioPct: num(r?.r0_ratio) == null || Math.abs(num(r?.r0_ratio)) > 1 ? null : 100 * num(r?.r0_ratio),
    mainRatioRaw: num(r?.r0_ratio), compassDegrees: num(r?.r0x_ratio),
    turnoverRaw: num(r?.turnover), turnoverUnit: 'basis-points',
    turnoverPct: num(r?.turnover) == null ? null : num(r?.turnover) / 100,
    granularity: 'daily',
  }));
}

// 本地派生（源无涨速/异动）：双快照涨速，明确 derived，窗宽由调用方负责。
export function derivedRiseSpeedPct(prevPrice, nowPrice) {
  const a = posOrNull(prevPrice); const b = posOrNull(nowPrice);
  if (a === null || b === null) return { riseSpeedPct: null, derived: true, missing: ['price'] };
  return { riseSpeedPct: ((b - a) / a) * 100, derived: true, missing: [] };
}

export function normalizeKlineRow(row) { // 背景已知字段，未复测
  if (!row || typeof row !== 'object') return null;
  return {
    time: row.day ?? null, open: posOrNull(row.open), high: posOrNull(row.high),
    low: posOrNull(row.low), close: posOrNull(row.close), volumeShares: num(row.volume),
  };
}
