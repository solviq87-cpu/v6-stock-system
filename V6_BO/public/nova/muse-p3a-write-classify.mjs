import { planWrite, executeWrite } from './muse-wiring-write.mjs';
import { createSessionTrustAuthority } from './muse-wiring-envelope.mjs';
import { payloadRejection } from './muse-wiring-state.mjs'; // 判定真源
import { p3aRoleGate } from './muse-p3a-role-gate.mjs';

const range = (start, end) =>
  Array.from({ length: end - start + 1 }, (_, i) => `FD${String(start + i).padStart(3, '0')}`);

export const P3A_GROUPS = {
  simple: [
    'FD163', 'FD164', 'FD165', 'FD166',
    'FD128', 'FD129', 'FD130', 'FD131',
    'FD113', 'FD114', 'FD115', 'FN019'
  ],
  medium: [
    'FD064', 'FD065', 'FD085', 'FD086', 'FN055',
    'FD059', 'FD060', 'FD061', 'FD062', 'FD063',
    'FN086', 'FN087', 'FD093', 'FD094', 'FD095',
    'FN093', 'FN108', 'FN101', 'FN105'
  ],
  complex: [
    ...range(187, 195),
    ...range(205, 213),
    ...range(234, 242),
    ...range(251, 258),
    'FN078', 'FN082', 'FN083', 'FN077',
    'FD074', 'FD075', 'FD076', 'FD054', 'FD055', 'FD056',
    'FD058', 'FD067', 'FD068', 'FD069', 'FD070', 'FD073',
    'FD088', 'FD089', 'FD264', 'FD265', 'FD266', 'FD267', 'FD268'
  ]
};

export const P3A_TIER_REASON = {
  simple: '白名单+规格+回读齐全，离线干跑可闭环',
  medium: '敏感身份/查询定性/副作用待主工程裁决',
  complex: '契约未定性或认证/敏感配置/真写副作用，须后台契约与授权'
};

export function classifyP3a(id) {
  for (const tier of ['simple', 'medium', 'complex']) {
    if (P3A_GROUPS[tier].includes(id)) {
      return { id, tier, reason: P3A_TIER_REASON[tier] };
    }
  }
  return null;
}

const copy = value => JSON.parse(JSON.stringify(value));

const watch = {
  route: '/api/fast-stock-moves/watch',
  body: { code: '600000', enabled: true },
  ack: {
    ok: true,
    items: [{ code: '600000', name: '浦发银行', condition: '涨速', enabled: true }],
    limit: 20
  },
  readback: {
    ok: true,
    items: [{ code: '600000', name: '浦发银行', condition: '涨速', enabled: true }],
    limit: 20
  },
  mismatchReadback: {
    ok: true,
    items: [{ code: '600000', name: '浦发银行', condition: '涨速', enabled: false }],
    limit: 20
  }
};

const receiver = {
  route: '/api/opportunity-radar/receiver',
  body: { action: 'preferences', prefs: { minimumPriority: 50 } },
  ack: {
    ok: true,
    result: {
      receiver: {
        status: 'on',
        revision: 2,
        focus: ['600000'],
        preferences: { minimumPriority: 50 },
        prefs: { minimumPriority: 50 }
      }
    }
  },
  readback: {
    ok: true,
    result: {
      receiver: {
        status: 'on',
        revision: 2,
        focus: ['600000'],
        preferences: { minimumPriority: 50 },
        prefs: { minimumPriority: 50 }
      }
    }
  },
  mismatchReadback: {
    ok: true,
    result: {
      receiver: {
        status: 'on',
        revision: 2,
        focus: ['600000'],
        preferences: { minimumPriority: 99 },
        prefs: { minimumPriority: 99 }
      }
    }
  }
};

const holdings = {
  route: '/api/holdings',
  body: { action: 'add', code: '600000', qty: 100, accountId: 'a1' },
  ack: {
    ok: true,
    id: 'h1',
    muted: false,
    fired: false,
    time: '2026-12-19 10:00'
  },
  readback: {
    ok: true,
    items: [{ id: 'h1', code: '600000', qty: 100, accountId: 'a1' }],
    muted: false,
    fired: false,
    time: '2026-12-19 10:00'
  },
  mismatchReadback: {
    ok: true,
    items: [{ id: 'h1', code: '600000', qty: 999, accountId: 'a1' }],
    muted: false,
    fired: false,
    time: '2026-12-19 10:00'
  }
};

const backtest = {
  route: '/api/backtest',
  body: {},
  ack: { ok: true, runId: 'run-1' },
  readback: { ok: true, runId: 'run-1', result: { totalReturn: 0.12 } },
  mismatchReadback: { ok: true, runId: 'run-old', result: { totalReturn: 0.12 } }
};

const makeCase = (base, field, expect) => ({ ...copy(base), field, expect: copy(expect) });

export const P3A_SIMPLE_CASES = {
  FD163: makeCase(watch, 'items[].code', '600000'),
  FD164: makeCase(watch, 'items[].name', '浦发银行'),
  FD165: makeCase(watch, 'items[].condition', '涨速'),
  FD166: makeCase(watch, 'limit', 20),

  FD128: makeCase(receiver, 'result.receiver.status', 'on'),
  FD129: makeCase(receiver, 'result.receiver.revision', 2),
  FD130: makeCase(receiver, 'result.receiver.focus', ['600000']),
  FD131: makeCase(receiver, 'result.receiver.preferences.minimumPriority', 50),

  FD113: makeCase(holdings, 'muted', false),
  FD114: makeCase(holdings, 'fired', false),
  FD115: makeCase(holdings, 'time', '2026-12-19 10:00'),

  FN019: makeCase(backtest, 'runId', 'run-1')
};

// 每跑唯一 actor：pending-unknown 登记按 actor 作用域，隔离场景
// 互不串扰（上一场景未知登记不误杀下一独立场景）
let drySeq = 0;
const freshSession = () => {
  const authority = createSessionTrustAuthority();
  const session = authority.register({ sub: `u1-${++drySeq}`,
    role: 'edit', sid: 's1', expiresAt: Date.now() + 1e6 });
  return { authority, session };
};

const extract = (value, field) =>
  field.replace(/\[\]/g, '.0').split('.').reduce(
    (current, key) => current == null ? undefined : current[key],
    value
  );

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 写 ack/回读被判定真源拒绝时不算 dry-run 通过
export const p3aPayloadGate = payload => !payloadRejection(payload);

// 子模块场景白名单（红队 P3-A H4）：未知场景 unsupported-scenario
// 零调用终态（不抛错、不落 ok 分支假 done）。
export const P3A_DRYRUN_SCENARIOS = Object.freeze(
  ['ok', 'view', 'disabled', 'unknown', 'mismatch']);
export async function runP3aDryRun(id, scenario = 'ok', opts) {
  // 隔离环 role 入口门：直调须显式 edit，缺失/view/串项零调用拒绝，
  // 不再内部自建 edit 会话替无角色调用方出 done 证据。
  const gate = p3aRoleGate(opts, id);
  if (!gate.ok) return { id, tier: classifyP3a(id)?.tier ?? null,
    scenario, ok: false, state: 'rejected', role: gate.role,
    reason: gate.reason, calls: 0, countsAsReal: false,
    proof: 'isolated' };
  const classification = classifyP3a(id);

  if (!classification || classification.tier !== 'simple') {
    return {
      id,
      tier: classification?.tier ?? null,
      ok: false,
      state: 'not-simple',
      calls: 0,
      countsAsReal: false,
      proof: 'isolated'
    };
  }

  if (!P3A_DRYRUN_SCENARIOS.includes(scenario)) {
    return {
      id, tier: 'simple',
      scenario: typeof scenario === 'string' ? scenario : typeof scenario,
      ok: false, state: 'unsupported-scenario', calls: 0,
      countsAsReal: false, proof: 'isolated', reason: '不支持场景，零调用'
    };
  }

  const testCase = copy(P3A_SIMPLE_CASES[id]);
  let calls = 0;
  let state;
  let selectedReadback = testCase.readback;

  if (scenario === 'view') {
    planWrite({ role: 'view', route: testCase.route, body: copy(testCase.body) });
    state = 'rejected-view';
  } else {
    if (scenario === 'mismatch') selectedReadback = testCase.mismatchReadback;

    const client = {
      api: async (route, { method } = {}) => {
        calls++;
        if (String(method).toUpperCase() === 'POST') {
          if (scenario === 'unknown') throw new Error('ECONNRESET');
          return copy(testCase.ack);
        }
        return copy(selectedReadback);
      }
    };

    const { authority, session } = freshSession();
    const result = await executeWrite({
      client,
      route: testCase.route,
      role: 'edit',
      body: copy(testCase.body),
      confirmed: true,
      writeEnabled: scenario !== 'disabled',
      session,
      sessionAuthority: authority
    });

    state = result.state;
  }

  const fieldValue = extract(selectedReadback, testCase.field);
  const ok = state === 'done' && equal(fieldValue, testCase.expect)
    && p3aPayloadGate(selectedReadback) && p3aPayloadGate(testCase.ack);

  return {
    id,
    tier: 'simple',
    scenario,
    ok,
    state,
    fieldValue,
    calls,
    countsAsReal: false,
    proof: 'isolated'
  };
}
