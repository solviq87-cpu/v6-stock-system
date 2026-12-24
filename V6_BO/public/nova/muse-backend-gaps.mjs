// 后台接口缺口清单（2026-12-19）：内部 API / 数据字段 / 证据三列，
// 全部机器派生自既有真源，不手抄、不重复开发提取器：
// - P1-A 中等 21 条提取已由并行线补入 muse-p1a-closeout（simple 94/
//   medium 0），本模块只核其接线并列每条路由/必需字段/剩余证据；
// - P1-A 复杂 22、P2-A 复杂 52 前端补不了，列后端契约缺口明细；
// - 390 桶数引 2026-12-19 晚间凭据，21 条转代码完整后派生 369，
//   须中央攒批更新凭据后才计正式口径，本模块不自报签收。
// 已知接线缺陷（探针可复现，归 p1a 文件所有线修，本模块不改共享文件）：
// FN100 conditions:[{ok:false}] 被全量 payloadRejection 误杀为 error，
// 嵌套业务 ok 非信封拒绝；batch83 口径字段提取应用 isRejectedOk 顶层判定。
import { dispatchP1a, P1A_CLASSIFICATION, p1aRemaining }
  from './muse-p1a-closeout.mjs';
import { SPECS_423 } from './muse-semantics-423.mjs';
import { P2A_FDGET158, P2A_REMAINING_COMPLEX_IDS }
  from './muse-p2a-fdget158.mjs';
import { isRejectedOk } from './muse-wiring-state.mjs'; // 判定真源(信封层)

export const P1A_MEDIUM21_IDS = Object.freeze([
  'EV08', 'FN085', 'FN015', 'FN079', 'FN080', 'FN084', 'C02', 'C17',
  'FN081', 'REVIEW06', 'REVIEW07', 'C24', 'C30', 'C32', 'EV06', 'FN076',
  'FN092', 'FN094', 'FN100', 'FN102', 'REVIEW10',
]);

const specOf = id => SPECS_423.find(s => s.id === id) ?? null;

// 21 条逐条：路由(内部API)/必需字段/复核/接线探针/剩余证据。
export function p1aMedium21Inventory() {
  return P1A_MEDIUM21_IDS.map(id => {
    const spec = specOf(id);
    const probe = dispatchP1a(id, {});
    return { id, route: spec?.route ?? null, method: spec?.method ?? null,
      title: spec?.title ?? null, requiredFields: spec?.required ?? [],
      checks: spec?.checks ?? [],
      extractorWired: probe?.extractor === true,
      emptyPayloadState: probe?.state ?? null,
      evidenceRemaining: '登录真实回包逐卡+正式入口挂载取数' };
  });
}

// P2-A 复杂 52：逐字段路由/路径/类型/权限/后端缺口原因。
export function p2aComplexInventory() {
  const byId = new Map(P2A_FDGET158.map(r => [r.id, r]));
  return P2A_REMAINING_COMPLEX_IDS.map(id => {
    const r = byId.get(id);
    return r ? { id, route: r.route, path: r.path, type: r.type,
      permission: r.permission, gap: r.reason,
      evidenceRemaining: '后端真回包样本定子键/单位/权限真值' }
      : { id, route: null, path: null, type: null, permission: null,
        gap: '注册表未命中', evidenceRemaining: '后端契约' };
  });
}

// 已知缺陷探针：返回当前实际状态，修复后 state 应为 conflict 而非 error。
export function knownWiringDefects() {
  const fn100 = dispatchP1a('FN100',
    { runtimeReady: true, conditions: [{ ok: false }] });
  return [{ id: 'FN100', kind: 'nested-ok-miskill',
    detail: 'conditions[].ok=false 是业务未满足条件，非信封拒绝；'
      + '全量 payloadRejection 误杀，提取层应按 batch83 口径用 isRejectedOk',
    envelopeRejected: isRejectedOk({ conditions: [{ ok: false }] }),
    currentState: fn100?.state ?? null,
    expectedAfterFix: 'conflict',
    owner: 'muse-p1a-closeout 所有线（共享文件，本批不改）' }];
}

export function backendGapInventory() {
  const rem = p1aRemaining();
  const bucketsBefore = { 'P1-A': 43, 'P1-B': 113, 'P2-A': 52,
    'P2-B': 69, 'P3-A': 77, 'P3-BC': 36 };
  return {
    source: 'SPECS_423+P1A_CLASSIFICATION+P2A_FDGET158+2026-12-19晚间凭据',
    p1a: { total: rem.total, codeCompleteAwaitingIntegration:
        rem.codeCompleteAwaitingIntegration,
      extractionRemaining: rem.extractionRemaining,
      complex22: [...P1A_CLASSIFICATION.complex],
      medium21: p1aMedium21Inventory() },
    p2aComplex52: p2aComplexInventory(),
    remainingByBucketDerived: { ...bucketsBefore,
      'P1-A': bucketsBefore['P1-A'] - P1A_MEDIUM21_IDS.length },
    remainingTotalDerived: Object.values(bucketsBefore)
      .reduce((a, b) => a + b, 0) - P1A_MEDIUM21_IDS.length,
    externalBlocked24: 24,
    knownDefects: knownWiringDefects(),
    note: '369=390-21 为派生口径，中央凭据更新前不作正式分布；'
      + '代码完整等集成不等于签收',
    acceptance: 'not-formally-accepted', formallyAcceptedNew: 0,
  };
}

export function backendGapSummary() {
  const inv = backendGapInventory();
  return { medium21Wired: inv.p1a.medium21
      .filter(r => r.extractorWired).length,
    medium21Total: inv.p1a.medium21.length,
    p1aComplex: inv.p1a.complex22.length,
    p2aComplex: inv.p2aComplex52.length,
    remainingDerived: inv.remainingTotalDerived,
    externalBlocked: inv.externalBlocked24,
    knownDefectsOpen: inv.knownDefects
      .filter(d => d.currentState !== d.expectedAfterFix).length,
    formallyAcceptedNew: 0 };
}
