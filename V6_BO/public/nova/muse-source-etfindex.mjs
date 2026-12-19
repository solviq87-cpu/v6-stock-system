// 基金ETF/指数公司路隔离适配 (wave4, 2026-12-19).
// 核查结论: 中证(上证+中证)/深证信息(深证+国证)实时指数均走
// 授权行情(中证指数通/交易所技术公司/授权资讯商), 无免费公开
// API; 官网公开的是日频收盘/历史、成分与权重快照(XLS/单张,
// 国证多为月末快照). ETF PCF 盘前每日披露、IOPV 约15秒随
// 交易所行情发布; 场外基金实时估值 2026-01 监管要求下架,
// 估算不得冒充官方净值. 本模块不抓取任何站点、不绕授权, 只做
// 已合法取得快照/行情的守卫与自算: 指数贡献/宽度(calculated)、
// ETF折溢价(calculated)、份额净申购(estimated代理, 不归因持有人)、
// PCF篮子参考净值复算(calculated). 缺失一律 undetermined 不填零.
import { payloadRejection } from './muse-wiring-state.mjs';
export const ETF_INDEX_SOURCE = 'etf-index-companies-wave4';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CODE = /^\d{6}$/;
const fin = v => typeof v === 'number' && Number.isFinite(v);
const ts = v => fin(v) ? v
  : (typeof v === 'string' && v.trim() ? Date.parse(v) : NaN);
const und = note => ({ status: 'undetermined', usable: false, note,
  source: ETF_INDEX_SOURCE });
const inv = note => ({ status: 'invalid', usable: false, note,
  source: ETF_INDEX_SOURCE });

// 成分权重快照守卫: 权重为快照日口径, 不是盘中实时权重.
export function guardConstituentSnapshot(snap, { maxAgeDays = 45,
  decisionDate } = {}) {
  if (!snap || typeof snap !== 'object' || Array.isArray(snap))
    return und('snapshot-not-object');
  if (payloadRejection(snap)) return und('snapshot-payload-rejected');
  if (!['csindex', 'cnindex'].includes(snap.provider))
    return und('provider-unknown-csindex-or-cnindex-only');
  if (!CODE.test(snap.indexCode ?? '')) return und('index-code-invalid');
  if (!DATE.test(snap.asOfDate ?? '')) return und('asof-date-missing');
  if (!Array.isArray(snap.constituents) || snap.constituents.length < 10)
    return und('constituents-too-few-or-missing');
  if (snap.constituents.length > 6000) return inv('constituents-oversize');
  const seen = new Set(); let weightSum = 0;
  for (const c of snap.constituents) {
    if (!c || !CODE.test(c.code ?? '') || seen.has(c.code))
      return inv('constituent-code-duplicate-or-invalid');
    seen.add(c.code);
    if (!fin(c.weightPct) || c.weightPct < 0 || c.weightPct > 100)
      return inv('weight-out-of-range-not-filled');
    weightSum += c.weightPct;
  }
  // 全量快照权重和应约100; 明显不足=仅十大等截断文件, 不得当全量.
  if (weightSum < 90 || weightSum > 110)
    return { ...und('weight-sum-not-full-snapshot-truncated-file'),
      weightSum };
  if (decisionDate !== undefined) {
    if (!DATE.test(decisionDate)) return und('decision-date-invalid');
    const age = (Date.parse(decisionDate) - Date.parse(snap.asOfDate))
      / 86400000;
    if (age < 0) return inv('snapshot-from-future');
    if (age > maxAgeDays)
      return { ...und('snapshot-stale-for-current-structure'), weightSum,
        ageDays: age };
  }
  return { status: 'ok', usable: true, source: ETF_INDEX_SOURCE,
    provider: snap.provider, indexCode: snap.indexCode,
    asOfDate: snap.asOfDate, count: snap.constituents.length,
    weightSum, kind: 'native-snapshot',
    note: 'weights-are-asof-snapshot-not-intraday-realtime' };
}

// 成分权重 x 已有批量行情涨跌幅 -> 指数贡献/涨跌家数(自算估算).
// quotes: {code:{changePct, ts}}; 覆盖权重<80% 或时刻散布>120s 不判定.
export function calcIndexContribution(snap, quotes, opts = {}) {
  const g = guardConstituentSnapshot(snap, opts);
  if (!g.usable) return g;
  if (!quotes || typeof quotes !== 'object') return und('quotes-missing');
  let covered = 0, contribution = 0, up = 0, down = 0, flat = 0;
  const missing = []; const times = [];
  for (const c of snap.constituents) {
    const q = quotes[c.code];
    if (!q || !fin(q.changePct) || Math.abs(q.changePct) > 35) {
      missing.push(c.code); continue;
    }
    const t = ts(q.ts);
    if (!Number.isFinite(t)) { missing.push(c.code); continue; }
    times.push(t); covered += c.weightPct;
    contribution += c.weightPct / 100 * q.changePct;
    if (q.changePct > 0) up++; else if (q.changePct < 0) down++;
    else flat++;
  }
  const coveragePct = covered / g.weightSum * 100;
  if (coveragePct < 80)
    return { ...und('quote-coverage-below-80pct-weight'),
      coveragePct, missingCount: missing.length };
  if (Math.max(...times) - Math.min(...times) > 120000)
    return { ...und('quote-ts-skew-over-120s'), coveragePct };
  return { status: 'ok', usable: true, source: ETF_INDEX_SOURCE,
    indexCode: snap.indexCode, asOfDate: snap.asOfDate,
    kind: 'calculated', coveragePct,
    // 按覆盖权重归一的估算涨幅, 不是官方指数点位/涨幅.
    estimatedChangePct: contribution / (covered / 100),
    contributionPctPoints: contribution, up, down, flat,
    missingCount: missing.length,
    note: 'self-calculated-from-snapshot-weights-not-official-index' };
}

// ETF 市价 vs IOPV 折溢价: IOPV 约15秒刷新, 两价时刻差>30s 不判定;
// 跨境ETF盘中IOPV近似静态(境外未开市), 必须显式标注.
export function calcEtfPremium(row) {
  if (!row || typeof row !== 'object') return und('etf-row-not-object');
  if (payloadRejection(row)) return und('etf-payload-rejected');
  if (!CODE.test(row.code ?? '')) return und('etf-code-invalid');
  if (!fin(row.price) || row.price <= 0) return und('price-missing');
  if (!fin(row.iopv) || row.iopv <= 0) return und('iopv-missing-not-filled');
  const pt = ts(row.priceTs), it = ts(row.iopvTs);
  if (!Number.isFinite(pt) || !Number.isFinite(it))
    return und('price-or-iopv-ts-missing');
  if (Math.abs(pt - it) > 30000) return und('price-iopv-ts-skew-over-30s');
  return { status: 'ok', usable: true, source: ETF_INDEX_SOURCE,
    code: row.code, kind: 'calculated',
    premiumPct: (row.price / row.iopv - 1) * 100,
    crossBorder: row.crossBorder === true,
    note: row.crossBorder === true
      ? 'cross-border-iopv-near-static-while-underlying-closed'
      : 'iopv-is-reference-not-official-nav' };
}

// PCF 篮子复算参考净值: (Σ数量x现价 + 预估现金)/最小申赎单位份额.
// 任一成分缺价/现金替代未给金额 -> undetermined, 不以昨收冒充.
export function calcPcfReferenceNav(pcf, quotes) {
  if (!pcf || typeof pcf !== 'object') return und('pcf-not-object');
  if (!CODE.test(pcf.code ?? '')) return und('pcf-code-invalid');
  if (!DATE.test(pcf.tradeDate ?? '')) return und('pcf-trade-date-missing');
  if (!fin(pcf.creationUnitShares) || pcf.creationUnitShares <= 0)
    return und('creation-unit-shares-missing');
  if (!fin(pcf.estimatedCash)) return und('estimated-cash-missing');
  if (!Array.isArray(pcf.constituents) || !pcf.constituents.length)
    return und('pcf-constituents-missing');
  if (!quotes || typeof quotes !== 'object') return und('quotes-missing');
  let basket = pcf.estimatedCash; const missing = [];
  for (const c of pcf.constituents) {
    if (!c || !CODE.test(c.code ?? '') || !fin(c.quantity)
      || c.quantity < 0) return inv('pcf-constituent-invalid');
    if (c.cashSubstitution === true) {
      if (!fin(c.substitutionAmount)) { missing.push(c.code); continue; }
      basket += c.substitutionAmount; continue;
    }
    const q = quotes[c.code];
    if (!q || !fin(q.price) || q.price <= 0) { missing.push(c.code); continue; }
    basket += c.quantity * q.price;
  }
  if (missing.length)
    return { ...und('pcf-quote-or-substitution-missing'),
      missingCount: missing.length };
  return { status: 'ok', usable: true, source: ETF_INDEX_SOURCE,
    code: pcf.code, tradeDate: pcf.tradeDate, kind: 'calculated',
    referenceNav: basket / pcf.creationUnitShares,
    note: 'pcf-basket-recalculation-not-exchange-iopv' };
}

// ETF 份额日变化 x 净值 = 净申购估算(主力资金代理, T日盘后口径).
// 只能说明申赎方向, 严禁归因任何特定持有人.
export function calcEtfNetSubscription(row) {
  if (!row || typeof row !== 'object') return und('share-row-not-object');
  if (!CODE.test(row.code ?? '')) return und('etf-code-invalid');
  if (!DATE.test(row.tradeDate ?? '') || !DATE.test(row.prevDate ?? ''))
    return und('share-dates-missing');
  if (row.prevDate >= row.tradeDate) return inv('share-dates-not-ordered');
  if (!fin(row.shares) || row.shares < 0
    || !fin(row.prevShares) || row.prevShares < 0)
    return und('shares-missing-not-filled');
  if (!fin(row.nav) || row.nav <= 0) return und('nav-missing');
  if (row.holderAttribution != null)
    return inv('holder-attribution-not-supported-by-share-data');
  const deltaShares = row.shares - row.prevShares;
  return { status: 'ok', usable: true, source: ETF_INDEX_SOURCE,
    code: row.code, tradeDate: row.tradeDate, kind: 'estimated',
    deltaShares, netSubscriptionAmount: deltaShares * row.nav,
    note: 'daily-post-close-proxy-not-intraday-main-flow' };
}

// 场外基金估值守卫: 2026-01 监管下架实时估值; 估算必须标 estimated
// 并带持仓基准日, 声称为官方净值直接拒绝.
export function guardFundEstimate(row) {
  if (!row || typeof row !== 'object') return und('fund-row-not-object');
  if (!CODE.test(row.code ?? '')) return und('fund-code-invalid');
  if (row.claimedOfficialNav === true)
    return inv('platform-estimate-is-not-official-nav');
  if (!fin(row.estimatedNav) || row.estimatedNav <= 0)
    return und('estimated-nav-missing');
  if (!DATE.test(row.holdingsAsOfDate ?? ''))
    return und('holdings-asof-missing-quarterly-lag-unknown');
  if (!Number.isFinite(ts(row.estimateTs)))
    return und('estimate-ts-missing');
  return { status: 'ok', usable: true, source: ETF_INDEX_SOURCE,
    code: row.code, kind: 'estimated', estimatedNav: row.estimatedNav,
    holdingsAsOfDate: row.holdingsAsOfDate,
    note: 'quarterly-holdings-estimate-deviation-possible-not-for-signals' };
}
