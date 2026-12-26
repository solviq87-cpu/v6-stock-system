// 116攻坚（2026-12-19）：REVIEW02–05 规格封顶 partial 共同
// 根因与中央裁决材料组装。只 #1149 本地源，未推送未部署。
//
// 共同根因（代码真源，非供数缺失）：
// ① REVIEW02–05 在 P1A_SPEC_EXTRACTOR_IDS（规格63）内，
//    dispatchP1a 走 extractBySpec423 → dispatch423；
// ② dispatch423 设计上最高 partial（“逐项语义校验通过·
//    真实回包未验”），永不产 ready；
// ③ deriveP1aOk 要求 state==='ready'，故四号供数再齐也
//    ok=false、封顶 partial。这不是字段缺失，补字段无用。
// 同组对照：REVIEW01/06/07 有专用提取器（finish→ready），
// 公开供数齐备即 evidence-complete；02–05 无专用提取器。
//
// 解除二选一（本模块只组装裁决材料，不自报销账）：
// A 公开池口径替代：东财 push2ex ZT/ZB/DT 池 + lbc 梯队，
//   须完整性证据（tc=total=count=items、complete、来源、
//   日期、代码唯一、行标记）全过，中央裁决口径与授权
//   （公开端点无开放授权明示，adapter-mapped 不冒充后端
//   回包/内部池）后销账；
// B 后端供给：宿主以同形状 backendSupplyById 供给（来源
//   须标后端路由/账本），同门校验 + 与公开池代码集交叉
//   核对一致后候选强度更高。ztReviewPool 是局部涨停图谱，
//   不得改名冒充 REVIEW02 全市场涨停池，故不自动映射。
import {isRejectedOk} from './muse-wiring-state.mjs';
import {isObj,nonNegInt,checkPool,checkTiers} from './review-pool-contract.mjs';
import { dispatchP1a } from './muse-p1a-closeout.mjs';

export const REVIEW0205_IDS = Object.freeze(
  ['REVIEW02', 'REVIEW03', 'REVIEW04', 'REVIEW05']);
export const REVIEW0205_ROOT_CAUSE = Object.freeze({
  cap: 'spec423-max-partial',
  detail: 'dispatch423 最高 partial + deriveP1aOk 要求 ready'
    + '，REVIEW02–05 无专用提取器，供数齐备仍封顶',
  unlockA: '中央裁决公开池口径（东财 push2ex ZT/ZB/DT+lbc）'
    + '可替代并确认授权边界后销账',
  unlockB: '后端同形状供给 backendSupplyById 过同门校验'
    + '（+与公开池交叉一致）后销账',
});
// 组装裁决材料：publicSupplyById / backendSupplyById 均为
// {REVIEW02:{day,count,items,total,complete,source},...,
//  REVIEW05:{day,tiers,total,complete,source}}。
// verdict: candidate-public-caliber（待中央口径/授权裁决）/
// candidate-backend-supplied / last-step（缺证据逐项）/
// conflict（交叉不一致）。候选≠销账，326 不在此改数。
export function adjudicateReview0205({
  tradeDay, publicSupplyById = {}, backendSupplyById = {},
} = {}) {
  const evalOne = (id, supply, ref02) => {
    const d = dispatchP1a(id, supply, { day: tradeDay });
    const own = id === 'REVIEW05'
      ? checkTiers(supply, tradeDay, ref02)
      : checkPool(id, supply, tradeDay);
    const missing = [...new Set([...(d?.missing ?? []),
      ...own.missing])];
    const conflicts = [...new Set([...(d?.conflicts ?? []),
      ...own.conflicts])];
    if (id === 'REVIEW05' && (!ref02 || ref02.missing)) missing.push('REVIEW02');
    if (id === 'REVIEW05' && ref02?.invalid) conflicts.push('涨停源池不可核验');
    if (d?.state !== 'partial' && !missing.length
        && !conflicts.length)
      conflicts.push(`规格判定 state=${d?.state} 非 partial`);
    return { d, own, missing, conflicts,
      pass: !missing.length && !conflicts.length };
  };
  const ref02Of = supplyById => {
    const r = supplyById.REVIEW02;
    if (r == null) return null;
    if (!isObj(r) || isRejectedOk(r)) return {invalid:true};
    const checked = checkPool('REVIEW02', r, tradeDay);
    if (checked.missing.length) return {missing:true};
    return checked.conflicts.length
      ? {invalid:true} : {codes:checked.codes,items:r.items};
  };
  const publicRef=ref02Of(publicSupplyById);
  const backendRef=ref02Of(backendSupplyById) ?? publicRef;
  const rows = REVIEW0205_IDS.map(id => {
    const pub = isObj(publicSupplyById[id])
      ? publicSupplyById[id] : null;
    const back = isObj(backendSupplyById[id])
      ? backendSupplyById[id] : null;
    if (!pub && !back) return { id, verdict: 'last-step',
      sourceKind: 'none', missing: ['supply'], conflicts: [],
      unlock: REVIEW0205_ROOT_CAUSE.unlockA + '；或'
        + REVIEW0205_ROOT_CAUSE.unlockB };
    const evPub = pub ? evalOne(id, pub,
      publicRef) : null;
    const evBack = back ? evalOne(id, back,
      backendRef)
      : null;
    // 双供交叉：代码集不一致不取其一（后端不完整时不掩盖
    // 公开候选，降为登记 backendIncomplete）。
    const cross = [];
    if (evPub?.pass && evBack?.pass) {
      const a = evPub.own.codes, b = evBack.own.codes;
      if (a.length !== b.length || a.some(c => !b.includes(c)))
        cross.push('公开池与后端供给代码集不一致');
    }
    const useBack = evBack?.pass && !cross.length;
    const ev = useBack ? evBack : evPub?.pass ? evPub
      : evBack ?? evPub;
    const chosen = useBack ? back : evPub?.pass ? pub
      : back ?? pub;
    const sourceKind = chosen === back && back
      ? 'backend-supplied' : 'public-pool';
    const conflicts = [...ev.conflicts, ...cross];
    const verdict = cross.length || (conflicts.length
        && !ev.pass) ? 'conflict'
      : ev.missing.length ? 'last-step'
      : sourceKind === 'backend-supplied'
        ? 'candidate-backend-supplied'
        : 'candidate-public-caliber';
    return { id, verdict, sourceKind,
      dispatchState: ev.d?.state ?? null,
      dispatchOk: ev.d?.ok ?? false,
      source: chosen.source ?? null,
      count: id === 'REVIEW05' ? ev.own.codes.length
        : nonNegInt(chosen.count),
      total: nonNegInt(chosen.total),
      missing: ev.missing, conflicts,
      ...(back && !evBack.pass
        ? { backendIncomplete: { missing: evBack.missing,
            conflicts: evBack.conflicts } } : {}),
      unlock: verdict.startsWith('candidate')
        ? (sourceKind === 'backend-supplied'
          ? '中央核证据后销账（后端供给已过同门）'
          : '中央裁决公开池口径与授权边界后销账；'
            + '不裁决则后端供给替代')
        : '补齐 missing/解 conflicts 后复跑组装' };
  });
  const cand = rows.filter(r => r.verdict.startsWith('candidate'))
    .map(r => r.id);
  return { tradeDay, rows, rootCause: REVIEW0205_ROOT_CAUSE,
    candidates: cand,
    lastStep: rows.filter(r => r.verdict === 'last-step')
      .map(r => r.id),
    conflicts: rows.filter(r => r.verdict === 'conflict')
      .map(r => r.id),
    countsAsReal: false, signoffDelta: 0,
    line: `REVIEW02–05 裁决材料：销账候选 ${cand.length}`
      + `（${cand.join('/') || '无'}），last-step `
      + `${rows.filter(r => r.verdict === 'last-step').length}，`
      + `conflict ${rows.filter(r => r.verdict === 'conflict').length}`
      + '；候选待中央裁决，326 不在此改数' };
}

export function formatReview0205Adjudication(v) {
  if (!v?.rows) return ['REVIEW02–05 裁决未判定'];
  return [v.line, `根因：${v.rootCause.detail}`,
    ...v.rows.map(r => `${r.id} ${r.verdict} `
      + `source=${r.sourceKind} count=${r.count ?? '缺'}`
      + `/total=${r.total ?? '缺'}`
      + (r.missing.length ? ` missing=${r.missing.join('/')}` : '')
      + (r.conflicts.length
        ? ` conflicts=${r.conflicts.join('/')}` : '')
      + ` 下一步：${r.unlock}`)];
}
