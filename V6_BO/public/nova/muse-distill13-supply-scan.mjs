// muse-distill13-supply-scan.mjs — 13号下一波蒸馏实际接入（2026-12-19）
// 把此前只有测试调用的蒸馏件真接进供数/扫描生产链：
// - TSP 统一口径/快照契约（tivelo-* PolyForm Noncommercial，只借鉴
//   设计独立实现，禁复制）：供数批量回包先收成单一版本戳快照，
//   下游只认快照版本，不再各拿一份行集自算口径。
// - distill-core validateSnapshot（AlphaSift stale 语义，Apache-2.0
//   借鉴）逐行校验：场景分档——全市场 10 分钟、重点 5–10 秒、
//   即时决策 15 秒严格分离，全市场行不套 15 秒、旧价不冒充实时。
// - distill-core cascadeScreen 分层漏斗：先便宜后昂贵，缺失=未判定
//   保留，不当未命中淘汰；漏斗后接 distill13 runScreeningFunnel。
// - 缓存失效（Polars/DuckDB 清单水位思想 + 16号 MaterializedCache）：
//   失效键=快照版本+参数指纹，数据版本一变旧结果永不命中；
//   ManifestWatermark 登记每轮分区，重跑同版本幂等。
// 红线：缺失/陈旧/未来/拒绝一律未判定不填零；入选≠买入信号
// （signal 恒 false）；不内置任何策略阈值，stages/profile 全由
// 调用方声明注入；未下载/运行外部代码，零新增费用。
import { payloadRejection } from './muse-wiring-state.mjs';
import { validateSnapshot, cascadeScreen, ManifestWatermark }
  from './muse-distill-core.mjs';
import { runScreeningFunnel } from './muse-distill13-screening.mjs';
import { enrichRowsWithIndustry }
  from './muse-distill13-industry-source.mjs';
import { fingerprint, MaterializedCache,
  materializedCacheParams }
  from './muse-storage-snapshot.mjs';

export const SCAN_SCENARIOS = Object.freeze({
  'full-market-10m': 10 * 60_000,
  'focus-5-10s': 10_000,
  'decision-15s': 15_000,
});

const canon = c => {
  const m = typeof c === 'string'
    ? /^(?:sh|sz|bj)?(\d{6})$/i.exec(c.trim()) : null;
  return m ? m[1] : null;
};
const rowAsOfMs = r => {
  const v = r?.at ?? r?.quoteAt ?? r?.sourceAt ?? r?.asOfMs ?? null;
  return Number.isFinite(v) && v > 0 ? v : null;
};

// 供数批量回包（quoteBatch 结果 / ScanExecutor 轮次 / {rows}）
// 收成统一快照：逐行 validateSnapshot 分档校验，同股重复只留
// 最新时点一行（旧行登记 superseded 不双计），版本戳=全行内容
// 指纹（同内容同版本，任一行价/时点/来源变版本必变）。
export function buildSupplySnapshot(batch = {}, {
  scenario = 'full-market-10m', nowMs = Date.now(),
  dataset = 'quote-batch', includeRows = true } = {}) {
  const maxAgeMs = SCAN_SCENARIOS[scenario];
  if (maxAgeMs == null)
    return { ok: false, state: 'undetermined', signal: false,
      reason: `unknown-scenario:${scenario}`, rows: [], undetermined: [] };
  const envRej = batch && typeof batch === 'object'
    ? payloadRejection(Object.fromEntries(
        ['ok', 'success', 'error', 'locked', 'denied']
          .filter(k => k in batch).map(k => [k, batch[k]]))) : null;
  if (envRej)
    return { ok: false, state: 'rejected', signal: false,
      reason: String(envRej), rows: [], undetermined: [] };
  const raw = Array.isArray(batch?.rows) ? batch.rows : [];
  const expectedCount = Number.isInteger(batch?.requested)
    ? batch.requested
    : Number.isInteger(batch?.expected) ? batch.expected : null;
  const byCode = new Map(); const undetermined = [];
  for (const r of raw) {
    const code = canon(r?.code);
    if (!code) { undetermined.push({ code: r?.code ?? null,
      state: 'missing', reason: 'code-missing-or-invalid' }); continue; }
    const prev = byCode.get(code);
    if (prev) {
      const keepNew = (rowAsOfMs(r) ?? -1) >= (rowAsOfMs(prev) ?? -1);
      undetermined.push({ code, state: 'duplicate-superseded',
        reason: '同股重复行只留最新时点，不双计' });
      if (!keepNew) continue;
    }
    byCode.set(code, r);
  }
  const fresh = [];
  for (const [code, r] of byCode) {
    if (payloadRejection(r)) { undetermined.push({ code,
      state: 'rejected', reason: 'row-envelope-rejected' }); continue; }
    if (!(Number.isFinite(r?.price) && r.price > 0)) {
      undetermined.push({ code, state: 'missing',
        reason: 'price-missing-or-invalid，未判定不填零' }); continue; }
    const asOfMs = rowAsOfMs(r);
    const v = validateSnapshot(
      { source: r?.source ?? batch?.source ?? null, asOfMs,
        stale: r?.stale === true },
      { nowMs, maxAgeMs });
    if (!v.ok) { undetermined.push({ code, state: v.state,
      reason: v.reason }); continue; }
    fresh.push({ ...r, code, asOfMs, ageMs: v.ageMs,
      snapshotState: 'fresh', scenario });
  }
  fresh.sort((a, b) => a.code.localeCompare(b.code));
  // 版本戳纳入全部标量字段:此前只含 code/price/时点/来源,
  // pe/量比/换手等筛选字段变而价不变时版本不变,缓存会误命中
  // 旧漏斗结果。raw/盘口等非标量不入指纹(体积与噪声)。
  const all = [...byCode.values()].map(r => {
    const scalars = {};
    for (const [k, v] of Object.entries(r ?? {}))
      if (v === null || ['string', 'number', 'boolean'].includes(typeof v))
        scalars[k] = v;
    return [canon(r?.code), scalars, rowAsOfMs(r),
      r?.source ?? batch?.source ?? null];
  }).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const version = fingerprint({ dataset, scenario, rows: all });
  const asOfList = fresh.map(r => r.asOfMs);
  const sourceIds = [...new Set(fresh.map(
    r => r.source ?? batch?.source).filter(Boolean))].sort();
  return {
    ok: fresh.length > 0, signal: false,
    state: fresh.length ? 'fresh' : 'undetermined',
    dataset, scenario, maxAgeMs, version, sourceIds,
    asOfMs: asOfList.length ? Math.min(...asOfList) : null,
    newestAsOfMs: asOfList.length ? Math.max(...asOfList) : null,
    fetchedAtMs: nowMs,
    rowCount: byCode.size, freshCount: fresh.length,
    expectedCount,
    coverage: expectedCount ? byCode.size / expectedCount : null,
    undetermined,
    ...(includeRows ? { rows: fresh } : {}),
  };
}

// ---------- 行业字段真实核对 + 观察池候选视图（正式入口消费面） ----------
// 2026-12-19 实测:腾讯批量行/新浪报价行均无个股行业字段;新浪49
// 行业榜只有板块聚合+领涨股、无成分映射。故行业桶只有在行上真有
// 行业字段时才成立,缺失一律未判定不猜桶、不拿板块领涨反推成分。
export const INDUSTRY_FIELDS = Object.freeze(
  ['industry', 'sector', 'industryName', 'sectorName']);
export function industryFieldAudit(rows = [], field = null) {
  const fields = [...new Set([field, ...INDUSTRY_FIELDS].filter(Boolean))];
  const list = Array.isArray(rows) ? rows : [];
  const present = {};
  for (const f of fields)
    present[f] = list.filter(r =>
      typeof r?.[f] === 'string' && r[f].trim()).length;
  const configuredPresent = field ? (present[field] ?? 0) : null;
  const anyPresent = Object.values(present).some(n => n > 0);
  return { fields, present, rowCount: list.length,
    configuredField: field ?? null, configuredPresent,
    // 不用 missing:判定真源深扫会拒,缓存拒存
    state: anyPresent ? 'present' : 'absent',
    sectorBucketUsable: field ? configuredPresent > 0 : null,
    note: anyPresent ? '行上存在真实行业字段,行业桶按该字段计'
      : '个股行无行业字段(腾讯批量/新浪报价实测),行业桶不可用,入选不猜行业' };
}

// 漏斗入选 -> 观察池候选展示模型。恒 signal:false:入选只是观察
// 候选,不是买入信号;伪造 signal:true 输入被忽略并登记。profile
// 未注入时如实未判定,不自创策略阈值跑漏斗冒充正式选股。
export function watchPoolView(scan) {
  const base = { signal: false, label: '观察池候选(非买入信号)',
    candidates: [], overflow: [], undecidedCount: null,
    industryAudit: scan?.industryAudit ?? null,
    forgedSignalIgnored: scan?.signal === true ||
      scan?.funnel?.signal === true };
  if (!scan || scan.ok !== true)
    return { ...base, state: 'undetermined',
      reason: scan?.reason ?? 'scan-not-run-or-no-fresh-rows' };
  if (!scan.funnel)
    return { ...base, state: 'profile-not-injected',
      reason: '正式策略profile未注入,漏斗未运行,观察池未判定(不自创阈值)' };
  const f = scan.funnel;
  if (f.ok !== true)
    return { ...base, state: 'funnel-rejected',
      reason: (f.errors ?? []).join(',') || 'funnel-rejected' };
  const sectorField = f.sectorBucket?.field ?? null;
  const item = x => {
    const sector = sectorField &&
      typeof x?.row?.[sectorField] === 'string' &&
      x.row[sectorField].trim() ? x.row[sectorField].trim() : null;
    return { code: x?.code ?? null, name: x?.row?.name ?? null,
      score: Number.isFinite(x?.score) ? x.score : null,
      capped: x?.capped === true, sector,
      sectorState: sectorField
        ? (sector ? 'present' : 'absent-undecided')
        : 'sector-bucket-not-configured',
      source: x?.row?.source ?? null, date: x?.row?.date ?? null,
      signal: false };
  };
  return { ...base, state: 'candidates', profileId: f.profileId ?? null,
    family: f.family ?? null, sectorField,
    funnel: f.funnel ?? null,
    candidates: (f.selected ?? []).map(item),
    overflow: (f.overflow ?? []).map(x =>
      ({ ...item(x), overflowReason: x.overflowReason ?? null })),
    undecidedCount: Array.isArray(f.undecided) ? f.undecided.length : null };
}

// 13闭环:观察池逐号证据(POOL14/MD13/MD20/C26/FN084)。
// 每号只报本链真实证据与最后缺口;complete 恒需真实回包/外部
// 条件满足后由中央台账裁决,本层不自报转完整(countsAsReal:false)。
export const WATCHPOOL_CLOSURE_IDS = Object.freeze(
  ['POOL14', 'MD13', 'MD20', 'C26', 'FN084']);
export function watchPoolEvidence(scan) {
  const wp = scan?.watchPool ?? null;
  const ia = scan?.industryAudit ?? wp?.industryAudit ?? null;
  const snap = scan?.snapshot ?? null;
  const funnelOk = scan?.funnel?.ok === true;
  const capped = [...(wp?.candidates ?? []), ...(wp?.overflow ?? [])]
    .filter(x => x?.capped === true).length;
  const row = (id, evidence, lastStep, external) => ({ id,
    state: evidence.length ? 'evidence-present-last-step-open'
      : 'no-evidence-yet',
    evidence, lastStep, external: !!external,
    trulyComplete: false, countsAsReal: false, signoffDelta: 0,
    signal: false });
  return [
    row('POOL14',
      [...(snap ? [`snapshot:${snap.state ?? 'present'}`] : []),
       ...(funnelOk ? ['funnel:ran'] : []),
       ...(wp?.state === 'candidates'
         ? [`watchPool:candidates=${wp.candidates.length}`] : [])],
      '正式profile真值+授权行业映射注入后盘中全市场轮真实候选',
      true),
    row('MD13',
      [...(snap?.sourceIds?.length
         ? [`sources:${snap.sourceIds.join('+')}`] : []),
       ...(ia ? [`industryMapping:${ia.mappingStatus}`] : [])],
      '盘中真实批量回包覆盖率/主备切换实测', false),
    row('MD20',
      [...(wp?.undecidedCount != null
         ? [`undecided:${wp.undecidedCount}`] : []),
       ...(ia ? [`industryField:${ia.state}`] : [])],
      '真实回包逐项缺字段三态核对(缺失未判定不淘汰)', false),
    row('C26',
      [...(snap?.version ? [`snapshotVersion:${snap.version}`] : []),
       ...(snap?.asOfMs ? ['asOf:present'] : [])],
      'archiveC26真实采集档案行集落账回读(后端真源)', true),
    row('FN084',
      [...(funnelOk ? [`redFlagCapped:${capped}`] : [])],
      'news-evidence真实回包注入redFlagsByCode逐条封顶核对', true),
  ];
}

// 供数扫描全链：快照校验 → 级联漏斗（便宜级先行）→ 声明式
// 筛选漏斗（可选 profile）→ 版本键缓存/水位登记。
// 无新鲜行不跑筛选（不拿陈旧行冒充扫描结果）；缓存只认同
// 快照版本+同参数，版本变旧结果永不命中。
export function runSupplyScan({ batch, profile = null, stages = [],
  scenario = 'full-market-10m', nowMs = Date.now(),
  dataset = 'quote-batch', cache = null, watermark = null,
  cacheVersions = {}, redFlagsByCode = {},
  industryMapping = null } = {}) {
  const snapshot = buildSupplySnapshot(batch,
    { scenario, nowMs, dataset });
  // 行业真源(2026-12-19):显式注入授权门控映射时,只有映射命中
  // 的行业才进漏斗,未判定映射整批行业 null、自报不冒充真源;
  // 未注入映射保持上一波口径(行自带行业字段经审计在场才用,
  // 腾讯/新浪实测无此字段恒未判定)。映射版本折入缓存指纹。
  const industryEnrich = industryMapping === null
    ? { rows: snapshot.rows ?? [], mappedCount: 0,
        coverage: null, mappingStatus: 'not-injected',
        mappingReason: 'industry-mapping-not-injected' }
    : enrichRowsWithIndustry(snapshot.rows ?? [], industryMapping);
  const industryAudit = { ...industryFieldAudit(industryEnrich.rows,
    profile?.sectorBucket?.field ?? null),
    mappingStatus: industryEnrich.mappingStatus,
    mappingReason: industryEnrich.mappingReason,
    mappedCount: industryEnrich.mappedCount,
    coverage: industryEnrich.coverage };
  if (!snapshot.ok) {
    const rejected = { ok: false, signal: false, state: snapshot.state,
      reason: snapshot.reason ?? 'no-fresh-rows，未判定',
      snapshot: { ...snapshot, rows: undefined }, industryAudit,
      cascade: null, funnel: null, cache: { status: 'not-used' } };
    const rej = { ...rejected, watchPool: watchPoolView(rejected) };
    rej.watchPoolEvidence = watchPoolEvidence(rej);
    return rej;
  }
  // 重叠裁决3：扫描缓存统一16号 MaterializedCache，版本字段
  // （schema/adjust/factor/indicator/pool）折入 params 指纹，
  // 任一变化旧扫描结果永不命中；不拼 core cacheKey 第二种键。
  // 红队 H2：参数键必须含全部影响结果的入参——redFlagsByCode
  // 全量指纹（换红旗不得命中旧漏斗、重大利空封顶不被缓存吞）、
  // stages 全描述（id+声明字段/参数+test 源码指纹，同 id 换
  // 谓词不得误命中；闭包捕获值不可见，声明式 stage 应把阈值
  // 放 params/config 等可枚举字段一并入键）。指纹不可算
  // （getter 抛错等）整轮绕过缓存，不拿残缺键冒充同参。
  const safeFp = (v) => { try { return fingerprint(v); }
    catch { return null; } };
  const redFlagsFp = safeFp(redFlagsByCode ?? null);
  const stagesFp = safeFp((Array.isArray(stages) ? stages : [])
    .map(s => s && typeof s === 'object'
      ? { ...s, test: typeof s.test === 'function'
          ? String(s.test) : null }
      : s ?? null));
  const cacheUsable = cache instanceof MaterializedCache &&
    redFlagsFp !== null && stagesFp !== null;
  const params = materializedCacheParams({ ...(cacheVersions ?? {}),
    params: { scenario,
      profile: profile ? fingerprint(profile) : null,
      industryMapping: industryMapping?.status === 'ok'
        ? fingerprint({ s: industryMapping.sourceId,
            t: industryMapping.taxonomy, a: industryMapping.asOf,
            byKey: industryMapping.byKey })
        : industryMapping
          ? safeFp({ status: industryMapping.status ?? null,
              reason: industryMapping.reason ?? null })
          : null,
      redFlags: redFlagsFp,
      stages: stagesFp } });
  let cacheInfo = cache instanceof MaterializedCache && !cacheUsable
    ? { status: 'bypass-unfingerprintable-params' }
    : { status: 'not-used' };
  if (cacheUsable) {
    const hit = cache.get(dataset, snapshot.version, params,
      { nowMs, maxAgeMs: snapshot.maxAgeMs });
    if (hit.status === 'ok')
      return { ...hit.value, cache: { status: 'hit',
        version: snapshot.version } };
    cacheInfo = { status: hit.status === 'stale' ? 'stale-miss' : 'miss',
      version: snapshot.version };
  }
  const cascade = cascadeScreen(industryEnrich.rows, stages);
  const survivorRows = cascade.survivors.map(s => s.row);
  const funnel = profile ? runScreeningFunnel({
    snapshot: { rows: survivorRows, snapshotId: snapshot.version,
      sourceId: snapshot.sourceIds.join('+') || null,
      asOf: snapshot.asOfMs
        ? new Date(snapshot.asOfMs).toISOString() : null,
      expectedCount: snapshot.expectedCount },
    profile, redFlagsByCode }) : null;
  let watermarkInfo = null;
  if (watermark instanceof ManifestWatermark) {
    const id = `${dataset}:${scenario}`;
    const changed = watermark.changed(id, snapshot.version);
    const commit = watermark.commit({ id, hash: snapshot.version,
      rows: snapshot.rowCount,
      through: snapshot.newestAsOfMs
        ? new Date(snapshot.newestAsOfMs).toISOString() : null });
    watermarkInfo = { changed, ...commit };
  }
  const result = { ok: true, signal: false, state: 'scanned',
    industryAudit,
    snapshot: { ...snapshot, rows: undefined },
    cascade: { funnel: cascade.funnel,
      survivorCodes: cascade.survivors.map(s => s.row.code),
      unknownCodes: cascade.survivors
        .filter(s => s.verdict === 'unknown').map(s => s.row.code) },
    funnel, watermark: watermarkInfo, cache: cacheInfo };
  result.watchPool = watchPoolView(result);
  result.watchPoolEvidence = watchPoolEvidence(result);
  if (cacheUsable) {
    // 红队 H2：result 为本函数内部构造（行已逐行过判定真源、
    // industryAudit/watchPool/funnel 拒绝态均为内部登记形状，
    // 深扫 payloadRejection 会把内部拒绝登记误判整包拒绝致
    // put 恒拒、缓存假接线），故走 trusted 内部构造点；
    // trusted 不由外部入参触达，拒绝态原样缓存不洗绿
    // （funnel.ok:false 命中后仍为 false）。put 结果必须登记，
    // 失败不静默（cache.putStatus）。
    const put = cache.put(dataset, snapshot.version, params,
      result, nowMs, { trusted: true });
    result.cache = { ...cacheInfo, putStatus: put.status,
      ...(put.status === 'ok' ? {}
        : { putReason: 'cache-put-not-stored' }) };
  }
  return result;
}
