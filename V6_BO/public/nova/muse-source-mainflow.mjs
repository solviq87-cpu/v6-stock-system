// 主力资金跨源归一层（开发13/15；2026-12-19 三源整合）。只补归一
// 缺口，不重复解析：
// - 东财四档：clist f62/f66/f72/f78/f84（元、占比%）与 fflow 日/分钟
//   （元、占比%），经 fromEastmoney* 桥接；全市场 fs 只含沪深，
//   北交所 secid 未核实（见下北交所守卫）；
// - 腾讯 zljlr：getBoardRankList 当日累计主力合计（万元），只有
//   合计一档、无四档，阈值仅第三方假设未证实，经
//   fromTencentZljlrRow 桥接；北交所恒填 0 必须置空；
// - 新浪 MoneyFlow 日级：muse-fund-flow.mjs 已解析（四档合计与 r0，
//   余项派生，见 sina 口径注）；北交所旧码仅 stale 证据、新码未验；
// - muse-minute-fund-flow.mjs 已解析东财分钟候选（授权未定）。
// 三源口径不同（caliber 字段区分）：跨口径只比方向，量级差登记
// 为口径差不判冲突、不造合并值、不混加合计（aggregateMainFlow
// 按口径分组，grandTotalYuan 恒 null）。北交所（920 现行/43/83/
// 87/88 旧码）在三源均无已验证覆盖：默认未判定置空、原值只进
// rawExcluded 审计，绝不以 0 或他源值混算；覆盖实测后调用方须
// 显式 coverageVerified:true 才放行。市场由代码段/显式 market
// 双证（muse-code-normalize），冲突 invalid、未知段未判定。
// 本层输入为各源（东财四档/腾讯 zljlr/新浪日级/富途/通达信），
// 输出统一四档结构。红线：
// 1) 新浪按原 r0，其余按支持的超大+大复算，厂商主力与分档冲突时未判定，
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
import {normalizeStockCode} from './muse-code-normalize.mjs';
import {sinaDailyEvidence,validSinaIdentity} from './muse-fund-flow.mjs';

// caliber 为口径标识：同 caliber 才可比量级/同组求和，跨 caliber
// 只比方向。coverage 为已验证覆盖范围（北交所三源均未验证）。
export const MAIN_FLOW_SOURCES = Object.freeze({
eastmoney: {label: '东方财富', caliber: 'eastmoney-4tier',
tiers: ['xlarge', 'large', 'medium', 'small'], coverage: 'sh-sz-only-verified',
note: '四档+主力，厂商按单大小分档（超大>=100万/大20-100万/中4-20万/小<4万，厂商口径）；clist 全市场 fs 不含北交所、北交所 secid 未核实'},
tencent: {label: '腾讯 zljlr', caliber: 'tencent-zljlr-total',
tiers: [], coverage: 'sh-sz-only-verified',
note: 'getBoardRankList 当日累计主力合计（万元），只有合计无四档；阈值（单笔>=20万元或>=6万股）仅第三方假设未证实；北交所恒填0必须置空；分页非同刻须逐行时刻'},
sina: {label: '新浪 MoneyFlow', caliber: 'sina-moneyflow-daily',
tiers: ['xlarge'], coverage: 'sh-sz-only-verified',
note: '新浪日级主力为 r0，netamount 为全部四档，不认定收盘终态；北交所旧码 stale、新码未验'},
futu: {label: '富途', caliber: 'futu-4tier',
tiers: ['xlarge', 'large', 'medium', 'small'], coverage: 'sh-sz-only-verified',
note: '资金分布四档流入/流出，净额多为 in-out 派生，阈值与东财不同'},
tdx: {label: '通达信', caliber: 'tdx-4tier',
tiers: ['xlarge', 'large', 'medium', 'small'], coverage: 'sh-sz-only-verified',
note: '四档可用性随接口而定，缺档如实 missing，阈值为通达信口径'},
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
market: null, legacyBse: false,
caliber: Object.hasOwn(MAIN_FLOW_SOURCES, rec?.source ?? '')
? MAIN_FLOW_SOURCES[rec.source].caliber : null,
coverage: Object.hasOwn(MAIN_FLOW_SOURCES, rec?.source ?? '')
? MAIN_FLOW_SOURCES[rec.source].coverage : null,
sourceLabel: Object.hasOwn(MAIN_FLOW_SOURCES, rec?.source ?? '')
? MAIN_FLOW_SOURCES[rec.source].label : null,
granularity: rec?.granularity?? null, date: rec?.date?? null,
time: rec?.time?? null, semantics: null,
kind: 'vendor-calculated',
definition: rec?.source === 'sina' ? MAIN_FLOW_SOURCES.sina.note
: '主力净流入=超大单净流入+大单净流入(厂商按成交单大小分档计算,非交易所原生/非账户身份;各厂商分档阈值不同)',
tiers: Object.fromEntries(TIER_KEYS.map(k => [k, emptyTier()])),
main: {netYuan: null, ratio: null, kind: null, vendorNetYuan: null, derivedNetYuan: null},
denominator: {turnoverYuan: null, source: null, impliedYuan: null},
checks: {mainSumOk: null, balanceOk: null, ratioDenominatorOk: null, ratioSumOk: null},
missingTiers: [...TIER_KEYS], issues: [], fetchedAt: rec?.fetchedAt?? null,
rawExcluded: null,...extra};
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
(rec.granularity === 'daily' && semantics!== 'daily-total') ||
(rec.granularity !== 'daily' && semantics === 'daily-total'))
issues.push('bad-semantics'); // batch91: 分钟/实时不得自称日级合计
// 市场双证：显式 market 与代码段冲突 invalid；未知段不猜，
// 后续未判定（无法排除北交所/指数/基金，不得混算）。
let market = null, legacyBse = false, marketUnknown = false;
if (/^\d{6}$/.test(rec.code?? '')) {
const nc = normalizeStockCode(rec.code,
rec.market!= null? {market: rec.market}: {});
if (nc.status === 'ok') { market = nc.market; legacyBse = nc.legacy;}
else if (nc.status === 'unknown') marketUnknown = true;
else issues.push('market-code-conflict');
}
// 口径外档位拒绝：腾讯 zljlr 无四档（hsfundtab 四档是另一口径，
// 不得塞入）、新浪只有 r0（r1/r2 不得冒充大/中单）。
const allowedTiers = Object.hasOwn(MAIN_FLOW_SOURCES, rec.source ?? '')
? MAIN_FLOW_SOURCES[rec.source].tiers : undefined;
if (allowedTiers && rec.tiers && typeof rec.tiers === 'object')
for (const k of TIER_KEYS)
if (rec.tiers[k]!= null &&!allowedTiers.includes(k))
issues.push(`tier-${k}-not-in-source-caliber`);
if (issues.length) return envelope('invalid', rec,
{issues, semantics: semantics?? null, market, legacyBse});

const scale = rec.unit === 'wan-yuan'? 10000: 1;
const out = envelope('ok', rec, {semantics, market, legacyBse});
// 北交所守卫：三源覆盖均未验证（腾讯恒0/东财 fs 不含且 secid
// 未核/新浪旧码 stale），默认整条未判定置空，见文末剥离逻辑。
const bseUnverified = market === 'bj' && rec.coverageVerified!== true;
const tiersIn = (rec.tiers && typeof rec.tiers === 'object')? rec.tiers: {};
for (const k of TIER_KEYS) {
const t = tiersIn[k];
if (t == null) continue;
if (typeof t!== 'object') { issues.push(`tier-${k}-malformed`); continue;}
let net = null, kind = 'vendor-calculated';
if (fin(t.net)) net = t.net * scale;
else if (fin(t.in) && fin(t.out) && t.in >= 0 && t.out >= 0 &&
Math.abs(t.in * scale) <= MAX_ABS_YUAN &&
Math.abs(t.out * scale) <= MAX_ABS_YUAN) {
net = (t.in - t.out) * scale; kind = 'derived-in-minus-out';}
// batch91: 负流入/负流出派生净额为造数,不采信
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
// 新浪资金页的主力就是 r0，不能据此推断大单金额。
const sina = rec.source === 'sina' && rec.mainField === 'r0_net' && !rec.legacyOnly;
if (rec.source === 'sina') {
  // 原格式仅用于存量复核。usable 在旧格式只表示可回放，不构成信号资格。
  out.legacyOnly = !sina;
  out.signalEligible = false;
  out.mainField = sina ? 'r0_net' : 'netamount';
  out.definition = sina ? MAIN_FLOW_SOURCES.sina.note : '旧档四档合计，仅供回放，不能作为主力信号';
}
// 同一 r0 字段的两个副本不能按跨厂商容差比较。旧主力合计缺 r0 时也不能入信号。
if (sina && vendorMain!== null && vendorMain !== xl) out.checks.mainSumOk = false;
if (sina && mainRatio!== null && mainRatio !== out.tiers.xlarge.ratio) out.checks.ratioSumOk = false;
if (!sina && lg === null && vendorMain!== null && xl!== null) {
out.tiers.large = {netYuan: vendorMain - xl, ratio: null,
kind: rec.source === 'sina' ? 'derived-main-minus-r0-residual' : 'derived-main-minus-xlarge', missing: false};
}
// 大单若由主力反推则 xl+lg 恒等循环,不可作复算证据;其余
// (厂商净额、富途 in-out 派生)均可求和。
const derivedMain = (!sina && xl!== null && out.tiers.large.netYuan!== null &&
!String(out.tiers.large.kind).startsWith('derived-main-minus-'))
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
// r0 and the Sina main flow are the same observation. Do not cross-verify it against itself.
const denominatorTiers = sina && vendorMain !== null && mainRatio !== null ? [] : TIER_KEYS;
const ratioPairs = [...denominatorTiers.map(k => [out.tiers[k].netYuan, out.tiers[k].ratio]),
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
if (!sina && ratios.every(v => v!== null)) {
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
out.main = {netYuan: null, ratio: sina && conflict ? null : mainRatio, kind: null,
vendorNetYuan: vendorMain, derivedNetYuan: derivedMain};
if (!conflict) {
if (vendorMain!== null) {
out.main.netYuan = vendorMain;
out.main.kind = derivedMain!== null? 'vendor-calculated-checked': 'vendor-calculated';
} else if (derivedMain!== null) {
out.main.netYuan = derivedMain; out.main.kind = 'derived-xlarge-plus-large';
}
if (!sina && out.main.netYuan!== null && out.main.ratio === null &&
out.tiers.xlarge.ratio!== null && out.tiers.large.ratio!== null)
out.main.ratio = out.tiers.xlarge.ratio + out.tiers.large.ratio;
}
out.issues = issues;
if (issues.some(i => i.includes('malformed') || i.includes('non-numeric') ||
i.includes('out-of-range') || i.includes('absurd') || i === 'turnover-invalid' ||
i.includes('not-in-source-caliber')))
out.status = 'invalid';
else if (bseUnverified || marketUnknown) {
// 北交所/未知市场：原值剥离到 rawExcluded 审计，主力与档位
// 一律置空 missing，未判定不进任何合计/排序（腾讯恒0同此）。
out.status = 'undecided';
issues.push(bseUnverified? 'bse-mainflow-coverage-unverified'
: 'market-unknown-not-mixable');
if (bseUnverified && rec.source === 'tencent' && vendorMain === 0)
issues.push('bse-tencent-zljlr-constant-zero-excluded');
out.rawExcluded = {mainNetYuan: vendorMain, derivedNetYuan: derivedMain,
tiersNetYuan: Object.fromEntries(TIER_KEYS.map(k =>
[k, out.tiers[k].netYuan]))};
out.main = {netYuan: null, ratio: null, kind: null,
vendorNetYuan: null, derivedNetYuan: null};
for (const k of TIER_KEYS) out.tiers[k] = emptyTier();
out.missingTiers = [...TIER_KEYS];
} else if (conflict || out.main.netYuan === null) {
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
const daily = sinaDailyEvidence(parsed,parsed?.code,parsed?.date);
if (!daily) return null;
const legacyOnly = parsed.legacyOnly === true;
return {source: 'sina', code: daily.code, granularity: 'daily',
date: daily.date, time: null, unit: 'yuan', semantics: 'daily-total',
legacyOnly, signalEligible:false, mainField:legacyOnly ? 'netamount' : 'r0_net',
mainNet:legacyOnly ? daily.netAmountYuan : daily.r0NetYuan,
mainRatio:legacyOnly ? daily.netRatio : daily.r0Ratio,
netAmountYuan:daily.netAmountYuan, netRatio:daily.netRatio,
sourceTime:null,closeConfirmed:false,receipt:daily,
tiers:{xlarge:{net:daily.r0NetYuan,ratio:daily.r0Ratio}},
fetchedAt:daily.fetchedAt??null};
}
// 缓存也必须保持同股、同日、同口径。历史日级记录没有可升级为实时或收盘终态的时间戳。
export function verifiedSinaDailyRecord(record, code, date) {
const f = sinaDailyEvidence(record?.receipt, code, date);
return !!f && validSinaIdentity(record,code) && validSinaIdentity(record.supply,code) &&
  (record.price == null || record.price === f.close) && (record.close == null || record.close === f.close) &&
  record.code === code && record.date === date && record.source === 'sina' &&
  record.granularity === 'daily' && record.unit === 'yuan' && record.mainField === 'r0_net' &&
  record.legacyOnly === false && record.signalEligible === false && record.closeConfirmed === false &&
  record.sourceTime === null && record.at == null && record.supply?.asOf == null &&
  record.mainNet === f.r0NetYuan && record.mainRatio === f.r0Ratio &&
  record.tiers?.xlarge?.net === f.r0NetYuan && record.tiers?.xlarge?.ratio === f.r0Ratio &&
  record.netAmountYuan === f.netAmountYuan && record.netRatio === f.netRatio;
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
// 东财 clist 行（parseClistRow 输出）：金额元、占比为 % 须 /100
// 转小数。clist 为当日累计快照：默认 realtime/cumulative，调用方
// 须给 date+time（行内无时点，缺失即归一 invalid，不冒充日级；
// 收盘定版须显式 granularity:'daily' 且 time:null）。
export function fromEastmoneyClistRow(row, {date, time = null,
granularity = 'realtime', fetchedAt = null} = {}) {
if (!row || typeof row!== 'object' ||!row.code) return null;
const pct = v => fin(v)? v / 100: undefined;
const tier = (net, p) => fin(net)? {net, ratio: pct(p)}: undefined;
return {source: 'eastmoney', code: row.code, granularity, date,
time: granularity === 'daily'? null: time, unit: 'yuan',
semantics: granularity === 'daily'? 'daily-total': 'cumulative',
turnoverYuan: fin(row.amountYuan) && row.amountYuan > 0?
row.amountYuan: undefined,
mainNet: fin(row.mainNetYuan)? row.mainNetYuan: undefined,
mainRatio: pct(row.mainNetPct),
tiers: {xlarge: tier(row.superLargeNetYuan, row.superLargeNetPct),
large: tier(row.largeNetYuan, row.largeNetPct),
medium: tier(row.mediumNetYuan, row.mediumNetPct),
small: tier(row.smallNetYuan, row.smallNetPct)}, fetchedAt};
}
// 东财 fflow 行（parseFundFlow rows）：日行 time='YYYY-MM-DD'、
// 分钟行 time='YYYY-MM-DD HH:MM'，金额元、占比 % 须 /100。
// 粒度由行内时点形态决定，不由调用方改称。
export function fromEastmoneyFundFlowRow(row, code, {fetchedAt = null} = {}) {
if (!row || typeof row!== 'object' || typeof row.time!== 'string')
return null;
const m = /^(\d{4}-\d{2}-\d{2})(?: (\d{2}:\d{2}))?$/.exec(row.time);
if (!m) return null;
const pct = v => fin(v)? v / 100: undefined;
const tier = (net, p) => fin(net)? {net, ratio: pct(p)}: undefined;
return {source: 'eastmoney', code, granularity: m[2]? 'minute': 'daily',
date: m[1], time: m[2]?? null, unit: 'yuan',
semantics: m[2]? 'cumulative': 'daily-total',
mainNet: fin(row.mainNetYuan)? row.mainNetYuan: undefined,
mainRatio: pct(row.mainNetPct),
tiers: {xlarge: tier(row.superLargeNetYuan, row.superLargeNetPct),
large: tier(row.largeNetYuan, row.largeNetPct),
medium: tier(row.mediumNetYuan, row.mediumNetPct),
small: tier(row.smallNetYuan, row.smallNetPct)}, fetchedAt};
}
// 腾讯 zljlr 行：{code|dm, zljlr（万元）}，board_code='bjs' 为
// 北交所。当日累计合计、无四档无占比；分页非同刻，须逐行给
// date+time（缺时刻归一 invalid）。收盘定版须显式 daily。
// 北交所恒 0 不在此改值，由归一层守卫置空未判定。
export function fromTencentZljlrRow(row, {date, time = null,
granularity = 'realtime', fetchedAt = null} = {}) {
if (!row || typeof row!== 'object') return null;
const code = row.code?? row.dm;
if (!/^\d{6}$/.test(code?? '') ||!fin(row.zljlr)) return null;
return {source: 'tencent', code,
market: row.board_code === 'bjs'? 'bj': undefined,
granularity, date, time: granularity === 'daily'? null: time,
unit: 'wan-yuan',
semantics: granularity === 'daily'? 'daily-total': 'cumulative',
mainNet: row.zljlr, fetchedAt};
}

// 多源批次：按粒度严格分组；冲突只在同粒度同日（分钟/实时同刻）内判定；
// 跨粒度永不合并、永不互相印证。expectedSources 缺席如实列 missing，
// 不填零、不以他源顶替。共识只给区间不造合并值。
export function normalizeMainFlowBatch(records, {code, date, expectedSources} = {}) {
const list = Array.isArray(records)? records: [];
const normalized = list.map(normalizeMainFlow);
const groups = Object.fromEntries(MAIN_FLOW_GRANULARITIES.map(g =>
[g, {granularity: g, records: [], agreement: null, mainRangeYuan: null,
conflicts: [], caliberDifferences: [], missingSources: []}]));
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
let compared = 0, directionOnly = false;
for (const sameMoment of byMoment.values()) {
if (sameMoment.length < 2) continue;
compared++;
const mains = sameMoment.map(r => r.main.netYuan);
const lo = Math.min(...mains), hi = Math.max(...mains);
const sameCaliber = new Set(sameMoment.map(r => r.caliber)).size === 1;
// 跨口径（东财四档/腾讯 zljlr/新浪日级阈值与档位构成不同）
// 只比方向：符号相反仍冲突；量级差登记口径差，不判冲突、
// 不给区间共识、不造合并值。同口径才比量级。
if (Math.sign(lo)!== Math.sign(hi) && lo!== 0 && hi!== 0)
g.conflicts.push({type: 'main-sign-conflict',
sources: sameMoment.map(r => r.source), valuesYuan: mains});
else if (!sameCaliber) {
directionOnly = true;
g.caliberDifferences.push({sources: sameMoment.map(r => r.source),
calibers: sameMoment.map(r => r.caliber), valuesYuan: mains,
note: '跨口径仅方向一致,量级不可比不混算'});
} else if (!close(lo, hi, 0.2, 100000))
g.conflicts.push({type: 'main-magnitude-conflict',
sources: sameMoment.map(r => r.source), valuesYuan: mains});
else g.mainRangeYuan = {minYuan: lo, maxYuan: hi,
note: '同口径区间共识,不造合并值'};
}
g.agreement = g.conflicts.length? 'conflict'
: directionOnly? 'agree-direction-only'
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
note: '日级/分钟/实时严格分离:跨粒度不合并、不互证;跨口径只比方向;冲突与缺失未判定,不挑赢家'};
}

// 全市场/多股聚合：按口径分组求和，跨口径永不混加（东财四档
// 合计、腾讯 zljlr 合计、新浪日级合计各算各的，grandTotalYuan
// 恒 null）。北交所/未知市场/冲突/缺失一律排除并计数，覆盖
// 不全时 total 标 partial-coverage，不得称全市场主力。同口径
// 同股重复整组冲突、重复股全部排除不静默取一。expectedCodes
// 给定时逐口径核覆盖（未给则 complete=null 未核，不冒充全量）。
export function aggregateMainFlow(records, {granularity, date,
expectedCodes} = {}) {
const list = Array.isArray(records)? records: [];
const normalized = list.map(normalizeMainFlow);
const groups = new Map();
const excluded = {bse: [], marketUnknown: [], conflict: [],
invalidOrMissing: [], wrongGranularityOrDate: [], duplicate: []};
for (const r of normalized) {
if ((granularity && r.granularity!== granularity) ||
(date && r.date!== date)) {
excluded.wrongGranularityOrDate.push(r.code); continue;
}
if (r.status === 'invalid' || r.status === 'missing') {
excluded.invalidOrMissing.push(r.code); continue;
}
if (r.market === 'bj' &&!r.usable) { excluded.bse.push(r.code); continue;}
if (!r.market) { excluded.marketUnknown.push(r.code); continue;}
if (!r.usable || r.legacyOnly) { excluded.conflict.push(r.code); continue;}
const key = `${r.caliber}|${r.granularity}|${r.semantics}|${r.date}|${r.time?? ''}`; // batch91: 累计/增量/快照不混加
if (!groups.has(key)) groups.set(key, {caliber: r.caliber,
source: r.source, granularity: r.granularity, semantics: r.semantics,
date: r.date,
time: r.time, byCode: new Map(), duplicates: []});
const g = groups.get(key);
if (g.byCode.has(r.code)) g.duplicates.push(r.code);
else g.byCode.set(r.code, r);
}
const expected = Array.isArray(expectedCodes)?
[...new Set(expectedCodes.map(c =>
typeof c === 'string'? c: c?.code).filter(Boolean))]: null;
const outGroups = [...groups.values()].map(g => {
for (const code of g.duplicates) {
g.byCode.delete(code); excluded.duplicate.push(code);
}
const rows = [...g.byCode.values()];
const includedCodes = rows.map(r => r.code);
const missingCodes = expected?
expected.filter(c =>!includedCodes.includes(c)): null;
const byMarket = {};
for (const r of rows) {
byMarket[r.market]??= {count: 0, mainNetYuan: 0};
byMarket[r.market].count++;
byMarket[r.market].mainNetYuan += r.main.netYuan;
}
return {caliber: g.caliber, source: g.source,
granularity: g.granularity, semantics: g.semantics,
date: g.date, time: g.time,
count: rows.length, includedCodes,
totalMainNetYuan: rows.reduce((s, r) => s + r.main.netYuan, 0),
byMarket, duplicates: g.duplicates,
complete: expected? missingCodes.length === 0 &&
!g.duplicates.length: null,
missingCodes,
coverageNote: expected && missingCodes.length?
'partial-coverage:缺失/北交所未计入,不得称全市场主力'
: expected? 'expected-codes-covered'
: 'coverage-unverified:未给expectedCodes,不冒充全市场'};
});
return {status: outGroups.length? 'ok': 'missing',
granularity: granularity?? null, date: date?? null,
groups: outGroups, grandTotalYuan: null, excluded,
note: '按口径分组不混算:跨口径无总和;北交所缺失排除计数不填零'};
}
export {TIER_LABEL as MAIN_FLOW_TIER_LABEL};
