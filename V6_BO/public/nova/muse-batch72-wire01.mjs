import { payloadRejection } from './muse-wiring-state.mjs';
/**
 * batch72 线1离线适配器。
 * 编号清单：04.a、04.b、FN110、MD11、MD17、MD18、MD27、SYS03、SYS04、SYS13。
 * 当前仅为离线适配，尚未接入共享派发；审查通过后，主工程可先用 isWire01Id 判定归属，
 * 再通过 wire01HandlerFor 获取处理器并接入共享派发链。
 * 所有结果最高仅为 partial，不计完成、不计签收，禁止升级为 executed/full/ok。
 */

import {
  CLASSIFY10_IDS,
  auditClassify10
} from './muse-batch71-line01-classify.mjs';
import { stripSensitive, redactText } from './muse-wiring-sensitive.mjs';

export const WIRE01_IDS = CLASSIFY10_IDS;

const ID_SET = new Set(WIRE01_IDS);
const HIGH_STATES = new Set(['executed', 'full', 'passed', 'ok']);
const MAX_ERROR_LENGTH = 240;

export function isWire01Id(id) {
  return typeof id === 'string' && ID_SET.has(id);
}

function truncate(value, max = MAX_ERROR_LENGTH) {
  const text = String(value);
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

function exceptionReason(error) {
  let message = '未知异常';
  try {
    if (typeof error?.message === 'string' && error.message) {
      message = error.message;
    } else {
      message = String(error);
    }
  } catch {
    message = '无法读取异常信息';
  }
  return `线1适配异常：${truncate(message)}`;
}

function rejectedResult(id, reason, computed = null) {
  let sanitized = null;
  try {
    sanitized = stripSensitive(computed ?? null);
  } catch {
    sanitized = null;
  }

  return {
    id: typeof id === 'string' ? id : null,
    status: 'rejected',
    evidence: {
      // reason 可能夹带入参/异常原文，与 dispatchBinding 同口径脱敏
      reason: typeof reason === 'string' ? redactText(reason) : '审计结果无有效原因',
      ok: false,
      level: 'partial',
      acceptance: 'not-formally-accepted',
      computed: sanitized,
      source: 'auditClassify10'
    }
  };
}

export function normalizeWire01Result(id, raw) {
  const normalizedId = typeof id === 'string' ? id : null;

  try {
    if (!isWire01Id(id)) {
      const reason =
        raw && typeof raw === 'object' && typeof raw.reason === 'string'
          ? raw.reason
          : '未知或无效的线1编号';
      return rejectedResult(normalizedId, reason, raw?.computed);
    }

    if (raw === null || typeof raw !== 'object') {
      return rejectedResult(normalizedId, '审计结果为空或不是对象');
    }

    const state = raw.state;
    const reason =
      typeof raw.reason === 'string' ? redactText(raw.reason) : '审计结果无有效原因';
    const computed = stripSensitive(raw.computed ?? null);

    let status = 'rejected';
    let cappedFrom;

    if (state === 'partial' || state === 'missing' || state === 'rejected') {
      status = state;
    } else if (HIGH_STATES.has(state)) {
      status = 'partial';
      cappedFrom = state;
    }

    const evidence = {
      reason,
      ok: false,
      level: 'partial',
      acceptance: 'not-formally-accepted',
      computed,
      source: 'auditClassify10'
    };

    if (cappedFrom !== undefined) evidence.cappedFrom = cappedFrom;

    return { id: normalizedId, status, evidence };
  } catch (error) {
    return rejectedResult(normalizedId, exceptionReason(error));
  }
}

function inspectSelfReport(payload) {
  if (
    payload === null ||
    (typeof payload !== 'object' && typeof payload !== 'function')
  ) {
    return false;
  }

  const status = payload.status;
  const state = payload.state;
  const ok = payload.ok;

  // 预读通用字段，使抛错 getter 按 fail-closed 处理。
  void payload.itemId;

  return (
    HIGH_STATES.has(status) ||
    HIGH_STATES.has(state) ||
    ok === true
  );
}

export function dispatchWire01(id, payload, opts = {}) {
  try {
    if (!isWire01Id(id)) {
      return normalizeWire01Result(id, {
        state: 'unbound',
        reason: '未知或无效的线1编号',
        computed: null
      });
    }

    const safeOpts =
      opts !== null && typeof opts === 'object' ? { now: opts.now } : {};
    const selfReportedExecuted = inspectSelfReport(payload);
    const raw = auditClassify10(id, payload, safeOpts);
    const normalized = normalizeWire01Result(id, raw);

    if (selfReportedExecuted && normalized.status === 'partial') {
      normalized.evidence.selfReportedExecutedIgnored = true;
    }

    return normalized;
  } catch (error) {
    return rejectedResult(id, exceptionReason(error));
  }
}

export function wire01HandlerFor(id) {
  if (!isWire01Id(id)) return null;
  return (payload, opts) => dispatchWire01(id, payload, opts);
}

// 中央集成：接判定真源，拒绝回包先经 payloadRejection 判定。
export const wire01PayloadRejection = payloadRejection;
