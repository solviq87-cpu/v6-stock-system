// batch71 line10：信封重名同类排查的独立修复（不改共享文件，中央集成）。
// 根因：入口 gate（semanticsEntryGate/payloadRejection）按信封词表全量扫描
// 顶层键，业务必填字段与信封词同名/含词干时合法值被误杀，如
// FN080 failed=3（采集失败计数）、FN094 status='failed'（自适应研究枚举）、
// C37 rejected/pending 计数、R05 staleThresholdSec 正数。
// batch70 只在 dispatch423 层无条件剔除 ACT16.failed 等少数键，gate 直调
// 与 semanticHandlerFor 路径仍误杀，且无条件剔除不验值域。
// 本模块：按「编号 + 顶层精确字段名 + 值域」三重限定豁免——值域合法才
// 剔除该键后其余字段照常全量过 gate；值域外不剔除（gate/语义层照常
// 拒绝）、嵌套同名键不豁免、大小写/混淆变体键不豁免、其他编号不豁免。
// 中央集成点（任一即可，推荐第一处单一真源）：
//   muse-wiring-envelope.mjs semanticsEntryGate 开头以
//   stripValidatedCollisions(id, payload).payload 替代现有 GATE_EXEMPT
//   无条件剔除；dispatch423/semanticHandlerFor 的局部豁免随之可删。
import { semanticsEntryGate } from './muse-wiring-envelope.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';

const nonNegInt = (v) => Number.isSafeInteger(v) && v >= 0;
const posNum = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const finNum = (v) => typeof v === 'number' && Number.isFinite(v);
const bool = (v) => typeof v === 'boolean';
const nonEmptyStr = (v) => typeof v === 'string' && v.trim().length > 0;
const enumOf = (vals) => (v) => vals.includes(v);
const hash64 = (v) => typeof v === 'string' && /^[a-f0-9]{64}$/i.test(v);
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
// 对象形业务值（如 C04 frozenSignal）：剔除顶层键不得连带放行其内部
// 信封拒绝/模拟标记，内部不干净即不豁免。
const cleanSignal = (v) => nonEmptyStr(v) ||
  (isPlain(v) && Object.keys(v).length > 0 &&
   !payloadRejection(v) && !simulatedMarker(v));
// 可选声称字段：null/undefined 视为未声称（与各 check 的 fin 守卫一致）。
const optional = (fn) => (v) => v == null || fn(v);

// 编号 -> { 顶层业务字段: 值域校验 }。只登记值域由规格/checks 明确者；
// 值域未定义者（poolState、archiveState 等 *State 枚举、C30 failed、
// C19 conclusion）不盲目豁免，登记待主工程定域（见 batch71 文档）。
export const COLLISION_EXEMPT_71 = Object.freeze({
  // 423 逐项语义（dispatch423 路径）
  ACT16: { failed: (v) => v === true },
  UI09: { configRejected: (v) => v === true },
  UI10: { deleted: bool, replayed: bool, replayRejected: bool },
  UI08: { taskId: nonEmptyStr },
  C22: { taskId: nonEmptyStr },
  C30: { taskId: nonEmptyStr },
  FN080: { failed: nonNegInt },
  FN094: { status: enumOf(['done', 'running', 'failed', 'none']) },
  C37: { rejected: nonNegInt, pending: nonNegInt },
  EV10: { invalidatedCount: nonNegInt },
  R05: { generatedAt: finNum, staleThresholdSec: posNum, claimedStale: bool },
  FN008: { marketFrozen: bool },
  C04: { frozenSignal: cleanSignal },
  C40: { outcome: enumOf(['evidence', 'no-evidence', 'timeout', 'error']) },
  // EXTRA/CUSTOM 语义（semanticHandlerFor 路径）
  SYS24: {
    status: enumOf(['pending', 'sent', 'delivered', 'read', 'failed', 'expired', 'unknown']),
    claimedState: enumOf(['pending', 'sent', 'delivered', 'read', 'failed', 'expired', 'unknown']),
    prevStatus: optional(enumOf(['pending', 'sent', 'delivered', 'read', 'failed', 'expired', 'unknown'])),
  },
  R07: { staleMs: posNum },
  STR10: { frozenParamsHash: hash64 },
  REPORT02: { claimedWorstStalePct: optional((v) => finNum(v) && v >= 0 && v <= 100) },
  MD05: { claimedStaleRate: optional((v) => finNum(v) && v >= 0 && v <= 1) },
  STATE08: { beforeState: (v) => nonEmptyStr(v) && v !== 'normal' },
  STR13: { alertState: enumOf(['normal', 'warning', 'triggered', 'resolved']) },
});

// 返回 { payload: 剔除合法碰撞字段后的副本, stripped: [...], invalid: [...] }。
// 仅剔除自有可枚举的精确字段名；原型链/不可枚举/Symbol/变体键不剔除，
// 由 gate 原口径 fail-closed。原 payload 不被修改。
export function stripValidatedCollisions(id, payload) {
  const spec = COLLISION_EXEMPT_71[id];
  if (!spec || !isPlain(payload)) return { payload, stripped: [], invalid: [] };
  const out = { ...payload };
  const stripped = [];
  const invalid = [];
  for (const [field, validate] of Object.entries(spec)) {
    if (!Object.prototype.propertyIsEnumerable.call(payload, field)) continue;
    let v;
    try { v = payload[field]; } catch { invalid.push(field); continue; }
    if (validate(v)) { delete out[field]; stripped.push(field); }
    else invalid.push(field);
  }
  return { payload: out, stripped, invalid };
}

// gate 层入口：合法碰撞字段剔除后，其余字段（含嵌套同名、模拟、身份、
// 信封拒绝）照常全量过 semanticsEntryGate。值域外字段不剔除，由 gate
// 或后续语义 checks 拒绝，本函数不预判 missing/rejected 语义分类。
export function gate71(id, payload) {
  const { payload: gatePayload, stripped, invalid } =
    stripValidatedCollisions(id, payload);
  const gate = semanticsEntryGate(id, gatePayload);
  return { ...gate, stripped, invalid };
}
