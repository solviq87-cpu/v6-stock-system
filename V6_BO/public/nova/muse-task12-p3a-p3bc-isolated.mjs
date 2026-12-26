// 中央集成判定真源：拒绝信封（ok=false/success=false/error）
// 零执行/不报正常，业务字段不误杀。
import { payloadRejection } from './muse-wiring-state.mjs';
import {
  P3A58_SENSITIVE15_IDS,
  P3A58_EXTERNAL8_IDS,
  runSensitive15Isolated,
  runP3a58ExternalGate
} from './muse-p3a58-sensitive-isolated.mjs';
import {
  P3BC15_STATE_IDS,
  P3BC15_INTERNAL_IDS,
  P3BC15_EXTERNAL_IDS,
  runStateInjection,
  verifyStatePayload,
  runUi05Isolated,
  runP3bc15ExternalGate
} from './muse-p3bc15-isolated.mjs';
import { checkP3aClaims } from './muse-p3a-role-gate.mjs';

const copy = value => JSON.parse(JSON.stringify(value));
const sensitiveSet = new Set(P3A58_SENSITIVE15_IDS);
const stateSet = new Set(P3BC15_STATE_IDS);
const internalSet = new Set(P3BC15_INTERNAL_IDS);
const p3aExternalSet = new Set(P3A58_EXTERNAL8_IDS);
const p3bcExternalSet = new Set(P3BC15_EXTERNAL_IDS);

export const TASK12_SENSITIVE15_IDS = Object.freeze([...P3A58_SENSITIVE15_IDS]);
export const TASK12_INTERNAL8_IDS = Object.freeze([...P3BC15_INTERNAL_IDS]);
export const TASK12_IDS = Object.freeze([
  ...TASK12_SENSITIVE15_IDS,
  ...TASK12_INTERNAL8_IDS
]);
export const TASK12_EXTERNAL_IDS = Object.freeze([
  ...P3A58_EXTERNAL8_IDS,
  ...P3BC15_EXTERNAL_IDS
]);

// 全部执行都停留在隔离模型中，不连接真实服务，也不产生真实提交。
// 隔离验证不构成正式验收，因此 signoffDelta 始终为 0。
export function task12Reconcile() {
  const internalUnique = new Set(TASK12_IDS);
  const externalUnique = new Set(TASK12_EXTERNAL_IDS);
  const disjoint = [...internalUnique].every(id => !externalUnique.has(id));
  return {
    sensitive15: TASK12_SENSITIVE15_IDS.length,
    internal8: TASK12_INTERNAL8_IDS.length,
    total23: TASK12_IDS.length,
    p3aExternal8: P3A58_EXTERNAL8_IDS.length,
    p3bcExternal7: P3BC15_EXTERNAL_IDS.length,
    external15: TASK12_EXTERNAL_IDS.length,
    internalUnique: internalUnique.size,
    externalUnique: externalUnique.size,
    disjoint
  };
}

function rejected(id, gate) {
  return {
    id,
    ok: false,
    state: 'rejected',
    reason: gate.reason,
    role: gate.role,
    calls: 0,
    proof: 'isolated',
    countsAsReal: false,
    realPost: false,
    signoffDelta: 0
  };
}

function groupFor(id) {
  if (sensitiveSet.has(id)) return 'p3a-sensitive15';
  if (internalSet.has(id)) return 'p3bc-internal8';
  if (p3aExternalSet.has(id) || p3bcExternalSet.has(id)) return 'external-pending';
  return 'unknown';
}

function normalize(id, result) {
  return copy({
    ...result,
    id,
    group: groupFor(id),
    proof: 'isolated',
    countsAsReal: false,
    realPost: false,
    signoffDelta: 0,
    calls: 0
  });
}

export function runTask12Item(id, opts = {}) {
  const env = {};
  if (opts && typeof opts === 'object' && opts.payload
      && typeof opts.payload === 'object')
    for (const k of ['ok', 'success', 'error'])
      if (k in opts.payload) env[k] = opts.payload[k];
  if (payloadRejection(env))
    return { id, ok: false, state: 'rejected', calls: 0,
      proof: 'isolated', countsAsReal: false, realPost: false,
      signoffDelta: 0, reason: '判定真源拒绝信封，零调用' };
  const gate = checkP3aClaims({ opts, id, requireRole: true });
  if (!gate.ok) return rejected(id, gate);

  if (p3aExternalSet.has(id)) {
    return normalize(id, runP3a58ExternalGate(id, { role: 'edit' }));
  }
  if (p3bcExternalSet.has(id)) {
    return normalize(id, runP3bc15ExternalGate(id));
  }
  if (!TASK12_IDS.includes(id)) {
    return normalize(id, { ok: false, state: 'not-task12-internal', calls: 0 });
  }
  if (sensitiveSet.has(id)) {
    return normalize(id, runSensitive15Isolated(id, 'ok', { role: 'edit' }));
  }
  if (stateSet.has(id)) {
    const nowMs = opts && typeof opts === 'object' ? opts.nowMs : undefined;
    return normalize(id, runStateInjection(id, { nowMs }));
  }
  return normalize(id, runUi05Isolated('ok'));
}

function sensitiveScenario(id) {
  if (id.startsWith('FN')) return 'sealed-mutate';
  if (['FD054', 'FD055', 'FD056', 'FD058'].includes(id)) return 'wrong-owner';
  if (['FD088', 'FD089'].includes(id)) return 'expired';
  return 'out-of-range';
}

function sensitiveExpectedState(id) {
  if (id.startsWith('FN')) return 'conflict';
  if (['FD054', 'FD055', 'FD056', 'FD058'].includes(id)) return 'forbidden';
  if (['FD088', 'FD089'].includes(id)) return 'expired';
  if (['FD264', 'FD265', 'FD266', 'FD267', 'FD268'].includes(id)) return 'invalid';
  return undefined;
}

function alterTrace(trace, desiredState) {
  if (!Array.isArray(trace) || trace.length === 0) return trace;
  const target = trace.find(entry => entry?.stage === 'downstream') ?? trace.at(-1);
  if (target && typeof target === 'object') target.state = desiredState;
  return trace;
}

function tamperState(id, base) {
  const payload = copy(base.payload);
  const trace = copy(base.trace ?? payload.trace ?? []);
  if (id === 'STATE01') {
    alterTrace(trace, 'missing');
    if (Array.isArray(payload.trace)) alterTrace(payload.trace, 'missing');
    else payload.trace = trace;
  } else if (id === 'STATE02') payload.displayedValue = 0;
  else if (id === 'STATE03') payload.labeledRealtime = true;
  else if (id === 'STATE04') payload.displayedValue = 10.85;
  else if (id === 'STATE05') payload.freshClaimed = true;
  else if (id === 'STATE06') payload.fallbackLabeled = false;
  else if (id === 'STATE08') {
    payload.backlogAfter = 3;
    alterTrace(trace, 'offline');
    if (Array.isArray(payload.trace)) alterTrace(payload.trace, 'offline');
    else payload.trace = trace;
  }
  return { payload, trace };
}

export function runTask12Adversarial(id, opts = {}) {
  const gate = checkP3aClaims({ opts, id, requireRole: true });
  if (!gate.ok) return rejected(id, gate);
  if (!TASK12_IDS.includes(id)) {
    return normalize(id, { ok: false, contained: false, state: 'not-task12-internal' });
  }

  let scenario;
  let contained;
  let evidence;
  let issues = [];
  if (sensitiveSet.has(id)) {
    scenario = sensitiveScenario(id);
    const attack = runSensitive15Isolated(id, scenario, { role: 'edit' });
    const expectedState = sensitiveExpectedState(id);
    contained = attack.ok === true && attack.state === expectedState;
    evidence = copy({
      attackOk: attack.ok,
      state: attack.state,
      expectedState,
      ack: attack.ack
    });
  } else if (stateSet.has(id)) {
    scenario = 'tamper-payload';
    const nowMs = opts && typeof opts === 'object' ? opts.nowMs : undefined;
    const base = runStateInjection(id, { nowMs });
    const altered = tamperState(id, base);
    const verification = verifyStatePayload(id, altered.payload);
    contained = verification.ok !== true && (verification.issues?.length ?? 0) > 0; // 篡改须被检出且给出问题，不只看 ok 标志
    issues = copy(verification.issues ?? []);
    evidence = copy({ issues, payload: altered.payload, trace: altered.trace });
  } else {
    scenario = 'late-response';
    const late = runUi05Isolated(scenario);
    contained = late.ok === true;
    evidence = copy({ state: late.state, result: late });
  }

  return copy({
    id,
    group: groupFor(id),
    scenario,
    contained,
    ok: contained,
    evidence,
    issues,
    proof: 'isolated',
    countsAsReal: false,
    realPost: false,
    signoffDelta: 0,
    calls: 0
  });
}

export function runTask12Isolated(opts = {}) {
  const gate = checkP3aClaims({ opts, id: null, requireRole: true });
  if (!gate.ok) {
    return {
      ok: false,
      state: 'rejected',
      reason: gate.reason,
      results: [],
      adversarial: [],
      external: [],
      proof: 'isolated',
      countsAsReal: false,
      realPost: false,
      signoffDelta: 0
    };
  }

  const results = TASK12_IDS.map(id => runTask12Item(id, opts));
  const adversarial = TASK12_IDS.map(id => runTask12Adversarial(id, opts));
  const external = TASK12_EXTERNAL_IDS.map(id => runTask12Item(id, opts));
  const sensitiveOk = results.filter(r => r.group === 'p3a-sensitive15' && r.ok).length;
  const internal8Ok = results.filter(r => r.group === 'p3bc-internal8' && r.ok).length;
  const adversarialContained = adversarial.filter(r => r.contained).length;
  const externalPending = external.filter(r => !r.ok && r.gateOk === true).length;
  const secretText = JSON.stringify([...results, ...adversarial]);
  const secretLeak = ['_isolatedSecret', 'isolated-new-lock-1', 'isolated-initial-lock']
    .some(secret => secretText.includes(secret));
  const ok = sensitiveOk === 15 && internal8Ok === 8 &&
    adversarialContained === 23 && externalPending === 15 && !secretLeak;

  return copy({
    ok,
    total: 23,
    sensitiveOk,
    internal8Ok,
    adversarialContained,
    externalPending,
    external,
    results,
    adversarial,
    proof: 'isolated',
    countsAsReal: false,
    realPost: false,
    acceptance: 'not-formally-accepted',
    signoffDelta: 0,
    secretLeak,
    note: '隔离结果不代表真实提交或正式验收，签核增量为 0。'
  });
}

// 判定真源自检：拒绝信封不报正常（架构门禁）
export const envelopeRejection = (payload) => payloadRejection(payload);
