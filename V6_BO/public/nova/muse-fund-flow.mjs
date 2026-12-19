// 第二十五轮：新浪主力资金（MoneyFlow）原生接核心链。
// 此前主力净流入无真实来源（逐笔 trades 无路由）。2026-12-19 隔离
// 实测 sh600000：netamount/ratioamount 反推成交额与腾讯 amountWan
// 一致（517.0M vs 516.87M），netamount 单位为元（非万元）。
// 回包无 code 字段：以请求 daima 为准，并用 trade 收盘价与行情价
// 核对防串股；成交额复算不一致 checks 如实 false，不改值不升级。
import {payloadRejection} from './muse-wiring-state.mjs';
const NUM = /^-?\d+(?:\.\d+)?$/;
const num = v => (typeof v === 'string' && NUM.test(v) && Number.isFinite(Number(v))) ? Number(v) : null;
const base = (status, code, extra = {}) => ({ status, code: code ?? null, date: null,
  close: null, netAmountYuan: null, netRatio: null, r0NetYuan: null, r0Ratio: null,
  kind: 'native', source: 'sina-moneyflow', checks: { closeOk: null, amountOk: null }, ...extra });

export function parseSinaFundFlow(text, { code, expectedDate, expectedClose, expectedAmountYuan } = {}) {
  if (!/^\d{6}$/.test(code ?? '')) return base('invalid', code);
  if (typeof text !== 'string' || !text.trim()) return base('missing', code);
  let rows;
  try { rows = JSON.parse(text); } catch { return base('invalid', code); }
  if (!Array.isArray(rows) || !rows.length) return base('missing', code);
  if (rows.some(r => payloadRejection(r))) return base('invalid', code);
  // 日期须严格格式、唯一、降序；畸形整组 invalid 不静默挑行
  const dates = rows.map(r => r?.opendate);
  if (dates.some(d => typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) ||
      new Set(dates).size !== dates.length ||
      dates.some((d, i) => i > 0 && d >= dates[i - 1])) return base('invalid', code);
  const row = rows.find(r => r.opendate === expectedDate);
  if (!row) return base('stale', code, { date: dates[0] });
  const close = num(row.trade), net = num(row.netamount), ratio = num(row.ratioamount);
  const r0Net = num(row.r0_net), r0Ratio = num(row.r0_ratio);
  if ([close, net, ratio, r0Net, r0Ratio].some(v => v === null) || close <= 0 ||
      Math.abs(ratio) > 1 || Math.abs(r0Ratio) > 1 ||
      Math.sign(net) !== Math.sign(ratio) || Math.sign(r0Net) !== Math.sign(r0Ratio))
    return base('invalid', code, { date: expectedDate });
  // 无 code 字段防串股：收盘价须与行情价一致（分级容差 0.011）
  const closeOk = Number.isFinite(expectedClose) ? Math.abs(close - expectedClose) <= 0.011 : null;
  if (closeOk === false) return base('invalid', code, { date: expectedDate, checks: { closeOk, amountOk: null } });
  // 成交额复算：net/ratio 反推 vs 腾讯成交额，2% 内 true；无证据 null
  let amountOk = null;
  if (ratio !== 0 && Number.isFinite(expectedAmountYuan) && expectedAmountYuan > 0)
    amountOk = Math.abs(net / ratio - expectedAmountYuan) / expectedAmountYuan <= 0.02;
  // 红方成立：成交额复算不一致不得仍报 ok（同价串股靠此拦截）；
  // 无成交额证据时 amountOk=null 如实未复算，不冒充已核。
  if (amountOk === false) return base('invalid', code, { date: expectedDate, checks: { closeOk, amountOk } });
  return base('ok', code, { date: expectedDate, close, netAmountYuan: net, netRatio: ratio,
    r0NetYuan: r0Net, r0Ratio, checks: { closeOk, amountOk } });
}

export async function fetchSinaFundFlow(key, { fetchImpl, ...opts } = {}) {
  const code = opts.code ?? (typeof key === 'string' ? key.slice(2) : null);
  if (!/^(sh|sz|bj)\d{6}$/.test(key ?? '')) return base('invalid', code);
  if (typeof fetchImpl !== 'function') return base('missing', code);
  try {
    const r = await fetchImpl(
      `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_qsfx_zjlrqs?daima=${key}`,
      { method: 'GET', signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
    if (!r || r.ok !== true || typeof r.text !== 'function') return base('missing', code);
    return parseSinaFundFlow(await r.text(), { ...opts, code });
  } catch { return base('missing', code); }
}
