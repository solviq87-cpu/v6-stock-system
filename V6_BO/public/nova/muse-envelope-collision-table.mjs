// batch73: 信封重名豁免表叶子模块（单一真源）。
// 仅「编号+顶层精确字段+值域合法」三重限定才剔除该键后过 gate；
// 值域外/嵌套同名/变体键/其他编号不豁免。原 payload 不修改。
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
// R14 logLines 行内 at 为 epoch ms 业务时点（规格 dateOrder
// startedAt<=lastLineAt 同口径），非信封日期字段；仅行形
// {at:有限数,text:字符串} 且无其他键才豁免，行内拒绝/模拟
// 标记不连带放行。
const cleanLogLines = (v) => Array.isArray(v) && v.length > 0 &&
  v.every((l) => isPlain(l) &&
    Object.keys(l).every((k) => k === 'at' || k === 'text') &&
    finNum(l.at) && typeof l.text === 'string');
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
  UI08: { taskId: (v) => v === '' || nonEmptyStr(v) },
  C22: { taskId: (v) => v === '' || nonEmptyStr(v) },
  C30: { taskId: (v) => v === '' || nonEmptyStr(v) },
  FN080: { failed: nonNegInt },
  FN094: { status: enumOf(['done', 'running', 'failed', 'none']) },
  C37: { rejected: nonNegInt, pending: nonNegInt },
  EV10: { invalidatedCount: nonNegInt },
  R05: { generatedAt: finNum, staleThresholdSec: posNum, claimedStale: bool },
  FN008: { marketFrozen: bool },
  C04: { frozenSignal: cleanSignal },
  C40: { outcome: enumOf(['evidence', 'no-evidence', 'timeout', 'error']) },
  // C26 mode 为规格枚举（stateIn），read-archive 含 archive 词
  // 被强来源词表误判模拟；值域外不豁免。
  C26: { mode: enumOf(['read-archive', 'capture', 'import']) },
  R14: { logLines: cleanLogLines },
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
