// 自算信号证据层：涨速/放量/板块/封单异动的公式·窗口·来源登记，
// 原生(native)与自算(calculated)严格分离，未判定(undetermined)
// 与"无异动/无信号"严格分离；异动(anomaly，发现)与信号提示
// (signal prompt)严格分离——异动本身永不直接产生提示，提示只来自
// 突破→站稳→回踩不破→重新站上的完整结构序列且证据仍新鲜。
// 本模块复用 muse-source-speed-anomaly（涨速/放量/短时突破/15秒
// 确认）与 muse-source-sector-anomaly（板块三源聚合），不重写公式、
// 不取数、不下单、不发通知；阈值均为展示/研究口径（可覆盖），
// 不是正式策略阈值，不改策略/权重/交易规则。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';
import {evaluateSpeedAnomaly, confirmSpeedAnomaly,
  normalizeSpeedSeries, assessPointFreshness, sessionOf,
  shanghaiTradeDay, SPEED_WINDOWS_MS}
  from './muse-source-speed-anomaly.mjs';
import {aggregateSectorAnomalies} from './muse-source-sector-anomaly.mjs';

const fin = v => typeof v === 'number' && Number.isFinite(v);
const str = v => (typeof v === 'string' && v.trim() ? v.trim() : null);

export const SELFCALC_SIGNAL_DEFAULTS = Object.freeze({
  // 结构提示口径（研究展示，非策略）：突破缓冲/站稳时长与点数/
  // 回踩带/失效线/提示有效期，调用方可覆盖并须随证据标注。
  breakoutBufferPct: 0.05, holdMs: 120000, holdMinPoints: 3,
  pullbackBandPct: 0.3, invalidatePct: 0.2, promptValidMs: 1800000,
  sealChangeThresholdPct: 50, sealFreshMs: 15000, tickTolerance: 0.005,
});

// 公式·窗口·来源登记表：每项指标自算还是原生、窗口多长、输入
// 来自哪、什么情况下证据失效，一处可核对，不靠标签猜。
export const SELFCALC_FORMULA_CATALOG = Object.freeze([
  Object.freeze({id: 'speed-1m/3m/5m', kind: 'calculated',
    formula: '(最新价/锚点价-1)*100，锚点为目标时点容忍内最近点',
    window: '1/3/5分钟（实际窗口 actualWindowMs 如实标注）',
    source: '腾讯分时/新浪·腾讯报价时间序列',
    invalidWhen: '锚点缺失/序列缺口/跨日跨时段/停牌/过期 => missing，不拿短窗冒充长窗'}),
  Object.freeze({id: 'volume-surge', kind: 'calculated',
    formula: '近窗每分钟量 ÷ 此前基线窗每分钟量（累计量差分）',
    window: '近1分钟 ÷ 此前5分钟（可覆盖，实际窗口标注）',
    source: '同序列累计量（手，单位须明示）',
    invalidWhen: '基线量为零/累计量缺失或回退/跨时段 => missing，不报无穷大'}),
  Object.freeze({id: 'sector-changePct', kind: 'native',
    formula: '各源板块涨跌幅原值；共识为跨源一致时的中位数（共识本身为 calculated）',
    window: '各源 asOf 时点（无时点降级，不进实时口径）',
    source: '新浪49行业/东财clist/扶摇板块已归一记录',
    invalidWhen: '跨源冲突/时点错位>5分钟/无时点/过期 => consensus=null 或 provisional，不判定异动'}),
  Object.freeze({id: 'sector-riseSpeed', kind: 'undetermined-window',
    formula: '上游归一涨速原值，本层不复算',
    window: '上游窗口未明示 => 窗口未判定，不与自算1/3/5分钟涨速混排比较',
    source: '同板块三源记录 riseSpeed 字段',
    invalidWhen: '窗口/单位未明示时只作附带证据，不单独触发信号提示'}),
  Object.freeze({id: 'seal-amount', kind: 'calculated-from-native',
    formula: '封单金额(元)=涨停价 × 涨停价买一量(手) × 100',
    window: '盘口时点快照（15秒新鲜内才核验）',
    source: '原生盘口 book（腾讯五档量单位手）+ 原生涨停价 limitUp',
    invalidWhen: '无原生盘口/盘口过期串股交叉/涨停价缺失/量单位不明 => 未判定；自报 sealedAmount 永不核验'}),
  Object.freeze({id: 'seal-change', kind: 'calculated',
    formula: '(当前封单金额/此前封单金额-1)*100',
    window: '两次已核验封单快照的实际间隔',
    source: '同股同日同时段两次 native-orderbook 核验值',
    invalidWhen: '任一端未核验/跨日跨时段 => 未判定；封单消失(开板)单列异动并使封单证据失效'}),
  Object.freeze({id: 'breakout-hold-pullback', kind: 'calculated',
    formula: '突破:价>关口*(1+缓冲);站稳:突破后时长/点数达标且最低价>=关口;'
      + '回踩:站稳后进入关口上方回踩带且不破关口;提示:回踩后重新站上关口*(1+缓冲)',
    window: '站稳>=2分钟且>=3点，提示有效期30分钟（均可覆盖并标注）',
    source: '同股同日同时段价格序列 + 关口 level（来源须标注，缺省为此前5分钟高点）',
    invalidWhen: '跌破关口*(1-失效线)/超有效期/证据过期/序列缺口/跨时段 => 证据失效或未判定，提示撤销'}),
]);

// 原生/自算分离：自报 kind 不可信——native 须有 source+at，
// calculated 须有 formula+window，缺一降级 undetermined 并登记
// 原因；unknown kind 一律 undetermined，永不默认原生。
export function separateNativeCalculated(evidence) {
  const out = {native: [], calculated: [], estimated: [],
    undetermined: [], missing: []};
  if (!Array.isArray(evidence)) return {...out,
    undetermined: [{id: null, reason: 'evidence-not-array'}]};
  for (const e of evidence.slice(0, 128)) {
    if (!e || typeof e !== 'object' || Array.isArray(e) ||
        payloadRejection(e) || simulatedMarker(e)) {
      out.undetermined.push({id: e?.id ?? null, reason: 'evidence-rejected'});
      continue;
    }
    // batch91: at 须为真实过去时点、value 域内、windowMs 须正数;
    // 此前 at=-5/未来天文/value=1e30/windowMs=-5 照常 native/calculated。
    const item = {id: str(e.id),
      value: fin(e.value) && Math.abs(e.value) <= 1e15 ? e.value : null,
      source: str(e.source),
      at: fin(e.at) && e.at > 0 && e.at <= Date.now() + 300000
        ? e.at : null,
      formula: str(e.formula), window: str(e.window) ??
        (fin(e.windowMs) && e.windowMs > 0 && e.windowMs <= 86400000
          ? `${e.windowMs}ms` : null)};
    if (e.kind === 'missing' || (e.value == null && e.kind == null)) {
      out.missing.push({...item, reason: str(e.reason) ?? 'value-missing'});
    } else if (e.kind === 'native') {
      if (item.source && item.at !== null && item.value !== null)
        out.native.push(item);
      else out.undetermined.push({...item,
        reason: 'native-claim-without-source-at-or-value'});
    } else if (e.kind === 'calculated') {
      if (item.formula && item.window && item.value !== null)
        out.calculated.push(item);
      else out.undetermined.push({...item,
        reason: 'calculated-claim-without-formula-window-or-value'});
    } else if (e.kind === 'estimated' && item.value !== null) {
      out.estimated.push({...item,
        reason: 'estimated-never-promoted-to-native-or-calculated'});
    } else {
      out.undetermined.push({...item,
        reason: `kind-unrecognized:${String(e.kind ?? 'null')}`});
    }
  }
  if (evidence.length > 128) out.undetermined.push(
    {id: null, reason: 'evidence-overflow-over-128'});
  return out;
}

// 封单核验：只有新鲜、同股、未交叉的原生盘口 + 原生涨停价才能
// 判定 sealed/not-sealed；其余一律 undetermined（未判定≠未封单）。
// 自报 sealedAmount/sealSource 字符串本身不构成核验（同 EV12 守卫）。
export function assessSealEvidence(input = {}) {
  const {code, book, limitUp, limitUpSource, sealedAmount, sealSource,
    previousSeal} = input ?? {};
  const now = fin(input?.now) ? input.now : Date.now();
  // batch91: 新鲜窗/价差容忍钳制在盘口语义内,放大参数不得把
  // 昨日盘口/远离涨停价洗成已核验封单。
  const freshMs = fin(input?.sealFreshMs) && input.sealFreshMs > 0
    ? Math.min(input.sealFreshMs, 60000)
    : SELFCALC_SIGNAL_DEFAULTS.sealFreshMs;
  const tick = fin(input?.tickTolerance) && input.tickTolerance >= 0
    ? Math.min(input.tickTolerance, 0.05)
    : SELFCALC_SIGNAL_DEFAULTS.tickTolerance;
  const base = {code: str(code), status: 'undetermined', determined: false,
    verified: false, sealHands: null, sealAmountYuan: null,
    bestBid: null, bestAsk: null, limitUp: fin(limitUp) ? limitUp : null,
    limitUpSource: str(limitUpSource), at: null, ageMs: null,
    kind: 'calculated-from-native',
    formula: '涨停价 × 涨停价买一量(手) × 100',
    window: `盘口快照，${freshMs}ms新鲜内`,
    source: null, reasons: [], anomaly: null};
  const undet = reason => ({...base, reasons: [reason],
    selfReported: fin(sealedAmount)
      ? {sealedAmount, sealSource: str(sealSource), verified: false} : null});
  if (!/^\d{6}$/.test(code ?? '')) return undet('code-invalid');
  if (!book || typeof book !== 'object' || Array.isArray(book) ||
      payloadRejection(book) || simulatedMarker(book))
    return undet(sealedAmount != null
      ? 'self-reported-seal-without-native-orderbook'
      : 'native-orderbook-missing');
  if (book.code !== code) return undet('book-cross-stock');
  if (!fin(book.at) || book.at <= 0) return undet('book-at-missing');
  const ageMs = now - book.at;
  base.at = book.at; base.ageMs = ageMs;
  base.source = str(book.source);
  if (ageMs < -2000) return {...undet('book-from-future'), at: book.at, ageMs};
  if (ageMs > freshMs) return {...undet('book-stale'), at: book.at, ageMs,
    status: 'undetermined'};
  if (!fin(limitUp) || limitUp <= 0 || limitUp > 100000 ||
      !str(limitUpSource))
    return {...undet('limit-up-native-value-or-source-missing'),
      at: book.at, ageMs};
  if (!str(book.source))
    return {...undet('book-source-missing'), at: book.at, ageMs};
  const volUnit = str(book.volUnit) ?? str(input?.bookVolUnit) ??
    (book.source === 'tencent-free' ? 'hands' : null);
  if (volUnit !== 'hands')
    return {...undet('book-volume-unit-unknown'), at: book.at, ageMs};
  const lvlOk = x => x && typeof x === 'object' && fin(x.price) &&
    x.price > 0 && Number.isSafeInteger(x.vol) && x.vol >= 0;
  if (!Array.isArray(book.bids) || !Array.isArray(book.asks) ||
      !book.bids.length || !book.bids.every(lvlOk) ||
      !book.asks.every(lvlOk))
    return {...undet('book-levels-invalid'), at: book.at, ageMs};
  // batch91: 同价重复档位为拼包/重复回包,封单量不得重复累加。
  const dupLevel = arr => new Set(arr.map(x => x.price)).size !== arr.length;
  if (dupLevel(book.bids) || dupLevel(book.asks))
    return {...undet('book-duplicate-price-level'), at: book.at, ageMs};
  const bids = book.bids.filter(x => x.vol > 0)
    .sort((a, b) => b.price - a.price);
  const asks = book.asks.filter(x => x.vol > 0)
    .sort((a, b) => a.price - b.price);
  if (!bids.length) return {...undet('book-no-positive-bid'),
    at: book.at, ageMs};
  if (asks.length && asks[0].price < bids[0].price)
    return {...undet('book-crossed'), at: book.at, ageMs};
  // 买卖同价仅涨停价队列合法；非涨停同价=锁盘/拼包，未判定。
  if (asks.length && asks[0].price === bids[0].price &&
      Math.abs(bids[0].price - limitUp) > tick)
    return {...undet('book-locked-non-limit'), at: book.at, ageMs};
  const bestBid = bids[0].price;
  const bestAsk = asks.length ? asks[0].price : null;
  const atLimit = bids.filter(x => Math.abs(x.price - limitUp) <= tick);
  const sealed = Math.abs(bestBid - limitUp) <= tick && atLimit.length > 0;
  const sealHands = sealed
    ? atLimit.reduce((s, x) => s + x.vol, 0) : 0;
  const sealAmountYuan = sealed ? limitUp * sealHands * 100 : 0;
  const r = {...base, status: sealed ? 'sealed' : 'not-sealed',
    determined: true, verified: true, sealHands, sealAmountYuan,
    bestBid, bestAsk, at: book.at, ageMs,
    askAtLimit: bestAsk !== null && Math.abs(bestAsk - limitUp) <= tick,
    reasons: []};
  // 封单异动：与此前已核验封单比（同日同时段），开板单列。
  const prev = previousSeal;
  if (prev && prev.verified === true && prev.code === code &&
      fin(prev.sealAmountYuan) && fin(prev.at) && prev.at < book.at &&
      shanghaiTradeDay(prev.at) === shanghaiTradeDay(book.at) &&
      sessionOf(prev.at) === sessionOf(book.at)) {
    const windowMs = book.at - prev.at;
    if (prev.sealAmountYuan > 0 && !sealed)
      r.anomaly = {type: 'seal-opened', kind: 'calculated',
        fromAmountYuan: prev.sealAmountYuan, toAmountYuan: 0,
        changePct: -100, windowMs, evidenceInvalidated: true};
    else if (prev.sealAmountYuan > 0 && sealed) {
      const changePct = (sealAmountYuan / prev.sealAmountYuan - 1) * 100;
      const thr = fin(input?.sealChangeThresholdPct)
        ? input.sealChangeThresholdPct
        : SELFCALC_SIGNAL_DEFAULTS.sealChangeThresholdPct;
      r.anomaly = Math.abs(changePct) >= thr
        ? {type: changePct > 0 ? 'seal-surge' : 'seal-shrink',
            kind: 'calculated', fromAmountYuan: prev.sealAmountYuan,
            toAmountYuan: sealAmountYuan, changePct, windowMs,
            thresholdPct: thr, evidenceInvalidated: false}
        : null;
      r.sealChangePct = changePct; r.sealChangeWindowMs = windowMs;
    }
  } else if (prev != null) {
    r.reasons.push('previous-seal-not-verified-same-session:change-undetermined');
  }
  return r;
}

// 突破→站稳→回踩→提示 状态机（上行）。异动发现不进本机；
// 本机只认价格结构序列。证据不足=undetermined，结构破坏=
// invalidated，二者都不产生提示，也不冒充"无信号已判定"。
export function evaluateBreakoutHoldPullback(points, opts = {}) {
  const D = SELFCALC_SIGNAL_DEFAULTS;
  const num = (v, dflt) => (fin(v) && v >= 0 ? v : dflt);
  // batch91: 研究口径可覆盖但不得归零/天文化掏空结构定义
  // (holdMs=0/回踩带1000%/有效期1e15 此前直接产提示)。
  const clamp = (v, dflt, lo, hi) => fin(v) && v >= 0
    ? Math.min(hi, Math.max(lo, v)) : dflt;
  const cfg = {
    breakoutBufferPct: clamp(opts.breakoutBufferPct,
      D.breakoutBufferPct, 0, 5),
    holdMs: clamp(opts.holdMs, D.holdMs, 1000, 3600000),
    holdMinPoints: Number.isSafeInteger(opts.holdMinPoints) &&
      opts.holdMinPoints >= 2 ? Math.min(opts.holdMinPoints, 1000)
      : D.holdMinPoints,
    pullbackBandPct: clamp(opts.pullbackBandPct, D.pullbackBandPct, 0, 5),
    invalidatePct: clamp(opts.invalidatePct, D.invalidatePct, 0, 5),
    promptValidMs: clamp(opts.promptValidMs, D.promptValidMs, 1000,
      4 * 3600000),
  };
  const now = fin(opts.now) ? opts.now : Date.now();
  const norm = normalizeSpeedSeries(points, opts);
  const pts = norm.points.filter(p => !p.suspended && p.price !== null);
  const latest = pts[pts.length - 1] ?? null;
  const freshness = assessPointFreshness(latest?.at, now,
    {...opts, granularity: norm.granularity});
  const base = {state: 'undetermined', determined: false,
    promptEligible: false, prompt: null, code: norm.code,
    tradeDay: norm.tradeDay, session: latest?.session ?? null,
    level: fin(opts.level) && opts.level > 0 ? opts.level : null,
    levelSource: str(opts.levelSource), latestPrice: latest?.price ?? null,
    latestAt: latest?.at ?? null, freshness, config: cfg,
    kind: 'calculated',
    formula: '突破>关口*(1+缓冲) → 站稳(时长/点数/不破关口) → '
      + '回踩关口上方带内不破 → 重新站上关口*(1+缓冲)',
    window: `站稳>=${cfg.holdMs}ms且>=${cfg.holdMinPoints}点，`
      + `提示有效期${cfg.promptValidMs}ms`,
    source: norm.sources.join('/') || null,
    breakoutAt: null, holdAchievedAt: null, pullbackAt: null,
    reclaimAt: null, invalidatedAt: null, reasons: []};
  const undet = reason => ({...base, reasons: [reason]});
  if (norm.status !== 'ok') return undet(`series-${norm.status}`);
  if (!latest) return undet('series-empty');
  if (norm.points[norm.points.length - 1]?.suspended)
    return undet('suspended');
  if (freshness.tier === 'future') return undet('future-point');
  // 关口缺省：由此前5分钟高点自算（与短时突破同口径），来源标注；
  // 此时突破点至多为最新点，站稳/回踩必然未判定，不提前提示。
  let level = base.level, levelSource = base.levelSource;
  if (level === null) {
    const prior = pts.filter(p => p.session === latest.session &&
      p.at < latest.at && p.at >= latest.at - 300000);
    if (prior.length < 3 ||
        prior[0].at > latest.at - 300000 + 30000)
      return undet('level-missing-and-prior-high-insufficient');
    level = Math.max(...prior.map(p => p.price));
    levelSource = 'calculated:prior-5m-high';
  }
  if (!levelSource) return {...undet('level-source-missing'), level};
  const seg = pts.filter(p => p.session === latest.session);
  const breakLine = level * (1 + cfg.breakoutBufferPct / 100);
  const invalidLine = level * (1 - cfg.invalidatePct / 100);
  const pullbackCeil = level * (1 + cfg.pullbackBandPct / 100);
  const bi = seg.findIndex(p => p.price > breakLine);
  const common = {...base, level, levelSource, breakLine,
    invalidLine, pullbackCeil};
  if (bi < 0) {
    // 全段未突破且证据新鲜可算：已判定"未突破"，非未判定。
    return {...common, state: freshness.usableForDiscovery
        ? 'below-level' : 'undetermined',
      determined: freshness.usableForDiscovery,
      reasons: freshness.usableForDiscovery ? [] : ['evidence-stale']};
  }
  // 序列一开始就在关口上方：没观测到穿越本身，不判突破。
  if (bi === 0)
    return {...common, reasons: ['breakout-crossing-not-observed']};
  const post = seg.slice(bi);
  const breakoutAt = post[0].at;
  // 序列缺口下不能声称"一直站稳"：缺口超容忍整段未判定。
  const minuteLike = fin(norm.medianGapMs) ? norm.medianGapMs >= 45000
    : norm.granularity === 'minute';
  const maxGapMs = fin(opts.maxGapMs) ? opts.maxGapMs
    : minuteLike ? 90000 : 30000;
  let gap = 0;
  for (let i = 1; i < post.length; i++)
    gap = Math.max(gap, post[i].at - post[i - 1].at);
  if (gap > maxGapMs)
    return {...common, breakoutAt, maxGapMs: gap,
      reasons: ['series-gap-after-breakout']};
  const broken = post.find(p => p.price < invalidLine);
  if (broken)
    return {...common, state: 'invalidated', determined: true,
      breakoutAt, invalidatedAt: broken.at,
      reasons: ['price-below-invalidation-line']};
  // 站稳达成时点：时长/点数达标且此前最低价不破关口。
  let holdAchievedAt = null;
  for (let i = 0; i < post.length; i++) {
    const upto = post.slice(0, i + 1);
    if (post[i].at - breakoutAt >= cfg.holdMs &&
        upto.length >= cfg.holdMinPoints &&
        Math.min(...upto.map(p => p.price)) >= level) {
      holdAchievedAt = post[i].at; break;
    }
  }
  if (holdAchievedAt === null) {
    const dipped = post.some(p => p.price < level);
    return {...common,
      state: dipped ? 'breakout-hold-broken' : 'breakout',
      determined: true, breakoutAt,
      reasons: [dipped ? 'dipped-below-level-before-hold'
        : 'hold-duration-or-points-insufficient']};
  }
  const afterHold = post.filter(p => p.at > holdAchievedAt);
  // 站稳后曾跌破关口（未及失效线）：回踩已破位，后续拉回也不
  // 追认提示，须重新走完整序列。
  if (afterHold.some(p => p.price < level))
    return {...common, state: 'pullback-below-level', determined: true,
      breakoutAt, holdAchievedAt,
      reasons: ['pullback-broke-level-not-yet-invalidated']};
  const pullback = afterHold.find(p => p.price >= level &&
    p.price <= pullbackCeil);
  if (!pullback)
    return {...common, state: 'holding', determined: true,
      breakoutAt, holdAchievedAt, reasons: ['no-pullback-yet']};
  const reclaim = afterHold.find(p => p.at > pullback.at &&
    p.price > breakLine);
  if (!reclaim)
    return {...common, state: 'pullback', determined: true,
      breakoutAt, holdAchievedAt, pullbackAt: pullback.at,
      reasons: ['pullback-not-reclaimed-yet']};
  // 完整序列成立；提示仍须证据新鲜且在有效期内，否则失效。
  const expired = reclaim.at - breakoutAt > cfg.promptValidMs ||
    latest.at - breakoutAt > cfg.promptValidMs;
  const stale = !freshness.usableForDiscovery;
  const eligible = !expired && !stale;
  return {...common,
    state: expired ? 'invalidated' : 'pullback-held',
    determined: true, breakoutAt, holdAchievedAt,
    pullbackAt: pullback.at, reclaimAt: reclaim.at,
    invalidatedAt: expired ? latest.at : null,
    promptEligible: eligible,
    prompt: eligible ? {type: 'breakout-hold-pullback-prompt',
      level: 'research-prompt-only', notOrder: true,
      validUntilAt: breakoutAt + cfg.promptValidMs,
      evidence: {level, levelSource, breakoutAt, holdAchievedAt,
        pullbackAt: pullback.at, reclaimAt: reclaim.at}} : null,
    reasons: expired ? ['prompt-validity-expired']
      : stale ? ['evidence-stale-prompt-withheld'] : []};
}

// 汇总：异动轨（个股自算+板块+封单）与信号轨（结构提示）分开
// 判定；任一轨证据不足登记 undeterminedReasons，不用另一轨补位。
export function evaluateSelfCalcSignal(input = {}) {
  const now = fin(input?.now) ? input.now : Date.now();
  const code = str(input?.code);
  const undeterminedReasons = [];
  const invalidations = [];

  const anomaly = evaluateSpeedAnomaly(input?.points ?? [],
    {...input, code: code ?? undefined, now});
  if (anomaly.status === 'insufficient' || anomaly.status === 'stale' ||
      anomaly.status === 'invalid' || anomaly.status === 'missing' ||
      anomaly.status === 'suspended')
    undeterminedReasons.push(`stock-anomaly-${anomaly.status}`);

  let confirmation = {status: anomaly.isAnomaly ? 'pending'
    : 'not-required', confirmed: false};
  if (anomaly.isAnomaly && Array.isArray(input?.confirmPoints)) {
    confirmation = confirmSpeedAnomaly(anomaly, input.confirmPoints,
      {...input, now});
    if (confirmation.status === 'expired' ||
        confirmation.status === 'rejected')
      invalidations.push(`anomaly-confirmation-${confirmation.status}`);
  }

  let sector = null;
  if (Array.isArray(input?.sectorRecords) && input.sectorRecords.length) {
    const agg = aggregateSectorAnomalies(input.sectorRecords,
      {now, ...(input.sectorOptions ?? {})});
    const name = str(input?.sectorName);
    const groups = name ? agg.groups.filter(g => g.name === name)
      : agg.groups;
    const events = agg.events.filter(e => !name ||
      e.sectorName === name);
    sector = {status: agg.status, sectorName: name,
      groups: groups.map(g => ({name: g.name, taxonomy: g.taxonomy,
        degraded: g.degraded, hasConflict: g.hasConflict,
        changePct: g.changePct, riseSpeed: g.riseSpeed,
        riseSpeedWindow: 'undetermined-upstream',
        limitUpCount: g.limitUpCount, asOfMs: g.asOfMs,
        sources: g.sources.map(s => s.source)})),
      // 板块事件 confirmed 仅指"非降级证据"，不是信号确认。
      events: events.map(e => ({type: e.type, sectorName: e.sectorName,
        severity: e.severity, value: e.value, metric: e.metric,
        evidenceTimed: e.confirmed, provisional: e.provisional,
        sources: e.sources, asOfMs: e.asOfMs})),
      conflicts: agg.conflicts, summary: agg.summary};
    if (name && !groups.length)
      undeterminedReasons.push('sector-not-found-in-records');
    if (groups.some(g => g.hasConflict))
      undeterminedReasons.push('sector-source-conflict');
    if (groups.some(g => g.degraded))
      undeterminedReasons.push('sector-evidence-degraded-untimed-or-stale');
  } else {
    undeterminedReasons.push('sector-records-missing');
  }

  const seal = assessSealEvidence({...input, code, now});
  if (!seal.determined)
    undeterminedReasons.push(`seal-${seal.reasons[0] ?? 'undetermined'}`);
  if (seal.anomaly?.evidenceInvalidated)
    invalidations.push('seal-opened-seal-evidence-invalidated');

  const structure = evaluateBreakoutHoldPullback(input?.points ?? [],
    {...input, code: code ?? undefined, now});
  if (!structure.determined)
    undeterminedReasons.push(
      `structure-${structure.reasons[0] ?? 'undetermined'}`);
  if (structure.state === 'invalidated')
    invalidations.push(
      `structure-${structure.reasons[0] ?? 'invalidated'}`);

  const evidence = [];
  for (const [name, w] of Object.entries(anomaly.windows ?? {}))
    evidence.push({id: `speed-${name}`, kind: w.kind,
      value: w.value, formula: '(最新价/锚点价-1)*100',
      window: w.actualWindowMs ? `${w.actualWindowMs}ms` : null,
      source: anomaly.sources?.join('/') || null, at: w.toAt,
      reason: w.reason});
  evidence.push({id: 'volume-surge', kind: anomaly.volumeSurge?.kind,
    value: anomaly.volumeSurge?.value ?? null,
    formula: '近窗每分钟量/此前基线窗每分钟量',
    window: anomaly.volumeSurge?.recentMs
      ? `${anomaly.volumeSurge.recentMs}ms/${anomaly.volumeSurge.baseMs}ms`
      : null,
    source: anomaly.sources?.join('/') || null,
    at: anomaly.volumeSurge?.toAt ?? null,
    reason: anomaly.volumeSurge?.reason});
  if (seal.determined)
    evidence.push({id: 'seal-amount', kind: 'calculated',
      value: seal.sealAmountYuan, formula: seal.formula,
      window: seal.window, source: seal.source, at: seal.at},
      {id: 'limit-up', kind: 'native', value: seal.limitUp,
        source: seal.limitUpSource, at: seal.at},
      {id: 'best-bid', kind: 'native', value: seal.bestBid,
        source: seal.source, at: seal.at});
  else
    evidence.push({id: 'seal-amount', kind: null, value: null,
      reason: seal.reasons[0] ?? 'undetermined'});
  for (const e of (Array.isArray(input?.nativeEvidence)
      ? input.nativeEvidence : [])) evidence.push(e);
  const separated = separateNativeCalculated(evidence);

  const anomalyDetermined = anomaly.status === 'anomaly' ||
    anomaly.status === 'normal';
  const overall = structure.promptEligible ? 'signal-prompt'
    : structure.state === 'invalidated' ? 'evidence-invalidated'
    : anomaly.isAnomaly ? 'anomaly-only'
    : anomalyDetermined && structure.determined
      ? 'no-anomaly-no-signal-determined'
      : 'undetermined';
  return {overall, code, now,
    // 异动轨与信号轨分开：anomalyConfirmed 不等于 signalPrompt。
    anomaly: {status: anomaly.status, isAnomaly: anomaly.isAnomaly,
      determined: anomalyDetermined, phase: anomaly.phase,
      signals: anomaly.signals, windows: anomaly.windows,
      volumeSurge: anomaly.volumeSurge, breakout: anomaly.breakout,
      freshness: anomaly.freshness, sources: anomaly.sources,
      kind: 'calculated'},
    confirmation,
    sector, seal, structure,
    signalPrompt: structure.prompt,
    separated, undeterminedReasons: [...new Set(undeterminedReasons)],
    invalidations: [...new Set(invalidations)],
    catalog: SELFCALC_FORMULA_CATALOG,
    note: 'anomaly!=signal;undetermined!=no-signal;'
      + 'prompt=research-only-not-order'};
}
