// 116攻坚：89缺失中内部账本策略22条公共底层组装
// （2026-12-19）。22条同源问题：内部账本/策略口径真值
// 分散在复盘/Radar/策略/学习/后端五组，宿主直供形状
// 不一、无统一入口、跨号对账缺失。本模块只做组装层：
// ①统一宿主直供入口 hostSupplyById，信封过判定真源
// payloadRejection，拒绝/模拟/敏感声明整条不供；
// ②可由计数确定派生的字段（比率百分数、因子加权总分）
// 在 claimed 缺失时派生并标注 derivedFields，宿主已报
// 值不覆盖、与复算不符由提取器判冲突；
// ③跨号对账：C37×REVIEW09 同批次分母/入选、
// REVIEW11×R15×R17 同 strategyId、EV02×EV03 同 code/day、
// EV10 计数守恒，不一致整组降级不取其一；
// ④逐号 dispatchP1a 实派裁决：candidate-complete（ready
// +fetched+无外部剩余+对账通过，待中央销账）/last-step/
// external-blocked（缺内部账本供给，逐条解除条件）/
// conflict。公开行情不得反推内部账本，阈值 spec 不自创，
// 不自产账本真值。116与326交集0，326剩余不在此改；
// acceptance 恒 not-formally-accepted，签收新增恒0。
// 本地源 #1149，未推送未部署。
import { payloadRejection } from './muse-wiring-state.mjs';
import { dispatchP1a } from './muse-p1a-closeout.mjs';
import { P1A_MISSING103_CLASSIFICATION }
  from './muse-p1a-public-supply.mjs';

const isObj = v => v !== null && typeof v === 'object'
  && !Array.isArray(v);
const num = v => (typeof v === 'number' && Number.isFinite(v)
  ? v : null);
const str = v => (typeof v === 'string' && v.trim()
  ? v.trim() : null);

export const INTERNAL22_GROUPS = Object.freeze({
  review: Object.freeze(['REVIEW09', 'REVIEW10', 'REVIEW11',
    'REVIEW12', 'REVIEW13']),
  radar: Object.freeze(['R15', 'R17', 'R18', 'R20']),
  strategy: Object.freeze(['C20', 'C21', 'C23', 'C29',
    'EV02', 'EV03']),
  learning: Object.freeze(['EV09', 'EV10', 'EV11']),
  backend: Object.freeze(['C22', 'C31', 'C37', 'EV06']),
});
export const INTERNAL22_IDS = Object.freeze(
  Object.values(INTERNAL22_GROUPS).flat());

// 比率派生（百分数口径，与提取器复算一致）：分母>0、
// 分子在 [0,分母] 才派生，越界不派生交提取器判冲突。
const RATE_DERIVE = Object.freeze({
  REVIEW10: ['claimedRate', 'stillValid', 'cohortSize'],
  REVIEW11: ['claimedWinRate', 'winCount', 'sampleSize'],
  R18: ['claimedHitRate', 'hitCount', 'signalCount'],
});

function deriveFields(id, supply) {
  const out = { ...supply };
  const derived = [];
  const rate = RATE_DERIVE[id];
  if (rate && out[rate[0]] === undefined) {
    const n = num(out[rate[1]]), d = num(out[rate[2]]);
    if (n !== null && d !== null && d > 0 && n >= 0 && n <= d) {
      out[rate[0]] = (n / d) * 100;
      derived.push(rate[0]);
    }
  }
  if (id === 'R17' && out.totalScore === undefined
      && Array.isArray(out.factors) && out.factors.length
      && out.factors.every(f => isObj(f) && str(f.name)
        && num(f.score) !== null && num(f.weight) !== null
        && f.weight > 0)) {
    const w = out.factors.reduce((s, f) => s + f.weight, 0);
    out.totalScore = out.factors.reduce(
      (s, f) => s + f.score * f.weight, 0) / w;
    derived.push('totalScore');
  }
  return { supply: out, derived };
}

// 跨号对账：只在双方都供数时判定，缺一方不判冲突
// （各自 missing 如实），不一致返回涉及编号集。
function crossChecks(supplyById) {
  const bad = new Map();
  const flag = (ids, why) => ids.forEach(id => {
    if (!bad.has(id)) bad.set(id, []);
    bad.get(id).push(why);
  });
  const s = supplyById;
  if (isObj(s.C37) && isObj(s.REVIEW09)
      && str(s.C37.batchId) && str(s.REVIEW09.batchId)
      && s.C37.batchId === s.REVIEW09.batchId) {
    if (num(s.C37.denominator) !== null
        && num(s.REVIEW09.denominator) !== null
        && s.C37.denominator !== s.REVIEW09.denominator)
      flag(['C37', 'REVIEW09'], '同批次分母不一致');
    if (num(s.C37.selected) !== null
        && num(s.REVIEW09.selected) !== null
        && s.C37.selected !== s.REVIEW09.selected)
      flag(['C37', 'REVIEW09'], '同批次入选不一致');
  }
  const strat = ['REVIEW11', 'R15', 'R17']
    .filter(id => isObj(s[id]) && str(s[id].strategyId));
  if (new Set(strat.map(id => s[id].strategyId)).size > 1)
    flag(strat, 'strategyId 跨号不一致');
  if (isObj(s.EV02) && isObj(s.EV03)) {
    if (str(s.EV02.code) && str(s.EV03.code)
        && s.EV02.code !== s.EV03.code)
      flag(['EV02', 'EV03'], '十四条件/36规则 code 不一致');
    if (str(s.EV02.day) && str(s.EV03.day)
        && s.EV02.day !== s.EV03.day)
      flag(['EV02', 'EV03'], '十四条件/36规则 day 串日');
  }
  if (isObj(s.EV10)) {
    const { inputCount: i, keptCount: k,
      invalidatedCount: v } = s.EV10;
    if ([i, k, v].every(x => num(x) !== null) && k + v > i)
      flag(['EV10'], 'kept+invalidated 超过 inputCount 不守恒');
  }
  return bad;
}

export function assembleInternal22({
  hostSupplyById = {}, sourceKind = 'undeclared',
  tradeDay = null, role = 'unknown',
} = {}) {
  const host = isObj(hostSupplyById) ? hostSupplyById : {};
  const supplyById = {}, derivedById = {}, rejectedSupply = [];
  for (const id of INTERNAL22_IDS) {
    const raw = host[id];
    if (raw === undefined || raw === null) continue;
    // 计数语义字段（如 C37.rejected=被拒数量）是数值不是
    // 信封拒绝标志：数值形不入信封探针，布尔/字符串形
    // 仍按拒绝声明整条不供（与 marketFrozen 误杀同类）。
    const probe = isObj(raw) ? Object.fromEntries(
      Object.entries(raw).map(([k, v]) => [k,
        typeof v === 'number'
          && (k === 'rejected' || /Count$/.test(k))
          ? undefined : v])) : raw;
    if (!isObj(raw) || payloadRejection(probe)) {
      rejectedSupply.push(id);
      continue;
    }
    const { supply, derived } = deriveFields(id, raw);
    supplyById[id] = supply;
    if (derived.length) derivedById[id] = derived;
  }
  const crossBad = crossChecks(supplyById);
  const items = INTERNAL22_IDS.map((id) => {
    const cls = P1A_MISSING103_CLASSIFICATION[id];
    const group = Object.keys(INTERNAL22_GROUPS)
      .find(g => INTERNAL22_GROUPS[g].includes(id));
    const r = dispatchP1a(id, supplyById[id] ?? {},
      { tradeDay, role, supplyById });
    const cross = crossBad.get(id) ?? [];
    const ext = r.externalRemaining
      ? [].concat(r.externalRemaining).join('、') : '';
    let verdict, lacking;
    if (cross.length || r.state === 'conflict'
        || r.state === 'rejected') {
      verdict = 'conflict';
      lacking = [...cross, ...(r.conflicts ?? []),
        ...(r.state === 'rejected' ? ['载荷被判定拒绝'] : [])]
        .join('；');
    } else if (r.state === 'ready' && r.ok === true
        && sourceKind === 'fetched' && !ext) {
      verdict = 'candidate-complete';
      lacking = '待中央正式入口实跑销账（非正式签收）';
    } else if (['ready', 'partial'].includes(r.state)
        && id in supplyById) {
      verdict = 'last-step';
      lacking = [sourceKind !== 'fetched'
          ? `供数口径 ${sourceKind} 非 fetched 真实回包` : '',
        ...(r.missing?.length
          ? [`缺字段 ${r.missing.join('、')}`] : []),
        ...(ext ? [`外部剩余 ${ext}`] : []),
        ...(!ext && !r.missing?.length
            && sourceKind === 'fetched'
          ? ['规格封顶/ok 未派生，待中央裁决'] : []),
      ].filter(Boolean).join('；');
    } else {
      verdict = 'external-blocked';
      lacking = `${cls.need}；解除：${cls.unlock}`
        + (rejectedSupply.includes(id)
          ? '；本次宿主供数信封被判定拒绝未采用' : '');
    }
    return { id, group, state: r.state, verdict, lacking,
      missing: r.missing ?? [], conflicts: r.conflicts ?? [],
      derivedFields: derivedById[id] ?? [],
      supplied: id in supplyById };
  });
  const byVerdict = {}, byGroup = {};
  for (const it of items) {
    byVerdict[it.verdict] = (byVerdict[it.verdict] ?? 0) + 1;
    byGroup[it.group] ??= {};
    byGroup[it.group][it.verdict] =
      (byGroup[it.group][it.verdict] ?? 0) + 1;
  }
  const pick = k => items.filter(i => i.verdict === k);
  return { total: items.length, items, byVerdict, byGroup,
    supplyById, rejectedSupply,
    candidateCompleteIds: pick('candidate-complete')
      .map(i => i.id),
    lastStep: pick('last-step')
      .map(i => ({ id: i.id, lacking: i.lacking })),
    externalBlockedIds: pick('external-blocked').map(i => i.id),
    conflictIds: pick('conflict').map(i => i.id),
    sourceKind,
    acceptance: 'not-formally-accepted',
    formallyAcceptedNew: 0, signoffDelta: 0,
    countsAsReal: false,
    line: `内部账本策略22组装(${sourceKind})：候选完整 `
      + `${byVerdict['candidate-complete'] ?? 0}`
      + `，差最后一步 ${byVerdict['last-step'] ?? 0}`
      + `，外部阻断 ${byVerdict['external-blocked'] ?? 0}`
      + `，冲突 ${byVerdict.conflict ?? 0}`
      + '；116与326交集0，326剩余不在此改，正式签收新增0' };
}
