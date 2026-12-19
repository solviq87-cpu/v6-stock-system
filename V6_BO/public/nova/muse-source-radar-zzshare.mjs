// 马上雷达(a-share-mcp) + zzshare 分字段隔离适配 (2026-12-19 wave5 候选).
// 状态: pending-intraday —— 两源均未盘中实收, 本模块只做分字段登记、
// 额度/口径守卫与调用方映射行的归一, 不抓取、不注册、不收 Key/Token、
// 不进路由主链; 解析成功也只回 status='pending-intraday' 且
// usableForDecision=false, 不得冒充已接通/已验收.
//
// 证据口径(公开文档, 未实测):
// - 马上雷达: 匿名 GUEST 15次/日、10次/分, 实时个股单次<=5只、
//   选股返回<=10条; 免费 Key 300次/日、30次/分、实时个股<=20只
//   (选股返回上限未核到确数=null, 不猜); 会员档不在零费用范围.
//   get_sector_fund_flow 明示东方财富主力/小单 + 同花顺行业资金榜,
//   故板块主力与东财/同花顺同源, 非独立源; 其余工具只称官方快照
//   网关, 上游未披露. 实时个股/选股为分钟级, 无原生涨速字段声明.
//   回包为紧凑JSON/Markdown, 字段级 schema 未公开: 入参须为调用方
//   映射后的规范行并回显 tool, 本模块不编造厂商字段名.
// - zzshare: 匿名可用(限频确数未公开=null, 不当无限额), Token 免费
//   注册提频; rt_k 实时快照须 Token 且 20次/分钟, 批量上限未公开;
//   daily 单股<=1000条/跨度<=1500天. 服务端上游、stock_moneyflow/
//   market_mf 主力分档阈值与单位、plates_rank 口径均未公开,
//   independence='unproven', 主力在对账前一律不进决策.
//   rt_k 文档字段无数据时刻: 须调用方给 observedTs 并标
//   tsKind='caller-observed', 不得冒充厂商时刻; num=0 文档明示为
//   "源不支持"哨兵, 归一为 null 不当真实零笔数.
// 缺失保持 null/undetermined, 不填零、不拿旧值冒充实时、串股拒绝.
import { payloadRejection } from './muse-wiring-state.mjs';

export const RADAR_ZZSHARE_READINESS = 'pending-intraday';

export const RADAR_LIMITS = Object.freeze({
  guest: Object.freeze({ callsPerDay: 15, callsPerMinute: 10,
    realtimeBatchMax: 5, screenReturnMax: 10 }),
  free: Object.freeze({ callsPerDay: 300, callsPerMinute: 30,
    realtimeBatchMax: 20, screenReturnMax: null }),
  // 会员 2000次/日为付费权益, 零费用范围外, 守卫直接拒绝登记.
  member: null,
});

export const ZZSHARE_LIMITS = Object.freeze({
  anonymousRatePerMinute: null,      // 未公开, 不当无限额
  rtK: Object.freeze({ tokenRequired: true, callsPerMinute: 20,
    batchMax: null }),               // 通配符全市场批量上限未公开
  daily: Object.freeze({ singleMaxRows: 1000, singleMaxSpanDays: 1500,
    fullMarketMaxRows: 10000 }),
});

// 分字段登记: field -> 两源候选. primary 恒 null(pending 不分发),
// caliberExplicit=false 的主力/涨速不得进决策, 只能盘中对账.
const cap = (source, via, kind, upstream, extra = {}) => Object.freeze({
  source, via, kind, upstream, readiness: RADAR_ZZSHARE_READINESS,
  verifiedLive: false, usableForDecision: false, ...extra });
export const RADAR_ZZSHARE_FIELDS = Object.freeze({
  quote: Object.freeze([
    cap('mashang-radar', 'get_a_share_realtime_quotes', 'vendor-snapshot',
      'undisclosed-snapshot-gateway', { granularity: 'minute' }),
    cap('zzshare', 'rt_k', 'vendor-snapshot', 'undisclosed',
      { tokenRequired: true }),
  ]),
  mainForce: Object.freeze([
    cap('mashang-radar', 'get_a_share_realtime_quotes',
      'vendor-calculated', 'undisclosed-snapshot-gateway',
      { caliberExplicit: false }),
    cap('mashang-radar', 'screen_a_share_realtime_stocks',
      'vendor-calculated', 'undisclosed-snapshot-gateway',
      { caliberExplicit: false }),
    cap('zzshare', 'stock_moneyflow', 'vendor-calculated', 'undisclosed',
      { caliberExplicit: false }),
    cap('zzshare', 'market_mf', 'vendor-calculated', 'undisclosed',
      { caliberExplicit: false, scope: 'market-minute' }),
  ]),
  sectorMainForce: Object.freeze([
    // 明示东财/同花顺口径: 与主链同源, 只作同口径通道备份/对账.
    cap('mashang-radar', 'get_sector_fund_flow', 'vendor-calculated',
      'eastmoney+ths-disclosed', { caliberExplicit: false,
        independence: 'same-as-eastmoney-ths' }),
    cap('mashang-radar', 'get_sector_flow_trend', 'vendor-calculated',
      'undisclosed-snapshot-gateway', { caliberExplicit: false,
        granularity: 'daily-trend' }),
  ]),
  sector: Object.freeze([
    cap('mashang-radar', 'search_hot_themes', 'vendor-calculated',
      'undisclosed-snapshot-gateway'),
    cap('zzshare', 'plates_rank', 'vendor-calculated', 'undisclosed'),
  ]),
  stockAnomaly: Object.freeze([
    // 选股筛选器 != 原生异动事件: 只能作候选发现, 须自算/异源确认.
    cap('mashang-radar', 'screen_a_share_realtime_stocks',
      'vendor-screen-not-native-anomaly', 'undisclosed-snapshot-gateway'),
  ]),
  riseSpeed: Object.freeze([
    // 马上雷达无原生涨速声明(不登记); zzshare 仅 fields='all' 的
    // min5_chgpct 为 5 分钟涨跌幅候选, 窗口/时刻对齐未验.
    cap('zzshare', 'rt_k:fields=all:min5_chgpct', 'vendor-calculated',
      'undisclosed', { windowMinutes: 5, caliberExplicit: false,
        tokenRequired: true }),
  ]),
  limitUp: Object.freeze([
    cap('mashang-radar', 'get_limit_up_ladder', 'vendor-calculated',
      'undisclosed-snapshot-gateway'),
    cap('zzshare', 'uplimit_stocks', 'vendor-calculated', 'undisclosed'),
    cap('zzshare', 'uplimit_hot', 'vendor-calculated', 'undisclosed'),
  ]),
  heat: Object.freeze([
    // 热度只是关注度证据, 不是主力/涨速, 不得跨字段填充.
    cap('zzshare', 'ths_hot_top', 'attention-evidence-only',
      'ths-disclosed-in-name', { marketData: false }),
  ]),
});

export function planRadarZzshareField(field) {
  const candidates = RADAR_ZZSHARE_FIELDS[field];
  if (!candidates) return { status: 'undetermined', field: field ?? null,
    primary: null, candidates: [], note: 'field-not-covered-by-radar-zzshare' };
  return { status: 'pending-only', field, primary: null,
    pendingCandidates: candidates,
    note: 'pending-intraday-verification-not-dispatched' };
}

const und = (note, extra = {}) => ({ status: 'undetermined',
  usable: false, usableForDecision: false,
  readiness: RADAR_ZZSHARE_READINESS, verifiedLive: false, note, ...extra });
const pending = (row, extra = {}) => ({ status: RADAR_ZZSHARE_READINESS,
  usable: false, usableForDecision: false,
  readiness: RADAR_ZZSHARE_READINESS, verifiedLive: false, row, ...extra });
const num = v => (typeof v === 'number' && Number.isFinite(v)) ? v : null;

// 代码归一: 600519 / SH600519 / 600519.SH -> {code:'600519',key:'sh600519'}
export function normalizeRadarZzshareCode(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toUpperCase();
  const m = s.match(/^(SH|SZ|BJ)?(\d{6})(\.(SH|SZ|BJ))?$/);
  if (!m || (m[1] && m[4] && m[1] !== m[4])) return null;
  const market = (m[1] ?? m[4] ?? '').toLowerCase()
    || (m[2].startsWith('6') || m[2].startsWith('9') ? 'sh'
      : m[2].startsWith('8') || m[2].startsWith('4') ? 'bj' : 'sz');
  // 北交所新号段 920xxx 无显式市场时不靠首位猜, 要求显式后缀/前缀.
  if (!m[1] && !m[4] && m[2].startsWith('92')) return null;
  return { code: m[2], market, key: market + m[2] };
}

function checkTs(ts, now, maxAgeMs, tag) {
  if (!Number.isFinite(ts)) return und(`${tag}-ts-missing`);
  if (ts - now > 60 * 1000) return und(`${tag}-ts-in-future`);
  if (now - ts > maxAgeMs) return { status: 'stale', usable: false,
    usableForDecision: false, readiness: RADAR_ZZSHARE_READINESS,
    verifiedLive: false, note: `${tag}-stale-not-realtime`, ageMs: now - ts };
  return null;
}
const parseTs = v => typeof v === 'number' ? v
  : typeof v === 'string' ? Date.parse(v) : NaN;
function guardRow(row, tag) {
  if (!row || typeof row !== 'object' || Array.isArray(row))
    return und(`${tag}-row-not-object`);
  if (payloadRejection(row)) return und(`${tag}-payload-rejected`);
  return null;
}

// ---- 马上雷达额度守卫(自然日口径, 调用方给当日已用次数) ----
export function guardRadarQuota(tier, { callsToday, batchSize = null,
    kind = 'realtime' } = {}) {
  if (tier === 'member')
    return und('radar-member-tier-outside-zero-fee-scope');
  const lim = RADAR_LIMITS[tier];
  if (!lim) return und('radar-tier-unknown');
  if (!Number.isFinite(callsToday) || callsToday < 0)
    return und('radar-call-log-missing');
  const batchMax = kind === 'screen' ? lim.screenReturnMax
    : lim.realtimeBatchMax;
  if (batchSize != null) {
    if (batchMax == null)
      return und('radar-batch-max-unpublished-not-assumed',
        { tier, kind, batchSize });
    if (batchSize > batchMax)
      return { status: 'invalid', usable: false,
        note: 'radar-batch-over-tier-max', tier, kind, batchMax, batchSize };
  }
  if (callsToday >= lim.callsPerDay)
    return { status: 'quota-exhausted', usable: false, tier,
      limit: lim.callsPerDay, used: callsToday,
      note: 'radar-daily-quota-exhausted' };
  return { status: RADAR_ZZSHARE_READINESS, usable: false,
    usableForDecision: false, tier, limit: lim.callsPerDay,
    remaining: lim.callsPerDay - callsToday,
    callsPerMinute: lim.callsPerMinute, batchMax,
    note: 'radar-quota-ok-but-pending-intraday' };
}

// ---- zzshare 访问守卫: 不收 Token 本体, 只问有无 ----
export function guardZzshareAccess(api, { hasToken = false,
    callsLastMinute = null, token = undefined, apiKey = undefined } = {}) {
  if (token !== undefined || apiKey !== undefined)
    return { status: 'invalid', usable: false,
      note: 'credential-must-not-enter-this-module' };
  if (typeof api !== 'string' || !/^[a-z][a-z0-9_]*$/.test(api))
    return und('zzshare-api-name-invalid');
  if (api === 'rt_k') {
    if (!hasToken) return und('zzshare-rt-k-token-required',
      { api, callsPerMinute: ZZSHARE_LIMITS.rtK.callsPerMinute });
    if (Number.isFinite(callsLastMinute)
        && callsLastMinute >= ZZSHARE_LIMITS.rtK.callsPerMinute)
      return { status: 'quota-exhausted', usable: false, api,
        limit: ZZSHARE_LIMITS.rtK.callsPerMinute, used: callsLastMinute,
        note: 'zzshare-rt-k-20-per-minute-exhausted' };
    return { status: RADAR_ZZSHARE_READINESS, usable: false,
      usableForDecision: false, api, hasToken: true,
      callsPerMinute: ZZSHARE_LIMITS.rtK.callsPerMinute,
      batchMax: null, note: 'zzshare-rt-k-batch-max-unpublished' };
  }
  // 匿名可用但限频确数未公开: 不报 remaining, 不当无限额.
  return { status: RADAR_ZZSHARE_READINESS, usable: false,
    usableForDecision: false, api, hasToken: !!hasToken,
    ratePerMinute: null,
    note: 'zzshare-anonymous-rate-unpublished-pending-intraday' };
}

// ---- 马上雷达个股实时行(调用方映射规范行, 分字段降级) ----
// row: {tool, code, price, changePct, amplitudePct, amount, amountUnit,
//       mainNet, mainNetUnit, themes, asOf}
// 主力/成交额单位未声明为 yuan 时该字段降级 null, 不拖垮报价字段,
// 也不猜万元/亿元换算.
export function normalizeRadarQuote(row, { now = Date.now(),
    maxAgeMs = 5 * 60 * 1000, expectedCode = null } = {}) {
  const bad = guardRow(row, 'radar-quote'); if (bad) return bad;
  if (row.tool !== 'get_a_share_realtime_quotes')
    return und('radar-quote-tool-mismatch', { tool: row.tool ?? null });
  const c = normalizeRadarZzshareCode(row.code ?? '');
  if (!c) return und('radar-quote-code-invalid');
  if (expectedCode && normalizeRadarZzshareCode(expectedCode)?.key !== c.key)
    return { status: 'invalid', usable: false, note: 'radar-quote-code-mismatch' };
  const tsBad = checkTs(parseTs(row.asOf), now, maxAgeMs, 'radar-quote');
  if (tsBad) return tsBad;
  const price = num(row.price);
  if (price == null || price <= 0)
    return und('radar-quote-price-missing-not-zero-filled');
  const degraded = [];
  const yuanOrNull = (v, unit, field) => {
    if (num(v) == null) return null;
    if (unit !== 'yuan') { degraded.push(field + ':unit-undeclared'); return null; }
    return v;
  };
  return pending({
    source: 'mashang-radar', ...c, price,
    changePct: num(row.changePct), amplitudePct: num(row.amplitudePct),
    amountYuan: yuanOrNull(row.amount, row.amountUnit, 'amount'),
    mainNetYuan: yuanOrNull(row.mainNet, row.mainNetUnit, 'mainNet'),
    mainForceKind: 'vendor-calculated', mainCaliberExplicit: false,
    themes: Array.isArray(row.themes)
      ? row.themes.filter(t => typeof t === 'string') : null,
    granularity: 'minute', asOf: parseTs(row.asOf),
  }, { degradedFields: degraded,
    note: 'radar-minute-snapshot-pending-intraday-main-caliber-unproven' });
}

// ---- 马上雷达板块主力行: 必须回显口径来源, 东财/同花顺不混算 ----
export function normalizeRadarSectorFlow(row, { now = Date.now(),
    maxAgeMs = 5 * 60 * 1000 } = {}) {
  const bad = guardRow(row, 'radar-sector'); if (bad) return bad;
  if (!['get_sector_fund_flow', 'get_sector_flow_trend'].includes(row.tool))
    return und('radar-sector-tool-mismatch', { tool: row.tool ?? null });
  if (typeof row.sectorName !== 'string' || !row.sectorName.trim())
    return und('radar-sector-name-missing');
  if (!['eastmoney', 'ths'].includes(row.caliberSource))
    return und('radar-sector-caliber-source-undeclared',
      { caliberSource: row.caliberSource ?? null });
  const tsBad = checkTs(parseTs(row.asOf), now, maxAgeMs, 'radar-sector');
  if (tsBad) return tsBad;
  if (num(row.mainNet) == null || row.mainNetUnit !== 'yuan')
    return und('radar-sector-main-net-or-unit-missing');
  return pending({
    source: 'mashang-radar', sectorName: row.sectorName.trim(),
    sectorCode: typeof row.sectorCode === 'string' ? row.sectorCode : null,
    mainNetYuan: row.mainNet,
    smallNetYuan: num(row.smallNet) != null && row.smallNetUnit === 'yuan'
      ? row.smallNet : null,
    changePct: num(row.changePct), caliberSource: row.caliberSource,
    independence: 'same-as-' + row.caliberSource,
    granularity: row.tool === 'get_sector_flow_trend' ? 'daily-trend'
      : 'intraday-snapshot',
    asOf: parseTs(row.asOf),
  }, { note: 'radar-sector-flow-same-upstream-as-caliber-source' });
}

// ---- 马上雷达异动筛选行: 候选发现, 非原生异动/涨速 ----
export function normalizeRadarScreenRow(row, { now = Date.now(),
    maxAgeMs = 5 * 60 * 1000 } = {}) {
  const bad = guardRow(row, 'radar-screen'); if (bad) return bad;
  if (row.tool !== 'screen_a_share_realtime_stocks')
    return und('radar-screen-tool-mismatch', { tool: row.tool ?? null });
  if (row.riseSpeed != null || row.speed != null)
    return { status: 'invalid', usable: false,
      note: 'radar-has-no-native-rise-speed-field' };
  const c = normalizeRadarZzshareCode(row.code ?? '');
  if (!c) return und('radar-screen-code-invalid');
  // 无筛选条件回显则无法复核入选原因, 不当异动证据.
  const f = row.filters;
  if (!f || typeof f !== 'object'
      || (num(f.minAmountYuan) == null && num(f.minMainNetYuan) == null
        && num(f.changePctMin) == null && num(f.changePctMax) == null
        && typeof f.theme !== 'string'))
    return und('radar-screen-filters-not-echoed');
  const tsBad = checkTs(parseTs(row.asOf), now, maxAgeMs, 'radar-screen');
  if (tsBad) return tsBad;
  return pending({
    source: 'mashang-radar', ...c,
    kind: 'vendor-screen-candidate-not-native-anomaly',
    changePct: num(row.changePct),
    amountYuan: num(row.amountYuan), mainNetYuan: num(row.mainNetYuan),
    mainCaliberExplicit: false, filters: { ...f },
    asOf: parseTs(row.asOf),
  }, { note: 'radar-screen-candidate-needs-self-calc-or-cross-source-confirm' });
}

// ---- zzshare rt_k 行(文档字段名) ----
export function normalizeZzshareRtK(row, { now = Date.now(),
    maxAgeMs = 5 * 60 * 1000, expectedCode = null,
    observedTs = null } = {}) {
  const bad = guardRow(row, 'zzshare-rt-k'); if (bad) return bad;
  const c = normalizeRadarZzshareCode(row.ts_code ?? '');
  if (!c) return und('zzshare-rt-k-ts-code-invalid');
  if (expectedCode && normalizeRadarZzshareCode(expectedCode)?.key !== c.key)
    return { status: 'invalid', usable: false,
      note: 'zzshare-rt-k-code-mismatch' };
  // 文档字段无厂商时刻: 只认调用方观测时刻并如实标注.
  const tsBad = checkTs(parseTs(observedTs), now, maxAgeMs, 'zzshare-rt-k');
  if (tsBad) return { ...tsBad,
    note: tsBad.note + ':vendor-ts-not-in-documented-fields' };
  const close = num(row.close);
  if (close == null || close <= 0)
    return und('zzshare-rt-k-close-missing-not-zero-filled');
  return pending({
    source: 'zzshare', ...c, price: close,
    name: typeof row.name === 'string' ? row.name : null,
    preClose: num(row.pre_close), open: num(row.open),
    high: num(row.high), low: num(row.low),
    volumeShares: num(row.vol), amountYuan: num(row.amount),
    // num=0 为文档明示"源不支持"哨兵, 不当真实零笔数.
    tradeCount: num(row.num) != null && row.num > 0 ? row.num : null,
    bid1: num(row.bid_price1), ask1: num(row.ask_price1),
    // fields='all' 才有的 5 分钟涨跌幅: 涨速候选, 窗口对齐未验.
    riseSpeed5mPct: num(row.min5_chgpct),
    riseSpeedKind: num(row.min5_chgpct) == null ? null
      : 'vendor-calculated-window-unverified',
    observedTs: parseTs(observedTs), tsKind: 'caller-observed',
  }, { note: 'zzshare-rt-k-pending-intraday-upstream-undisclosed' });
}

// ---- zzshare 资金流行: 口径未公开, 默认未判定 ----
// 只有盘中对账后调用方显式声明 unit+granularity+tiersVerified,
// 才降为 pending 候选行; 本模块不预设四档阈值.
export function normalizeZzshareMoneyflow(row, { api = 'stock_moneyflow',
    now = Date.now(), maxAgeMs = 5 * 60 * 1000 } = {}) {
  const bad = guardRow(row, 'zzshare-moneyflow'); if (bad) return bad;
  if (!['stock_moneyflow', 'market_mf'].includes(api))
    return und('zzshare-moneyflow-api-mismatch', { api });
  if (row.unit !== 'yuan' || !['minute', 'daily'].includes(row.granularity)
      || row.tiersVerified !== true)
    return und('zzshare-moneyflow-caliber-unpublished', { api,
      missing: ['unit-yuan', 'granularity', 'tier-thresholds']
        .filter((_, i) => [row.unit !== 'yuan',
          !['minute', 'daily'].includes(row.granularity),
          row.tiersVerified !== true][i]) });
  const tsBad = checkTs(parseTs(row.asOf), now, maxAgeMs,
    'zzshare-moneyflow');
  if (tsBad) return tsBad;
  const c = api === 'stock_moneyflow'
    ? normalizeRadarZzshareCode(row.code ?? row.ts_code ?? '') : null;
  if (api === 'stock_moneyflow' && !c)
    return und('zzshare-moneyflow-code-invalid');
  if (num(row.mainNet) == null)
    return und('zzshare-moneyflow-main-net-missing');
  return pending({
    source: 'zzshare', api, ...(c ?? { scope: 'market' }),
    mainNetYuan: row.mainNet, granularity: row.granularity,
    kind: 'vendor-calculated', caliberExplicit: false,
    asOf: parseTs(row.asOf),
  }, { note: 'zzshare-moneyflow-declared-caliber-still-pending-intraday' });
}

// ---- zzshare 板块排名 / 热度: 热度不得冒充主力 ----
export function normalizeZzsharePlateRank(row, { now = Date.now(),
    maxAgeMs = 15 * 60 * 1000 } = {}) {
  const bad = guardRow(row, 'zzshare-plates'); if (bad) return bad;
  if (typeof row.plateName !== 'string' || !row.plateName.trim())
    return und('zzshare-plate-name-missing');
  const tsBad = checkTs(parseTs(row.asOf), now, maxAgeMs, 'zzshare-plates');
  if (tsBad) return tsBad;
  return pending({
    source: 'zzshare', plateName: row.plateName.trim(),
    plateCode: typeof row.plateCode === 'string' ? row.plateCode : null,
    rank: num(row.rank), changePct: num(row.changePct),
    // plates_rank 主力口径未公开: 即使行里带值也不采信为决策主力.
    mainNetYuan: null,
    mainNetRejected: num(row.mainNet) != null
      ? 'plates-rank-main-caliber-unpublished' : null,
    asOf: parseTs(row.asOf),
  }, { note: 'zzshare-plates-rank-pending-intraday' });
}

export function guardZzshareHeat(row) {
  const bad = guardRow(row, 'zzshare-heat'); if (bad) return bad;
  if (row.presentedAs === 'mainForce' || row.presentedAs === 'riseSpeed')
    return { status: 'invalid', usable: false,
      note: 'ths-heat-is-attention-not-main-force-or-speed' };
  const c = normalizeRadarZzshareCode(row.code ?? row.ts_code ?? '');
  if (!c || num(row.rank) == null) return und('zzshare-heat-row-incomplete');
  return pending({ source: 'zzshare', ...c, rank: row.rank,
    kind: 'attention-evidence-only', marketData: false },
    { note: 'zzshare-ths-hot-pending-intraday' });
}
