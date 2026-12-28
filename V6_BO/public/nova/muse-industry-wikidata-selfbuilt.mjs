// muse-industry-wikidata-selfbuilt.mjs — 行业组(2026-12-19晚):
// Wikidata P452(CC0)覆盖统计适配 + 重点池自建分类证据生产。
// 实测覆盖(见凭据):上市实体985,有P452者306,有代码+行业299,
// 清洗后6位代码295,单行业260(占全市场5582的4.66%),多行业
// 冲突35整股未判定。只作部分覆盖补充,不冒充全市场/申万口径。
// 自建分类:以年报分部收入事实逐股留证据,自定规则版本,不复制
// 厂商分类体系/成分表;证据不全/主业不突出一律未判定不猜桶。
import { buildIndustryMapping } from './muse-distill13-industry-source.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
const rejected = v => !!(payloadRejection(v) || simulatedMarker(v));

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// SPARQL bindings -> 清洗行。ticker 形态含 600881.SS/SZ.002240/
// 688719.SHA/CNE.../SHA:只提取6位数字,提取不到丢弃登记;
// 同股多行业不取任一,列冲突(与门控层同口径)。
export function parseWikidataP452(bindings) {
  if (rejected(bindings)) return { rows:[], conflicts:[], dropped:0,
    cleanCodes:0, singleIndustry:0, rejection:'判定真源拒绝 bindings' };
  const list = Array.isArray(bindings) ? bindings : [];
  const byCode = new Map(); let dropped = 0;
  for (const b of list) {
    const ticker = b?.ticker?.value, industry = b?.industryLabel?.value;
    const m = typeof ticker === 'string' ? ticker.match(/(\d{6})/) : null;
    if (!m || typeof industry !== 'string' || !industry.trim()) { dropped++; continue; }
    if (!byCode.has(m[1])) byCode.set(m[1], new Set());
    byCode.get(m[1]).add(industry.trim());
  }
  const rows = [], conflicts = [];
  for (const [code, inds] of [...byCode].sort()) {
    if (inds.size === 1) rows.push({ code, industry: [...inds][0] });
    else conflicts.push({ code, industries: [...inds].sort() });
  }
  return { rows, conflicts, dropped,
    cleanCodes: byCode.size, singleIndustry: rows.length };
}

export function buildWikidataMapping(bindings, { asOf, nowMs } = {}) {
  const parsed = parseWikidataP452(bindings);
  const mapping = buildIndustryMapping({
    sourceId: 'wikidata-cc0', taxonomy: 'wikidata-p452',
    asOf, maxAgeDays: 365, nowMs,
    license: { basis: 'open-license',
      evidence: 'Wikidata structured data CC0 public domain' },
    rows: parsed.rows });
  return { mapping, ...parsed };
}

// 重点池自建分类证据生产。evidenceRows 逐股:
// {code, segments:[{name, revenueShare}], sourceDoc, asOf}
// 规则 self-built-v1:最大分部份额>=0.4 且严格大于第二名才定类;
// 份额和须在(0,1.05],证据出处/时点必填,缺一未判定并登记原因。
export const SELF_BUILT_RULE = Object.freeze({
  version: 'self-built-v1', minDominantShare: 0.4 });
export function classifySelfBuilt(evidenceRows) {
  if (rejected(evidenceRows)) return { rows:[],
    undetermined:[{ code:null, reason:'判定真源拒绝 evidenceRows' }],
    ruleVersion: SELF_BUILT_RULE.version };
  const list = Array.isArray(evidenceRows) ? evidenceRows : [];
  const rows = [], undetermined = [];
  for (const ev of list) {
    const code = isObj(ev) && typeof ev.code === 'string' ? ev.code : null;
    const fail = reason => undetermined.push({ code, reason });
    if (!code || !/^\d{6}$/.test(code)) { fail('code-invalid'); continue; }
    if (typeof ev.sourceDoc !== 'string' || !ev.sourceDoc.trim() ||
        typeof ev.asOf !== 'string') { fail('evidence-absent'); continue; }
    const segs = Array.isArray(ev.segments) ? ev.segments.filter(s =>
      isObj(s) && typeof s.name === 'string' && s.name.trim() &&
      Number.isFinite(s.revenueShare) && s.revenueShare > 0 &&
      s.revenueShare <= 1) : [];
    if (!segs.length || segs.length !== (ev.segments?.length ?? 0)) {
      fail('segments-invalid'); continue; }
    const total = segs.reduce((a, s) => a + s.revenueShare, 0);
    if (total > 1.05) { fail('share-sum-over'); continue; }
    const sorted = [...segs].sort((a, b) => b.revenueShare - a.revenueShare);
    if (sorted[0].revenueShare < SELF_BUILT_RULE.minDominantShare) {
      fail('no-dominant-segment'); continue; }
    if (sorted[1] && sorted[1].revenueShare >= sorted[0].revenueShare) {
      fail('dominant-tie'); continue; }
    rows.push({ code, industry: sorted[0].name.trim(),
      dominantShare: sorted[0].revenueShare,
      sourceDoc: ev.sourceDoc.trim(), asOf: ev.asOf,
      ruleVersion: SELF_BUILT_RULE.version });
  }
  return { rows, undetermined, ruleVersion: SELF_BUILT_RULE.version };
}

export function buildSelfBuiltMapping(evidenceRows, { asOf, nowMs } = {}) {
  const classified = classifySelfBuilt(evidenceRows);
  const mapping = buildIndustryMapping({
    sourceId: 'self-built-filings', taxonomy: 'self-built',
    asOf, maxAgeDays: 550, nowMs,
    license: { basis: 'owner-provided',
      evidence: 'annual-report segment facts ' + SELF_BUILT_RULE.version },
    rows: classified.rows });
  return { mapping, ...classified };
}

// 两体系不混桶:自建(重点池证据)优先,Wikidata 补充,各自带
// taxonomy 标注;都无 -> 未判定。
export function resolveIndustry(code, { selfBuilt, wikidata } = {}) {
  for (const m of [selfBuilt, wikidata]) {
    if (isObj(m) && !rejected(m) && m.status === 'ok' && isObj(m.byKey)) {
      const key = Object.keys(m.byKey).find(k => k.endsWith(code));
      if (key) return { industry: m.byKey[key], taxonomy: m.taxonomy,
        sourceId: m.sourceId, asOf: m.asOf, state: 'mapped' };
    }
  }
  return { industry: null, taxonomy: null, sourceId: null,
    asOf: null, state: 'undetermined' };
}
