// 40卡组：MD18 独立交易日历+全市场分母组装，C03 七池契约。
// 独立日历：上证指数(sh000001)+深证成指(sz399001)日K日期集双源
// 逐日对账一致才认交易日历，不再用样本股 bar 日期集自证。
// 全市场分母：合并名册(腾讯4605+新浪补977=5582，07号)为逐股
// 分母，期望 bar 槽位=分母×交易日数(上市/停牌未扣，上限口径
// 明示)；逐股审计覆盖率如实登记，不以样本冒充全市场补齐。
// C03 七池契约：逐池路由/必填字段/成员资格来源登记与校验；
// 外部三池(涨停/炸板/跌停)只作证据，不冒充后端七池成员资格；
// marketFrozen 为行情冻结业务标志(≠账户锁定)，布尔才收。
// 口径：countsAsReal=false、signoffDelta=0，不自报转完整，
// 待中央裁决。只 #1149，未推送未合并未部署，零新增费用。
import { auditMarketTimeliness } from './muse-batch82-market-timeliness.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
const rejected = v => !!(payloadRejection(v) || simulatedMarker(v));

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const dayOk = d => typeof d === 'string' && DAY.test(d) &&
  !Number.isNaN(Date.parse(d)) &&
  new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

// 指数日K行 -> 日期集（畸形/重复/乱序整份不收）
export function parseIndexDays(rows) {
  if (rejected(rows)) return null;
  if (!Array.isArray(rows) || !rows.length) return null;
  const days = rows.map(r => r?.day);
  if (!days.every(dayOk)) return null;
  if (new Set(days).size !== days.length) return null;
  for (let i = 1; i < days.length; i++)
    if (days[i] <= days[i - 1]) return null;
  return days;
}

// 双交易所指数日期集逐日一致才建独立日历；不一致未判定列差异
export function buildIndependentCalendar({ sseDays, szseDays } = {}) {
  const a = Array.isArray(sseDays) ? sseDays : null;
  const b = Array.isArray(szseDays) ? szseDays : null;
  if (!a?.length || !b?.length || !a.every(dayOk) || !b.every(dayOk))
    return { state: 'undecided', reason: 'index-days-missing-or-invalid',
      tradingDays: [], countsAsReal: false };
  const setB = new Set(b), setA = new Set(a);
  const onlySse = a.filter(d => !setB.has(d));
  const onlySzse = b.filter(d => !setA.has(d));
  if (onlySse.length || onlySzse.length)
    return { state: 'undecided', reason: 'exchange-calendar-mismatch',
      onlySse, onlySzse, tradingDays: [], countsAsReal: false };
  return { state: 'ready', source: 'sse-index+szse-index-daily-k',
    tradingDays: [...a], from: a[0], to: a.at(-1),
    countsAsReal: false,
    note: '双交易所指数日K日期集逐日一致;北交所日历未单独取源,' +
      '样本含bj股时以其bar对历校验登记' };
}

// 逐股连续性对独立日历审计：缺口可能为停牌/上市前，如实登记
// 不自动判缺陷；非交易日 bar 混入为异常。
export function auditStockVsCalendar(calendar, barDays, { code } = {}) {
  if (calendar?.state !== 'ready' || !Array.isArray(barDays))
    return { code: code ?? null, state: 'undecided',
      reason: 'calendar-or-bars-missing' };
  const r = auditMarketTimeliness('MD18',
    { tradingDays: calendar.tradingDays, barDays },
    { today: calendar.to });
  const cal = new Set(calendar.tradingDays);
  const gaps = calendar.tradingDays.filter(d => !barDays.includes(d));
  const extra = barDays.filter(d => !cal.has(d));
  return { code: code ?? null,
    state: extra.length ? 'extra-non-trading-bars'
      : gaps.length ? 'gaps-registered' : 'continuous',
    auditState: r.state ?? r.verdict ?? null,
    bars: barDays.length, tradingDays: calendar.tradingDays.length,
    gaps, extra,
    gapNote: gaps.length ? '缺口或为停牌/上市前,未逐日归因不判缺陷' : null };
}

// 全市场分母组装：名册分母×交易日=期望槽位上限；审计覆盖登记
export function assembleMd18Denominator({ mergedRoster, calendar,
  audited = [] } = {}) {
  const total = mergedRoster?.coverage?.expectedTotal ??
    mergedRoster?.total ?? mergedRoster?.entries?.length ?? null;
  const seg = mergedRoster?.coverage?.segmentCounts ??
    mergedRoster?.segmentCounts ?? null;
  const rosterUnique = mergedRoster?.coverage?.unique ?? null;
  const rosterComplete = mergedRoster?.rosterComplete === true;
  if (rejected(mergedRoster) || rejected(calendar) ||
      !Number.isSafeInteger(total) || total <= 0 ||
      calendar?.state !== 'ready')
    return { state: 'undecided', reason: 'roster-or-calendar-missing',
      countsAsReal: false, signoffDelta: 0 };
  const td = calendar.tradingDays.length;
  const auditedOk = audited.filter(x => x?.state === 'continuous').length;
  return { state: rosterComplete ? 'assembled' : 'assembled-partial-roster',
    id: 'MD18', rosterComplete, rosterUnique,
    denominatorStocks: total, segmentCounts: seg,
    tradingDays: td, calendarFrom: calendar.from, calendarTo: calendar.to,
    expectedBarSlotsUpperBound: total * td,
    slotNote: '上市前/停牌未扣,为上限口径;逐股真实分母须上市日+' +
      '停牌日历后端真值',
    auditedStocks: audited.length, auditedContinuous: auditedOk,
    auditCoveragePct: Math.round(audited.length / total * 10000) / 100,
    audited,
    lastStep: '全市场5582只逐股日线批量补齐审计(分片调度)+上市/' +
      '停牌归因;现为分母组装+号段样本审计,不冒充全市场已补齐',
    countsAsReal: false, signoffDelta: 0,
    acceptance: 'not-formally-accepted' };
}

// ---- C03 七池契约 ----
export const C03_POOLS = Object.freeze([
  { pool: 'quant', route: '/api/quant-picks', name: '量化池' },
  { pool: 'auction', route: '/api/auction-resonance', name: '竞价池' },
  { pool: 'intraday', route: '/api/intraday-strong', name: '盘中强势池' },
  { pool: 'wash', route: '/api/wash-trend', name: '洗盘池' },
  { pool: 'preseal', route: '/api/preseal', name: '预封池' },
  { pool: 'shortline', route: '/api/shortline', name: '短线池' },
  { pool: 'matches', route: '/api/v6/matches', name: '匹配池' },
].map(p => Object.freeze({ ...p,
  required: Object.freeze(['items', 'count', 'marketFrozen',
    'snapshotDay']),
  membershipSource: 'backend-only' })));

export const C03_EXTERNAL_EVIDENCE = Object.freeze([
  { pool: 'zt', name: '涨停池(东财外部)', mapsTo: null },
  { pool: 'zb', name: '炸板池(东财外部)', mapsTo: 'wash-evidence-only' },
  { pool: 'dt', name: '跌停池(东财外部)', mapsTo: null },
]);

// 逐池校验后端回包：缺池 missing、字段畸形 invalid、齐备 ready；
// count 与 items 长度不一致且无分页字段判 invalid 不洗白。
export function validateC03SevenPools(payloadByRoute = {}) {
  const rows = C03_POOLS.map(p => {
    const v = payloadByRoute?.[p.route];
    if (!isObj(v)) return { pool: p.pool, route: p.route,
      state: 'missing', issues: ['backend-payload-missing'] };
    const issues = [];
    if (rejected(v)) issues.push('判定真源拒绝回包');
    if (!Array.isArray(v.items)) issues.push('items-not-array');
    if (!Number.isSafeInteger(v.count) || v.count < 0)
      issues.push('count-invalid');
    if (typeof v.marketFrozen !== 'boolean')
      issues.push('marketFrozen-not-boolean');
    if (!(v.snapshotDay === null || /^\d{8}$/.test(v.snapshotDay ?? '')))
      issues.push('snapshotDay-invalid');
    if (Array.isArray(v.items)) {
      const bad = v.items.filter(x =>
        !/^\d{6}$/.test(String(x?.code ?? x?.c ?? ''))).length;
      if (bad) issues.push(`items-bad-code:${bad}`);
      const paged = Number.isSafeInteger(v.page) ||
        Number.isSafeInteger(v.totalPages) || v.hasMore === true;
      if (Number.isSafeInteger(v.count) &&
          v.count !== v.items.length && !paged)
        issues.push('count-items-mismatch-no-pagination');
    }
    return { pool: p.pool, route: p.route,
      state: issues.length ? 'invalid' : 'ready', issues,
      count: Number.isSafeInteger(v.count) ? v.count : null,
      marketFrozen: typeof v.marketFrozen === 'boolean'
        ? v.marketFrozen : null };
  });
  return { id: 'C03', pools: rows,
    ready: rows.filter(r => r.state === 'ready').length,
    missing: rows.filter(r => r.state === 'missing').length,
    invalid: rows.filter(r => r.state === 'invalid').length,
    externalEvidence: C03_EXTERNAL_EVIDENCE.map(e => ({ ...e,
      note: '外部池只作证据,不冒充后端七池成员资格' })),
    lastStep: '后端七池成员资格回包(quant/auction/intraday/preseal' +
      '全缺,wash/shortline/matches现适配器元数据);回包齐备逐池ready',
    countsAsReal: false, signoffDelta: 0,
    acceptance: 'not-formally-accepted' };
}

// ---- 真实取数（新浪日K，公开接口授权未明示如实标注）----
const HEADERS = { 'User-Agent': 'Mozilla/5.0',
  Referer: 'https://finance.sina.com.cn/' };
export async function fetchSinaDailyDays(symbol, { fetchFn = fetch,
  datalen = 70 } = {}) {
  const url = 'https://money.finance.sina.com.cn/quotes_service/' +
    `api/json_v2.php/CN_MarketData.getKLineData?symbol=${symbol}` +
    `&scale=240&ma=no&datalen=${datalen}`;
  const r = await fetchFn(url, { headers: HEADERS,
    signal: AbortSignal.timeout(20000) });
  if (!r || r.ok !== true) throw new Error(`HTTP ${r?.status} ${symbol}`);
  return parseIndexDays(await r.json());
}
export const MD18_SEGMENT_SAMPLES = Object.freeze([
  { segment: '沪主板', symbol: 'sh600000' },
  { segment: '深主板', symbol: 'sz000001' },
  { segment: '创业板', symbol: 'sz300750' },
  { segment: '科创板', symbol: 'sh688981' },
  { segment: '北交所', symbol: 'bj920002' },
]);
export async function fetchMd18CalendarAudit({ fetchFn = fetch,
  mergedRoster = null } = {}) {
  const [sseDays, szseDays] = await Promise.all([
    fetchSinaDailyDays('sh000001', { fetchFn }),
    fetchSinaDailyDays('sz399001', { fetchFn })]);
  const calendar = buildIndependentCalendar({ sseDays, szseDays });
  const audited = [];
  for (const s of MD18_SEGMENT_SAMPLES) {
    const days = await fetchSinaDailyDays(s.symbol, { fetchFn });
    audited.push({ segment: s.segment,
      ...auditStockVsCalendar(calendar, days ?? [],
        { code: s.symbol }) });
  }
  return { calendar,
    denominator: assembleMd18Denominator(
      { mergedRoster, calendar, audited }),
    fetchedAt: new Date().toISOString(),
    authorization: 'sina-public-interface-unverified' };
}
