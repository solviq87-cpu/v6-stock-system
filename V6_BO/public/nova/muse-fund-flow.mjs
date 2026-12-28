// 第二十五轮：新浪主力资金（MoneyFlow）原生接核心链。
// 此前主力净流入无真实来源（逐笔 trades 无路由）。2026-12-19 隔离
// 实测 sh600000：netamount/ratioamount 反推成交额与腾讯 amountWan
// 一致（517.0M vs 516.87M），netamount 单位为元（非万元）。
// 回包无 code 字段：以请求 daima 为准，并用 trade 收盘价与行情价
// 核对防串股；成交额复算不一致 checks 如实 false，不改值不升级。
import {normalizeStockCode} from './muse-code-normalize.mjs';
import {payloadRejection} from './muse-wiring-state.mjs';
const NUM = /^-?\d+(?:\.\d+)?$/;
const num = v => (typeof v === 'string' && NUM.test(v) && Number.isFinite(Number(v))) ? Number(v) : null;
const base = (status, code, extra = {}) => ({ status,
  code: typeof code === 'string' ? code.slice(0, 16) : null, date: null, // batch96:对象code不回显
  close: null, netAmountYuan: null, netRatio: null, r0NetYuan: null, r0Ratio: null,
  kind: 'vendor-calculated', source: 'sina-moneyflow',
  definition: '主力净流入=超大单净流入+大单净流入(新浪厂商按成交单大小分档计算,非交易所原生/非账户身份)',
  timePrecision: 'date', fetchedAt: null, raw: null, r1NetYuan: null, checks: { closeOk: null, amountOk: null }, ...extra });

const dateOk = s => typeof s === 'string' &&
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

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
  if (row.daima != null && row.daima !== normalizeStockCode(code).key)
    return base('invalid', code);
  const close = num(row.trade), net = num(row.netamount), ratio = num(row.ratioamount);
  const r0Net = num(row.r0_net), r0Ratio = num(row.r0_ratio);
  if ([close, net, ratio, r0Net, r0Ratio].some(v => v === null) || close <= 0 ||
      close > 1e6 || Math.abs(net) > 1e13 || Math.abs(r0Net) > 1e13 ||
      Math.abs(ratio) > 1 || Math.abs(r0Ratio) > 1 ||
      Math.sign(net) !== Math.sign(ratio) || Math.sign(r0Net) !== Math.sign(r0Ratio))
    return base('invalid', code, { date: expectedDate });
  // batch86: raw 涨跌幅/换手存在却畸形或超域此前原样进证据;
  // changeratio 为小数(实测 -0.0095),turnover 为百分数。
  for (const [v, lo, hi] of [[row.changeratio, -0.35, 0.35],
                             [row.turnover, 0, 1000]]) {
    if (v != null && v !== '') {
      const n = num(v);
      if (n === null || n < lo || n > hi)
        return base('invalid', code, { date: expectedDate });
    }
  }
  // batch86: 主力与超大单两路反推成交额须一致;此前 r0 字段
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
  // r1(大单)为派生计算值 net-r0,单独标注不冒充原生字段。
  // raw 保留原始字符串字段供主工程复核口径/单位。
  // batch96: raw 附加字段对象/巨型字符串此前原样进证据回显。
  const rawStr = v => typeof v === 'string' && v.length <= 64 ? v
    : Number.isFinite(v) ? v : null;
  const raw = { opendate: row.opendate, trade: row.trade, changeratio: rawStr(row.changeratio),
    turnover: rawStr(row.turnover), netamount: row.netamount, ratioamount: row.ratioamount,
    r0_net: row.r0_net, r0_ratio: row.r0_ratio, r0x_ratio: rawStr(row.r0x_ratio),
    cnt_r0x_ratio: rawStr(row.cnt_r0x_ratio), cate_ra: rawStr(row.cate_ra), cate_na: rawStr(row.cate_na) };
  return base('ok', code, { date: expectedDate, close, netAmountYuan: net, netRatio: ratio,
    r0NetYuan: r0Net, r0Ratio, r1NetYuan: net - r0Net, r1Kind: 'calculated', raw,
    checks: { closeOk, amountOk } });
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
