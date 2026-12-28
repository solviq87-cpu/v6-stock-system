// P3-BC21 权威真源接口（2026-12-19，新文件）：补三处此前只能自报的缺口。
// 背景（fayo-145-complete-conditions / fayo-369-reclassify §4）：
// 中等21 已接可达，但 REPORT04/11 分母只是调用方传的裸数字、
// SITE05 entryRef 只是非空字符串、证据原件只有来源标注+哈希字符串，
// 三者都可自报冒充。本模块把三者升级为「真源注入 + 逐项对账」接口：
//   1) 权威分母真源：主工程注入指标/功能名册（ids 全集+revision+
//      sourceRef+issuedAt），分母由名册长度派生并带 SHA-256 指纹；
//      裸数字 expectedIndicators/expectedFeatures 不再构成对账。
//   2) SITE05 入口引用：主工程注入隔离入口注册表，payload 的
//      entryRef 须在注册表中解析到 environment=isolated、未触碰
//      生产、revision 一致、未过期的条目，且关键路径逐步对账。
//   3) 证据原件校验：注入 artifactResolver 按 evidenceRef 取回
//      原件清单 {content,id,revision}，重算 SHA-256 与 evidenceHash
//      比对并核 id/revision 绑定；无 resolver/原件缺失/哈希不符
//      一律 fail-closed，来源标注 alone 不构成原件证明。
// 边界：注入通道归主工程/服务端（与载荷分离），本模块只校验形状、
// 指纹与绑定关系，不自产权威数值——指标/功能名册的权威内容、
// 真实隔离入口、真实证据原件仍待主工程提供（E3/外部），缺失时
// 如实 unmet，不填假值、不签收（signoffAllowed 恒 false 由上层保证）。
import { isRejectedOk } from './muse-wiring-state.mjs'; // 判定真源(信封层)

// 中等21（与 p3bc36 可复核候选同集，此处只登记本模块服务范围）。
export const P3BC21_IDS = Object.freeze([
  'ACT01', 'ACT02', 'ACT03', 'ACT06', 'ACT07', 'ACT08', 'ACT09', 'ACT10',
  'ACT12', 'ACT13', 'UI07', 'REPORT01', 'REPORT02', 'REPORT03', 'REPORT04',
  'REPORT07', 'REPORT11', 'REPORT12', '80.i', 'SITE05', 'OUT01',
]);
export const P3BC21_DENOMINATOR_FOR = Object.freeze({
  REPORT04: 'indicators', REPORT11: 'features',
});
const DENOM_LABEL = { indicators: '指标', features: '原有功能' };
const BARE_KEY = { indicators: 'expectedIndicators', features: 'expectedFeatures' };
const ROSTER_KEY = { indicators: 'indicatorRoster', features: 'featureRoster' };

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const nonEmpty = v => typeof v === 'string' && v.trim().length > 0;
const uniq = a => new Set(a).size === a.length;
const SELF_SOURCE = /^(self-reported|fixture|mock|demo|sample)([:/]|$)/i;

// ---- 同步 SHA-256（纯 JS，浏览器/Node 同口径；原件哈希须真重算，
// 不能用 cyrb 类非安全指纹冒充 sha256 对账）。UTF-8 编码输入。----
const SHA_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
export function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length - 4, bitLen >>> 0);
  dv.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
  let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + s1 + ch + SHA_K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h = h.map((v, i) => (v + [a, b, c, d, e, f, g, hh][i]) >>> 0);
  }
  return h.map(v => v.toString(16).padStart(8, '0')).join('');
}

// ---- 1) 权威分母真源 ----
const rosterCanonical = s => JSON.stringify({
  kind: s.kind, ids: [...s.ids].sort(), revision: s.revision,
  sourceRef: s.sourceRef, issuedAt: s.issuedAt,
});

/**
 * 主工程构造权威名册：ids 为全集（分母由此派生，不接受单独 count）。
 * 形状非法抛 TypeError（注入方编程错误须显式暴露，不静默降级）。
 */
export function createAuthoritativeDenominator(
  { kind, ids, revision, sourceRef, issuedAt } = {}) {
  const bad = msg => { throw new TypeError(`权威分母名册无效：${msg}`); };
  if (!Object.hasOwn(DENOM_LABEL, kind)) bad(`kind 须 indicators/features，收到 ${kind}`);
  if (!Array.isArray(ids) || !ids.length) bad('ids 须为非空全集数组');
  if (ids.some(x => !nonEmpty(x))) bad('ids 每项须为非空字符串');
  if (!uniq(ids.map(x => x.trim()))) bad('ids 重复，分母注水');
  if (!nonEmpty(revision)) bad('revision 必填（名册须绑定版本）');
  if (!nonEmpty(sourceRef) || SELF_SOURCE.test(sourceRef.trim()))
    bad('sourceRef 必填且不得为自报/fixture 来源');
  if (!fin(issuedAt) || issuedAt <= 0) bad('issuedAt 须为正数时点');
  const src = {
    kind, ids: Object.freeze(ids.map(x => x.trim())), count: ids.length,
    revision: revision.trim(), sourceRef: sourceRef.trim(), issuedAt,
    provenance: 'authoritative-roster',
  };
  return Object.freeze({ ...src, fingerprint: sha256Hex(rosterCanonical(src)) });
}

/** 校验注入名册（不信任形状）：指纹/count 一律重算，篡改即暴露。 */
export function validateAuthoritativeDenominator(src,
  { kind, revision, nowMs, maxAgeMs } = {}) {
  const issues = [];
  if (!isObj(src)) return ['权威名册缺失（须主工程注入名册真源，裸数字不构成对账）'];
  if (isRejectedOk(src)) issues.push('权威名册信封被判定真源拒绝');
  if (kind && src.kind !== kind)
    issues.push(`名册 kind=${src.kind} 与所需 ${kind} 不符（串名册）`);
  if (src.provenance !== 'authoritative-roster')
    issues.push(`名册 provenance=${src.provenance} 非 authoritative-roster，自报名册不计`);
  if (!Array.isArray(src.ids) || !src.ids.length ||
      src.ids.some(x => !nonEmpty(x)) || !uniq(src.ids.map(x => x.trim())))
    issues.push('名册 ids 非非空去重全集');
  else if (src.count !== src.ids.length)
    issues.push(`名册 count=${src.count} 与 ids 全集 ${src.ids.length} 不符（分母篡改）`);
  if (!nonEmpty(src.revision)) issues.push('名册 revision 缺失');
  else if (revision && src.revision !== revision)
    issues.push(`名册 revision=${src.revision} 与受测版本 ${revision} 不符（串版名册）`);
  if (!nonEmpty(src.sourceRef) || SELF_SOURCE.test(src.sourceRef.trim()))
    issues.push('名册 sourceRef 缺失或为自报/fixture 来源');
  const now = fin(nowMs) ? nowMs : Date.now();
  if (!fin(src.issuedAt) || src.issuedAt <= 0) issues.push('名册 issuedAt 缺失');
  else {
    if (src.issuedAt > now + 300000) issues.push('名册 issuedAt 在未来');
    if (fin(maxAgeMs) && now - src.issuedAt > maxAgeMs)
      issues.push('名册超出时效窗（过期名册不作分母）');
  }
  if (!issues.length || (Array.isArray(src.ids) && nonEmpty(src.revision) &&
      nonEmpty(src.sourceRef) && fin(src.issuedAt))) {
    if (src.fingerprint !== sha256Hex(rosterCanonical(src)))
      issues.push('名册 fingerprint 与重算不符（名册内容被改/伪造）');
  }
  return issues;
}

/**
 * REPORT04/11 分母对账：options.denominators[kind] 或
 * options.indicatorRoster/featureRoster 注入名册；旧裸数字
 * expectedIndicators/expectedFeatures 仅作冲突检测，不再放行。
 */
export function denominatorIssuesFor(reportId, payloadCount, options = {}) {
  const kind = P3BC21_DENOMINATOR_FOR[reportId];
  if (!kind) return { issues: [`非分母对账编号：${reportId}`], source: null, expected: null };
  const label = DENOM_LABEL[kind];
  const src = options.denominators?.[kind] ?? options[ROSTER_KEY[kind]] ?? null;
  const bare = options[BARE_KEY[kind]];
  if (!src) {
    return { source: null, expected: null, issues: [
      fin(bare)
        ? `${label}分母仅有裸数字 ${BARE_KEY[kind]}=${bare}，未与主工程权威名册真源对账（须注入 denominators.${kind} 名册）`
        : `${label}分母自报，未与主工程权威名册真源对账（denominators.${kind} 名册缺失）`,
    ] };
  }
  const issues = validateAuthoritativeDenominator(src,
    { kind, revision: options.revision, nowMs: options.nowMs,
      maxAgeMs: options.denominatorMaxAgeMs });
  if (fin(bare) && bare !== src.count)
    issues.push(`${BARE_KEY[kind]}=${bare} 与权威名册分母 ${src.count} 冲突`);
  if (!issues.length && payloadCount !== src.count)
    issues.push(`${label}分母 ${payloadCount}≠权威名册 ${src.count}（${src.sourceRef}@${src.revision}）`);
  return { issues, source: src, expected: src.count ?? null };
}

// ---- 2) SITE05 隔离入口引用真源 ----
/**
 * 主工程构造隔离入口注册表。条目须登记 environment/criticalPath，
 * payload 只能引用 entryRef，不能自报入口性质与关键路径。
 */
export function createIsolatedEntryRegistry(entries) {
  const bad = msg => { throw new TypeError(`隔离入口注册表无效：${msg}`); };
  if (!Array.isArray(entries) || !entries.length) bad('entries 须为非空数组');
  const byRef = Object.create(null);
  for (const e of entries) {
    if (!isObj(e) || !nonEmpty(e.entryRef)) bad('每条须含非空 entryRef');
    const ref = e.entryRef.trim();
    if (Object.hasOwn(byRef, ref)) bad(`entryRef 重复：${ref}`);
    if (e.environment !== 'isolated')
      bad(`${ref} environment 须 isolated，收到 ${e.environment}`);
    if (!Object.is(e.productionTouched, false))
      bad(`${ref} productionTouched 须明确 false`);
    if (!nonEmpty(e.revision)) bad(`${ref} revision 必填`);
    if (!nonEmpty(e.sourceRef) || SELF_SOURCE.test(e.sourceRef.trim()))
      bad(`${ref} sourceRef 必填且不得为自报/fixture 来源`);
    if (!Array.isArray(e.criticalPath) || e.criticalPath.length < 3 ||
        e.criticalPath.some(x => !nonEmpty(x)) ||
        !uniq(e.criticalPath.map(x => x.trim())))
      bad(`${ref} criticalPath 须为≥3 步去重关键路径`);
    byRef[ref] = Object.freeze({ ...e, entryRef: ref,
      criticalPath: Object.freeze(e.criticalPath.map(x => x.trim())) });
  }
  return Object.freeze({ entries: Object.freeze(Object.values(byRef)),
    byRef: Object.freeze(byRef) });
}

function entryList(registry) {
  if (!registry) return null;
  if (Array.isArray(registry)) return registry;
  if (registry instanceof Map) return [...registry.values()];
  if (Array.isArray(registry.entries) && isObj(registry.byRef))
    return registry.entries;
  if (isObj(registry)) return Object.values(registry);
  return null;
}

/** SITE05 入口引用对账：注册表缺失/引用未知/串版/过期/路径不符全 unmet。 */
export function isolatedEntryIssuesFor(payload, options = {}) {
  const p = isObj(payload) ? payload : {};
  if (!nonEmpty(p.entryRef))
    return ['缺隔离入口引用 entryRef，入口可直达未证明（仅自报 isolated 不计）'];
  const list = entryList(options.isolatedEntries);
  if (!list)
    return [`隔离入口引用 ${p.entryRef.trim()} 未与真源注册表对账（options.isolatedEntries 未注入，自报 entryRef 不计）`];
  const entry = list.find(e => isObj(e) && e.entryRef === p.entryRef.trim());
  if (!entry)
    return [`隔离入口引用 ${p.entryRef.trim()} 不在真源注册表中（未知入口不放行）`];
  const issues = [];
  if (isRejectedOk(entry)) issues.push('隔离入口条目信封被判定真源拒绝');
  if (entry.environment !== 'isolated')
    issues.push(`入口 environment=${entry.environment} 非 isolated（不得直达生产）`);
  if (!Object.is(entry.productionTouched, false))
    issues.push('入口真源登记 productionTouched 非 false');
  if (!nonEmpty(entry.sourceRef) || SELF_SOURCE.test(entry.sourceRef.trim()))
    issues.push('入口 sourceRef 缺失或为自报/fixture 来源');
  if (options.revision && entry.revision !== options.revision)
    issues.push(`入口 revision=${entry.revision} 与受测版本 ${options.revision} 不符（串版入口）`);
  const now = fin(options.nowMs) ? options.nowMs : Date.now();
  if (fin(entry.validUntil) && entry.validUntil <= now)
    issues.push('隔离入口引用已过期（validUntil 已过）');
  if (fin(entry.issuedAt) && entry.issuedAt > now + 300000)
    issues.push('隔离入口 issuedAt 在未来');
  const want = Array.isArray(entry.criticalPath) ? entry.criticalPath : null;
  if (!want || want.length < 3)
    issues.push('入口真源未登记≥3 步 criticalPath，关键路径无对账基准');
  else {
    const got = (Array.isArray(p.steps) ? p.steps : []).map(x => x?.name);
    if (got.length !== want.length || got.some((n, i) => n !== want[i]))
      issues.push(`关键路径与入口真源登记不符（实跑 ${got.join('→') || '空'} ≠ 登记 ${want.join('→')}）`);
  }
  return issues;
}

// ---- 3) 证据原件校验闭环 ----
/**
 * 单项原件校验：artifactResolver(evidenceRef, item) 须由主工程/
 * 服务端注入，返回原件清单 {content, id, revision,
 * provenance?, capturedAt?}。重算 SHA-256(content) 与
 * evidenceHash 比对；清单 id/revision 必须与证据项绑定，
 * 防原件串项/旧版原件重放。返回问题清单（空=原件校验通过）。
 */
export function verifyEvidenceArtifact(item,
  { revision, artifactResolver } = {}) {
  const issues = [];
  if (!isObj(item)) return ['证据项须为对象'];
  const ref = nonEmpty(item.evidenceRef) ? item.evidenceRef.trim() : null;
  const hash = nonEmpty(item.evidenceHash)
    ? item.evidenceHash.trim().toLowerCase() : null;
  if (!ref) issues.push('缺 evidenceRef，证据原件不可定位（仅哈希字符串不构成原件）');
  if (!hash || !/^[a-f0-9]{64}$/.test(hash))
    issues.push('evidenceHash 非 64 位十六进制，原件哈希无对账基准');
  if (typeof artifactResolver !== 'function') {
    issues.push('证据原件校验未接 artifactResolver（来源标注/哈希字符串自报不构成原件证明）');
    return issues;
  }
  if (!ref) return issues;
  let art;
  try { art = artifactResolver(ref, item); } catch (e) {
    issues.push(`证据原件取回失败：${e?.message || e}`);
    return issues;
  }
  if (!isObj(art)) {
    issues.push(`证据原件缺失：resolver 未返回 ${ref} 的原件清单`);
    return issues;
  }
  if (isRejectedOk(art)) issues.push('证据原件清单信封被判定真源拒绝');
  if (typeof art.content !== 'string' || !art.content.length)
    issues.push('证据原件 content 为空/非字符串');
  else if (hash && /^[a-f0-9]{64}$/.test(hash) &&
      sha256Hex(art.content) !== hash)
    issues.push('证据原件 SHA-256 与 evidenceHash 不符（原件被换/篡改）');
  if (art.id !== item.id)
    issues.push(`证据原件 id=${art.id} 与证据项 ${item.id} 不符（串项原件）`);
  const wantRev = revision ?? item.revision;
  if (!nonEmpty(art.revision) || (wantRev && art.revision !== wantRev))
    issues.push(`证据原件 revision=${art.revision} 与受测版本 ${wantRev} 不符（旧版原件重放）`);
  if (art.provenance !== undefined && art.provenance !== item.provenance)
    issues.push(`证据原件 provenance=${art.provenance} 与证据项 ${item.provenance} 不符`);
  if (art.capturedAt !== undefined && art.capturedAt !== item.capturedAt)
    issues.push('证据原件 capturedAt 与证据项不符（时点串证）');
  return issues;
}

/** 三真源注入状态汇总（供中央台账：缺什么如实列，不冒充已接）。 */
export function p3bc21AuthorityStatus(options = {}) {
  const denom = kind => {
    const src = options.denominators?.[kind] ?? options[ROSTER_KEY[kind]] ?? null;
    return { injected: !!src,
      valid: !!src && validateAuthoritativeDenominator(src,
        { kind, revision: options.revision, nowMs: options.nowMs }).length === 0,
      count: src?.count ?? null, revision: src?.revision ?? null,
      sourceRef: src?.sourceRef ?? null };
  };
  const entries = entryList(options.isolatedEntries);
  return {
    ids21: P3BC21_IDS.length,
    denominators: { indicators: denom('indicators'), features: denom('features') },
    isolatedEntries: { injected: !!entries, count: entries?.length ?? 0 },
    artifactResolver: { injected: typeof options.artifactResolver === 'function' },
    pendingExternal: [
      '指标/功能权威名册内容由主工程确认（E3），本接口不自产数值',
      '真实隔离入口与关键路径实跑记录待主工程登记',
      '真实证据原件待主工程/服务端 resolver 提供',
    ],
    signoffAllowed: false, formalSignoffDelta: 0,
    acceptance: 'not-formally-accepted',
  };
}
