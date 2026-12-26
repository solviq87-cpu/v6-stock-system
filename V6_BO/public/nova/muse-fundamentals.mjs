// 第二十九轮：个股财务关键指标接核心链（此前零真实来源，核心链
// 无基本面证据）。骨架由 API gpt-5.6-sol 产出后按判定真源修正
// （严格数值正则禁科学计数、data null 须先验 status/payloadRejection、
// 重复字段空值合并异值 invalid、白名单字段补全 null 不填零）。
// 2026-12-19 隔离实测 quotes.sina.cn CompanyFinanceService
// getFinanceReport2022 source=gjzb num=1（sh600000/sz000001）：
// 最新报告期 20260930 三季报、publish_date 20261031、rCurrency CNY、
// is_audit 未审计；item_value 字符串（元/%），item_tongbi 为同比
// 比率小数（0.04516=4.516%）或空串，缺失项 item_value=null。
// 同字段多组重复出现（EPSBASIC/NAPS 等）值一致。指标为厂商计算
// （kind=vendor-calculated，同主力资金口径），EPS 同比与归母净利
// 增速可因股本变化不一致，不作交叉判定；只复算 NPGRT/TAGRT 与
// 对应 tongbi*100 一致性防字段错位。免费公开接口无官方授权承诺，
// 主工程集成前须确认使用条款。发布日后于 asOf（行情日）整组
// invalid 防未来财报进链；发布超 200 天判 stale（年报至三季报
// 最长间隔约 181 天）如实暴露不进信号。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
const KEY_RE = /^(?:sh|sz|bj)(\d{6})$/;
const NUM = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
const FIELDS = {EPSBASIC: 'epsBasicYuan', NAPS: 'netAssetPerShareYuan',
  ROEWEIGHTED: 'roeWeightedPct', ASSLIABRT: 'debtRatioPct',
  SGPMARGIN: 'grossMarginPct', BIZINCO: 'revenueYuan',
  NETPARECOMPPROF: 'netProfitParentYuan', NPCUT: 'netProfitCutYuan',
  MANANETR: 'operatingCashFlowYuan', TAGRT: 'revenueGrowthPct',
  NPGRT: 'netProfitGrowthPct'};
const MONEY = ['revenueYuan', 'netProfitParentYuan', 'netProfitCutYuan',
  'operatingCashFlowYuan'];
const base = (status, code, extra = {}) => ({status, code,
  kind: 'vendor-calculated', source: 'sina-finance-gjzb',
  periodEnd: null, publishDate: null, audit: null, metrics: null,
  checks: {}, ...extra});
const dateOf = (s, compact) => {
  const m = typeof s === 'string' && s.match(compact
    ? /^(\d{4})(\d{2})(\d{2})$/ : /^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  return iso >= '2000-01-01' && iso <= '2099-12-31' &&
    new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null;
};

export function parseSinaFundamentals(payload, key, asOfDate) {
  const km = typeof key === 'string' ? KEY_RE.exec(key) : null;
  const code = km?.[1] ?? null;
  if (!km) return base('invalid', code);
  const asOf = asOfDate === undefined ? null : dateOf(asOfDate, false);
  if (asOfDate !== undefined && !asOf) return base('invalid', code);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) ||
      payloadRejection(payload) || simulatedMarker(payload) ||
      payload.result?.status?.code !== 0)
    return base('invalid', code);
  const data = payload.result.data;
  if (data === null) return base('missing', code); // 无此股财报（实测 sh999999）
  if (!data || typeof data !== 'object' || Array.isArray(data) ||
      !Array.isArray(data.report_date) || data.report_date.length !== 1)
    return base('invalid', code);
  const rawPeriod = data.report_date[0]?.date_value;
  const periodEnd = dateOf(rawPeriod, true);
  if (!periodEnd || !['0331', '0630', '0930', '1231'].includes(rawPeriod.slice(4)))
    return base('invalid', code);
  const list = data.report_list;
  if (!list || typeof list !== 'object' || Array.isArray(list) ||
      Object.keys(list).length !== 1 || Object.keys(list)[0] !== rawPeriod)
    return base('invalid', code);
  const rep = list[rawPeriod];
  const publishDate = dateOf(rep?.publish_date, true);
  if (!rep || typeof rep !== 'object' || Array.isArray(rep) ||
      !publishDate || publishDate <= periodEnd ||
      (asOf && publishDate > asOf) || rep.rCurrency !== 'CNY' ||
      !Array.isArray(rep.data) || rep.data.length === 0 || rep.data.length > 500 ||
      typeof rep.is_audit !== 'string' || !rep.is_audit ||
      rep.is_audit.length > 20 ||
      (rep.rType !== undefined && (typeof rep.rType !== 'string' ||
        rep.rType.length > 20)))
    return base('invalid', code);
  const metrics = {};
  for (const name of Object.values(FIELDS)) metrics[name] = {value: null, yoy: null};
  for (const item of rep.data) {
    const name = item && typeof item === 'object' ? FIELDS[item.item_field] : null;
    if (!name) continue;
    const v = item.item_value;
    if (v !== null && !(typeof v === 'string' && NUM.test(v) &&
        Number.isFinite(Number(v)))) return base('invalid', code);
    const t = item.item_tongbi;
    // batch77: 同比比率超出 ±10000% 合理域=字段错位,不进证据。
    if (!(t === null || t === undefined || t === '' ||
        (typeof t === 'number' && Number.isFinite(t) && Math.abs(t) <= 100)))
      return base('invalid', code);
    const value = v === null ? null : Number(v);
    const yoy = typeof t === 'number' ? t : null;
    const cur = metrics[name];
    if ((cur.value !== null && value !== null && cur.value !== value) ||
        (cur.yoy !== null && yoy !== null && cur.yoy !== yoy))
      return base('invalid', code); // 重复组异值=字段错位整组不用
    if (cur.value === null) cur.value = value;
    if (cur.yoy === null) cur.yoy = yoy;
  }
  if (['epsBasicYuan', 'roeWeightedPct', 'revenueYuan', 'netProfitParentYuan']
      .some(n => metrics[n].value === null)) return base('invalid', code);
  // batch77: 营业收入非正=字段错位/拼包,整组 invalid 不报 ok。
  if (!(metrics.revenueYuan.value > 0) ||
      Math.abs(metrics.epsBasicYuan.value) > 1e4 ||
      // batch86: 每股净资产天文数字此前不设域。
      (metrics.netAssetPerShareYuan.value !== null &&
        Math.abs(metrics.netAssetPerShareYuan.value) > 1e4) ||
      Math.abs(metrics.roeWeightedPct.value) > 1e3 ||
      (metrics.debtRatioPct.value !== null &&
        (metrics.debtRatioPct.value < 0 || metrics.debtRatioPct.value > 1e3)) ||
      (metrics.grossMarginPct.value !== null &&
        Math.abs(metrics.grossMarginPct.value) > 1e3) ||
      ['revenueGrowthPct', 'netProfitGrowthPct'].some(n =>
        metrics[n].value !== null && Math.abs(metrics[n].value) > 1e7) ||
      MONEY.some(n => metrics[n].value !== null &&
        Math.abs(metrics[n].value) > 1e15))
    return base('invalid', code);
  const cross = (growth, money) => growth.value === null || money.yoy === null
    ? null : Math.abs(growth.value - money.yoy * 100) <= 0.1;
  const checks = {
    npGrowthOk: cross(metrics.netProfitGrowthPct, metrics.netProfitParentYuan),
    revGrowthOk: cross(metrics.revenueGrowthPct, metrics.revenueYuan)};
  if (Object.is(checks.npGrowthOk, false) || Object.is(checks.revGrowthOk, false))
    return base('invalid', code, {checks});
  // 增速有值但对应同比缺失=复算被绕过，整组 invalid（红方）
  if ((metrics.netProfitGrowthPct.value !== null &&
        metrics.netProfitParentYuan.yoy === null) ||
      (metrics.revenueGrowthPct.value !== null &&
        metrics.revenueYuan.yoy === null))
    return base('invalid', code, {checks});
  // EPS 与归母净利符号须一致（股数为正），异号=字段错位
  const eps = metrics.epsBasicYuan.value, np = metrics.netProfitParentYuan.value;
  if (eps !== 0 && np !== 0 && Math.sign(eps) !== Math.sign(np))
    return base('invalid', code, {checks});
  if (payloadRejection(metrics)) return base('invalid', code);
  // 新鲜度三判：发布距 asOf、报告期距 asOf、发布距报告期（旧报告
  // 近期重发不冒充最新，红方）
  const days = (a, b) => (Date.parse(a) - Date.parse(b)) / 86400000;
  // batch86: 无 asOf 时无法判新鲜,此前旧财报直接报 ok;
  // 如实 stale 暴露,不冒充当前基本面证据。
  const stale = asOf === null || days(publishDate, periodEnd) > 200 ||
    (asOf !== null && (days(asOf, publishDate) > 200 ||
      days(asOf, periodEnd) > 300));
  return base(stale ? 'stale' : 'ok', code, {periodEnd, publishDate,
    audit: rep.is_audit ?? null, metrics, checks});
}

export async function fetchSinaFundamentals(key, {fetchImpl, asOfDate} = {}) {
  const km = typeof key === 'string' ? KEY_RE.exec(key) : null;
  const code = km?.[1] ?? null;
  if (!km) return base('invalid', code);
  if (typeof fetchImpl !== 'function') return base('missing', code);
  try {
    const r = await fetchImpl(
      `https://quotes.sina.cn/cn/api/openapi.php/CompanyFinanceService.getFinanceReport2022?paperCode=${encodeURIComponent(key)}&source=gjzb&type=0&page=1&num=1`,
      {method: 'GET', signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined});
    if (!r || r.ok !== true || typeof r.text !== 'function') return base('missing', code);
    const text = await r.text();
    if (typeof text !== 'string' || text.length > 262144) return base('invalid', code);
    return parseSinaFundamentals(JSON.parse(text), key, asOfDate);
  } catch { return base('missing', code); }
}
