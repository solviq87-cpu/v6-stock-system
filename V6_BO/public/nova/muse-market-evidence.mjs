// marketEvidence 16 项证据生产者（离线组装，独占新文件，供主工程集成）。
// 背景：batch82 复核（muse-batch82-market-timeliness）16 编号中，核心链
// 只用实值自动复核 MD07/SYS01/SYS02，其余 13 项须调用方经 marketEvidence
// 传入真实证据，缺失如实 missing。本模块把已有行情/板块/指数等输入
// 离线组装成该证据对象：能由真实输入推出的才组装，推不出的不组装、
// 登记 undecided（未判定），绝不以板块数冒充名册覆盖、以单源冒充双源、
// 以工作日冒充交易日、以无时点板块冒充当日数据。
// 原则：字段在场但值不合格（如额度超限、主备串股）如实转发，由
// batch82 复核判 rejected 硬门禁，不静默吞掉洗白；字段缺失才未判定。
// 不发请求、不接生产、不冒充正式签收。注：核心链 auditCoreMarketTimeliness
// 会忽略 marketEvidence 里的 MD07/SYS01/SYS02 并用链内实值重算，本模块
// 仍组装全 16 项供独立复核/集成核对，两处口径一致。
import { auditMarketTimeliness, BATCH82_IDS }
  from './muse-batch82-market-timeliness.mjs';
import { simulatedMarker, isRejectedOk } from './muse-wiring-state.mjs';

export const MARKET_EVIDENCE_IDS = BATCH82_IDS;

const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const dayOk = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const timeOk = v => typeof v === 'string' &&
  /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v);
// 模拟载荷 / ok 非真值回包不作证据来源（判定真源同口径）
const tainted = v => v != null && (simulatedMarker(v) || isRejectedOk(v));
const okStatus = q => isObj(q) && (q.status == null || q.status === 'ok');
// 报价时点：at 优先，否则 date+time（上海时区）；格式不严整不猜
const quoteAtOf = q => fin(q?.at) ? q.at
  : (dayOk(q?.date) && timeOk(q?.time)
    ? Date.parse(`${q.date}T${q.time}+08:00`) : null);
const shanghaiMinutes = ms => {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(ms));
  const h = +p.find(x => x.type === 'hour').value;
  const m = +p.find(x => x.type === 'minute').value;
  return h * 60 + m;
};
// 只挑白名单字段组装新对象：不别名引用输入、不透传无关/敏感字段；
// 数组字段浅拷贝。字段缺失（undefined）返回 null 表示不可组装。
function pick(src, fields) {
  if (!isObj(src)) return null;
  const out = {};
  for (const f of fields) {
    if (src[f] === undefined) return null;
    out[f] = Array.isArray(src[f]) ? [...src[f]] : src[f];
  }
  return out;
}
// 逐源类证据（MD01/02/03/06/17）：每源必需字段齐全才组装，
// 值好坏交复核判定；任一源缺字段整项未判定并点名缺字段。
function sourceEvidence(sources, fields) {
  // batch95: 天文 sources 逐源组装放大;超上限未判定。
  if (!Array.isArray(sources) || !sources.length ||
      sources.length > 256)
    return { reason: 'sources[] 缺失，未判定' };
  if (tainted(sources)) return { reason: 'sources 含模拟/拒绝载荷，未判定' };
  const rows = [];
  for (const s of sources) {
    const row = pick(s, fields);
    if (!row) {
      const missing = fields.filter(f => !isObj(s) || s[f] === undefined);
      return { reason: `源 ${isObj(s) && s.id ? s.id : '?'} 缺字段 ${missing.join('、')}，未判定` };
    }
    rows.push(row);
  }
  return { evidence: { sources: rows } };
}

export function buildMarketEvidence(inputs = {}) {
  const inp = isObj(inputs) ? inputs : {};
  const marketEvidence = {};
  const provenance = {};
  const undecided = [];
  const put = (id, evidence, from) => {
    marketEvidence[id] = evidence; provenance[id] = from;
  };
  const skip = (id, reason) => undecided.push({ id, reasons: [reason] });

  const code = typeof inp.code === 'string' && /^\d{6}$/.test(inp.code)
    ? inp.code : null;
  const quote = isObj(inp.quote ?? inp.primary) ? (inp.quote ?? inp.primary) : null;
  const backup = isObj(inp.backup) ? inp.backup : null;
  const sector = isObj(inp.sector) ? inp.sector : null;
  const index = isObj(inp.index) ? inp.index : null;
  const now = fin(inp.now) ? inp.now : null;
  const targetDay = dayOk(inp.targetDay) ? inp.targetDay : null;
  const isTradingDay = typeof inp.isTradingDay === 'boolean'
    ? inp.isTradingDay : null;
  const quoteUsable = quote && !tainted(quote);
  const backupUsable = backup && !tainted(backup);
  // 串股防护：报价代码与目标代码不符时不作本股证据（MD07 除外，
  // 主备代码互异本身是冲突证据，转发由复核判 rejected）
  const quoteCode = typeof quote?.code === 'string' ? quote.code : code;
  const backupCode = typeof backup?.code === 'string' ? backup.code : code;

  // MD01 逐源授权/额度、MD02 逐源覆盖、MD03 频率/成功率、
  // MD06 质量排序、MD17 官方文档：只能来自逐源治理输入，
  // 行情/板块/指数回包推不出授权、额度、覆盖维度，不冒充。
  const SOURCE_FIELDS = {
    MD01: ['id', 'cost', 'license', 'quotaUsed', 'quotaLimit'],
    MD02: ['id', 'markets', 'exchanges', 'fields', 'symbols'],
    MD03: ['id', 'freqMs', 'successRate', 'samples', 'consecutiveFailures'],
    MD06: ['id', 'samples', 'successRate', 'staleRate', 'conflictRate'],
    MD17: ['id', 'license', 'cost', 'sampleSize', 'docUrl'],
  };
  for (const [id, fields] of Object.entries(SOURCE_FIELDS)) {
    const r = sourceEvidence(inp.sources, fields);
    if (r.evidence) put(id, r.evidence, 'sources');
    else skip(id, r.reason +
      (sector || index ? '（板块/指数回包不能替代逐源治理证据）' : ''));
  }

  // MD04 耗时拆分：只有真实请求时点四元组可组装
  const timing = pick(inp.timing ?? inp.fetchTiming, ['t0', 't1', 't2', 't3']);
  if (timing && !tainted(inp.timing ?? inp.fetchTiming))
    put('MD04', timing, 'timing');
  else skip('MD04', '请求时点 t0..t3 缺失，未判定');

  // MD07 主备复核：双源均 ok 形态才组装；单源/stale 备份不冒充双源。
  // 价格/代码冲突如实转发由复核判 rejected。
  if (quoteUsable && backupUsable && okStatus(quote) && okStatus(backup) &&
      quoteCode && backupCode &&
      quoteAtOf(quote) != null && quoteAtOf(backup) != null &&
      quote.price !== undefined && backup.price !== undefined) {
    put('MD07', {
      primary: { code: quoteCode, quoteAt: quoteAtOf(quote), price: quote.price },
      backup: { code: backupCode, quoteAt: quoteAtOf(backup), price: backup.price },
    }, 'quote+backup');
  } else {
    skip('MD07', '主备双源 ok 报价不齐，未判定（单源/stale 不冒充主备复核）');
  }

  // MD10 限频退避
  const rate = pick(inp.rateLimit, ['used', 'limit', 'attempt']);
  if (rate && !tainted(inp.rateLimit)) put('MD10', rate, 'rateLimit');
  else skip('MD10', '限频 used/limit/attempt 缺失，未判定');

  // MD11 跨模块快照共享：须 ≥2 个消费者快照；主备双源一致是 MD07
  // 证据，不冒充快照共享。
  const snaps = inp.snapshots ?? inp.consumerSnapshots;
  if (Array.isArray(snaps) && snaps.length >= 2 &&
      snaps.length <= 256 && !tainted(snaps)) {
    const rows = snaps.map(s => pick(s, ['code', 'day', 'quoteAt', 'price']));
    if (rows.every(Boolean)) put('MD11', { snapshots: rows }, 'snapshots');
    else skip('MD11', '消费者快照字段不全，未判定');
  } else skip('MD11', '消费者快照不足 2 份，未判定');

  // MD12 同批去重：显式 rows 优先；否则主备双源同股两行即真实同批行，
  // 同键异价由复核判冲突。指数行不混入个股去重。
  const rowsIn = inp.rows ?? inp.quoteRows;
  if (Array.isArray(rowsIn) && rowsIn.length &&
      rowsIn.length <= 20000 && !tainted(rowsIn)) {
    const rows = rowsIn.map(r => pick(r, ['code', 'price']));
    if (rows.every(Boolean)) put('MD12', { rows }, 'rows');
    else skip('MD12', '同批行 code/price 不全，未判定');
  } else if (quoteUsable && backupUsable && okStatus(quote) &&
      okStatus(backup) && code && quoteCode === code && backupCode === code &&
      quote.price !== undefined && backup.price !== undefined) {
    put('MD12', { rows: [{ code, price: quote.price },
      { code, price: backup.price }] }, 'quote+backup');
  } else skip('MD12', '同批报价行缺失，未判定');

  // MD13 全市场覆盖：须名册/覆盖/上轮时点；板块数、指数数不是名册覆盖
  const roster = pick(inp.roster, ['lastAt', 'rosterCount', 'coveredCount']);
  if (roster && !tainted(inp.roster)) {
    put('MD13', now != null ? { ...roster, now } : roster, 'roster');
  } else {
    skip('MD13', '名册覆盖 lastAt/rosterCount/coveredCount 缺失，未判定' +
      (sector ? '（板块数不能替代全市场名册覆盖）' : ''));
  }

  // MD14 缺页检测
  const paging = isObj(inp.paging) ? inp.paging : inp;
  if (Array.isArray(paging.pages) && paging.expectedTotal !== undefined &&
      !tainted(paging.pages)) {
    if (paging.pages.length > 10000) skip('MD14', '分页清单超上限，未判定');
    else put('MD14', { pages: [...paging.pages],
      expectedTotal: paging.expectedTotal }, 'paging');
  } else skip('MD14', '分页 pages/expectedTotal 缺失，未判定');

  // MD18 日线连续性：须日线日期 + 交易日历双输入；只有日线推不出缺口
  const bars = Array.isArray(inp.bars) ? inp.bars : null;
  const tradingDays = Array.isArray(inp.tradingDays) ? inp.tradingDays : null;
  if (bars?.length && bars.length <= 5000 &&
      tradingDays?.length && tradingDays.length <= 5000 &&
      !tainted(bars) &&
      bars.every(b => isObj(b) && typeof b.date === 'string')) {
    put('MD18', { tradingDays: [...tradingDays],
      barDays: bars.map(b => b.date) }, 'bars+tradingDays');
  } else {
    skip('MD18', bars?.length
      ? '有日线但缺交易日历，未判定（不以自然日冒充交易日）'
      : '日线/交易日历缺失，未判定');
  }

  // MD27 指标依赖反查：显式指标清单才组装
  if (Array.isArray(inp.indicators) && inp.indicators.length &&
      inp.indicators.length <= 1024 && !tainted(inp.indicators)) {
    const rows = inp.indicators.map(x =>
      pick(x, ['id', 'deps', 'interface', 'calc', 'impact']));
    if (rows.every(Boolean)) put('MD27', { indicators: rows }, 'indicators');
    else skip('MD27', '指标 id/deps/interface/calc/impact 不全，未判定');
  } else skip('MD27', '指标依赖清单缺失，未判定');

  // SYS01 交易阶段：isTradingDay 须显式布尔（不以工作日推断，防节假日）；
  // minutes 显式优先，否则由 now 上海时区推导；休市无需 minutes。
  if (Object.is(isTradingDay, false)) {
    put('SYS01', { isTradingDay: false }, 'isTradingDay');
  } else if (isTradingDay === true &&
      ((Number.isSafeInteger(inp.minutes) && inp.minutes >= 0 &&
        inp.minutes < 1440) || now != null)) {
    // batch95: minutes 字符串/天文值此前原样组装成阶段证据。
    const minsOk = Number.isSafeInteger(inp.minutes) &&
      inp.minutes >= 0 && inp.minutes < 1440;
    put('SYS01', { isTradingDay: true,
      minutes: minsOk ? inp.minutes : shanghaiMinutes(now) },
      minsOk ? 'minutes' : 'now(Asia/Shanghai)');
  } else {
    skip('SYS01', isTradingDay == null
      ? 'isTradingDay 缺失，未判定（不以工作日冒充交易日）'
      : 'minutes/now 缺失，未判定');
  }

  // SYS02 跨日拦截：数据日取个股报价日，缺失时取指数日（板块回包无
  // 日期字段，date=null 不可用）；stale 日期如实转发由复核判跨日拒绝。
  const quoteDay = quoteUsable && (!code || quoteCode === code) &&
    dayOk(quote.date) ? quote.date : null;
  const indexDay = index && !tainted(index) && dayOk(index.date)
    ? index.date : null;
  const dataDay = quoteDay ?? indexDay;
  if (dataDay && targetDay && isTradingDay != null) {
    put('SYS02', { dataDay, targetDay, isTradingDay },
      quoteDay ? 'quote.date' : 'index.date');
  } else {
    skip('SYS02', !dataDay
      ? '行情/指数数据日缺失，未判定（板块无时点不冒充当日）'
      : (!targetDay ? 'targetDay 缺失，未判定' : 'isTradingDay 缺失，未判定'));
  }

  const assembledIds = MARKET_EVIDENCE_IDS.filter(id => id in marketEvidence);
  undecided.sort((a, b) => MARKET_EVIDENCE_IDS.indexOf(a.id) -
    MARKET_EVIDENCE_IDS.indexOf(b.id));
  return { source: 'muse-market-evidence', marketEvidence, assembledIds,
    undecided, provenance, acceptance: 'not-formally-accepted' };
}

// 组装 + batch82 复核一站式（离线）：未组装项如实 missing，
// 任一 rejected 为硬门禁；pass 仍只是离线判定，不冒充正式签收。
export function auditAssembledMarketEvidence(inputs = {}) {
  const built = buildMarketEvidence(inputs);
  const opts = { now: fin(inputs?.now) ? inputs.now : undefined,
    today: dayOk(inputs?.targetDay) ? inputs.targetDay : undefined };
  const results = MARKET_EVIDENCE_IDS.map(id =>
    built.marketEvidence[id] != null
      ? auditMarketTimeliness(id, built.marketEvidence[id], opts)
      : { id, state: 'missing', ok: false,
          reasons: built.undecided.find(u => u.id === id)?.reasons ??
            ['证据缺失，未判定'],
          computed: null, acceptance: 'not-formally-accepted' });
  const counts = { pass: 0, rejected: 0, incomplete: 0, missing: 0 };
  for (const r of results) counts[r.state] = (counts[r.state] ?? 0) + 1;
  const rejectedIds = results.filter(r => r.state === 'rejected')
    .map(r => r.id);
  return { ...built, results, counts, rejectedIds,
    undecidedIds: results
      .filter(r => r.state === 'missing' || r.state === 'incomplete')
      .map(r => r.id),
    gate: rejectedIds.length ? 'blocked' : 'not-blocked' };
}
