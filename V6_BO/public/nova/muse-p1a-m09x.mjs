// P1-A43 子集·模块09 提取（2026-12-19，中央集成2）：
// 唯一真源已收敛到 muse-p1a43-extract 的复杂22提取器（8条严校验
// 已合并入该文件），本文件只做模块09形状适配（state missing→
// unjudged、verdictLabel/title/module），不再双份实现。统一派发
// 走 dispatchP1a（closeout）/ 集成 hub dispatchIntegrated，三者
// 对这 8 条结果同源；本文件 extractM09x 与 dispatchP1a 仅形状差。
// 口径：只提取载荷中显式字段；缺数据未判定、值 null 不填零；
// 分母/胜率/命中率/明日计划不反推；冲突标 conflict；ready 只
// 代表离线字段齐备且自洽，不计签收（acceptance 恒未正式验收）。
import { SPECS_423 } from './muse-semantics-423.mjs';
import { P1A43_EXTRACTORS } from './muse-p1a43-extract.mjs';
import { P1A_CLOSEOUT_IDS, P1A_MEDIUM21_IDS, dispatchP1a }
  from './muse-p1a-closeout.mjs';

// P1-A 附录模块09 22 条（与 docs/validation/p1a-m09-20261219.md 对账）。
export const M09_P1A_IDS = Object.freeze([
  'C21', 'C22', 'C23', 'C24', 'C30', 'C31', 'C32', 'C37', 'C39', 'EV06',
  'FN076', 'FN092', 'FN094', 'FN098', 'FN100', 'FN102',
  'REVIEW01', 'REVIEW09', 'REVIEW10', 'REVIEW11', 'REVIEW12', 'REVIEW13',
]);

// 本子集新补提取器的 8 条（此前 complex 无提取器组，现 p1a43 真源）。
export const M09X_IDS = Object.freeze([
  'C22', 'C31', 'C37', 'C39',
  'REVIEW09', 'REVIEW11', 'REVIEW12', 'REVIEW13',
]);

const SPEC_BY_ID = new Map(
  (Array.isArray(SPECS_423) ? SPECS_423 : []).map((s) => [s?.id, s]),
);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

// 真源结果 → 模块09形状：仅状态词/标签/身份字段适配，提取与
// 冲突判定全部来自 p1a43 提取器，不在此重判。
function adapt(id, r) {
  const state = r.state === 'missing' ? 'unjudged' : r.state;
  const out = {
    ...r,
    module: '09',
    title: str(SPEC_BY_ID.get(id)?.title),
    state,
    verdictLabel: state === 'ready' ? '已提取（待真实回包）'
      : state === 'conflict' ? '冲突'
      : state === 'error' ? '拒绝载荷' : '未判定',
    acceptance: 'not-formally-accepted',
    realPayloadVerified: false,
  };
  // 形状兼容：无停止证据时 backendStopped 回 null（未判定），
  // 空观察清单回 null（不冒充无计划）。
  if (id === 'C22' && out.backendStopped !== true) {
    out.backendStopped = null;
  }
  if (id === 'REVIEW12' && Array.isArray(out.watchCodes)
      && !out.watchCodes.length) {
    out.watchCodes = null;
  }
  return out;
}

// 只派发本子集 8 条；其余编号返回 null，不冒充已覆盖
// （已有 11 条走 closeout dispatchP1a，见 m09Coverage）。
export function extractM09x(id, payload = {}, opts = {}) {
  const key = typeof id === 'string' ? id.trim().toUpperCase() : '';
  if (!M09X_IDS.includes(key)) return null;
  const extract = P1A43_EXTRACTORS[key];
  return adapt(key, extract(isObj(payload) ? payload : {}, opts));
}

export const extractC22 = (payload, opts) => extractM09x('C22', payload, opts);
export const extractC31 = (payload, opts) => extractM09x('C31', payload, opts);
export const extractC37 = (payload, opts) => extractM09x('C37', payload, opts);
export const extractC39 = (payload, opts) => extractM09x('C39', payload, opts);
export const extractREVIEW09 = (payload, opts) =>
  extractM09x('REVIEW09', payload, opts);
export const extractREVIEW11 = (payload, opts) =>
  extractM09x('REVIEW11', payload, opts);
export const extractREVIEW12 = (payload, opts) =>
  extractM09x('REVIEW12', payload, opts);
export const extractREVIEW13 = (payload, opts) =>
  extractM09x('REVIEW13', payload, opts);

// 模块09 22 条覆盖对账（机器可核，复用已有不重复开发）：
// reusedExtractor=收口10+中等21 中已有提取器 11 条；
// newExtractor=本子集 8 条（p1a43 真源）；awaitingRealPayload=
// 已有视图/核心链、只等真实回包（C21/C23/FN098）。19 条提取器
// 均经 dispatchP1a/hub 统一派发。
export function m09Coverage() {
  const priorIds = [...P1A_CLOSEOUT_IDS, ...P1A_MEDIUM21_IDS];
  const reusedExtractor = M09_P1A_IDS.filter(
    (id) => priorIds.includes(id));
  const newExtractor = M09_P1A_IDS.filter((id) => M09X_IDS.includes(id));
  const awaitingRealPayload = M09_P1A_IDS.filter(
    (id) => !reusedExtractor.includes(id) && !newExtractor.includes(id));
  const specOk = M09_P1A_IDS.every(
    (id) => SPEC_BY_ID.get(id)?.module === '09');
  return {
    total: M09_P1A_IDS.length,
    reusedExtractor,
    newExtractor,
    awaitingRealPayload,
    extractorWired: reusedExtractor.length + newExtractor.length,
    dispatchRoute: 'dispatchP1a',
    specModule09All: specOk,
    accounted: reusedExtractor.length + newExtractor.length
      + awaitingRealPayload.length,
    realPayloadVerified: 0,
    formallyAcceptedNew: 0,
  };
}

// 8 条批量提取汇总：按编号报状态，缺数据编号单列未判定，不混计数。
export function summarizeM09x(payloadById = {}, opts = {}) {
  const byId = isObj(payloadById) ? payloadById : {};
  const items = M09X_IDS.map((id) => extractM09x(id, byId[id] ?? {}, opts));
  const idsIn = (state) => items.filter((i) => i.state === state)
    .map((i) => i.id);
  return {
    total: items.length,
    items,
    ready: idsIn('ready'),
    unjudged: idsIn('unjudged'),
    conflict: idsIn('conflict'),
    error: idsIn('error'),
    realPayloadVerified: 0,
    formallyAcceptedNew: 0,
  };
}

// 复用入口证明：已有 11 条与等回包 3 条经 closeout dispatchP1a
// 派发（本文件不复制其逻辑）；8 条新补亦同经 dispatchP1a 可达
// 且与 extractM09x 同源，此入口保留子集边界返回 null。
export function extractM09Reused(id, payload = {}, opts = {}) {
  const key = typeof id === 'string' ? id.trim().toUpperCase() : '';
  if (!M09_P1A_IDS.includes(key) || M09X_IDS.includes(key)) return null;
  return dispatchP1a(key, isObj(payload) ? payload : {}, opts);
}

import { payloadRejection } from './muse-wiring-state.mjs';
export const envelopeRejection = (payload) => payloadRejection(payload);
