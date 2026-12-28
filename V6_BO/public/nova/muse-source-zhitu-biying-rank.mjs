// 智兔/必盈主力排名同上游去重适配（行情源任务17，2026-12-19）。
// 隔离新文件：不取数、不联网、不保存 token/licence、不接正式入口、
// 不改字段路由注册表、不喂 muse-source-mainflow（其来源表无此二源，
// 直喂会被判 unknown-source）。主工程集成前须先完成下述口径对账。
//
// 公开文档核查结论（未用本人凭据实测，如实标注）：
// 1) 同上游/同数据集转售：两家路径分类法逐字相同——智兔
//    api.zhituapi.com/higg/zljlr?token=（主力净流入额排名）、
//    /higg/zljlrl（主力净流入率排名）；必盈 api.biyingapi.com
//    同为 higg/hijg/hicw/hizj 等模块前缀、dm/mc/wzdm 等字段缩写、
//    licence 置于路径尾段。仅域名与鉴权位置不同。故两家只能算
//    一个 upstreamFamily、一票：禁止并行重复取数、禁止互相印证
//    充当双源共识、禁止在主力批次里算两个来源。原始上游厂商
//    未披露，不得声称与东财/新浪/富途同源或独立已证——只能说
//    两家彼此同源，与既有源的关系待对账。必盈 higg/jlr 已有
//    公开字段表（t/mc/dm/zxj/zdf/hsl/lczj/lrzj/jlr/jlrl，
//    jlrl 标 %，且明示为截断榜单非全市场清单），与智兔同族
//    路径互证；但主力榜 zljlr/zljlrl 的字段表未见公开原文，
//    值字段名与率单位仍须实测声明，适配层不猜。
// 2) 主力口径未公开：公开文档未明示主力定义（超大+大？单笔
//    阈值多少？）、金额单位（元/万元）、净流入率分母（成交额/
//    流通市值）、榜单粒度与更新时点、榜单截断长度。故按字段
//    路由主力门禁（定义+单位+粒度齐全才接受）本源当前必然
//    不通过：只登记 candidate-pending-caliber，usable=false，
//    不进信号、不冒充主力净流入。补齐路径：本人凭据实测后与
//    东财四档同日对账，确定单位/分母/阈值并留证据，再由主
//    工程决定是否登记路由。
// 3) 排名榜单 ≠ 个股主力值：榜单只给相对顺序与截断内数值；
//    不在榜 ≠ 净流入为零、≠ 净流出，缺席一律 null 未判定，
//    绝不填零、绝不以榜外推算。额榜（zljlr）与率榜（zljlrl）
//    是两种排序，禁止混榜/互换；净流入榜（jlr/jlrl）不是主力
//    榜，禁止冒充主力。无日期的榜单禁止当今日榜使用。
// 4) 演示凭据（智兔公开测试 token、必盈示例 licence）仅限
//    演示/单股验证，适配层直接拒绝其进入正式取数计划；真实
//    凭据只经请求构造注入，禁止写进代码/日志/前端。
import {payloadRejection, simulatedMarker} from './muse-wiring-state.mjs';

export const ZHITU_BIYING_UPSTREAM_FAMILY = 'zhitu-biying-higg-undisclosed';
export const ZHITU_BIYING_VENDORS = Object.freeze({
  zhitu: Object.freeze({id: 'zhitu', label: '智兔数服',
    host: 'api.zhituapi.com', authPlacement: 'query-token',
    upstreamFamily: ZHITU_BIYING_UPSTREAM_FAMILY, independence: 'same-upstream'}),
  biying: Object.freeze({id: 'biying', label: '必盈API',
    host: 'api.biyingapi.com', authPlacement: 'path-licence',
    upstreamFamily: ZHITU_BIYING_UPSTREAM_FAMILY, independence: 'same-upstream'}),
});
// 仅主力榜两条；jlr/jlrl 为净流入榜，登记在此只为防冒充识别。
export const ZHITU_BIYING_RANK_ENDPOINTS = Object.freeze({
  'main-amount': Object.freeze({path: 'higg/zljlr', label: '主力净流入额排名',
    metric: 'mainNetAmount', isMainForce: true}),
  'main-ratio': Object.freeze({path: 'higg/zljlrl', label: '主力净流入率排名',
    metric: 'mainNetRatio', isMainForce: true}),
  'net-amount': Object.freeze({path: 'higg/jlr', label: '净流入额排名',
    metric: 'netAmount', isMainForce: false}),
  'net-ratio': Object.freeze({path: 'higg/jlrl', label: '净流入率排名',
    metric: 'netRatio', isMainForce: false}),
});
const DEMO_CREDENTIALS = new Set(['ZHITU_TOKEN_LIMIT_TEST', 'biyinglicence']);
const fin = v => typeof v === 'number' && Number.isFinite(v);
const dateOk = s => typeof s === 'string' &&
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s) &&
  new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

// 路由主力门禁形状的能力描述：口径未对账前 caliberExplicit=false，
// mainForceGate 必然拒绝（见测试跨文件核对）。对账证据齐全才翻转。
export function zhituBiyingMainForceCapability(reconciliation = null) {
  const r = reconciliation ?? {};
  const explicit = typeof r.definition === 'string' && r.definition.length > 0 &&
    (r.unit === 'yuan' || r.unit === 'wan-yuan') &&
    typeof r.ratioDenominator === 'string' && r.ratioDenominator.length > 0 &&
    typeof r.granularity === 'string' && r.granularity.length > 0 &&
    typeof r.reconciledAgainst === 'string' && r.reconciledAgainst.length > 0 &&
    dateOk(r.reconciledOn);
  return Object.freeze({
    role: explicit ? 'crosscheck-only' : 'candidate-pending-caliber',
    kind: 'vendor-calculated',
    caliberExplicit: explicit,
    definition: explicit ? r.definition : null,
    unit: explicit ? r.unit : null,
    granularity: explicit ? r.granularity : null,
    upstreamFamily: ZHITU_BIYING_UPSTREAM_FAMILY,
    independent: false,
    note: explicit
      ? '智兔/必盈同上游一票;口径已经对账,仍只作排名交叉校验不作个股主力主源'
      : '智兔/必盈同上游一票;主力定义/单位/率分母/粒度未公开未对账,不进主力路由',
  });
}

// 同上游去重：候选源 id 列表 -> 保留/丢弃与独立票数。
// 智兔与必盈同族只留先到（或 preferred 指定）一家，被丢弃者
// 标 same-upstream-channel，不计独立备份、不计共识票。
export function dedupeZhituBiyingCandidates(candidateIds, {preferred = null} = {}) {
  const ids = Array.isArray(candidateIds) ? candidateIds : [];
  const ordered = preferred && ids.includes(preferred)
    ? [preferred, ...ids.filter(id => id !== preferred)] : [...ids];
  const kept = [], dropped = [], seenFamilies = new Map();
  for (const id of ordered) {
    const family = ZHITU_BIYING_VENDORS[id]?.upstreamFamily ?? null;
    if (family && seenFamilies.has(family)) {
      dropped.push({id, reason: 'same-upstream-channel-not-parallel',
        keptInstead: seenFamilies.get(family), upstreamFamily: family,
        independent: false});
      continue;
    }
    if (family) seenFamilies.set(family, id);
    kept.push(id);
  }
  return {kept, dropped,
    independentVotes: kept.length,
    note: '智兔与必盈同上游只计一票,互证无效;其余源按各自家族另计'};
}

// 请求计划（不发请求、不回显凭据）：演示凭据拒绝，真实凭据
// 只报放置位置与脱敏模板，防 token/licence 进日志与前端。
export function planZhituBiyingRankRequest(vendor, endpointKind, credential) {
  const v = ZHITU_BIYING_VENDORS[vendor];
  const ep = ZHITU_BIYING_RANK_ENDPOINTS[endpointKind];
  if (!v) return {status: 'invalid', usable: false, note: 'zhitu-biying-vendor-unknown'};
  if (!ep) return {status: 'invalid', usable: false, note: 'zhitu-biying-endpoint-unknown'};
  if (!ep.isMainForce)
    return {status: 'invalid', usable: false,
      note: 'net-inflow-rank-is-not-main-force-rank', endpoint: ep.path};
  if (typeof credential !== 'string' || credential.length === 0)
    return {status: 'undetermined', usable: false, note: 'credential-missing-not-fetched'};
  if (DEMO_CREDENTIALS.has(credential))
    return {status: 'invalid', usable: false, note: 'demo-credential-not-for-production'};
  return {status: 'ok', usable: false, // 计划可用≠数据可用,口径未对账仍不进信号
    vendor: v.id, upstreamFamily: v.upstreamFamily, independent: false,
    endpoint: ep.path, authPlacement: v.authPlacement,
    urlTemplate: v.authPlacement === 'query-token'
      ? `https://${v.host}/${ep.path}?token=<redacted>`
      : `https://${v.host}/${ep.path}/<redacted>`,
    note: 'credential-redacted;同上游两家只取一家,禁止并行双取'};
}

// 榜单归一。输入 rows 为已取回的原始行数组（或含 list/data 的对象），
// 字段键须由调用方按实测返回显式声明（valueKey 必填，不猜字段名）；
// 代码键默认 dm、名称键默认 mc（两家公开文档字段缩写）。
// options: {vendor, endpointKind, date, valueKey, unitDeclared,
// ratioUnitDeclared:'fraction'|'percent'|null, reconciliation}
// 输出恒带 usable=false，除非 reconciliation 证据齐全且单位已声明；
// 即便可用也只是排名证据（kind=vendor-calculated-rank），不是
// 个股主力记录，不得直喂 mainflow 归一层冒充四档主力。
export function normalizeZhituBiyingRank(payload, options = {}) {
  const {vendor, endpointKind, date, valueKey,
    unitDeclared = null, ratioUnitDeclared = null,
    reconciliation = null} = options;
  const base = {vendor: vendor ?? null, endpointKind: endpointKind ?? null,
    upstreamFamily: ZHITU_BIYING_UPSTREAM_FAMILY, independent: false,
    kind: 'vendor-calculated-rank', date: date ?? null,
    rows: [], issues: []};
  const fail = (status, issue) => ({...base, status, usable: false,
    verdict: 'undecided', issues: [...base.issues, issue]});
  const v = ZHITU_BIYING_VENDORS[vendor];
  if (!v) return fail('invalid', 'vendor-unknown');
  const ep = ZHITU_BIYING_RANK_ENDPOINTS[endpointKind];
  if (!ep) return fail('invalid', 'endpoint-unknown');
  if (!ep.isMainForce) return fail('invalid', 'net-inflow-rank-is-not-main-force-rank');
  if (!dateOk(date)) return fail('undetermined', 'rank-date-missing-or-invalid-not-today');
  if (typeof valueKey !== 'string' || !valueKey)
    return fail('undetermined', 'value-field-key-undeclared-not-guessed');
  if (payload == null) return fail('missing', 'no-payload');
  if (typeof payload === 'object' &&
      (payloadRejection(payload) || simulatedMarker(payload)))
    return fail('invalid', 'payload-rejected');
  const list = Array.isArray(payload) ? payload
    : Array.isArray(payload.list) ? payload.list
    : Array.isArray(payload.data) ? payload.data : null;
  if (!list) return fail('invalid', 'rank-list-not-array');
  if (list.length === 0) return fail('missing', 'rank-list-empty-not-zero-filled');

  const isRatio = ep.metric === 'mainNetRatio';
  const issues = [];
  const rows = [], seenCodes = new Set();
  let prevValue = null, monotonic = true;
  for (const [i, raw] of list.entries()) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
        payloadRejection(raw) || simulatedMarker(raw)) {
      issues.push(`row-${i}-rejected`); continue;
    }
    const code = typeof raw.dm === 'string' ? raw.dm.trim() : '';
    if (!/^\d{6}$/.test(code)) { issues.push(`row-${i}-bad-code`); continue; }
    if (seenCodes.has(code)) { issues.push(`duplicate-code-${code}`); continue; }
    seenCodes.add(code);
    const value = raw[valueKey];
    if (!fin(value)) { issues.push(`row-${i}-value-non-numeric-not-zero-filled`); continue; }
    if (prevValue !== null && value > prevValue) monotonic = false;
    prevValue = value;
    // 单位未声明只保留 raw，换算值一律 null，防元/万元差一万倍、
    // 率的小数/百分值差一百倍。
    let netYuan = null, ratio = null;
    if (isRatio) {
      if (ratioUnitDeclared === 'fraction' && Math.abs(value) <= 1) ratio = value;
      else if (ratioUnitDeclared === 'percent' && Math.abs(value) <= 100) ratio = value / 100;
      else if (ratioUnitDeclared) issues.push(`row-${i}-ratio-out-of-declared-range`);
    } else if (unitDeclared === 'yuan') netYuan = value;
    else if (unitDeclared === 'wan-yuan') netYuan = value * 10000;
    rows.push({rank: rows.length + 1, code,
      name: typeof raw.mc === 'string' ? raw.mc : null,
      rawValue: value, netYuan, ratio});
  }
  if (!monotonic) issues.push('rank-not-monotonic-descending');
  if (rows.length === 0)
    return {...base, status: 'invalid', usable: false, verdict: 'undecided',
      issues: [...issues, 'no-valid-rank-rows']};
  const cap = zhituBiyingMainForceCapability(reconciliation);
  const unitReady = isRatio ? ratioUnitDeclared != null : unitDeclared != null;
  const usable = cap.caliberExplicit && unitReady && issues.length === 0;
  return {...base, status: issues.length ? 'partial' : 'ok',
    usable, verdict: usable ? 'usable-rank-evidence' : 'undecided',
    metric: ep.metric, endpoint: ep.path, rows, issues,
    caliber: cap,
    note: usable
      ? '排名证据可用(同上游一票);不在榜个股仍为null,不得填零或推算主力'
      : '口径未对账或单位未声明:仅登记榜单结构,不进信号、不冒充个股主力'};
}

// 两家榜单合并核对：同上游一致也不增加独立票数；不一致说明
// 版本/时点漂移，整组未判定，不挑赢家、不平均。异日/异榜
// （额榜对率榜）禁止合并。
export function mergeZhituBiyingRankEvidence(a, b) {
  const bad = note => ({status: 'undecided', usable: false,
    independentVotes: 1, upstreamFamily: ZHITU_BIYING_UPSTREAM_FAMILY, note});
  if (!a || !b || !Array.isArray(a.rows) || !Array.isArray(b.rows))
    return bad('rank-evidence-missing');
  if (a.endpointKind !== b.endpointKind)
    return bad('amount-rank-and-ratio-rank-not-mergeable');
  if (a.date !== b.date) return bad('rank-date-mismatch-not-mergeable');
  const byCode = new Map(b.rows.map(r => [r.code, r.rawValue]));
  const conflicts = [];
  for (const r of a.rows) {
    if (!byCode.has(r.code)) continue;
    const other = byCode.get(r.code);
    const tol = Math.max(1, Math.max(Math.abs(r.rawValue), Math.abs(other)) * 0.001);
    if (Math.abs(r.rawValue - other) > tol)
      conflicts.push({code: r.code, values: [r.rawValue, other]});
  }
  if (conflicts.length)
    return {...bad('same-upstream-rank-values-diverge-version-or-time-skew'),
      conflicts};
  return {status: 'ok', usable: a.usable === true && b.usable === true,
    independentVotes: 1, upstreamFamily: ZHITU_BIYING_UPSTREAM_FAMILY,
    sameUpstreamAgreement: true,
    note: '两家一致仅证明同上游自洽,不构成双源独立印证,只计一票'};
}

// 个股查榜：不在榜返回 null 语义，严禁解读为零流入/净流出。
export function lookupZhituBiyingRank(normalized, code) {
  if (!normalized || !Array.isArray(normalized.rows))
    return {status: 'undetermined', code: code ?? null, rank: null,
      rawValue: null, netYuan: null, ratio: null,
      note: 'rank-unavailable-not-zero'};
  const hit = normalized.rows.find(r => r.code === code);
  if (!hit)
    return {status: 'not-in-rank', code, rank: null, rawValue: null,
      netYuan: null, ratio: null,
      note: '不在截断榜单内:主力未知,不是零、不是净流出,不得填零'};
  return {status: 'in-rank', code, rank: hit.rank, rawValue: hit.rawValue,
    netYuan: hit.netYuan, ratio: hit.ratio,
    usable: normalized.usable === true,
    note: '榜内排名证据;口径未对账时不可作个股主力值使用'};
}
