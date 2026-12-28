// batch82 行情接口/数据源/时效接近完成项严格复核（独占新文件，供主工程集成）。
// 背景：模块01 分类 full12/partial18、模块02 partial4（C329 口径）；
// partial 的 MD01/02/03/11/13/17/18/27 与 full 的 MD04/06/07/10/12/14、
// SYS01/02 经原反例实测仍有假正常（见测试：原 dispatchBinding 判 executed）。
// 本模块只做严格复核判定，不接生产、不发请求、不冒充正式签收；
// 主工程集成时应以本复核为门禁，pass 仍只是离线判定通过。
import { simulatedMarker, isRejectedOk } from './muse-wiring-state.mjs'; // 判定真源
const fin = v => typeof v === 'number' && Number.isFinite(v);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const nonBlank = v => typeof v === 'string' && v.trim() !== '' &&
  !/[\u0000-\u001f\u007f]/.test(v);
const dayOk = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const shanghaiDay = ms => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(ms));
const strListOk = v => Array.isArray(v) && v.length > 0 && v.every(nonBlank);

function out(id, state, reasons = [], computed = null) {
  return { id, state, ok: state === 'pass', reasons, computed,
    acceptance: 'not-formally-accepted' };
}
const pass = (id, computed) => out(id, 'pass', [], computed);
const rej = (id, reasons, computed = null) =>
  out(id, 'rejected', Array.isArray(reasons) ? reasons : [reasons], computed);
const miss = (id, fields) => out(id, 'missing', [`必需入参缺失：${fields.join('、')}`]);

function dupIds(list) {
  const seen = new Set(), dup = new Set();
  for (const x of list) {
    const id = typeof x?.id === 'string' ? x.id.trim() : null;
    if (id && seen.has(id)) dup.add(id);
    if (id) seen.add(id);
  }
  return [...dup];
}

const CHECKS = {
  // MD01 逐源授权/额度：额度已超限、重复源、空白 id、非整数额度不得判核清
  MD01(p) {
    if (!Array.isArray(p.sources) || !p.sources.length) return miss('MD01', ['sources[]']);
    const bad = p.sources.filter(x => !nonBlank(x?.id) || x.cost !== 'free' ||
      x.license !== 'explicit' || !Number.isSafeInteger(x.quotaUsed) ||
      !Number.isSafeInteger(x.quotaLimit) || x.quotaUsed < 0 ||
      x.quotaLimit <= 0 || x.quotaUsed > x.quotaLimit);
    const dup = dupIds(p.sources);
    if (bad.length || dup.length)
      return rej('MD01', [...bad.map(x => `源未核清：${x?.id ?? '?'}`),
        ...dup.map(d => `源 id 重复：${d}`)]);
    return pass('MD01', { sources: p.sources.length,
      remaining: p.sources.map(x => x.quotaLimit - x.quotaUsed) });
  },
  // MD02 逐源覆盖：空字符串不算覆盖；市场/交易所/字段/证券四维齐全
  MD02(p) {
    if (!Array.isArray(p.sources) || !p.sources.length) return miss('MD02', ['sources[]']);
    const bad = p.sources.filter(x => !nonBlank(x?.id) ||
      !strListOk(x.markets) || !strListOk(x.exchanges) ||
      !strListOk(x.fields) || !strListOk(x.symbols));
    const dup = dupIds(p.sources);
    if (bad.length || dup.length)
      return rej('MD02', [...bad.map(x => `覆盖维度缺失或为空：${x?.id ?? '?'}`),
        ...dup.map(d => `源 id 重复：${d}`)]);
    return pass('MD02', { sources: p.sources.length });
  },
  // MD03 频率/成功率/连续故障：成功率须有样本分母；连续故障达熔断阈值
  // 不得判健康；成功率 100% 与连续故障并存自相矛盾
  MD03(p) {
    if (!Array.isArray(p.sources) || !p.sources.length) return miss('MD03', ['sources[]']);
    const bad = [];
    for (const x of p.sources) {
      if (!nonBlank(x?.id) || !fin(x.freqMs) || x.freqMs <= 0 ||
          !fin(x.successRate) || x.successRate < 0 || x.successRate > 1 ||
          !Number.isSafeInteger(x.samples) || x.samples <= 0 ||
          !Number.isSafeInteger(x.consecutiveFailures) || x.consecutiveFailures < 0)
        bad.push(`参数域/样本分母异常：${x?.id ?? '?'}`);
      // batch85:连续故障数超过样本分母、成功率0却无连续故障,
      // 均为自相矛盾的健康证据,此前 pass。
      else if (x.consecutiveFailures > x.samples ||
          (x.successRate === 0 && x.consecutiveFailures === 0))
        bad.push(`成功率/样本/连续故障自相矛盾：${x.id}`);
      else if (x.consecutiveFailures >= 5)
        bad.push(`连续故障 ${x.consecutiveFailures} 已达熔断阈值：${x.id}`);
      else if (x.successRate === 1 && x.consecutiveFailures > 0)
        bad.push(`成功率100%与连续故障并存矛盾：${x.id}`);
    }
    if (bad.length) return rej('MD03', bad);
    return pass('MD03', { sources: p.sources.length,
      worstSuccessRate: Math.min(...p.sources.map(x => x.successRate)) });
  },
  // MD04 耗时拆分：单请求总耗时超全市场采集周期（10 分钟）不可信
  MD04(p, { now }) {
    const { t0, t1, t2, t3 } = p;
    if (![t0, t1, t2, t3].every(fin)) return miss('MD04', ['t0', 't1', 't2', 't3']);
    if (!(t0 <= t1 && t1 <= t2 && t2 <= t3)) return rej('MD04', '时点乱序');
    // batch85:负 epoch/未来时点的耗时拆分此前 pass(假时效证据)。
    if (t0 < 0 || t3 > now + 2000)
      return rej('MD04', '耗时时点不在可信时间域（负值或未来）');
    if (t3 - t0 > 600000) return rej('MD04', `总耗时 ${t3 - t0}ms 超 10 分钟采集周期`);
    return pass('MD04', { waitMs: t1 - t0, networkMs: t3 - t1, totalMs: t3 - t0 });
  },
  // MD06 质量排序：重复源 id、非整数样本不得参与排序
  MD06(p) {
    if (!Array.isArray(p.sources) || !p.sources.length) return miss('MD06', ['sources[]']);
    const bad = p.sources.filter(x => !nonBlank(x?.id) ||
      !Number.isSafeInteger(x.samples) || x.samples < 30 ||
      ![x.successRate, x.staleRate, x.conflictRate]
        .every(v => fin(v) && v >= 0 && v <= 1));
    const dup = dupIds(p.sources);
    if (bad.length || dup.length)
      return rej('MD06', [...bad.map(x => `质量判据异常：${x?.id ?? '?'}`),
        ...dup.map(d => `源 id 重复：${d}`)]);
    const ranked = [...p.sources]
      .map(x => ({ id: x.id, score: x.successRate * (1 - x.staleRate) * (1 - x.conflictRate) }))
      .sort((a, b) => b.score - a.score);
    return pass('MD06', { ranked });
  },
  // MD07 主备同时间戳价格冲突（>0.5%，与融合容差口径一致）不得静默取主源
  MD07(p, { now }) {
    if (!isObj(p.primary) && !isObj(p.backup)) return miss('MD07', ['primary/backup']);
    const valid = q => isObj(q) && /^\d{6}$/.test(q.code ?? '') &&
      fin(q.quoteAt) && fin(q.price) && q.price > 0 && q.quoteAt <= now;
    const pv = valid(p.primary), bv = valid(p.backup);
    if (!pv && !bv) return rej('MD07', '主备均无有效报价');
    if (pv && bv) {
      if (p.primary.code !== p.backup.code) return rej('MD07', '主备串股');
      if (p.primary.quoteAt === p.backup.quoteAt &&
          Math.abs(p.primary.price / p.backup.price - 1) > 0.005)
        return rej('MD07', '主备同时点价格冲突，不静默取一');
    }
    const pick = pv && (!bv || p.primary.quoteAt >= p.backup.quoteAt)
      ? { from: 'primary', q: p.primary } : { from: 'backup', q: p.backup };
    // batch85:主备均古旧时此前仍 pass,旧价冒充时效复核通过。
    // 决策新鲜度上限 15 秒;载荷 maxAgeMs 只能收紧不能放宽。
    const maxAgeMs = fin(p.maxAgeMs) && p.maxAgeMs > 0
      ? Math.min(p.maxAgeMs, 15000) : 15000;
    if (now - pick.q.quoteAt > maxAgeMs)
      return rej('MD07', `所选报价已过期 ${now - pick.q.quoteAt}ms，超决策新鲜度上限`);
    return pass('MD07', { from: pick.from, code: pick.q.code,
      quoteAt: pick.q.quoteAt, ageMs: now - pick.q.quoteAt });
  },
  // MD10 限频退避：attempt 非负整数，否则退避不可算不得判通过
  MD10(p) {
    if (!fin(p.used) || !fin(p.limit)) return miss('MD10', ['used', 'limit']);
    if (!Number.isSafeInteger(p.attempt) || p.attempt < 0)
      return rej('MD10', 'attempt 须为非负整数');
    // batch85:used/limit 为小数此前 pass,额度计数须为整数。
    if (!Number.isSafeInteger(p.used) || !Number.isSafeInteger(p.limit) ||
        p.used < 0 || p.limit <= 0) return rej('MD10', '额度参数域异常');
    return pass('MD10', { allow: p.used < p.limit,
      backoffMs: Math.min(60000, 1000 * 2 ** p.attempt) });
  },
  // MD11 跨模块快照共享：同键异价=冲突；quoteAt 须有限、不在未来，
  // 且上海日期与 day 一致
  MD11(p, { now }) {
    if (!Array.isArray(p.snapshots) || p.snapshots.length < 2)
      return miss('MD11', ['snapshots[≥2]']);
    const [first, ...rest] = p.snapshots;
    if (!/^\d{6}$/.test(first?.code ?? '') || !dayOk(first?.day) ||
        !fin(first?.quoteAt) || !fin(first?.price) || first.price <= 0)
      return rej('MD11', '快照代码/日/时点/价格参数域异常');
    if (first.quoteAt > now) return rej('MD11', '快照时点在未来');
    if (shanghaiDay(first.quoteAt) !== first.day)
      return rej('MD11', '快照时点上海日期与 day 不一致');
    for (const x of rest) {
      if (x?.code !== first.code || x?.day !== first.day ||
          x?.quoteAt !== first.quoteAt)
        return rej('MD11', '跨模块/设备快照口径不一致（代码/日/时点）');
      if (!fin(x.price) || x.price !== first.price)
        return rej('MD11', '同键异价冲突，不共享');
    }
    return pass('MD11', { shared: `${first.code}|${first.day}|${first.quoteAt}`,
      consumers: p.snapshots.length });
  },
  // MD12 同批去重：价格缺失/NaN/null 的行不得 kept
  MD12(p) {
    if (!Array.isArray(p.rows) || !p.rows.length) return miss('MD12', ['rows[]']);
    const bad = p.rows.filter(r => !/^\d{6}$/.test(r?.code ?? '') ||
      !fin(r?.price) || r.price <= 0);
    if (bad.length) return rej('MD12', `价格缺失或代码异常行 ${bad.length} 条须隔离`);
    const byCode = new Map();
    for (const r of p.rows) {
      if (byCode.has(r.code) && byCode.get(r.code) !== r.price)
        return rej('MD12', `同键异值冲突：${r.code}`);
      byCode.set(r.code, r.price);
    }
    return pass('MD12', { kept: byCode.size,
      dedupRemoved: p.rows.length - byCode.size });
  },
  // MD13 全市场 10 分钟覆盖：上轮时点过期/未来不得以满覆盖判通过；
  // 覆盖未满如实 incomplete
  MD13(p, { now }) {
    const at = fin(p.lastAt) ? p.lastAt : null;
    // batch85:载荷自带 now 此前覆盖可信时钟,古旧覆盖可自证新鲜;
    // 只认调用方 opts 的可信 now,载荷 now 不作判据。
    const refNow = now;
    if (at === null || !Number.isSafeInteger(p.rosterCount) || p.rosterCount <= 0 ||
        !Number.isSafeInteger(p.coveredCount) || p.coveredCount < 0)
      return miss('MD13', ['lastAt', 'rosterCount', 'coveredCount']);
    if (p.coveredCount > p.rosterCount) return rej('MD13', '覆盖数超过名册数');
    const ageMs = refNow - at;
    if (ageMs < 0) return rej('MD13', '上轮采集时点在未来（时钟偏移）');
    if (ageMs > 600000)
      return rej('MD13', `上轮采集已过期 ${ageMs}ms，满覆盖不成立`, { ageMs });
    const coveragePct = p.coveredCount / p.rosterCount * 100;
    if (p.coveredCount < p.rosterCount)
      return out('MD13', 'incomplete', [`覆盖未满 ${coveragePct.toFixed(2)}%`],
        { coveragePct, ageMs });
    return pass('MD13', { coveragePct, ageMs, intervalMs: 600000 });
  },
  // MD14 缺页检测：页码须正整数，总页数须非负整数，小数/负页不得凑齐
  MD14(p) {
    if (!Array.isArray(p.pages) || p.expectedTotal === undefined)
      return miss('MD14', ['pages[]', 'expectedTotal']);
    if (!Number.isSafeInteger(p.expectedTotal) || p.expectedTotal < 0)
      return rej('MD14', '总页数须为非负整数');
    if (!p.pages.every(x => Number.isSafeInteger(x) && x >= 1 &&
        x <= p.expectedTotal))
      return rej('MD14', '页码须为 1..总页数 的整数');
    const seen = new Set(p.pages);
    // batch85:expectedTotal 极大时此前逐页循环构造巨型缺页数组
    // (内存/耗时失控);只报缺页计数与前 100 个缺页号。
    const missingCount = p.expectedTotal - seen.size;
    if (missingCount > 0) {
      const missingPages = [];
      for (let i = 1; i <= p.expectedTotal && missingPages.length < 100; i++)
        if (!seen.has(i)) missingPages.push(i);
      return out('MD14', 'incomplete',
        [`缺页 ${missingCount} 页（列前 ${missingPages.length} 页）`],
        { missingPages, missingCount });
    }
    return pass('MD14', { missingPages: [], duplicatePages: p.pages.length - seen.size });
  },
  // MD17 官方文档核查：docUrl 只许 http/https 且无控制字符，源不重复
  MD17(p) {
    if (!Array.isArray(p.sources) || !p.sources.length) return miss('MD17', ['sources[]']);
    const bad = p.sources.filter(x => {
      if (!nonBlank(x?.id) || x.license !== 'explicit' || x.cost !== 'free' ||
          !Number.isSafeInteger(x.sampleSize) || x.sampleSize <= 0 ||
          !nonBlank(x.docUrl)) return true;
      try { return !['http:', 'https:'].includes(new URL(x.docUrl).protocol); }
      catch { return true; }
    });
    const dup = dupIds(p.sources);
    if (bad.length || dup.length)
      return rej('MD17', [...bad.map(x => `文档/授权/样本证据不全：${x?.id ?? '?'}`),
        ...dup.map(d => `源 id 重复：${d}`)]);
    return pass('MD17', { sources: p.sources.length });
  },
  // MD18 历史日线连续性：交易日不重复、不在未来；有缺口如实 incomplete，
  // 不以连续率数字冒充补齐
  MD18(p, { today }) {
    if (!Array.isArray(p.tradingDays) || !p.tradingDays.length ||
        !Array.isArray(p.barDays))
      return miss('MD18', ['tradingDays[]', 'barDays[]']);
    const norm = d => typeof d === 'string' && /^\d{8}$/.test(d)
      ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : d;
    const td = p.tradingDays.map(norm), bd = p.barDays.map(norm);
    if (!td.every(dayOk) || !bd.every(dayOk)) return rej('MD18', '日期参数域异常');
    if (new Set(td).size !== td.length) return rej('MD18', '交易日重复，分母虚增');
    if (new Set(bd).size !== bd.length) return rej('MD18', '日线日期重复');
    if (today && td.some(d => d > today)) return rej('MD18', '交易日在未来');
    const bars = new Set(bd);
    const gaps = td.filter(d => !bars.has(d));
    const extra = bd.filter(d => !td.includes(d));
    if (extra.length) return rej('MD18', `日线含非交易日：${extra.join('、')}`);
    if (gaps.length)
      return out('MD18', 'incomplete', [`日线缺口 ${gaps.join('、')}`],
        { gaps, continuityPct: (1 - gaps.length / td.length) * 100 });
    return pass('MD18', { tradingDays: td.length, gaps: [], continuityPct: 100 });
  },
  // MD27 指标依赖反查：id 不重复、无自依赖、无环、依赖不悬空
  MD27(p) {
    if (!Array.isArray(p.indicators) || !p.indicators.length)
      return miss('MD27', ['indicators[]']);
    const bad = p.indicators.filter(x => !nonBlank(x?.id) ||
      !Array.isArray(x.deps) || !nonBlank(x.interface) ||
      !nonBlank(x.calc) || !nonBlank(x.impact));
    if (bad.length) return rej('MD27', '指标依赖/接口/计算/影响反查不全');
    const dup = dupIds(p.indicators);
    if (dup.length) return rej('MD27', dup.map(d => `指标 id 重复：${d}`));
    const ids = new Set(p.indicators.map(x => x.id.trim()));
    const graph = new Map();
    for (const x of p.indicators) {
      // batch85:deps 含 'ext:' 空外部依赖/非字符串此前 pass,
      // 外部依赖须 ext:<非空名>,内部依赖须非空字符串。
      if (x.deps.some(d => !nonBlank(d) ||
          (d.trim().startsWith('ext:') && !nonBlank(d.trim().slice(4)))))
        return rej('MD27', `依赖项畸形：${x.id}`);
      const deps = x.deps.map(d => d.trim())
        .filter(d => !d.startsWith('ext:'));
      if (deps.includes(x.id.trim())) return rej('MD27', `自依赖：${x.id}`);
      const dangling = deps.filter(d => !ids.has(d));
      if (dangling.length) return rej('MD27', `依赖悬空：${dangling.join('、')}`);
      graph.set(x.id.trim(), deps);
    }
    const visiting = new Set(), done = new Set();
    const visit = n => {
      if (done.has(n)) return false;
      if (visiting.has(n)) return true;
      visiting.add(n);
      for (const d of graph.get(n) ?? []) if (visit(d)) return true;
      visiting.delete(n); done.add(n);
      return false;
    };
    for (const n of graph.keys())
      if (visit(n)) return rej('MD27', `依赖成环：${n}`);
    return pass('MD27', { indicators: p.indicators.length });
  },
  // SYS01 交易阶段：minutes 须 0..1439 整数
  SYS01(p) {
    if (typeof p.isTradingDay !== 'boolean') return miss('SYS01', ['isTradingDay']);
    if (!p.isTradingDay) return pass('SYS01', { phase: 'closed-day' });
    if (!Number.isSafeInteger(p.minutes) || p.minutes < 0 || p.minutes > 1439)
      return rej('SYS01', 'minutes 须为 0..1439 整数');
    const m = p.minutes;
    const phase = m < 555 ? 'pre-open' : m < 570 ? 'call-auction' :
      m < 690 ? 'morning' : m < 780 ? 'lunch' : m < 900 ? 'afternoon' : 'after-close';
    return pass('SYS01', { phase });
  },
  // SYS02 跨日拦截：日期须合法，同为垃圾字符串不算同日放行
  SYS02(p) {
    if (!p.dataDay || !p.targetDay) return miss('SYS02', ['dataDay', 'targetDay']);
    if (!dayOk(p.dataDay) || !dayOk(p.targetDay))
      return rej('SYS02', '日期参数域异常，不放行');
    if (p.dataDay !== p.targetDay) return rej('SYS02', '跨日数据拦截，不回写');
    if (p.isTradingDay !== true)
      return rej('SYS02', Object.is(p.isTradingDay, false) ? '休市不扫描' : '交易日判据缺失');
    return pass('SYS02', { allow: true });
  },
};

export const BATCH82_IDS = Object.freeze(Object.keys(CHECKS));

export function auditMarketTimeliness(id, payload = {}, opts = {}) {
  if (typeof id === 'string') id = id.trim().toUpperCase(); // batch84 编号归一
  const check = Object.hasOwn(CHECKS, id) ? CHECKS[id] : null;
  if (!check) return out(id ?? null, 'missing',
    ['本批未覆盖该编号，不冒充通过']);
  const p = isObj(payload) ? payload : {};
  // 判定真源:模拟载荷不进入复核 pass(payloadRejection 对含
  // staleRate 等指标名的复核入参过宽,故只接模拟判定)
  if (simulatedMarker(payload)) return rej(id, '模拟载荷不复核通过');
  if (isRejectedOk(payload)) return rej(id, '回包 ok 非真值，判定真源拒绝');
  const now = fin(opts.now) ? opts.now : Date.now();
  const today = dayOk(opts.today) ? opts.today : shanghaiDay(now);
  try { return check(p, { now, today }); }
  catch (e) { return rej(id, `复核异常：${String(e?.message || e)}`); }
}
