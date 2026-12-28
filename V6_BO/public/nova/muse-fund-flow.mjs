// 第二十五轮：新浪主力资金（MoneyFlow）原生接核心链。
// 此前主力净流入无真实来源（逐笔 trades 无路由）。2026-12-19 隔离
// 实测 sh600000：netamount/ratioamount 反推成交额与腾讯 amountWan
// 一致（517.0M vs 516.87M），netamount 单位为元（非万元）。
// 回包无 code 字段：以请求 daima 为准，并用 trade 收盘价与行情价
// 核对防串股；成交额复算不一致 checks 如实 false，不改值不升级。
import {normalizeStockCode} from './muse-code-normalize.mjs';
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';
import {withdrawnQuote} from './market-evidence.js';
const NUM = /^-?\d+(?:\.\d+)?$/;
const num = v => (typeof v === 'string' && NUM.test(v) && Number.isFinite(Number(v))) ? Number(v) : null;
export const SINA_DAILY_FLOW_DEFINITION =
  '新浪净流入为全部四档，主力净流入为 r0 超大单。其余三档仅能合计，来源无日内终态证明。';
const base = (status, code, extra = {}) => ({ status,
  code: typeof code === 'string' ? code.slice(0, 16) : null, date: null, // batch96:对象code不回显
  close: null, netAmountYuan: null, netRatio: null, r0NetYuan: null, r0Ratio: null,
  kind: 'vendor-calculated', source: 'sina-moneyflow',
  // 仅供核对旧解析记录。用户显示、路由和研究只认下方按 r0 的投影。
  legacyOnly: true, signalEligible: false,
  definition: '主力净流入=超大单净流入+大单净流入(新浪厂商按成交单大小分档计算,非交易所原生/非账户身份)',
  timePrecision: 'date', fetchedAt: null, raw: null, r1NetYuan: null, checks: { closeOk: null, amountOk: null }, ...extra });

const dateOk = s => typeof s === 'string' &&
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

// 日级样本见 0.08263452。只在独立成交额支持八位或更严的舍入边界时保留非零主力。
function roundedSinaR0(amount, reported, turnover) {
  if (!Number.isFinite(amount) || amount===0 || num(reported)!==0 ||
      !Number.isFinite(turnover) || turnover<=0 || turnover>1e14) return false;
  const digits=Math.max(8,reported.split('.')[1]?.length??0);
  return Math.abs(amount)/turnover < 0.5*10**-digits;
}

export function withdrawnSinaFlow(row) {
  return withdrawnQuote(row) || ['status','feedStatus','quoteStatus','evidenceStatus'].some(k =>
    typeof row?.[k] === 'string' && /^(?:withdrawn|retracted|revoked|invalidated|superseded|expired)$/i.test(row[k].trim()));
}
export function validSinaIdentity(row, code) {
  if (!row || withdrawnSinaFlow(row) || simulatedMarker(row) ||
      ['conflict','sourceConflict','quoteSourceConflict','fundsConflict','fundsSourceConflict']
        .some(k => row[k] !== undefined && row[k] !== false)) return false;
  const key = normalizeStockCode(code).key;
  return !!key && (row.daima == null || row.daima === key) &&
    ['code','symbol','stockCode'].every(k => row[k] == null || normalizeStockCode(row[k]).key === key);
}

export function parseSinaFundFlow(text, opts = {}) {
  // batch96: opts=null 解构抛错。
  const { code, expectedDate, expectedClose, expectedAmountYuan } =
    opts && typeof opts === 'object' ? opts : {};
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return base('invalid', code);
  // batch77: 非法日历日期(2026-02-30)此前行与期望同错即报 ok。
  if (expectedDate !== undefined && !dateOk(expectedDate))
    return base('invalid', code);
  // batch86: 期望收盘/成交额存在但畸形时此前静默降为 null,
  // 防串股复算被调用方笔误悄悄关闭;null/undefined 才算未提供。
  if ((expectedClose != null && !(typeof expectedClose === 'number' &&
        Number.isFinite(expectedClose) && expectedClose > 0)) ||
      (expectedAmountYuan != null &&
        !(typeof expectedAmountYuan === 'number' &&
          Number.isFinite(expectedAmountYuan) && expectedAmountYuan > 0)))
    return base('invalid', code);
  if (typeof text !== 'string' || !text.trim()) return base('missing', code);
  if (text.length > 262144) return base('invalid', code);
  let rows;
  try { rows = JSON.parse(text); } catch { return base('invalid', code); }
  if (!Array.isArray(rows) || !rows.length) return base('missing', code);
  if (rows.length > 100) return base('invalid', code);
  if (rows.some(r => payloadRejection(r))) return base('invalid', code);
  // 日期须严格格式、唯一、降序；畸形整组 invalid 不静默挑行
  const dates = rows.map(r => r?.opendate);
  if (dates.some(d => !dateOk(d)) ||
      new Set(dates).size !== dates.length ||
      dates.some((d, i) => i > 0 && d >= dates[i - 1])) return base('invalid', code);
  const row = rows.find(r => r.opendate === expectedDate);
  if (!row) return base('stale', code, { date: dates[0] });
  if (!validSinaIdentity(row, code))
    return base('invalid', code);
  const close = num(row.trade), net = num(row.netamount), ratio = num(row.ratioamount);
  const r0Net = num(row.r0_net), r0Ratio = num(row.r0_ratio);
  const rounded = roundedSinaR0(r0Net, row.r0_ratio, expectedAmountYuan);
  if ([close, net, ratio, r0Net, r0Ratio].some(v => v === null) || close <= 0 ||
      close > 1e6 || Math.abs(net) > 1e13 || Math.abs(r0Net) > 1e13 ||
      Math.abs(ratio) > 1 || Math.abs(r0Ratio) > 1 ||
      Math.sign(net) !== Math.sign(ratio) || (!rounded && Math.sign(r0Net) !== Math.sign(r0Ratio)))
    return base('invalid', code, { date: expectedDate });
  // batch86: raw 涨跌幅/换手存在却畸形或超域此前原样进证据;
  // changeratio 为小数(实测 -0.0095),新浪页面以 turnover / 100 显示换手率百分点。
  const turnover = num(row.turnover);
  const turnoverPct = turnover === null ? null : turnover / 100;
  for (const [v, n, lo, hi] of [[row.changeratio, num(row.changeratio), -0.35, 0.35],
                                [row.turnover, turnoverPct, 0, 1000]]) {
    if (v != null && v !== '' && (n === null || n < lo || n > hi))
      return base('invalid', code, { date: expectedDate });
  }
  // batch86: 全部与主力两路反推成交额须一致;此前 r0 字段
  // 错位/拼包时只要主力一路自洽仍报 ok。
  if (r0Ratio !== 0 && expectedAmountYuan != null) {
    const b = r0Net / r0Ratio;
    if (!(b > 0) || b > 1e14 ||
        Math.abs(b - expectedAmountYuan) / expectedAmountYuan > 0.05)
      return base('invalid', code, { date: expectedDate });
  }
  // 无 code 字段防串股：收盘价须与行情价一致（分级容差 0.011）
  const closeOk = Number.isFinite(expectedClose) ? Math.abs(close - expectedClose) <= 0.011 : null;
  if (Object.is(closeOk, false)) return base('invalid', code, { date: expectedDate, checks: { closeOk, amountOk: null } });
  // 成交额复算：net/ratio 反推 vs 腾讯成交额，2% 内 true；无证据 null
  let amountOk = null;
  if (ratio !== 0 && Number.isFinite(expectedAmountYuan) && expectedAmountYuan > 0)
    amountOk = Math.abs(net / ratio - expectedAmountYuan) / expectedAmountYuan <= 0.02;
  // 红方成立：成交额复算不一致不得仍报 ok（同价串股靠此拦截）；
  // 无成交额证据时 amountOk=null 如实未复算，不冒充已核。
  if (Object.is(amountOk, false)) return base('invalid', code, { date: expectedDate, checks: { closeOk, amountOk } });
  // 新浪按 r0 到 r3 四档汇总，全部减主力只能得到其余三档合计。
  // raw 保留原始字符串字段供主工程复核口径/单位。
  // batch96: raw 附加字段对象/巨型字符串此前原样进证据回显。
  const rawStr = v => typeof v === 'string' && v.length <= 64 ? v
    : Number.isFinite(v) ? v : null;
  const raw = { ...Object.fromEntries(['daima','code','symbol','stockCode'].filter(k => row[k] != null).map(k => [k,row[k]])),
    opendate: row.opendate, trade: row.trade, changeratio: rawStr(row.changeratio),
    turnover: rawStr(row.turnover), netamount: row.netamount, ratioamount: row.ratioamount,
    r0_net: row.r0_net, r0_ratio: row.r0_ratio, r0x_ratio: rawStr(row.r0x_ratio),
    cnt_r0x_ratio: rawStr(row.cnt_r0x_ratio), cate_ra: rawStr(row.cate_ra), cate_na: rawStr(row.cate_na) };
  return base('ok', code, { requestedCode:code, date: expectedDate, close, netAmountYuan: net, netRatio: ratio,
    r0NetYuan: r0Net, r0Ratio: rounded ? null : r0Ratio, r1NetYuan: net - r0Net, r1Kind: 'calculated',
    legacyFields: {r1NetYuan:'其余三档合计，非大单', definition:'历史口径，不作主力依据'},
    remainingTiersNetYuan: net - r0Net, turnoverPct,
    compassDegrees: num(row.r0x_ratio), sourceTime: null, closeConfirmed: false, raw,
    checks: { closeOk, amountOk, ...(rounded ? {r0RatioRounded:true,r0BasisYuan:expectedAmountYuan} : {}) } });
}

// 有符号原值只认同股同日的回包。日级数据没有源时刻，也不能证明收盘终态。
export function sinaDailyEvidence(flow, code, day, quote) {
  if (flow?.status !== 'ok' || flow.source !== 'sina-moneyflow' || flow.kind !== 'vendor-calculated' ||
      flow.code !== code || flow.requestedCode !== code || flow.date !== day || !dateOk(day) ||
      !validSinaIdentity(flow,code) || !validSinaIdentity(flow.raw,code) ||
      !(flow.close > 0) || num(flow.raw.trade) !== flow.close ||
      (quote && (!validSinaIdentity(quote,code) || !Number.isFinite(quote.price) || Math.abs(quote.price-flow.close)>0.011)) ||
      flow.raw.opendate !== day || flow.checks?.closeOk === false || flow.checks?.amountOk === false)
    return null;
  const {r0NetYuan, r0Ratio, netAmountYuan, netRatio, raw} = flow;
  const rounded = r0Ratio === null && flow.checks?.r0RatioRounded === true &&
    roundedSinaR0(r0NetYuan, raw.r0_ratio, flow.checks.r0BasisYuan);
  if (![r0NetYuan, netAmountYuan, netRatio].every(Number.isFinite) ||
      num(raw.r0_net) !== r0NetYuan || num(raw.netamount) !== netAmountYuan ||
      num(raw.ratioamount) !== netRatio || Math.abs(netRatio) > 1 ||
      Math.sign(netAmountYuan) !== Math.sign(netRatio) ||
      (!rounded && (!Number.isFinite(r0Ratio) || num(raw.r0_ratio) !== r0Ratio ||
        Math.abs(r0Ratio) > 1 || Math.sign(r0NetYuan) !== Math.sign(r0Ratio)))) return null;
  const {legacyFields, ...record} = flow;
  return {...record, legacyOnly:false, signalEligible:false, mainField:'r0_net',
    r1NetYuan:null, r1Kind:'unknown', remainingTiersNetYuan:netAmountYuan-r0NetYuan,
    definition:SINA_DAILY_FLOW_DEFINITION, sourceTime:null, closeConfirmed:false};
}

export async function fetchSinaFundFlow(key, input = {}) {
  // batch96: opts=null 解构抛错;opts.code 与 key 代码不一致此前
  // 按 key 取数却以另一代码报 ok(串股)。
  const { fetchImpl, ...opts } =
    input && typeof input === 'object' ? input : {};
  const keyCode = typeof key === 'string' ? key.slice(2) : null;
  const code = opts.code ?? keyCode;
  if (typeof key !== 'string' || !/^(sh|sz|bj)\d{6}$/.test(key) || normalizeStockCode(key).key !== key)
    return base('invalid', code);
  if (opts.code != null && opts.code !== keyCode)
    return base('invalid', code);
  if (typeof fetchImpl !== 'function') return base('missing', code);
  try {
    const r = await fetchImpl(
      `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_qsfx_zjlrqs?page=1&num=2&sort=opendate&asc=0&daima=${key}`,
      { method: 'GET', signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
    if (!r || r.ok !== true || typeof r.text !== 'function') return base('missing', code);
    const out = parseSinaFundFlow(await r.text(), { ...opts, code }); out.fetchedAt = Date.now(); return out;
  } catch { return base('missing', code); }
}
