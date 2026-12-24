import { payloadRejection } from './muse-wiring-state.mjs';
// 离线调度适配器，尚未接入共享 dispatch 或生产链路。
// 本适配器不会将任何结果升级为正式验收，partial 也不代表执行或签署完成。
// 数据来源仍为自报信息，仅通过受保护的雷达研究检查器处理。

import {
  RADAR_STUDY_IDS,
  checkRadarStudyGuarded
} from './muse-radar-study-guard-batch71.mjs';

export const WIRE05_IDS = Object.freeze([...RADAR_STUDY_IDS]);

export const WIRE05_ROUTES = Object.freeze({
  '16.a': 'checkRadarStudyGuarded',
  '16.b': 'checkRadarStudyGuarded',
  '20.a': 'checkRadarStudyGuarded',
  '21.a': 'checkRadarStudyGuarded',
  '21.b': 'checkRadarStudyGuarded',
  '22.b': 'checkRadarStudyGuarded',
  '23.a': 'checkRadarStudyGuarded',
  '25.a': 'checkRadarStudyGuarded'
});

const OWN = Object.prototype.hasOwnProperty;
const OPT_KEYS = Object.freeze([
  'now',
  'minSample',
  'minSegments',
  'minSegments22',
  'minEvents',
  'expectedSource',
  'allowedSources'
]);

export function handlesWire05(id) {
  return typeof id === 'string' && OWN.call(WIRE05_ROUTES, id);
}

function unknownResult(id) {
  return {
    ok: false,
    state: 'rejected',
    level: 'missing',
    id: typeof id === 'string' ? id : null,
    reason: '编号不在线5雷达研究类范围内，未知编号 fail-closed 拒绝',
    computed: {},
    checks: [],
    acceptance: 'not-formally-accepted'
  };
}

function safeError(error) {
  try {
    const message = error && error.message;
    if (typeof message === 'string') return message;
    if (message != null) return String(message);
  } catch {}
  try {
    return String(error);
  } catch {
    return '异常无法字符串化';
  }
}

function exceptionResult(id, error) {
  return {
    ok: false,
    state: 'rejected',
    level: 'partial',
    id,
    reason: `线5适配层异常隔离：${safeError(error)}`,
    computed: {},
    checks: [],
    acceptance: 'not-formally-accepted'
  };
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function copyComputed(value) {
  if (!isPlainObject(value)) return {};
  const copy = {};
  for (const key of Object.keys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor)) continue;
    Object.defineProperty(copy, key, {
      value: descriptor.value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return copy;
}

function sanitizeOpts(opts) {
  if (!isPlainObject(opts)) return {};
  const sanitized = {};
  for (const key of OPT_KEYS) {
    if (!OWN.call(opts, key)) continue;
    const value = opts[key];
    sanitized[key] = Array.isArray(value)
      ? Array.prototype.slice.call(value)
      : value;
  }
  return sanitized;
}

export function normalizeWire05Result(id, raw) {
  if (!handlesWire05(id)) return unknownResult(id);
  try {
    if (raw === null || typeof raw !== 'object') {
      return {
        ok: false,
        state: 'rejected',
        level: 'partial',
        id,
        reason: '守卫结果非对象，拒绝',
        computed: {},
        checks: [],
        acceptance: 'not-formally-accepted'
      };
    }

    const rawId = raw.id;
    const mismatch = typeof rawId === 'string' && rawId !== id;
    const rawState = raw.state;
    let state = 'rejected';

    if (rawState === 'missing' || rawState === 'rejected' ||
        rawState === 'insufficient-sample') state = rawState;
    else if (rawState === 'partial' || rawState === 'executed' ||
             rawState === 'full' || rawState === 'pass') state = 'partial';
    if (mismatch) state = 'rejected';

    const rawReason = raw.reason;
    const reason = mismatch
      ? `守卫结果编号串项：本条 ${id}，结果 ${rawId}`
      : (typeof rawReason === 'string' && rawReason
          ? rawReason
          : '守卫结果未正式签收');

    return {
      ok: false,
      state,
      level: 'partial',
      id,
      reason,
      computed: copyComputed(raw.computed),
      checks: Array.isArray(raw.checks)
        ? Array.prototype.slice.call(raw.checks)
        : [],
      acceptance: 'not-formally-accepted'
    };
  } catch (error) {
    return exceptionResult(id, error);
  }
}

export function dispatchWire05(id, payload, opts) {
  if (!handlesWire05(id)) return unknownResult(id);
  try {
    const raw = checkRadarStudyGuarded(id, payload, sanitizeOpts(opts));
    return normalizeWire05Result(id, raw);
  } catch (error) {
    return exceptionResult(id, error);
  }
}

// 中央集成：接判定真源，拒绝回包先经 payloadRejection 判定。
export const wire05PayloadRejection = payloadRejection;
