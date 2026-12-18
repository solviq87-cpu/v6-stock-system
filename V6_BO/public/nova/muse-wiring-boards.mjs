import { classifyState, STATE_LABELS } from './muse-wiring-batch1.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
import { extractRows } from './muse-wiring-cards.mjs';
import { stripSensitive } from './muse-wiring-sensitive.mjs';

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
    if (text.includes(role)) return role;
  }

  return '未分类';
}

export function boardFromRoutes(defs, payloadByRoute) {
  if (!Array.isArray(defs)) return [];

  return defs.map((def) => {
    const item = isObject(def) ? def : {};
    const route = item.route ?? null;
    const { present, payload } = getRoutePayload(payloadByRoute, route);

    if (!route || !present) {
      return {
        key: item.key ?? null,
        label: item.label ?? null,
        route,
        state: 'missing',
        stateText: stateTextFor('missing'),
        rows: [],
        note: MISSING_NOTE
      };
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

    return {
      key: item.key ?? null,
      label: item.label ?? null,
      route,
      state,
      stateText: stateTextFor(state),
      rows: ['ok', 'empty', 'partial', 'closed'].includes(state)
        ? safeExtractRows(payload) : [],
      note: state === 'missing'
        ? MISSING_NOTE
        : item.readOnly
          ? '只读'
          : ''
    };
  });
}

export function reviewBoard(payloadByRoute) {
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

  return boardFromRoutes(defs, payloadByRoute);
}

export function sectorBoard(payloadByRoute) {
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

  const boards = boardFromRoutes(defs, payloadByRoute);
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

export function learningBoard(payloadByRoute) {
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

  return boardFromRoutes(defs, payloadByRoute);
}

export function marketOverview(statePayload, digestPayload) {
  // 第八轮视图层：模拟回包不透传指数/情绪报 ok，标 simulated 且数据清空。
  const sim = simulatedMarker(statePayload) || simulatedMarker(digestPayload);
  const bad = !!payloadRejection(statePayload) || !!payloadRejection(digestPayload);
  const state = isObject(statePayload) && !bad && !sim ? statePayload : {};
  const digest = isObject(digestPayload) && !bad && !sim ? digestPayload : {};
  const dashboard = isObject(state.dashboard) ? state.dashboard : {};
  const currentQuote = isObject(state.currentQuote) ? state.currentQuote : {};

  const indices = Array.isArray(dashboard.indices)
    ? dashboard.indices
    : Array.isArray(digest.indices)
      ? digest.indices
      : [];

  return {
    state: sim ? 'simulated' : bad ? 'error' : statePayload == null ? 'missing' : 'ok',
    indices: bad || sim ? [] : indices,
    mood: bad || sim ? null : dashboard.mood ?? digest.mood ?? null,
    tradeDate: bad || sim ? null : currentQuote.tradeDate ?? null,
    snapshotDay: bad || sim ? null : state.snapshotDay ?? digest.snapshotDay ?? null,
    sessionRole: bad || sim ? null :
      state.sessionRole ??
      dashboard.sessionRole ??
      digest.sessionRole ??
      null
  };
}

export function analyzeView(payload, expect = {}) {
  const sim = simulatedMarker(payload);
  const bad = !!payloadRejection(payload);
  const value = isObject(payload) && !bad && !sim ? payload : {};
  const identityBad = !sim && expect.code != null &&
    (value.code == null || String(value.code) !== String(expect.code));

  return {
    state: sim ? 'simulated' : bad ? 'error' : identityBad ? 'identity_mismatch'
      : value.code == null ? 'missing' : 'ok',
    code: sim || identityBad ? null : value.code ?? null,
    name: sim ? null : value.name ?? null,
    price: sim ? null : value.price ?? null,
    pct: sim ? null : value.pct ?? null,
    asOf: sim ? null : value.asOf ?? null,
    ma: sim ? null : value.ma ?? null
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
      const value = isObject(item) && !simulatedMarker(item) ? item : {};
      const rawCode = value.code;
      const code =
        (typeof rawCode === 'string' || typeof rawCode === 'number') &&
        /^\d{6}$/.test(String(rawCode))
          ? String(rawCode)
          : null;

      selectedContext = {
        code,
        name: value.name ?? null,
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