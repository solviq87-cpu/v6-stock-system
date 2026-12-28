// 行情源深挖 2/15：富途 OpenD 隔离适配器（纯归一，不登录/不联网/不交易）。
// 依据 Futu API 文档 v10.13（openapi.futunn.com，2026-12-19 核查）：
// - A股证券/ETF/指数/板块：境内认证客户免费 LV1、国际客户暂不支持；
//   境内/国际以 OpenD 登录 IP 区分（故须境内直连、境外 VPN 出口不行）。
// - 订阅额度：总资产<1万HKD（含未开户）100；每股每类型占 1 额度
//   （QUOTE/TICKER/ORDER_BOOK 各占 1），反订阅须订阅满 1 分钟，
//   全部连接反订阅才释放。A股 LV1 摆盘 5 档、支持订阅。
// - 快照 get_market_snapshot 限频 60 次/30 秒（批量 1 次计 1 次）；
//   单批上限 400 只为背景矩阵口径，本次官方页未见该条，未判定。
// - 资金流向 get_capital_flow：in/main/super/big/mid/sml_in_flow +
//   capital_flow_item_time/last_valid_time，行内无 code（串股靠请求方）。
// - 资金分布 get_capital_distribution：capital_in/out_{super,big,mid,
//   small} + update_time，行内亦无 code。四档阈值文档未公开，未判定。
// - 逐笔 get_rt_ticker（须先订阅 TICKER）：sequence/time/price/volume/
//   turnover/ticker_direction/type；摆盘 get_order_book（须先订阅
//   ORDER_BOOK）：Bid/Ask=[价,量(股),委托数,明细] + svr_recv_time_*。
// - 板块：get_plate_list/get_plate_stock（成分）/get_owner_plate（所属）；
//   板块异动无专用推送接口，快照含 plate_raise/fall/equal_count，
//   异动须以板块快照涨跌+成分快照自算，未实测。
// - 涨速无原生字段：以 QUOTE/快照 last_price+prev_close_price+
//   data_date/data_time（或 update_time）序列自算，kind=calculated。
// 用户未在 Windows 登录 OpenD：以下全部为文档口径，真实回包未判定；
// 缺失/NaN/'N/A' 一律 null+missing，不填零、不冒充已验证。
import {payloadRejection} from './muse-wiring-state.mjs';

export const FUTU_LIMITS = Object.freeze({
  source: 'futu-opend', docVersion: 'v10.13', verifiedLive: false,
  aShare: {level: 'LV1', freeFor: 'mainland-ip-only',
    international: 'unsupported', orderBookLevels: 5},
  subscriptionQuotaBase: 100, quotaPerStockPerType: 1,
  unsubscribeMinHoldSec: 60,
  snapshot: {batchMax: 400, batchMaxVerified: false,
    maxRequestsPer30s: 60, batchCountsAsOne: true},
  realtimeGet: {requiresSubscribe: true, noRateLimit: true,
    emptyWaitSec: 3},
  capitalTierThresholds: null, // 四档金额阈值未公开，未判定
});

const CODE_RE = /^(SH|SZ)\.(\d{6})$/;
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v
  : (typeof v === 'string' && /^-?\d+(?:\.\d+)?$/.test(v.trim()) &&
     Number.isFinite(Number(v))) ? Number(v) : null;
const isRow = r => r && typeof r === 'object' && !Array.isArray(r) &&
  !payloadRejection(r);

// 'YYYY-MM-DD HH:mm:ss[.fff]' 按 Asia/Shanghai 解释（文档未标时区，未判定）
export function parseFutuTime(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/
    .exec(typeof s === 'string' ? s.trim() : '');
  if (!m) return null;
  const [, y, mo, d, h, mi, se, ms] = m;
  if (+h > 23 || +mi > 59 || +se > 59) return null;
  const at = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${se}` +
    `.${(ms ?? '0').padEnd(3, '0')}+08:00`);
  if (!Number.isFinite(at)) return null;
  // 非法日历日（02-30）Date.parse 会进位，须回读核对
  const back = new Date(at + 8 * 3600e3).toISOString();
  if (back.slice(0, 10) !== `${y}-${mo}-${d}` ||
      back.slice(11, 19) !== `${h}:${mi}:${se}`) return null;
  return {at, date: `${y}-${mo}-${d}`, time: `${h}:${mi}:${se}`,
    timeZoneAssumed: 'Asia/Shanghai-unverified'};
}
const dateOk = s => typeof s === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) && parseFutuTime(`${s} 00:00:00`)?.date === s;

export function parseFutuCode(code) {
  const m = CODE_RE.exec(typeof code === 'string' ? code.trim() : '');
  return m ? {futuCode: `${m[1]}.${m[2]}`, market: m[1], code: m[2],
    key: `${m[1].toLowerCase()}${m[2]}`} : null;
}

const base = (status, pc, extra = {}) => ({status,
  code: pc?.code ?? null, futuCode: pc?.futuCode ?? null,
  source: 'futu-opend', verifiedLive: false, at: null, date: null,
  missingFields: [], ...extra});
const collect = (row, fields) => {
  const out = {}, missing = [];
  for (const [name, field] of Object.entries(fields)) {
    out[name] = num(row[field]);
    if (out[name] === null) missing.push(field);
  }
  return {out, missing};
};
const closeEnough = (a, b) =>
  Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.001);

// 主力四档（资金流向行）：厂商按单大小分档计算，非账户身份、非交易所原生。
export function normalizeFutuCapitalFlow(row, {expectedCode, expectedDate} = {}) {
  const pc = parseFutuCode(expectedCode);
  if (!pc) return base('invalid', null, {note: 'expected-code-required-no-code-in-row'});
  if (expectedDate !== undefined && !dateOk(expectedDate))
    return base('invalid', pc);
  if (!isRow(row)) return base('missing', pc);
  const {out, missing} = collect(row, {netYuan: 'in_flow',
    mainNetYuan: 'main_in_flow', superNetYuan: 'super_in_flow',
    bigNetYuan: 'big_in_flow', midNetYuan: 'mid_in_flow',
    smlNetYuan: 'sml_in_flow'});
  const t = parseFutuTime(row.capital_flow_item_time);
  const lastValid = row.last_valid_time === 'N/A' ? null
    : parseFutuTime(row.last_valid_time);
  if (!t) missing.push('capital_flow_item_time');
  if (missing.length) return base('missing', pc, {missingFields: missing});
  // 恒等式仅作 checks 报告：定义未经实测，不一致不改值、不冒充已核
  const checks = {
    mainEqSuperBig: closeEnough(out.mainNetYuan,
      out.superNetYuan + out.bigNetYuan),
    netEqFourTiers: closeEnough(out.netYuan, out.superNetYuan +
      out.bigNetYuan + out.midNetYuan + out.smlNetYuan)};
  const stale = expectedDate !== undefined && t.date !== expectedDate;
  return base(stale ? 'stale' : 'ok', pc, {...out, at: t.at, date: t.date,
    lastValidAt: lastValid?.at ?? null, kind: 'vendor-calculated',
    codeSource: 'request-unverified', checks,
    definition: '主力=特大单+大单(富途厂商分档,阈值未公开)'});
}

// 资金分布（当日累计快照）：四档流入/流出原生，净额为自算。
export function normalizeFutuCapitalDistribution(row,
    {expectedCode, expectedDate} = {}) {
  const pc = parseFutuCode(expectedCode);
  if (!pc) return base('invalid', null, {note: 'expected-code-required-no-code-in-row'});
  if (expectedDate !== undefined && !dateOk(expectedDate))
    return base('invalid', pc);
  if (!isRow(row)) return base('missing', pc);
  const tiers = ['super', 'big', 'mid', 'small'];
  const {out, missing} = collect(row, Object.fromEntries(tiers.flatMap(t =>
    [[`${t}InYuan`, `capital_in_${t}`], [`${t}OutYuan`, `capital_out_${t}`]])));
  const t = parseFutuTime(row.update_time);
  if (!t) missing.push('update_time');
  if (Object.values(out).some(v => v !== null && v < 0))
    return base('invalid', pc, {note: 'in-out-must-be-nonnegative'});
  if (missing.length) return base('missing', pc, {missingFields: missing});
  const net = Object.fromEntries(tiers.map(x =>
    [`${x}NetYuan`, out[`${x}InYuan`] - out[`${x}OutYuan`]]));
  const stale = expectedDate !== undefined && t.date !== expectedDate;
  return base(stale ? 'stale' : 'ok', pc, {...out, ...net,
    mainNetYuan: net.superNetYuan + net.bigNetYuan,
    netYuan: tiers.reduce((s, x) => s + net[`${x}NetYuan`], 0),
    at: t.at, date: t.date, kind: 'vendor-calculated',
    netKind: 'calculated', codeSource: 'request-unverified'});
}

// 快照/实时报价归一 + 涨速自算输入（last/prev_close/时点/量/额）。
export function normalizeFutuQuote(row, {expectedCode, expectedDate,
    now = Date.now()} = {}) {
  if (!isRow(row)) return base('missing', parseFutuCode(expectedCode));
  const pc = parseFutuCode(row.code);
  if (!pc) return base('invalid', null, {note: 'code-not-sh-sz'});
  if (expectedCode !== undefined &&
      parseFutuCode(expectedCode)?.futuCode !== pc.futuCode)
    return base('invalid', pc, {note: 'code-mismatch-cross-stock'});
  if (expectedDate !== undefined && !dateOk(expectedDate))
    return base('invalid', pc);
  const {out, missing} = collect(row, {price: 'last_price',
    prevClose: 'prev_close_price', open: 'open_price',
    high: 'high_price', low: 'low_price', volume: 'volume',
    turnoverYuan: 'turnover'});
  const t = parseFutuTime(row.update_time) ??
    (row.data_date && row.data_time
      ? parseFutuTime(`${row.data_date} ${row.data_time}`) : null);
  if (!t) missing.push('update_time|data_date+data_time');
  if (missing.length) return base('missing', pc, {missingFields: missing});
  if (!(out.price > 0) || !(out.prevClose > 0) || out.volume < 0 ||
      out.turnoverYuan < 0 || t.at > now + 5 * 60000 ||
      (out.high > 0 && out.low > 0 &&
        (out.high < out.low || out.price > out.high || out.price < out.low)))
    return base('invalid', pc, {at: t.at, date: t.date,
      note: 'fields-inconsistent'});
  const stale = expectedDate !== undefined && t.date !== expectedDate;
  return base(stale ? 'stale' : 'ok', pc, {...out, at: t.at, date: t.date,
    kind: 'native', suspension: row.suspension === true,
    changePct: (out.price / out.prevClose - 1) * 100,
    changePctKind: 'calculated',
    volumeUnit: 'shares-unverified', // 文档仅称成交数量，A股单位未判定
    speedInput: {code: pc.code, price: out.price,
      prevClose: out.prevClose, at: t.at, volume: out.volume,
      turnoverYuan: out.turnoverYuan}});
}

// 涨速自算：两时点涨幅差/分钟；同股、同昨收、dt>0 才算，缺失不判定。
export function calcFutuRiseSpeed(prev, cur) {
  const a = prev?.speedInput ?? prev, b = cur?.speedInput ?? cur;
  if (!a || !b || a.code !== b.code || !(a.price > 0) || !(b.price > 0) ||
      !(a.prevClose > 0) || a.prevClose !== b.prevClose ||
      !(b.at > a.at))
    return {status: 'missing', riseSpeedPctPerMin: null,
      kind: 'calculated', note: 'need-same-code-prevclose-two-points'};
  const dtSec = (b.at - a.at) / 1000;
  return {status: 'ok', code: b.code, dtSec, kind: 'calculated',
    riseSpeedPctPerMin: (b.price - a.price) / b.prevClose * 100 / (dtSec / 60),
    volumeDelta: (b.volume != null && a.volume != null)
      ? b.volume - a.volume : null};
}

// 五档盘口（A股 LV1 上限 5 档）：量单位股（文档明示），手数为自算。
export function normalizeFutuOrderBook(row, {expectedCode, now = Date.now()} = {}) {
  if (!isRow(row)) return base('missing', parseFutuCode(expectedCode));
  const pc = parseFutuCode(row.code);
  if (!pc) return base('invalid', null, {note: 'code-not-sh-sz'});
  if (expectedCode !== undefined &&
      parseFutuCode(expectedCode)?.futuCode !== pc.futuCode)
    return base('invalid', pc, {note: 'code-mismatch-cross-stock'});
  const levels = (arr, desc) => {
    if (!Array.isArray(arr) || !arr.length || arr.length > 5) return null;
    const out = arr.map(x => {
      const [price, vol, orders] = Array.isArray(x) ? x
        : [x?.price, x?.volume ?? x?.vol, x?.order_count ?? x?.orders];
      const p = num(price), v = num(vol), o = num(orders);
      return (p > 0 && v !== null && v >= 0)
        ? {price: p, volShares: v, volHands: v / 100,
           orders: (o !== null && o >= 0) ? o : null} : null;
    });
    if (out.includes(null)) return null;
    const sorted = out.every((x, i) => i === 0 ||
      (desc ? x.price < out[i - 1].price : x.price > out[i - 1].price));
    return sorted ? out : null;
  };
  const bids = levels(row.Bid, true), asks = levels(row.Ask, false);
  const tb = parseFutuTime(row.svr_recv_time_bid);
  const ta = parseFutuTime(row.svr_recv_time_ask);
  if (!bids || !asks)
    return base('invalid', pc, {note: 'book-malformed-or-over-5-levels'});
  if (!tb || !ta) return base('missing', pc,
    {missingFields: [!tb && 'svr_recv_time_bid', !ta && 'svr_recv_time_ask']
      .filter(Boolean)});
  const at = Math.max(tb.at, ta.at);
  if (at > now + 5 * 60000 || bids[0].price >= asks[0].price)
    return base('invalid', pc, {at, note: 'crossed-or-future-book'});
  return base('ok', pc, {bids, asks, at, date: tb.date,
    bidAt: tb.at, askAt: ta.at, kind: 'native', volUnit: 'shares'});
}

// 逐笔归一 + 大单自算（阈值由调用方给，文档无大单阈值不自创）。
export function normalizeFutuTickers(rows, {expectedCode} = {}) {
  const pc = parseFutuCode(expectedCode);
  if (!Array.isArray(rows) || !rows.length)
    return {...base('missing', pc), ticks: []};
  if (rows.length > 5000) return {...base('invalid', pc), ticks: []};
  const seen = new Set(), ticks = [];
  for (const r of rows) {
    if (!isRow(r)) return {...base('invalid', pc), ticks: []};
    const rpc = parseFutuCode(r.code);
    if (!rpc || (pc && rpc.futuCode !== pc.futuCode))
      return {...base('invalid', rpc ?? pc,
        {note: 'code-mismatch-cross-stock'}), ticks: []};
    const t = parseFutuTime(r.time);
    const price = num(r.price), volume = num(r.volume),
      turnover = num(r.turnover);
    const dir = typeof r.ticker_direction === 'string'
      ? r.ticker_direction.toUpperCase() : null;
    const seq = (typeof r.sequence === 'number' ||
      typeof r.sequence === 'string') ? String(r.sequence) : null;
    if (!t || !(price > 0) || !(volume > 0) || !(turnover >= 0) ||
        !['BUY', 'SELL', 'NEUTRAL'].includes(dir) || !seq || seen.has(seq))
      return {...base('invalid', rpc, {note: 'tick-malformed-or-dup'}),
        ticks: []};
    seen.add(seq);
    ticks.push({code: rpc.code, sequence: seq, at: t.at, date: t.date,
      price, volume, turnoverYuan: turnover, direction: dir,
      type: typeof r.type === 'string' ? r.type : null,
      turnoverOk: closeEnough(turnover, price * volume)});
  }
  ticks.sort((a, b) => a.at - b.at);
  const last = ticks[ticks.length - 1];
  return {...base('ok', parseFutuCode(rows[0].code),
    {at: last.at, date: last.date, kind: 'native'}), ticks};
}

export function summarizeFutuTickers(ticks, {largeTurnoverYuan} = {}) {
  if (!Array.isArray(ticks) || !ticks.length)
    return {status: 'missing', kind: 'calculated'};
  const sum = f => ticks.filter(f)
    .reduce((s, x) => s + x.turnoverYuan, 0);
  const buy = sum(x => x.direction === 'BUY');
  const sell = sum(x => x.direction === 'SELL');
  const hasThreshold = Number.isFinite(largeTurnoverYuan) &&
    largeTurnoverYuan > 0;
  return {status: 'ok', kind: 'calculated', count: ticks.length,
    buyTurnoverYuan: buy, sellTurnoverYuan: sell,
    neutralTurnoverYuan: sum(x => x.direction === 'NEUTRAL'),
    netTurnoverYuan: buy - sell,
    largeNetYuan: hasThreshold
      ? sum(x => x.direction === 'BUY' &&
            x.turnoverYuan >= largeTurnoverYuan) -
        sum(x => x.direction === 'SELL' &&
            x.turnoverYuan >= largeTurnoverYuan)
      : null,
    largeThresholdYuan: hasThreshold ? largeTurnoverYuan : null,
    note: '逐笔方向为厂商判定;大单阈值调用方口径,非富途四档'};
}

// 板块成分（get_plate_stock）与所属板块（get_owner_plate）归一。
export function normalizeFutuPlateStocks(rows, {plateCode} = {}) {
  if (!Array.isArray(rows) || !rows.length)
    return {status: 'missing', plateCode: plateCode ?? null, members: [],
      source: 'futu-opend', verifiedLive: false};
  const members = [], seen = new Set();
  for (const r of rows) {
    const pc = isRow(r) ? parseFutuCode(r.code) : null;
    if (!pc || seen.has(pc.futuCode))
      return {status: 'invalid', plateCode: plateCode ?? null, members: [],
        source: 'futu-opend', verifiedLive: false,
        note: 'member-malformed-or-dup'};
    seen.add(pc.futuCode);
    members.push({code: pc.code, futuCode: pc.futuCode,
      name: typeof r.stock_name === 'string' ? r.stock_name : null});
  }
  return {status: 'ok', plateCode: plateCode ?? null, members,
    count: members.length, kind: 'native', source: 'futu-opend',
    verifiedLive: false};
}

// 板块异动输入：板块快照涨/跌/平家数（无专用异动接口，异动自算）。
export function normalizeFutuPlateBreadth(row) {
  if (!isRow(row) || row.plate_valid !== true)
    return {status: 'missing', source: 'futu-opend', verifiedLive: false,
      note: 'not-plate-snapshot'};
  const {out, missing} = collect(row, {raise: 'plate_raise_count',
    fall: 'plate_fall_count', equal: 'plate_equal_count',
    price: 'last_price', prevClose: 'prev_close_price'});
  const t = parseFutuTime(row.update_time);
  if (!t) missing.push('update_time');
  if (missing.length || [out.raise, out.fall, out.equal]
      .some(v => v < 0 || !Number.isInteger(v)))
    return {status: 'missing', missingFields: missing,
      source: 'futu-opend', verifiedLive: false};
  const total = out.raise + out.fall + out.equal;
  return {status: total > 0 ? 'ok' : 'missing',
    plateCode: typeof row.code === 'string' ? row.code : null,
    ...out, total, breadth: total ? out.raise / total : null,
    changePct: out.prevClose > 0
      ? (out.price / out.prevClose - 1) * 100 : null,
    at: t.at, date: t.date, kind: 'native', breadthKind: 'calculated',
    source: 'futu-opend', verifiedLive: false};
}

// 用量规划（纯计算不订阅）：订阅额度与快照限频是否够用。
export function planFutuUsage({stockCount, subTypes = ['QUOTE'],
    quota = FUTU_LIMITS.subscriptionQuotaBase,
    snapshotIntervalSec} = {}) {
  if (!Number.isInteger(stockCount) || stockCount <= 0 ||
      !Array.isArray(subTypes) || !subTypes.length ||
      subTypes.some(x => !['QUOTE', 'TICKER', 'ORDER_BOOK', 'RT_DATA',
        'K_1M'].includes(x)) || new Set(subTypes).size !== subTypes.length)
    return {status: 'invalid', note: 'bad-plan-input'};
  const subCost = stockCount * subTypes.length;
  const snapshotBatches = Math.ceil(stockCount /
    FUTU_LIMITS.snapshot.batchMax);
  const per30s = Number.isFinite(snapshotIntervalSec) &&
    snapshotIntervalSec > 0
    ? snapshotBatches * 30 / snapshotIntervalSec : null;
  return {status: 'ok', stockCount, subTypes, subCost, quota,
    subWithinQuota: subCost <= quota,
    maxStocksByQuota: Math.floor(quota / subTypes.length),
    snapshotBatches, snapshotRequestsPer30s: per30s,
    snapshotWithinLimit: per30s === null ? null
      : per30s <= FUTU_LIMITS.snapshot.maxRequestsPer30s,
    note: '快照不占订阅额度;逐笔/盘口/报价各占1额度/股'};
}
