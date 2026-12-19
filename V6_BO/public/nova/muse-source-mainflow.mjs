// 主力资金跨源归一层（开发13/15）。只补归一缺口，不重复解析：
// - muse-fund-flow.mjs 已解析新浪 MoneyFlow 日级（超大+主力，大单派生）；
// - muse-minute-fund-flow.mjs 已解析东财分钟候选（五档，授权未定）。
// 本层输入为各源（东财四档/富途/通达信/新浪日级），
// 输出统一四档结构。红线：
// 1) 主力=超大+大 恒等式逐条复算，厂商主力与档位和冲突时未判定，
// 不挑赢家、不平均、不改值；
// 2) 占比分母校验：有成交额则 ratio≈net/成交额，无则各档反推分母
// 须互洽，单档反推只标未复算（null），不冒充已核；
// 3) 日级/分钟/实时严格分离：分组存放、互不合并互不比较，
// 日级不得带时刻冒充实时，分钟/实时无时刻不得冒充日级；
// 4) 全部为厂商按成交单大小分档计算（vendor-calculated），非交易所
// 原生、非账户身份；各厂商分档阈值不同，跨源只比主力方向与量级，
// 档位值不视为同口径可互换；
// 5) 缺失档位为 null 并标 missing，绝不填零；缺失/冲突一律未判定
// （verdict:'undecided'，usable:false），不进信号的裁决归调用方。
//
// 已解析记录输入契约（金额单位须显式声明，防元/万元差 10000 倍）：
// { source:'eastmoney'|'futu'|'tdx'|'sina', code:'600000',
// granularity:'daily'|'minute'|'realtime', date:'YYYY-MM-DD',
// time:'HH:MM'|null, // daily 必须为 null/缺省，其余必填
// unit:'yuan'|'wan-yuan', // 必填，未声明即 invalid
// semantics?:'daily-total'|'cumulative'|'incremental'|'snapshot',
// turnoverYuan?: number, // 占比分母（当日成交额，元）
// mainNet?: number, mainRatio?: number, // 厂商主力（可选）
// tiers?: { xlarge|large|medium|small:
// { net?:number, ratio?:number, in?:number, out?:number}},
// fetchedAt?: number}
// ratio 为小数（0.05=5%），|ratio|>1 视为百分值误入，invalid。
// 富途资金分布常给 in/out：net=in-out 派生并标注，不冒充厂商净额。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

export const MAIN_FLOW_SOURCES = Object.freeze({
eastmoney: {label: '东方财富', tiers: ['xlarge', 'large', 'medium', 'small'],
note: '四档+主力，厂商按单大小分档（超大>=100万/大20-100万/中4-20万/小<4万，厂商口径）'},
futu: {label: '富途', tiers: ['xlarge', 'large', 'medium', 'small'],
note: '资金分布四档流入/流出，净额多为 in-out 派生，阈值与东财不同'},
tdx: {label: '通达信', tiers: ['xlarge', 'large', 'medium', 'small'],
note: '四档可用性随接口而定，缺档如实 missing，阈值为通达信口径'},
sina: {label: '新浪 MoneyFlow', tiers: ['xlarge'],
note: '日级仅超大(r0)+主力，大单=主力-超大派生，中/小单无此源'},
});
export const MAIN_FLOW_GRANULARITIES = Object.freeze(['daily', 'minute', 'realtime']);
const TIER_KEYS = ['xlarge', 'large', 'medium', 'small'];
const TIER_LABEL = {xlarge: '超大单', large: '大单', medium: '中单', small: '小单'};
const DEFAULT_SEMANTICS = {daily: 'daily-total', minute: 'cumulative', realtime: 'snapshot'};
const MAX_ABS_YUAN = 1e13;

const dateOk = s => typeof s === 'string' &&
/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const inSession = t => (t >= '09:30' && t <= '11:30') || (t >= '13:00' && t <= '15:00');
const fin = v => typeof v === 'number' && Number.isFinite(v);
const close = (a, b, rel = 0.01, abs = 100) =>
Math.abs(a - b) <= Math.max(abs, Math.max(Math.abs(a), Math.abs(b)) * rel);

const emptyTier = () => ({netYuan: null, ratio: null, kind: null, missing: true});
function envelope(status, rec, extra = {}) {
return {status, verdict: status === 'ok' || status === 'partial'? 'usable': 'undecided',
usable: status === 'ok' || status === 'partial',
code: rec?.code?? null, source: rec?.source?? null,
sourceLabel: MAIN_FLOW_SOURCES[rec?.source]?.label?? null,
granularity: rec?.granularity?? null, date: rec?.date?? null,
time: rec?.time?? null, semantics: null,
kind: 'vendor-calculated',
definition: '主力净流入=超大单净流入+大单净流入(厂商按成交单大小分档计算,非交易所原生/非账户身份;各厂商分档阈值不同)',
tiers: Object.fromEntries(TIER_KEYS.map(k => [k, emptyTier()])),
main: {netYuan: null, ratio: null, kind: null, vendorNetYuan: null, derivedNetYuan: null},
denominator: {turnoverYuan: null, source: null, impliedYuan: null},
checks: {mainSumOk: null, balanceOk: null, ratioDenominatorOk: null, ratioSumOk: null},
missingTiers: [...TIER_KEYS], issues: [], fetchedAt: rec?.fetchedAt?? null,...extra};
}

// 单条已解析记录归一。status: ok|partial|undecided|invalid|missing。
// partial=主力可判定但有档缺失/未复算项；undecided=冲突或主力不可判定。
export function normalizeMainFlow(rec) {
if (rec == null) return envelope('missing', null, {issues: ['no-record']});
if (typeof rec!== 'object' || Array.isArray(rec) ||
payloadRejection(rec) || simulatedMarker(rec))
return envelope('invalid', rec, {issues: ['payload-rejected']});
const issues = [];
if (typeof rec.source !== 'string' || !Object.hasOwn(MAIN_FLOW_SOURCES, rec.source)) issues.push('unknown-source');
if (typeof rec.code !== 'string' || !/^\d{6}$/.test(rec.code)) issues.push('bad-code');
if (!MAIN_FLOW_GRANULARITIES.includes(rec.granularity)) issues.push('bad-granularity');
if (!dateOk(rec.date)) issues.push('bad-date');
if (rec.unit!== 'yuan' && rec.unit!== 'wan-yuan') issues.push('unit-undeclared');
// 粒度与时刻严格绑定：日级带时刻、分钟/实时无时刻或不在交易时段，
// 都是粒度冒充，整条 invalid，不静默降级。
if (rec.granularity === 'daily' && rec.time!= null) issues.push('daily-with-time');
if ((rec.granularity === 'minute' || rec.granularity === 'realtime') &&
!(typeof rec.time === 'string' && /^\d{2}:[0-5]\d$/.test(rec.time) && inSession(rec.time)))
issues.push('intraday-time-invalid');
const semantics = rec.semantics?? DEFAULT_SEMANTICS[rec.granularity];
if (!['daily-total', 'cumulative', 'incremental', 'snapshot'].includes(semantics) ||
((rec.granularity === 'daily') !== (semantics === 'daily-total')))
issues.push('bad-semantics');
if (issues.length) return envelope('invalid', rec, {issues, semantics: semantics?? null});

const scale = rec.unit === 'wan-yuan'? 10000: 1;
const out = envelope('ok', rec, {semantics});
const tiersIn = (rec.tiers && typeof rec.tiers === 'object')? rec.tiers: {};
for (const k of TIER_KEYS) {
const t = tiersIn[k];
if (t == null) continue;
if (typeof t!== 'object') { issues.push(`tier-${k}-malformed`); continue;}
let net = null, kind = 'vendor-calculated';
if (fin(t.net)) net = t.net * scale;
else if (fin(t.in) && fin(t.out)) { net = (t.in - t.out) * scale; kind = 'derived-in-minus-out';}
else if (t.net!== undefined || t.in!== undefined || t.out!== undefined)
issues.push(`tier-${k}-non-numeric`);
let ratio = null;
if (t.ratio!== undefined && t.ratio!== null) {
if (!fin(t.ratio) || Math.abs(t.ratio) > 1) issues.push(`tier-${k}-ratio-out-of-range`);
else ratio = t.ratio;
}
if (net!== null && Math.abs(net) > MAX_ABS_YUAN) { issues.push(`tier-${k}-absurd`); net = null;}
if (net!== null && ratio!== null && Math.sign(net)!== Math.sign(ratio))
issues.push(`tier-${k}-ratio-sign-mismatch`);
if (net!== null || ratio!== null)
out.tiers[k] = {netYuan: net, ratio, kind: net === null? null: kind, missing: net === null};
}
// 厂商主力
let vendorMain = null, mainRatio = null;
if (rec.mainNet!== undefined && rec.mainNet!== null) {
if (!fin(rec.mainNet) || Math.abs(rec.mainNet * scale) > MAX_ABS_YUAN)
issues.push('main-non-numeric');
else vendorMain = rec.mainNet * scale;
}
if (rec.mainRatio!== undefined && rec.mainRatio!== null) {
if (!fin(rec.mainRatio) || Math.abs(rec.mainRatio) > 1) issues.push('main-ratio-out-of-range');
else mainRatio = rec.mainRatio;
}
if (vendorMain!== null && mainRatio!== null &&
Math.sign(vendorMain)!== Math.sign(mainRatio)) issues.push('main-ratio-sign-mismatch');

const xl = out.tiers.xlarge.netYuan, lg = out.tiers.large.netYuan;
// 新浪型缺口：有主力+超大、无大单时大单派生（标注 derived，不冒充厂商档）
if (lg === null && vendorMain!== null && xl!== null) {
out.tiers.large = {netYuan: vendorMain - xl, ratio: null,
kind: 'derived-main-minus-xlarge', missing: false};
}
// 大单若由主力反推则 xl+lg 恒等循环,不可作复算证据;其余
// (厂商净额、富途 in-out 派生)均可求和。
const derivedMain = (xl!== null && out.tiers.large.netYuan!== null &&
out.tiers.large.kind!== 'derived-main-minus-xlarge')
? xl + out.tiers.large.netYuan: null;

// 恒等式复算：厂商主力 vs 超大+大（两档均为厂商值时才可复算）
if (vendorMain!== null && derivedMain!== null)
out.checks.mainSumOk = close(vendorMain, derivedMain);
// 四档平衡：净额合计≈0（仅四档齐全且均为厂商/派生净额时）
const nets = TIER_KEYS.map(k => out.tiers[k].netYuan);
if (nets.every(v => v!== null)) {
const sumAbs = nets.reduce((s, v) => s + Math.abs(v), 0);
out.checks.balanceOk = Math.abs(nets.reduce((s, v) => s + v, 0)) <=
Math.max(10000, sumAbs * 0.02);
}
// 占比分母校验
const turnover = fin(rec.turnoverYuan) && rec.turnoverYuan > 0? rec.turnoverYuan: null;
if (rec.turnoverYuan!== undefined && rec.turnoverYuan!== null && turnover === null)
issues.push('turnover-invalid');
const ratioPairs = [...TIER_KEYS.map(k => [out.tiers[k].netYuan, out.tiers[k].ratio]),
[vendorMain, mainRatio]].filter(([n, r]) => n!== null && r!== null && r!== 0);
if (turnover!== null) {
out.denominator = {turnoverYuan: turnover, source: 'declared', impliedYuan: null};
if (ratioPairs.length)
out.checks.ratioDenominatorOk = ratioPairs.every(([n, r]) =>
Math.abs(r - n / turnover) <= Math.max(0.002, Math.abs(n / turnover) * 0.02));
} else if (ratioPairs.length >= 2) {
const implied = ratioPairs.map(([n, r]) => n / r);
const med = [...implied].sort((a, b) => a - b)[implied.length >> 1];
out.denominator = {turnoverYuan: null, source: 'implied-from-ratios', impliedYuan: med};
out.checks.ratioDenominatorOk = med > 0 &&
implied.every(v => v > 0 && Math.abs(v - med) / med <= 0.02);
} else if (ratioPairs.length === 1) {
// 单档反推无交叉证据：分母未复算，null 如实，不升级
out.denominator = {turnoverYuan: null, source: 'implied-single-unverified',
impliedYuan: ratioPairs[0][0] / ratioPairs[0][1]};
}
// 占比合计：四档占比≈0 且主力占比≈超大+大占比（齐全时）
const ratios = TIER_KEYS.map(k => out.tiers[k].ratio);
if (ratios.every(v => v!== null)) {
let ok = Math.abs(ratios.reduce((s, v) => s + v, 0)) <= 0.005;
if (mainRatio!== null)
ok = ok && Math.abs(mainRatio - ratios[0] - ratios[1]) <= 0.005;
out.checks.ratioSumOk = ok;
}

out.missingTiers = TIER_KEYS.filter(k => out.tiers[k].missing);
const conflict = Object.is(out.checks.mainSumOk, false) ||
Object.is(out.checks.balanceOk, false) ||
Object.is(out.checks.ratioDenominatorOk, false) ||
Object.is(out.checks.ratioSumOk, false) ||
issues.some(i => i.endsWith('sign-mismatch'));
if (Object.is(out.checks.mainSumOk, false)) issues.push('main-sum-conflict');
if (Object.is(out.checks.balanceOk, false)) issues.push('tier-balance-conflict');
if (Object.is(out.checks.ratioDenominatorOk, false)) issues.push('ratio-denominator-conflict');
if (Object.is(out.checks.ratioSumOk, false)) issues.push('ratio-sum-conflict');

// 主力取值：冲突时不挑赢家，两值并列保留、netYuan 置 null 未判定
out.main = {netYuan: null, ratio: mainRatio, kind: null,
vendorNetYuan: vendorMain, derivedNetYuan: derivedMain};
if (!conflict) {
if (vendorMain!== null) {
out.main.netYuan = vendorMain;
out.main.kind = derivedMain!== null? 'vendor-calculated-checked': 'vendor-calculated';
} else if (derivedMain!== null) {
out.main.netYuan = derivedMain; out.main.kind = 'derived-xlarge-plus-large';
}
if (out.main.netYuan!== null && out.main.ratio === null &&
out.tiers.xlarge.ratio!== null && out.tiers.large.ratio!== null)
out.main.ratio = out.tiers.xlarge.ratio + out.tiers.large.ratio;
}
out.issues = issues;
if (issues.some(i => i.includes('malformed') || i.includes('non-numeric') ||
i.includes('out-of-range') || i.includes('absurd') || i === 'turnover-invalid'))
out.status = 'invalid';
else if (conflict || out.main.netYuan === null) {
out.status = 'undecided';
if (out.main.netYuan === null &&!conflict) issues.push('main-undeterminable');
} else if (out.missingTiers.length || out.checks.ratioDenominatorOk === null &&
ratioPairs.length) out.status = 'partial';
out.verdict = (out.status === 'ok' || out.status === 'partial')? 'usable': 'undecided';
out.usable = out.verdict === 'usable';
if (!out.usable) out.main.netYuan = out.status === 'invalid'? null: out.main.netYuan;
return out;
}

// 既有解析器输出 -> 输入记录（桥接，不重复解析逻辑）
export function fromSinaFundFlow(parsed) {
if (!parsed || parsed.status!== 'ok') return null;
return {source: 'sina', code: parsed.code, granularity: 'daily',
date: parsed.date, time: null, unit: 'yuan', semantics: 'daily-total',
mainNet: parsed.netAmountYuan, mainRatio: parsed.netRatio,
tiers: {xlarge: {net: parsed.r0NetYuan, ratio: parsed.r0Ratio}},
fetchedAt: parsed.fetchedAt?? null};
}
export function fromMinuteFundFlow(parsed) {
if (!parsed || parsed.status!== 'ok' ||!parsed.latest) return null;
const p = parsed.latest;
return {source: 'eastmoney', code: parsed.code, granularity: 'minute',
date: p.date, time: p.time, unit: 'yuan', semantics: 'cumulative',
mainNet: p.mainNetYuan,
tiers: {xlarge: {net: p.xlargeNetYuan}, large: {net: p.largeNetYuan},
medium: {net: p.mediumNetYuan}, small: {net: p.smallNetYuan}}};
}

// 多源批次：按粒度严格分组；冲突只在同粒度同日（分钟/实时同刻）内判定；
// 跨粒度永不合并、永不互相印证。expectedSources 缺席如实列 missing，
// 不填零、不以他源顶替。共识只给区间不造合并值。
export function normalizeMainFlowBatch(records, {code, date, expectedSources} = {}) {
const list = Array.isArray(records)? records: [];
const normalized = list.map(normalizeMainFlow);
const groups = Object.fromEntries(MAIN_FLOW_GRANULARITIES.map(g =>
[g, {granularity: g, records: [], agreement: null, mainRangeYuan: null,
conflicts: [], missingSources: []}]));
const rejected = [];
for (const r of normalized) {
if ((code && r.code!== code) || (date && r.date!== date) ||
r.status === 'invalid' || r.status === 'missing') { rejected.push(r); continue;}
groups[r.granularity].records.push(r);
}
for (const g of Object.values(groups)) {
const present = new Set(g.records.map(r => r.source));
if (Array.isArray(expectedSources))
g.missingSources = expectedSources.filter(s =>!present.has(s));
// 同源重复记录（同粒度同刻两条）本身即冲突，不静默取一
const seen = new Map();
for (const r of g.records) {
const key = `${r.code}|${r.source}|${r.date}|${r.time?? ''}`;
if (seen.has(key)) g.conflicts.push({type: 'duplicate-source', source: r.source});
seen.set(key, r);
}
// 可比集合：同日，且分钟/实时须同刻（异刻为不同时点快照，不可比）
const usable = g.records.filter(r => r.usable);
const byMoment = new Map();
for (const r of usable) {
const key = `${r.code}|${r.semantics}|${r.date}|${r.time?? ''}`;
byMoment.set(key, [...(byMoment.get(key)?? []), r]);
}
let compared = 0;
for (const sameMoment of byMoment.values()) {
if (sameMoment.length < 2) continue;
compared++;
const mains = sameMoment.map(r => r.main.netYuan);
const lo = Math.min(...mains), hi = Math.max(...mains);
if (Math.sign(lo)!== Math.sign(hi) && lo!== 0 && hi!== 0)
g.conflicts.push({type: 'main-sign-conflict',
sources: sameMoment.map(r => r.source), valuesYuan: mains});
else if (!close(lo, hi, 0.2, 100000))
g.conflicts.push({type: 'main-magnitude-conflict',
sources: sameMoment.map(r => r.source), valuesYuan: mains});
else g.mainRangeYuan = {minYuan: lo, maxYuan: hi,
note: '跨源阈值不同,仅区间共识,不造合并值'};
}
g.agreement = g.conflicts.length? 'conflict'
: compared? 'agree': (usable.length? 'single-source-unverified': 'none');
if (g.conflicts.length) {
g.mainRangeYuan = null;
for (const r of g.records) { r.verdict = 'undecided'; r.usable = false;}
}
}
const anyUsable = Object.values(groups).some(g => g.records.some(r => r.usable));
const anyConflict = Object.values(groups).some(g => g.conflicts.length);
return {status: anyConflict? 'undecided': anyUsable? 'ok': 'missing',
verdict: anyConflict ||!anyUsable? 'undecided': 'usable',
code: code?? null, date: date?? null, groups, rejected,
note: '日级/分钟/实时严格分离:跨粒度不合并、不互证;冲突与缺失未判定,不挑赢家'};
}
export {TIER_LABEL as MAIN_FLOW_TIER_LABEL};
