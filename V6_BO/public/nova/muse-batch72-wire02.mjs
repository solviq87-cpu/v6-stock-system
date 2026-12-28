import { payloadRejection } from './muse-wiring-state.mjs';
import {
  strictEvidence13,
  EVIDENCE13_IDS
} from './muse-batch71-evidence13.mjs';

// 离线适配层：仅供统一批后续接入，当前未接共享派发或正式入口。
export const WIRE02_IDS = EVIDENCE13_IDS;

export function wire02Handles(id) {
  return typeof id === 'string' && WIRE02_IDS.includes(id);
}

function rejectedEvidence(reason) {
  return {
    source: 'muse-batch71-evidence13',
    state: 'rejected',
    level: 'partial',
    ok: false,
    reason,
    computed: null,
    acceptance: 'not-formally-accepted'
  };
}

function rejectedResult(id, reason) {
  return {
    id: typeof id === 'string' ? id : null,
    status: 'rejected',
    evidence: rejectedEvidence(reason)
  };
}

function mapStatus(state) {
  if (state === 'partial') return 'partial';
  if (state === 'missing') return 'missing';
  if (state === 'rejected') return 'rejected';

  // executed、full、ok 或任何未知状态均不得通过适配层冒充升级。
  return 'rejected';
}

export function dispatchWire02(id, payload, opts) {
  try {
    if (!wire02Handles(id)) {
      return rejectedResult(id, '未知编号或编号格式不匹配，离线适配已拒绝路由');
    }

    let now = Date.now();

    if (opts !== null && opts !== undefined) {
      const candidate = opts.now;
      if (typeof candidate === 'number' && Number.isFinite(candidate)) {
        now = candidate;
      }
    }

    const result = strictEvidence13(id, payload, { now });
    const state = result.state;

    // 最高只保留 partial，不将局部证据冒充正式签收或执行完成。
    return {
      id,
      status: mapStatus(state),
      evidence: {
        source: 'muse-batch71-evidence13',
        state,
        level: result.level,
        ok: false,
        reason: typeof result.reason === 'string'
          ? result.reason
          : '证据结果缺少有效说明，适配层已按拒绝口径处理',
        computed: result.computed === undefined ? null : result.computed,
        acceptance: 'not-formally-accepted'
      }
    };
  } catch {
    // Proxy getter、异常载荷、异常 opts 或底层严格校验异常均在边界内失败关闭。
    return rejectedResult(id, '离线适配异常，已失败关闭且未进入正式派发');
  }
}

// 集成点：统一批可在 dispatch 前置层或语义收紧层调用本适配器；
// 正式接入后仍须进入共享 dispatchBinding 复跑，不代表当前已接正式路径。

// 中央集成：接判定真源，拒绝回包先经 payloadRejection 判定。
export const wire02PayloadRejection = payloadRejection;
