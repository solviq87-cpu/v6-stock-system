import { classifyState, STATE_LABELS } from './muse-wiring-batch1.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
import { extractRows } from './muse-wiring-cards.mjs';
import { stripSensitive, redactText } from './muse-wiring-sensitive.mjs';
import { permissionFor } from './muse-wiring-permissions.mjs';
import { validateEnvelope } from './muse-wiring-envelope.mjs';
import { isStrictDateString } from './muse-wiring-state.mjs';

export const ROLE_KEYS = ['龙头', '中军', '后排', '跟风'];

const MISSING_NOTE = '待后台确认只读契约/无返回，缺失如实显示';

function isObject(value) {
  return value !== null && typeof value === 'object';
}

function getRoutePayload(payloadByRoute, route) {
  if (!route || payloadByRoute == null) {
    return { present: false, payload: undefined };
  }

  if (payloadByRoute instanceof Map) {
    if (!payloadByRoute.has(route)) {
      return { present: false, payload: undefined };
    }
    const payload = payloadByRoute.get(route);
    return { present: payload != null, payload };
  }

  if (
    !isObject(payloadByRoute) ||
    !Object.prototype.hasOwnProperty.call(payloadByRoute, route)
  ) {
    return { present: false, payload: undefined };
  }

  const payload = payloadByRoute[route];
  return { present: payload != null, payload };
}

function safeExtractRows(payload) {
  try {
    const rows = extractRows(payload);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

function stateTextFor(state) {
  if (STATE_LABELS instanceof Map) {
    return STATE_LABELS.get(state) ?? state;
  }
  return STATE_LABELS?.[state] ?? state;
}

export function classifyRole(row) {
  if (!isObject(row)) return '未分类';

  const text = ['role', 'tier', 'level', 'tag', 'label']
    .map((key) => row[key])
    .filter((value) => typeof value === 'string')
    .join(' ');

  for (const role of ROLE_KEYS) {
    // 否定子串（batch21 中风险）：非龙头/不是龙头/未达龙头 不分类为龙头
    let idx = text.indexOf(role);
    while (idx >= 0) {
      const before = text.slice(Math.max(0, idx - 6), idx);
      if (!/(非|不是|不属于|未达|未成|没有|无|not\s*|non-?)$/.test(before.trimEnd()) &&
          !/(非|不是|不属于|未达|未成|没有)/.test(before))
        return role;
      idx = text.indexOf(role, idx + role.length);
    }
  }

  return '未分类';
}

export function boardFromRoutes(defs, payloadByRoute, role = 'view') {
  if (!Array.isArray(defs)) return [];
  const effRole = (role && typeof role === 'object') ? role.role : role;

  return defs.flatMap((def) => {
    const item = isObject(def) ? def : {};
    const route = item.route ?? null;
    // batch21 B-H3：未知路由不建板块；edit-only/未知角色不透传行
    // （forbidden 口径同 poolBoard），默认 role=view。
    if (!route || !permissionFor('edit', 'GET', route).allow) return [];
    if (!permissionFor(effRole ?? 'view', 'GET', route).allow) {
      return [{
        key: item.key ?? null, label: item.label ?? null, route,
        state: 'forbidden', stateText: '权限不足（仅编辑，未请求）',
        rows: [], note: '权限不足（仅编辑，未请求）',
      }];
    }
    const { present, payload } = getRoutePayload(payloadByRoute, route);

    if (!present) {
      return [{
        key: item.key ?? null,
        label: item.label ?? null,
        route,
        state: 'missing',
        stateText: stateTextFor('missing'),
        rows: [],
        note: MISSING_NOTE
      }];
    }

    let state;
    try {
      state = classifyState({ data: payload });
    } catch {
      state = 'missing';
    }

    if (typeof state !== 'string' || !state) {
      state = 'missing';
    }

    return [{
      key: item.key ?? null,
      label: item.label ?? null,
      route,
      state,
      stateText: stateTextFor(state),
      rows: ['ok', 'empty', 'partial', 'closed'].includes(state)
        ? stripSensitive(safeExtractRows(payload)
            .filter((r) => !simulatedMarker(r))) : [],
      note: state === 'missing'
        ? MISSING_NOTE
        : item.readOnly
          ? '只读'
          : ''
    }];
  });
}

export function reviewBoard(payloadByRoute, role = 'view') {
  const defs = [
    {
      key: 'auction-log',
      label: '涨停/竞价日志',
      route: '/api/auction-log'
    },
    {
      key: 'auction-review',
      label: '竞价复盘',
      route: '/api/auction-review'
    },
    {
      key: 'review-detail',
      label: '复盘详情',
      route: '/api/review-detail'
    },
    {
      key: 'pick-review',
      label: '选股复盘',
      route: '/api/decision-center/pick-review',
      readOnly: true
    },
    {
      key: 'close-review-evidence',
      label: '收盘复盘证据',
      route: '/api/close-review-evidence'
    }
  ];

  return boardFromRoutes(defs, payloadByRoute, role);
}

export function sectorBoard(payloadByRoute, role = 'view') {
  const defs = [
    {
      key: 'decision-sector-context',
      label: '决策板块上下文',
      route: '/api/decision-sector-context'
    },
    {
      key: 'reference-indexes',
      label: '参考指数',
      route: '/api/reference-indexes'
    },
    {
      key: 'public-sectors',
      label: '公开热点板块',
      route: '/api/research/public-sectors'
    },
    {
      key: 'sector-capture-relations',
      label: '板块捕捉关系',
      route: '/api/research/sector-capture-relations'
    }
  ];

  const boards = boardFromRoutes(defs, payloadByRoute, role);
  const roleGroups = {
    龙头: [],
    中军: [],
    后排: [],
    跟风: [],
    未分类: []
  };

  for (const board of boards) {
    for (const row of board.rows) {
      roleGroups[classifyRole(row)].push(row);
    }
  }

  return { boards, roleGroups };
}

export function learningBoard(payloadByRoute, role = 'view') {
  const defs = [
    {
      key: 'learn-status',
      label: '学习状态',
      route: '/api/learn-status'
    },
    {
      key: 'learnall-status',
      label: '全量学习状态',
      route: '/api/learnall-status'
    },
    {
      key: 'learn-fused',
      label: '融合学习结果',
      route: '/api/learn-fused'
    },
    {
      key: 'learning-runtime',
      label: '学习运行时',
      route: '/api/research/learning-runtime'
    },
    {
      key: 'pick-review',
      label: '选股复盘',
      route: '/api/decision-center/pick-review',
      readOnly: true
    }
  ];

  return boardFromRoutes(defs, payloadByRoute, role);
}

export function marketOverview(statePayload, digestPayload) {
  // batch21 B-H4：missing/信封非法/模拟/拒绝一律清 indices/mood 等业务字段。
  const sim = simulatedMarker(statePayload) || simulatedMarker(digestPayload);
  const bad = !!payloadRejection(statePayload) || !!payloadRejection(digestPayload);
  const envBad = [statePayload, digestPayload].some((v) =>
    v != null && (!isObject(v) || Array.isArray(v) ||
      !validateEnvelope(v, { structuralOnly: true }).ok));
  const missing = statePayload == null && digestPayload == null;
  const clear = sim || bad || envBad || missing;
  const state = isObject(statePayload) && !clear ? statePayload : {};
  const digest = isObject(digestPayload) && !clear ? digestPayload : {};
  const dashboard = isObject(state.dashboard) ? state.dashboard : {};
  const currentQuote = isObject(state.currentQuote) ? state.currentQuote : {};
  const indices = Array.isArray(dashboard.indices)
    ? dashboard.indices
    : Array.isArray(digest.indices) ? digest.indices : [];
  return {
    state: sim ? 'simulated' : (bad || envBad) ? 'error' : missing ? 'missing' : 'ok',
    indices: clear ? [] : stripSensitive(indices.filter((r) => !simulatedMarker(r))),
    mood: clear ? null : stripSensitive(dashboard.mood ?? digest.mood ?? null),
    tradeDate: clear ? null : currentQuote.tradeDate ?? null,
    snapshotDay: clear ? null : state.snapshotDay ?? digest.snapshotDay ?? null,
    sessionRole: clear ? null :
      state.sessionRole ?? dashboard.sessionRole ?? digest.sessionRole ?? null
  };
}

export function analyzeView(payload, expect = {}) {
  const sim = simulatedMarker(payload);
  const bad = !!payloadRejection(payload);
  const envBad = payload != null &&
    (!isObject(payload) || Array.isArray(payload) ||
     !validateEnvelope(payload, { structuralOnly: true }).ok);
  const value = isObject(payload) && !bad && !sim && !envBad ? payload : {};
  const identityBad = !sim && !bad && !envBad && expect.code != null &&
    (value.code == null || String(value.code) !== String(expect.code));
  const missing = !sim && !bad && !envBad && !identityBad && value.code == null;
  // price 负/非数值、pct 非数值、asOf 日期垃圾不 ok（batch21 B-H4）
  const priceBad = value.price != null &&
    (typeof value.price !== 'number' || !Number.isFinite(value.price) || value.price < 0);
  const pctBad = value.pct != null &&
    (typeof value.pct !== 'number' || !Number.isFinite(value.pct));
  const dateBad = value.asOf != null &&
    (typeof value.asOf !== 'string' || !isStrictDateString(value.asOf));
  const invalid = !sim && !bad && !envBad && !identityBad && !missing &&
    (priceBad || pctBad || dateBad);
  const clear = sim || bad || envBad || identityBad || missing || invalid;
  return {
    state: sim ? 'simulated' : (bad || envBad) ? 'error'
      : identityBad ? 'identity_mismatch' : missing ? 'missing'
      : invalid ? 'invalid' : 'ok',
    code: clear ? null : value.code ?? null,
    name: clear ? null : value.name ?? null,
    price: clear ? null : value.price ?? null,
    pct: clear ? null : value.pct ?? null,
    asOf: clear ? null : value.asOf ?? null,
    ma: clear ? null : value.ma ?? null
  };
}

export function createSearchSession() {
  let generation = 0;
  let activeKeyword = null;
  let selectedContext = null;

  const normalizeKeyword = (keyword) =>
    keyword == null ? '' : String(keyword);

  return {
    begin(keyword) {
      generation += 1;
      activeKeyword = normalizeKeyword(keyword);
      selectedContext = null;
      return generation;
    },

    isCurrent(gen, keyword) {
      return (
        gen === generation &&
        normalizeKeyword(keyword) === activeKeyword
      );
    },

    select(item, sourceCard) {
      const value = isObject(item) && !simulatedMarker(item) && !payloadRejection(item) ? item : {};
      const rawCode = value.code;
      const code =
        (typeof rawCode === 'string' || typeof rawCode === 'number') &&
        /^\d{6}$/.test(String(rawCode))
          ? String(rawCode)
          : null;

      selectedContext = {
        code,
        name: value.name == null ? null : redactText(String(value.name)),
        keyword: activeKeyword,
        sourceCard: sourceCard ?? null,
        generation
      };

      return selectedContext;
    },

    context() {
      return selectedContext;
    },

    invalidate() {
      generation += 1;
      activeKeyword = null;
      selectedContext = null;
    }
  };
}