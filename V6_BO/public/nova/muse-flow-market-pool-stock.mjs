// UI05 市场→22池→选股→K线判断依据（六形态/十四条件/36规则）。
// 集成口径：22池走 poolBoard 全量回包（state+路由池），六形态走
// computePatterns6 日线复算（仅结构指标，无主工程阈值不判命中），
// 十四走 recheckFourteen 独立复算，36走 strategy36View 研究口径
// （研究候选非正式入池）。任一依据缺失/串股/串日/非日线周期，
// kline-basis 与全流程一律 undecided，未判定不冒充正式信号。
import { poolBoard } from './muse-wiring-shell.mjs';
import { computePatterns6, patterns6Evidence } from './muse-patterns6.mjs';
import { recheckFourteen } from './muse-fourteen-recheck.mjs';
import { strategy36View } from './muse-wiring-batch10.mjs';
import { payloadRejection } from './muse-wiring-state.mjs'; // 判定真源
const dayOk = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  !Number.isNaN(Date.parse(d)) &&
  new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
// batch85:归档深冻结副本,嵌套 steps 此前可被外部改写冒充 ready。
const deepFreezeClone = v => {
  let c;
  try { c = structuredClone(v); } catch { c = { ...v }; }
  const seen = new Set();
  const freeze = x => {
    if (!x || typeof x !== 'object' || seen.has(x)) return x;
    seen.add(x);
    for (const y of Object.values(x)) freeze(y);
    return Object.freeze(x);
  };
  return freeze(c);
};
export function createFlowArchive() {
  const m = new Map();
  return {
    put(r) {
      if (!r || !/^\d{6}$/.test(r.code || '') || !dayOk(r.day))
        return { accepted: false, reason: 'invalid-key' };
      // batch85:at 为 NaN/字符串/未来时点此前可入档并永久挡住
      // 同股同日真实新结果(未来 at)或被任意覆盖(NaN 比较恒假)。
      if (!Number.isFinite(r.at) || r.at < 0 || r.at > Date.now() + 2000)
        return { accepted: false, reason: 'invalid-at' };
      const k = r.code + '|' + r.day, old = m.get(k);
      if (old && r.at <= old.at)
        return { accepted: false, reason: 'stale-same-stock-day', kept: old };
      m.set(k, deepFreezeClone(r));
      return { accepted: true, key: k };
    },
    get(code, day) { return m.get(code + '|' + day) || null; },
    size: () => m.size,
  };
}
export function runMarketPoolStockFlow(input) {
  // batch84:null/非对象/数组入参归一为空对象,全步 undecided 不抛错
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  // 05中央裁决:role 缺失=unknown 不冒充 view(poolBoard 仅 edit 判 forbidden,行为不变)
  let {
    market = null, poolPayload = {}, role = 'unknown', code = null, day = null,
    klineRows = [], klineCode = null, klinePeriod = 'day',
    analyzePayload = null, analyzeCode = null,
    strategy36Payload = null, strategy36Code = null, strategy36Date = null,
    patternSpecs = null, at = Date.now(),
  } = src;
  const steps = [];
  // batch85:at 畸形/未来此前原样进结果并可入档挡新结果;归一为
  // 可信当前时点(不冒充调用方时点,仅作本轮运行标记)。
  if (!Number.isFinite(at) || at < 0 || at > Date.now() + 2000) at = Date.now();
  const codeOk = /^\d{6}$/.test(code || '');
  // 1 市场
  const marketRejected = payloadRejection(market);
  const indices = marketRejected ? null
    : market?.dashboard?.indices || market?.indices;
  // batch85:负/零点位、重复指数、市场日期与目标日不一致(旧日/
  // 未来日)此前均计 market ready;点位须为正、按代码/名称去重、
  // 市场自带日期在场时须与目标交易日一致。
  const marketDay = market?.dashboard?.date ?? market?.date ??
    market?.tradeDate ?? market?.day ?? null;
  const marketDayBad = marketDay != null &&
    (!dayOk(marketDay) || (dayOk(day) && marketDay !== day));
  const idxSeen = new Set();
  const validIdx = Array.isArray(indices) && !marketDayBad
    ? indices.filter(x => {
        const price = x?.price ?? x?.value ?? x?.close;
        const key = x?.code ?? x?.name;
        if (!x || !key || !Number.isFinite(price) || price <= 0 ||
            idxSeen.has(key)) return false;
        idxSeen.add(key); return true;
      }).length : 0;
  steps.push({ step: 'market', state: validIdx ? 'ready' : 'undecided',
    evidence: validIdx,
    reason: validIdx ? null : marketRejected
      ? '市场回包被判定真源拒绝，未判定'
      : marketDayBad ? '市场日期与目标交易日不一致，未判定'
      : '市场指数缺失或无有效点位，未判定' });
  // 2 二十二池（全量回包，缺档/空池/有数据分开计，不计0冒充）
  const pools = poolBoard(
    poolPayload && typeof poolPayload === 'object' ? poolPayload : {},
    role, dayOk(day) ? { expectDay: day } : {});
  const readyPools = pools.filter(p => p.state === 'ready');
  const emptyPools = pools.filter(p => p.state === 'empty');
  steps.push({ step: 'pools', state: readyPools.length ? 'ready' : 'undecided',
    ready: readyPools.length, empty: emptyPools.length,
    missing: pools.length - readyPools.length - emptyPools.length,
    total: pools.length,
    detail: pools.map(p => ({ id: p.id, pool: p.pool, state: p.state,
      count: p.count, tradeDate: p.tradeDate ?? null })),
    reason: readyPools.length ? null : '22池无有数据池，未判定' });
  // 3 选股（只认有数据池命中）
  const hits = [];
  if (codeOk) for (const p of readyPools)
    for (const r of p.rows || [])
      if (String(r?.code ?? r?.symbol) === code)
        hits.push({ pool: p.pool, poolId: p.id,
          reason: r?.pattern ?? r?.reason ?? null,
          tradeDate: p.tradeDate ?? null });
  steps.push({ step: 'select', code: code || null,
    state: hits.length ? 'ready' : 'undecided', hits,
    reason: hits.length ? null : '该股不在有数据池或未选股，未判定' });
  // 4 六形态（日线复算；聚合行无 code 时以 klineCode 身份注入，
  //    行内 code 串股不注入、由 computePatterns6 判 invalid）
  const identityOk = codeOk && klineCode === code && Array.isArray(klineRows);
  const bars = identityOk
    ? klineRows.map(r => (r && typeof r === 'object' && r.code == null)
        ? { ...r, code } : r) : [];
  let patterns = null, patternReason = null;
  if (!identityOk || !bars.length) patternReason = 'K线缺失或串股，未判定';
  // 红队 H7：交易日缺失/非法时新鲜度无从验证，此前 computePatterns6
  // 不传期望日会把任意旧 K 线判 ok；整组未判定，不冒充当日依据。
  else if (!dayOk(day)) patternReason = '交易日缺失或非法，K线新鲜度未验证，未判定';
  else if (klinePeriod && klinePeriod !== 'day')
    patternReason = `当前周期 ${klinePeriod} 非日线，六形态日线复算未判定`;
  else {
    patterns = computePatterns6(bars, code, dayOk(day) ? day : undefined);
    if (patterns.status !== 'ok')
      patternReason = `六形态复算 status=${patterns.status}，未判定`;
  }
  const patternEvidence = patterns?.status === 'ok'
    ? patterns6Evidence(patterns, patternSpecs || {}) : [];
  const patternJudged = patternEvidence.filter(e => e.value != null).length;
  steps.push({ step: 'patterns', state: patterns?.status === 'ok' ? 'ready' : 'undecided',
    status: patterns?.status ?? null, bars: bars.length,
    date: patterns?.date ?? null,
    metricsReady: patterns?.patterns?.filter(p => p.metrics).length ?? 0,
    total: 6, judged: patternJudged,
    judgement: patternJudged
      ? '已按主工程传入阈值组证据（待正式判定）'
      : '未判定（无主工程形态阈值，仅结构指标）',
    patterns, evidence: patternEvidence, reason: patternReason });
  // 5 十四条件（独立复算，串股/串日/partial 不 ready）
  const fourteen = (dayOk(day) && analyzePayload && !payloadRejection(analyzePayload)
      && (!analyzeCode || analyzeCode === code))
    ? recheckFourteen(analyzePayload, { code, date: dayOk(day) ? day : undefined })
    : null;
  steps.push({ step: 'fourteen',
    state: fourteen?.status === 'ok' ? 'ready' : 'undecided',
    status: fourteen?.status ?? null,
    hit: fourteen?.hit ?? 0, miss: fourteen?.miss ?? 0,
    unknown: fourteen?.unknown ?? 0, total: fourteen?.total ?? 0,
    tradeDate: fourteen?.tradeDate ?? null,
    issues: fourteen?.issues ?? ['analyze-payload-missing-or-code-mismatch'],
    fourteen,
    reason: fourteen?.status === 'ok' ? null
      : `十四条件复算 ${fourteen?.status ?? 'missing'}，未判定` });
  // 6 三十六规则（研究口径；未取数/串股/串日不 ready，
  //    评估数不足36如实报 partial 计数不冒充齐备）
  const rules36 = (dayOk(day) && strategy36Payload && !payloadRejection(strategy36Payload) &&
      (!strategy36Code || strategy36Code === code))
    ? strategy36View(strategy36Payload,
        { code, date: strategy36Date || (dayOk(day) ? day : undefined) })
    : null;
  // 模块14: ready 须恰36、id唯一、目录36且与评估一致、身份齐全；
  // matched 旧状态计入 counts 展示但不冒充研究候选/正式命中。
  const ruleIds = (rules36?.evaluations || []).map(e => String(e.id ?? e.name ?? ''));
  const catalogIds = (rules36?.catalog || []).map(e => String(e.id ?? e.name ?? ''));
  const rulesReady = rules36?.state === 'ready' &&
    rules36.counts?.total === 36 && rules36.catalogCount === 36 &&
    rules36.code === code && !!rules36.tradeDate &&
    new Set(ruleIds).size === 36 && ruleIds.every(id => id && catalogIds.includes(id));
  steps.push({ step: 'rules36', state: rulesReady ? 'ready' : 'undecided',
    viewState: rules36?.state ?? null,
    counts: rules36?.counts ?? null,
    catalogCount: rules36?.catalogCount ?? 0,
    tradeDate: rules36?.tradeDate ?? null,
    judgement: '研究口径（研究候选非正式入池，不发通知不自动入池）',
    rules36,
    reason: rulesReady ? null
      : !rules36 ? '36规则未取数（编辑路由/未查询），未判定'
      : `36规则 state=${rules36.state} 评估=${rules36.counts?.total ?? 0}/36，未判定` });
  // 7 K线判断依据汇总（三依据齐备才 ready）
  const basisReasons = steps
    .filter(s => ['patterns', 'fourteen', 'rules36'].includes(s.step) &&
      s.state !== 'ready')
    .map(s => s.reason);
  steps.push({ step: 'kline-basis',
    state: basisReasons.length ? 'undecided' : 'ready',
    bars: bars.length, period: klinePeriod || 'day',
    patterns: patterns?.status ?? null,
    fourteen: fourteen?.status ?? null,
    rules36: rules36?.state ?? null,
    reason: basisReasons.length ? basisReasons.join('；') : null });
  const complete = steps.every(s => s.state === 'ready');
  return { id: 'UI05', code: code || null, day: dayOk(day) ? day : null, at,
    steps, state: complete ? 'ready' : 'undecided',
    judgement: complete ? '依据齐备，待主工程正式判定' : '未判定',
    summary: {
      pools: `${readyPools.length}有数据/${emptyPools.length}空池/${pools.length}池`,
      hits: hits.length,
      patterns: `${steps[3].metricsReady}/6指标`,
      fourteen: fourteen ? `${fourteen.hit}满足/${fourteen.miss}未满足/${fourteen.unknown}未判定` : '缺失',
      rules36: rules36?.counts
        ? `${rules36.counts.researchCandidate}研究候选/${rules36.counts.notMatched}未命中/${rules36.counts.insufficient}未判定/${rules36.counts.disabled}停用/${rules36.counts.total}评估`
        : '缺失',
    },
    acceptance: 'not-formally-accepted' };
}
