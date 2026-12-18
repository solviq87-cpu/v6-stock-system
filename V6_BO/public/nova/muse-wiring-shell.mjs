import { registry } from "./muse-wiring-registry.mjs";
import {
  POOLS22,
  PATTERNS6,
  STATE_LABELS,
  classifyState,
  escapeHtml,
  formatField,
  filterRows,
  sortRows,
  paginate
} from "./muse-wiring-batch1.mjs";
import {
  READ_ONLY_ROUTES,
  planCardQuery,
  executeCardQuery,
  extractRows
} from "./muse-wiring-cards.mjs";

export const WRITE_CARDS = new Set([
  "C07",
  "C08",
  "C09",
  "C11",
  "C13",
  "C14",
  "C15",
  "C16",
  "C25",
  "C28",
  "C35",
  "C36"
]);

const hasOwn = (value, key) =>
  value != null && Object.prototype.hasOwnProperty.call(value, key);

const collectionValues = value => {
  if (value instanceof Map) return [...value.values()];
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value.cards)) return value.cards;
  if (value && typeof value === "object") return Object.values(value);
  return [];
};

const findCard = cardId => {
  if (registry instanceof Map) return registry.get(cardId);

  if (hasOwn(registry, cardId)) return registry[cardId];

  return collectionValues(registry).find(
    card => card && String(card.id ?? card.cardId ?? card.code) === cardId
  );
};

const routePath = route => {
  if (typeof route === "string") return route;
  if (!route || typeof route !== "object") return null;
  return route.path ?? route.route ?? route.url ?? route.endpoint ?? null;
};

const routeList = value => {
  if (!value) return [];
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value;
  if (value instanceof Set) return [...value];
  if (value instanceof Map) return [...value.values()];
  return [];
};

const readonlyRoutePaths = (() => {
  const values =
    READ_ONLY_ROUTES instanceof Set
      ? [...READ_ONLY_ROUTES]
      : routeList(READ_ONLY_ROUTES);

  return new Set(values.map(routePath).filter(Boolean));
})();

const plannedRoutes = cardId => {
  try {
    const plan = planCardQuery(cardId);
    if (!plan) return [];

    if (Array.isArray(plan)) return plan;

    return routeList(
      plan.routes ??
        plan.route ??
        plan.paths ??
        plan.queries ??
        plan.endpoints ??
        plan.path
    );
  } catch {
    return [];
  }
};

const cardRoutes = (card, cardId) => {
  const declared = routeList(
    card.routes ??
      card.apiRoutes ??
      card.endpoints ??
      card.route ??
      card.path ??
      card.api
  );

  const source = declared.length ? declared : plannedRoutes(cardId);
  const seen = new Set();

  return source
    .map(routePath)
    .filter(path => {
      if (!path || seen.has(path)) return false;
      seen.add(path);
      return true;
    })
    .map(path => {
      const readOnly = readonlyRoutePaths.has(path);
      return {
        path,
        readOnly,
        reason: readOnly
          ? "已确认只读可查询"
          : "写操作或待后台确认不自动调用"
      };
    });
};

export function cardShell(cardId) {
  const id = String(cardId);
  const card = findCard(id);

  if (!card) {
    throw new Error(`未知卡片: ${id}`);
  }

  const routes = cardRoutes(card, id);

  return {
    id,
    name: card.name ?? card.title ?? card.label ?? id,
    priority: card.priority ?? null,
    status: registry.bindingStatus(id),
    criteria:
      card.criteria ??
      card.acceptanceCriteria ??
      card.acceptance ??
      card.requirements ??
      null,
    routes,
    writeCard: WRITE_CARDS.has(id),
    canQuery: routes.some(route => route.readOnly)
  };
}

export function createCardSession() {
  let selected = null;
  let version = 0;
  let storedCardId = null;
  let storedResult;
  let hasStoredResult = false;

  const clearResult = () => {
    storedCardId = null;
    storedResult = undefined;
    hasStoredResult = false;
  };

  const resultGeneration = result => {
    if (!result || typeof result !== "object") return null;

    const value =
      result.generation ??
      result.__generation ??
      result.sessionGeneration ??
      result.meta?.generation;

    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : null;
  };

  return {
    select(cardId) {
      const shell = cardShell(cardId);
      selected = shell;
      version += 1;
      clearResult();

      return {
        ...shell,
        generation: version
      };
    },

    current() {
      return selected;
    },

    setResult(cardId, result) {
      const id = String(cardId);
      const suppliedGeneration = resultGeneration(result);

      if (
        !selected ||
        selected.id !== id ||
        suppliedGeneration === null ||
        suppliedGeneration !== version
      ) {
        return false;
      }

      storedCardId = id;
      storedResult = result;
      hasStoredResult = true;
      return true;
    },

    resultFor(cardId) {
      const id = String(cardId);

      if (
        !selected ||
        selected.id !== id ||
        storedCardId !== id ||
        !hasStoredResult
      ) {
        return undefined;
      }

      return storedResult;
    },

    invalidate() {
      version += 1;
      clearResult();
      return version;
    },

    generation() {
      return version;
    }
  };
}

const POOL_SOURCES = new Map([
  ["竞价引力", "/api/auction-resonance"],
  ["盘中动量", "/api/intraday-strong"],
  ["洗盘观察", "/api/wash-trend"],
  ["封板前哨", "/api/preseal"],
  ["短线信号", "/api/shortline"],
  ["量化发现", "/api/quant-picks"],
  ["全部命中", "/api/v6/matches"]
]);

const itemName = item => {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return String(item ?? "");
  return String(
    item.name ?? item.pool ?? item.pattern ?? item.label ?? item.title ?? item.id ?? ""
  );
};

const stateLabel = state => {
  if (STATE_LABELS instanceof Map) {
    return STATE_LABELS.get(state) ?? String(state);
  }

  return STATE_LABELS?.[state] ?? String(state);
};

const classifyPayload = payload => {
  try {
    return classifyState({ data: payload });
  } catch {
    return "missing";
  }
};

const rowsFrom = payload => {
  try {
    const rows = extractRows(payload);
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
};

// 主工程18:33 C03映射：系统精选=dashboard.rows回退pool；量化发现=quant-picks；
// 形态前沿=ztPre；全部命中=v6/matches；涨停图谱=review()+ztReviewPoolMeta.tradeDate。
// ztPre/review 路由契约未同步前不调用错误路由，缺档/锁定不当空池。
const POOL_SPECIAL = new Map([
  ["系统精选", { key: "/api/state", label: "dashboard.rows（回退 pool）" }],
  ["形态前沿", { key: "ztPre", label: "ztPre（路由待后台确认）" }],
  ["涨停图谱", { key: "review", label: "review()（路由待后台确认）" }]
]);
export function poolBoard(payloadByRoute = {}) {
  return collectionValues(POOLS22).map(poolItem => {
    const pool = itemName(poolItem);
    const special = POOL_SPECIAL.get(pool);
    if (special) {
      if (!hasOwn(payloadByRoute, special.key)) {
        return { pool, source: special.label, state: "missing", label: "待后台确认路由/未取数", rows: [] };
      }
      const payload = payloadByRoute[special.key];
      if (payload?.locked === true) return { pool, source: special.label, state: "locked", label: "已锁定（非空池）", rows: [] };
      let rows = [];
      if (pool === "系统精选") {
        const dash = payload?.dashboard;
        rows = Array.isArray(dash?.rows) ? dash.rows : rowsFrom(dash?.pool ?? payload?.pool);
        if (!dash && !payload?.pool) return { pool, source: special.label, state: "missing", label: "缺档（dashboard/pool 均无）", rows: [] };
      } else {
        rows = rowsFrom(payload);
      }
      const tradeDate = payload?.ztReviewPoolMeta?.tradeDate ?? null;
      return { pool, source: special.label, state: rows.length ? "ready" : "empty", label: rows.length ? "正常" : "真实空池", rows, tradeDate };
    }
    const source = POOL_SOURCES.get(pool) ?? null;

    if (!source) {
      return {
        pool,
        source: null,
        state: "missing",
        label: "待后台确认路由",
        rows: []
      };
    }

    if (!hasOwn(payloadByRoute, source)) {
      return {
        pool,
        source,
        state: "missing",
        label: stateLabel("missing"),
        rows: []
      };
    }

    const payload = payloadByRoute[source];
    const state = classifyPayload(payload);

    return {
      pool,
      source,
      state,
      label: stateLabel(state),
      rows: rowsFrom(payload)
    };
  });
}

const patternField = row =>
  [row?.pattern, row?.form, row?.shape]
    .filter(value => value != null)
    .map(String)
    .join(" ");

export function evidenceBoard(payloadByRoute = {}) {
  const matchesRoute = "/api/v6/matches";
  const strategyRoute = "/api/research/strategy36";
  const matchRows = hasOwn(payloadByRoute, matchesRoute)
    ? rowsFrom(payloadByRoute[matchesRoute])
    : [];

  const patterns = collectionValues(PATTERNS6).map(patternItem => {
    const name = itemName(patternItem);
    const rows = matchRows.filter(row => patternField(row).includes(name));
    const state = rows.length ? classifyPayload(rows) : "missing";

    return {
      name,
      state,
      label: stateLabel(state),
      rows
    };
  });

  const hasStrategy = hasOwn(payloadByRoute, strategyRoute);
  const strategyState = hasStrategy
    ? classifyPayload(payloadByRoute[strategyRoute])
    : "missing";

  return {
    patterns,
    conditions: {
      total: 14,
      state: strategyState,
      label: stateLabel(strategyState),
      note: "十四条件逐项契约待后台确认"
    },
    rules: {
      total: 36,
      state: strategyState,
      label: stateLabel(strategyState),
      note: "36规则逐项契约待后台确认"
    }
  };
}

export function confirmWrite(cardId, action) {
  return {
    cardId,
    action,
    requiresConfirm: true,
    autoCall: false,
    message: "写操作须二次确认且待主工程确认契约，本页不自动调用"
  };
}

export function listView(
  rows,
  {
    query = "",
    sortKey = null,
    dir = "asc",
    page = 1,
    size = 20
  } = {}
) {
  const source = Array.isArray(rows) ? rows : [];
  const filtered = filterRows(source, { query });
  const sorted = sortRows(filtered, sortKey, dir);
  const result = paginate(sorted, page, size);

  if (Array.isArray(result)) {
    const safeSize = Math.max(1, Number(size) || 20);
    const safePage = Math.max(1, Number(page) || 1);

    return {
      rows: result,
      total: sorted.length,
      page: safePage,
      pages: Math.ceil(sorted.length / safeSize)
    };
  }

  return {
    rows: Array.isArray(result?.rows)
      ? result.rows
      : Array.isArray(result?.items)
        ? result.items
        : [],
    total: Number(result?.total ?? sorted.length),
    page: Number(result?.page ?? page),
    pages: Number(
      result?.pages ??
        result?.totalPages ??
        Math.ceil(sorted.length / Math.max(1, Number(size) || 20))
    )
  };
}