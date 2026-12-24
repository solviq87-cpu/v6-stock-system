// batch72 中央派发 hub（离线）：十路适配统一入口。
// 规格要点由 gpt-5.6-sol 给出（310 tokens），本地实施。
// wire10 信封 prepare 前置；随后按 id 精确匹配 wire01→02→03→05→07；
// wire04/06/08 为证据段适配（非逐 id 派发），wire09 为写守卫工厂，均在此再导出供正式入口集成。
// 未知 id fail-closed；归一不升级（最高 partial）；异常不抛。不接生产、不签收。
import { payloadRejection } from './muse-wiring-state.mjs';
import { isWire01Id, dispatchWire01 } from './muse-batch72-wire01.mjs';
import { wire02Handles, dispatchWire02 } from './muse-batch72-wire02.mjs';
import { isWire03Id, dispatchWire03 } from './muse-batch72-wire03.mjs';
import { handlesWire05, dispatchWire05 } from './muse-batch72-wire05.mjs';
import { WIRE07_IDS, dispatchWire07 } from './muse-batch72-wire07.mjs';
import { WIRE10_IDS, prepareWire10 } from './muse-batch72-wire10.mjs';

export { adaptCoreChainHealth, adaptPipelineHealth, adaptStudy21FromCore } from './muse-batch72-wire04.mjs';
export { wireBatch71Line06, applyWire06ToCoreInputs, summarizeWire06 } from './muse-batch72-wire06.mjs';
export { adaptWire08, crossCheckDualSource, summarizeWire08 } from './muse-batch72-wire08.mjs';
export { createGuardedWriteExecutor } from './muse-batch72-wire09.mjs';

const ROUTES = [
  ['wire01', isWire01Id, dispatchWire01],
  ['wire02', wire02Handles, dispatchWire02],
  ['wire03', isWire03Id, dispatchWire03],
  ['wire05', handlesWire05, dispatchWire05],
  ['wire07', (id) => WIRE07_IDS.includes(id), dispatchWire07],
];

export function batch72RouteFor(id) {
  if (typeof id !== 'string') return null;
  for (const [name, handles] of ROUTES) {
    try { if (handles(id)) return name; } catch { return null; }
  }
  return null;
}

function rejected(id, reason) {
  return { id: typeof id === 'string' ? id : null, status: 'rejected',
    evidence: { ok: false, acceptance: 'not-formally-accepted', reason } };
}

export function dispatchBatch72(id, payload, opts = {}) {
  try {
    if (typeof id !== 'string' || !id) return rejected(id, '编号非法');
    const route = ROUTES.find(([, handles]) => { try { return handles(id); } catch { return false; } });
    if (!route) return rejected(id, '未知编号，未接 batch72 派发');
    // wire10 信封重名前置：登记编号先 prepare，不过不进业务判定
    if (WIRE10_IDS.includes(id)) {
      const prep = prepareWire10(id, payload);
      const prepState = prep?.state ?? prep?.status;
      // prepare 明确拒绝才拦截；其余形态交业务适配自身判定，避免误杀
      if (prep && prep.blocked !== true && (prepState === 'rejected' || prepState === 'invalid'))
        return rejected(id, '信封重名 prepare 未通过');
    }
    const raw = route[2](id, payload, opts);
    // 归一不升级：executed/full/pass/ok 一律封顶 partial
    const status = raw?.status ?? raw?.state;
    if (['executed', 'full', 'pass', 'passed', 'ok', 'success'].includes(status)) {
      return { id, status: 'partial', evidence: { ...(raw.evidence ?? {}), ok: false,
        acceptance: 'not-formally-accepted', cappedFrom: status, route: route[0] } };
    }
    if (raw && typeof raw === 'object' && raw.id === undefined) return { ...raw, id, route: route[0] };
    return raw && typeof raw === 'object' ? { ...raw, route: route[0] } : rejected(id, '适配返回形态非法');
  } catch {
    return rejected(id, '派发异常');
  }
}

export { payloadRejection };
