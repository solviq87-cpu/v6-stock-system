// muse-distill13-screening.mjs — 13号蒸馏：行情选股分层漏斗（2026-12-19）
// 蒸馏来源（只借鉴公开设计原理，独立实现，未复制外部代码）：
// - AlphaSift (ZhuLinsen/alphasift, Apache-2.0)：声明式策略配置、
//   L1 确定性硬过滤+多因子评分、行业桶硬上限分散、重大利空代码级
//   硬封顶、运行账本 T+N 事后验真（next_open 入场、一字涨停不可交易披露）。
// - daily_stock_analysis (MIT；screening 衍生 AlphaSift 为 Apache-2.0)：
//   多源并行/字段级降级、超时≠失败≠零值、逐股隔离、能力探测。
// - stock-data-hub 类统一供数模式：统一信封、来源追踪、主备切换、
//   缓存质量元数据。具体同名仓库身份未核实，不引入其代码。
// 绯曜红线内适配：
// - 不内置任何策略阈值/权重/封顶值，全部由调用方声明式配置注入，
//   不替代六大形态/十四条件/36规则/22池原规则；本层只做漏斗编排。
// - 缺字段 = 未判定（undecided），不判未命中、不填零、不静默重归一化
//   抬高分数；可选因子缺失重归一化必须显式披露。
// - 异动/入选 ≠ 买入信号；输出恒带 signal:false，确认仍走 15 秒
//   新鲜报价 + 突破站稳/回踩承接原机制。
// - 同策略族重复命中只计 1 票，防同类指标重复计票。
// - 数据授权不随代码许可证转移；provider 能力未声明/未探测恒跳过。

import { payloadRejection } from './muse-wiring-state.mjs';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
// 判定真源：快照信封被拒（ok/success/error 语义）时整批不跑，
// 不拿拒绝回包里的旧行冒充筛选结果。
const envelopeRejected = (x) => {
  const env = {};
  if (x && typeof x === 'object')
    for (const k of ['ok', 'success', 'error']) if (k in x) env[k] = x[k];
  return !!payloadRejection(env);
};
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// 红旗封顶配置单一口径：null/undefined = 未配置（合法可选）；
// 其余任何形态都必须恰为 {cap:有限数, severities:[非空字符串,...]}，
// 数字/字符串/布尔/数组/空 severities/非字符串 severity 均为畸形配置。
// 读取畸形对象（getter 抛错等）同样判畸形，绝不抛错、绝不按未配置放行。
function readRedFlagCap(redFlagCap) {
  if (redFlagCap === null || redFlagCap === undefined)
    return { configured: false, valid: true };
  try {
    if (!isObj(redFlagCap)) return { configured: true, valid: false };
    const cap = redFlagCap.cap;
    const severities = redFlagCap.severities;
    if (!isNum(cap) || !Array.isArray(severities) || !severities.length ||
        severities.some((s) => typeof s !== 'string' || !s.trim()))
      return { configured: true, valid: false };
    // 快照一份，防调用方 getter/后续篡改在校验与使用之间换值
    return { configured: true, valid: true, cap, severities: [...severities] };
  } catch {
    return { configured: true, valid: false };
  }
}

function deepFreeze(v) {
  if (v && typeof v === 'object') {
    for (const k of Object.keys(v)) deepFreeze(v[k]);
    Object.freeze(v);
  }
  return v;
}

// ---------- 声明式配置校验（AlphaSift YAML 思想，JS 对象形态） ----------
// profile: {
//   id, family,                       // family 用于同族去重计票
//   hardFilters: [{field, op, value}],// op: >= <= > < == != between in
//   factors: [{field, weight, curve:[[x,score],...], required?:bool}],
//   sectorBucket: {field, maxPerBucket},   // 行业桶硬上限
//   redFlagCap: {cap, severities:[...]},   // 重大利空硬封顶（调用方定值）
//   topN
// }
export function validateScreenProfile(profile) {
  const errors = [];
  if (!isObj(profile)) return { ok: false, errors: ['profile-not-object'] };
  if (!profile.id) errors.push('missing-id');
  if (!profile.family) errors.push('missing-family');
  for (const [i, f] of (profile.hardFilters ?? []).entries()) {
    if (!f?.field || !f?.op) errors.push(`hardFilter[${i}]-incomplete`);
    if (f?.op === 'between' && !(Array.isArray(f.value) && f.value.length === 2))
      errors.push(`hardFilter[${i}]-between-needs-pair`);
    if (f?.op === 'in' && !Array.isArray(f.value))
      errors.push(`hardFilter[${i}]-in-needs-array`);
  }
  let weightSum = 0;
  for (const [i, f] of (profile.factors ?? []).entries()) {
    if (!f?.field || !isNum(f?.weight) || f.weight <= 0)
      errors.push(`factor[${i}]-bad-weight`);
    else weightSum += f.weight;
    if (!Array.isArray(f?.curve) || f.curve.length < 2 ||
        f.curve.some((p) => !Array.isArray(p) || !isNum(p[0]) || !isNum(p[1])))
      errors.push(`factor[${i}]-bad-curve`);
    else if (f.curve.some((p, j) => j > 0 && p[0] <= f.curve[j - 1][0]))
      errors.push(`factor[${i}]-curve-not-ascending`);
  }
  if ((profile.factors ?? []).length && weightSum <= 0)
    errors.push('factor-weights-sum-zero');
  const sb = profile.sectorBucket;
  if (sb && (!sb.field || !Number.isInteger(sb.maxPerBucket) || sb.maxPerBucket < 1))
    errors.push('sectorBucket-bad');
  if (!readRedFlagCap(profile.redFlagCap).valid)
    errors.push('redFlagCap-bad');
  if (profile.topN !== undefined &&
      (!Number.isInteger(profile.topN) || profile.topN < 1))
    errors.push('topN-bad');
  return { ok: errors.length === 0, errors };
}

// ---------- L1 硬过滤：三态，缺字段未判定 ----------
function evalFilter(row, f) {
  const v = row?.[f.field];
  if (v === undefined || v === null) return 'undecided';
  switch (f.op) {
    case '>=': return isNum(v) && v >= f.value ? 'pass' : isNum(v) ? 'fail' : 'undecided';
    case '<=': return isNum(v) && v <= f.value ? 'pass' : isNum(v) ? 'fail' : 'undecided';
    case '>':  return isNum(v) && v >  f.value ? 'pass' : isNum(v) ? 'fail' : 'undecided';
    case '<':  return isNum(v) && v <  f.value ? 'pass' : isNum(v) ? 'fail' : 'undecided';
    case '==': return v === f.value ? 'pass' : 'fail';
    case '!=': return v !== f.value ? 'pass' : 'fail';
    case 'between':
      return isNum(v) ? (v >= f.value[0] && v <= f.value[1] ? 'pass' : 'fail')
                      : 'undecided';
    case 'in': return f.value.includes(v) ? 'pass' : 'fail';
    default: return 'undecided';
  }
}

export function applyHardFilters(rows, hardFilters = []) {
  const passed = [], failed = [], undecided = [];
  for (const row of rows ?? []) {
    const verdicts = hardFilters.map((f) => ({
      field: f.field, op: f.op, verdict: evalFilter(row, f),
    }));
    const entry = { code: row?.code ?? null, row, verdicts };
    if (verdicts.some((v) => v.verdict === 'fail')) failed.push(entry);
    else if (verdicts.some((v) => v.verdict === 'undecided')) undecided.push(entry);
    else passed.push(entry);
  }
  return { passed, failed, undecided };
}

// ---------- 多因子评分：分段曲线，缺失不填零 ----------
export function curveScore(curve, x) {
  if (!isNum(x)) return null;
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    if (x <= curve[i][0]) {
      const [x0, y0] = curve[i - 1], [x1, y1] = curve[i];
      return y0 + (y1 - y0) * ((x - x0) / (x1 - x0));
    }
  }
  return curve[curve.length - 1][1];
}

export function scoreRow(row, factors = []) {
  const parts = [];
  let weighted = 0, usedWeight = 0, totalWeight = 0, missingRequired = [];
  for (const f of factors) {
    totalWeight += f.weight;
    const raw = row?.[f.field];
    const s = isNum(raw) ? curveScore(f.curve, raw) : null;
    if (s === null) {
      parts.push({ field: f.field, raw: raw ?? null, score: null,
                   status: 'missing-not-zero' });
      if (f.required !== false) missingRequired.push(f.field);
      continue;
    }
    parts.push({ field: f.field, raw, score: s, status: 'scored' });
    weighted += s * f.weight;
    usedWeight += f.weight;
  }
  if (missingRequired.length || usedWeight === 0) {
    return { score: null, verdict: '未判定', parts,
             missingRequired, renormalized: false };
  }
  const renormalized = usedWeight < totalWeight;
  return {
    score: weighted / usedWeight,
    verdict: 'scored',
    parts,
    missingRequired,
    // 可选因子缺失时重归一化必须披露，禁止静默抬分冒充全因子分
    renormalized,
    weightCoverage: totalWeight ? usedWeight / totalWeight : null,
  };
}

// ---------- 红旗硬封顶：代码强制，不靠模型自觉；无证据不封顶也不放行 ----------
// fail-closed：畸形配置（红队 N5：redFlagCap 传数字读 .severities
// .includes 抛 TypeError）/畸形红旗入参/非法分数一律降「未判定」
// （score:null、undecided:true），不抛错、不原样放行分数。
// 仅 null/undefined 表示未配置封顶，此时分数照常通过。
export function applyRedFlagCap(score, redFlags, redFlagCap) {
  const undecided = (note) => ({
    score: null, capped: false, flags: [], unevidencedCount: 0,
    verdict: '未判定', undecided: true, note,
  });
  try {
    const cfg = readRedFlagCap(redFlagCap);
    if (!cfg.valid) return undecided('red-flag-cap-config-invalid-undecided');
    if (!isNum(score)) return undecided('score-invalid-undecided');
    if (!cfg.configured) return { score, capped: false, flags: [] };
    if (redFlags !== null && redFlags !== undefined &&
        !Array.isArray(redFlags))
      return undecided('red-flags-invalid-undecided');
    const relevant = (redFlags ?? []).filter((r) =>
      r && typeof r === 'object' && r.resolved !== true &&
      cfg.severities.includes(r.severity));
    const evidenced = relevant.filter((r) => r.source && r.asOf);
    const unevidenced = relevant.filter((r) => !(r.source && r.asOf));
    if (!evidenced.length) {
      return { score, capped: false, flags: relevant,
               unevidencedCount: unevidenced.length,
               note: unevidenced.length ? 'red-flag-without-evidence-undecided' : null };
    }
    return {
      score: Math.min(score, cfg.cap),
      capped: score > cfg.cap,
      cap: cfg.cap,
      flags: evidenced,
      unevidencedCount: unevidenced.length,
    };
  } catch {
    // 红旗条目 getter 抛错等任何读取异常：未判定，不抛、不放行
    return undecided('red-flag-cap-invalid-undecided');
  }
}

// ---------- 行业桶硬上限分散 ----------
export function applySectorCap(ranked, sectorBucket) {
  if (!sectorBucket) return { selected: ranked, overflow: [] };
  const counts = new Map();
  const selected = [], overflow = [];
  for (const item of ranked) {
    const rawBucket = item.row?.[sectorBucket.field];
    // 行业真源核查(2026-12-19):空串/空白/非字符串此前被当有效桶
    // 选中,绕过未判定;只有非空字符串行业才成立,其余一律未判定。
    const bucket = (typeof rawBucket === 'string' && rawBucket.trim())
      ? rawBucket.trim() : null;
    if (bucket === null) {           // 行业缺失不猜桶、不占名额
      overflow.push({ ...item, overflowReason: 'sector-missing-undecided' });
      continue;
    }
    const n = counts.get(bucket) ?? 0;
    if (n >= sectorBucket.maxPerBucket) {
      overflow.push({ ...item, overflowReason: `sector-cap:${bucket}` });
    } else {
      counts.set(bucket, n + 1);
      selected.push(item);
    }
  }
  return { selected, overflow };
}

// ---------- 全漏斗：快照 -> L1 -> 评分 -> 红旗封顶 -> 行业分散 -> TopN ----------
export function runScreeningFunnel({ snapshot, profile, redFlagsByCode = {} }) {
  const v = validateScreenProfile(profile);
  if (!v.ok) return { ok: false, errors: v.errors, signal: false };
  if (envelopeRejected(snapshot))
    return { ok: false, errors: ['snapshot-envelope-rejected'], signal: false };
  const rows = snapshot?.rows ?? [];
  const { passed, failed, undecided } =
    applyHardFilters(rows, profile.hardFilters ?? []);
  const scored = [], scoreUndecided = [];
  for (const e of passed) {
    const s = scoreRow(e.row, profile.factors ?? []);
    if (s.score === null) { scoreUndecided.push({ ...e, scoring: s }); continue; }
    let codeFlags;
    try {
      // redFlagsByCode 须为按代码索引的对象；畸形形态交 applyRedFlagCap
      // 降未判定，getter 抛错同样不穿透漏斗
      codeFlags = isObj(redFlagsByCode) ? redFlagsByCode[e.code]
                                        : 'red-flags-by-code-invalid';
    } catch { codeFlags = 'red-flags-unreadable'; }
    const cap = applyRedFlagCap(s.score, codeFlags, profile.redFlagCap);
    if (cap.undecided || cap.score === null) {
      // 畸形配置/红旗入参降未判定：不进排名、不入选，不拿原分放行
      scoreUndecided.push({ ...e, rawScore: s.score, score: null,
                            capped: false, capNote: cap.note ?? null,
                            scoring: s });
      continue;
    }
    scored.push({ ...e, rawScore: s.score, score: cap.score,
                  capped: cap.capped, capNote: cap.note ?? null,
                  scoring: s });
  }
  scored.sort((a, b) => b.score - a.score ||
    String(a.code).localeCompare(String(b.code)));
  const { selected, overflow } = applySectorCap(scored, profile.sectorBucket);
  const topN = profile.topN ?? selected.length;
  return {
    ok: true,
    signal: false,   // 入选只是观察池候选，不是买入信号
    profileId: profile.id,
    family: profile.family,
    sectorBucket: profile.sectorBucket ?? null, // 观察池展示核对行业字段用
    snapshot: snapshotMeta(snapshot),
    funnel: {
      universe: rows.length,
      hardPassed: passed.length,
      hardFailed: failed.length,
      hardUndecided: undecided.length,
      scoreUndecided: scoreUndecided.length,
      ranked: scored.length,
      sectorOverflow: overflow.length,
    },
    selected: selected.slice(0, topN),
    overflow,
    undecided: [...undecided, ...scoreUndecided],
    failedCount: failed.length,
  };
}

// ---------- 快照溯源/缓存质量元数据（stock-data-hub 模式） ----------
export function snapshotMeta(snapshot) {
  const rows = snapshot?.rows ?? [];
  const expected = snapshot?.expectedCount ?? null;
  return {
    snapshotId: snapshot?.snapshotId ?? null,
    sourceId: snapshot?.sourceId ?? null,
    asOf: snapshot?.asOf ?? null,          // 数据时点，无则 null 不编造
    fetchedAt: snapshot?.fetchedAt ?? null,
    rowCount: rows.length,
    expectedCount: expected,
    coverage: expected ? rows.length / expected : null,
    coverageComplete: expected ? rows.length >= expected : null,
    independence: snapshot?.independence ?? 'unproven',
    cache: snapshot?.cache ?? null,        // {hit, ageMs, version} 调用方填
  };
}

// ---------- provider 链：能力探测 fail-closed + 超时/失败/空行三态分离 ----------
// providers: [{id, fields:[...], independence, fetch: async (ctx)=>rows}]
// 语义（DSA/TickHub 蒸馏）：
// - 未声明所需字段的 provider 直接跳过（能力未探测不猜）；
// - timeout / failure / empty 分别记录，空行不算成功；
// - error.compliance === true 时不走 fallback（合规拦截不绕）；
// - 同 independence 家族已成功后不再重复取（防同上游冒充独立校验）。
export async function runProviderChain(providers, ctx = {}) {
  const { field, timeoutMs = 5000 } = ctx;
  const attempts = [];
  for (const p of providers ?? []) {
    if (field && !(p.fields ?? []).includes(field)) {
      attempts.push({ id: p.id, status: 'skipped-capability-undeclared' });
      continue;
    }
    let timer;
    try {
      const rows = await Promise.race([
        Promise.resolve().then(() => p.fetch(ctx)),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            const e = new Error('provider-timeout');
            e.kind = 'timeout';
            reject(e);
          }, timeoutMs);
        }),
      ]);
      clearTimeout(timer);
      if (!Array.isArray(rows) || rows.length === 0) {
        attempts.push({ id: p.id, status: 'empty-not-success' });
        continue;
      }
      attempts.push({ id: p.id, status: 'success', rowCount: rows.length });
      return { ok: true, providerId: p.id,
               independence: p.independence ?? 'unproven',
               rows, attempts };
    } catch (e) {
      clearTimeout(timer);
      const status = e?.kind === 'timeout' ? 'timeout' : 'failure';
      attempts.push({ id: p.id, status,
                      error: String(e?.message ?? e).slice(0, 200) });
      if (e?.compliance === true) {
        return { ok: false, reason: 'compliance-blocked-no-fallback',
                 rows: null, attempts };
      }
    }
  }
  return { ok: false, reason: 'all-providers-unavailable',
           rows: null, attempts };   // 不返空数组冒充成功
}

// ---------- 跨策略共识：同族只计 1 票 ----------
export function consensusByFamily(funnelResults = []) {
  const byCode = new Map();
  for (const r of funnelResults) {
    if (!r?.ok) continue;
    for (const item of r.selected ?? []) {
      const cur = byCode.get(item.code) ??
        { code: item.code, families: new Set(), profiles: [] };
      cur.families.add(r.family);
      cur.profiles.push(r.profileId);
      byCode.set(item.code, cur);
    }
  }
  return [...byCode.values()]
    .map((c) => ({ code: c.code, familyVotes: c.families.size,
                   families: [...c.families], profiles: c.profiles,
                   signal: false }))
    .sort((a, b) => b.familyVotes - a.familyVotes ||
      String(a.code).localeCompare(String(b.code)));
}

// ---------- 运行账本 + T+N 事后验真（AlphaSift track-record 蒸馏） ----------
// 入场口径：信号确认后的 next_open；一字涨停不可交易必须披露不计收益；
// 缺价 = pending，不填零；收益从可确认时刻起算，不计提示前涨幅。
export function createRunLedgerEntry(funnelResult, { runId, confirmedAt } = {}) {
  if (!funnelResult?.ok || !runId || !confirmedAt) {
    return { ok: false, error: 'ledger-entry-incomplete' };
  }
  return deepFreeze({
    ok: true,
    runId,
    profileId: funnelResult.profileId,
    family: funnelResult.family,
    confirmedAt,                       // 系统实际可确认/提示时刻
    snapshot: funnelResult.snapshot,
    picks: (funnelResult.selected ?? []).map((s) => ({
      code: s.code, score: s.score, capped: s.capped === true,
    })),
    entryBasis: 'next_open',
    signal: false,
  });
}

export function evaluateRunLedger(entry, pricePaths = {}, opts = {}) {
  const { horizons = [5, 10, 20], costRate = 0, benchmark = {} } = opts;
  if (!entry?.ok) return { ok: false, error: 'bad-entry' };
  const picks = entry.picks.map((pick) => {
    const path = pricePaths[pick.code];
    if (!path || !isNum(path.nextOpen)) {
      return { code: pick.code, status: 'pending-no-entry-price',
               horizons: {} };
    }
    if (path.nextOpenLimitUp === true) {
      return { code: pick.code, status: 'untradable-limit-up-disclosed',
               horizons: {} };
    }
    const hs = {};
    for (const h of horizons) {
      const exit = path.closes?.[h];
      if (!isNum(exit)) { hs[h] = { status: 'pending' }; continue; }
      const gross = exit / path.nextOpen - 1;
      const net = gross - costRate;
      const bench = benchmark[h];
      hs[h] = {
        status: 'evaluated',
        grossReturn: gross,
        netReturn: net,
        excessReturn: isNum(bench) ? net - bench : null,
      };
    }
    return { code: pick.code, status: 'evaluated', horizons: hs };
  });
  return { ok: true, runId: entry.runId, entryBasis: 'next_open', picks };
}
