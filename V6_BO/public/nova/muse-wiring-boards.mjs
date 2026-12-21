import { classifyState, STATE_LABELS } from './muse-wiring-batch1.mjs';
import { payloadRejection, simulatedMarker, observationSimulated, rowRejection, todayShanghai } from './muse-wiring-state.mjs';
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
  // batch22 H7：字段优先级 role>tier>level>tag>label（后排 role 不被
  // 龙头 tag 覆盖）；否定/时态/距离/转向前缀不算当前角色；同字段按
  // 出现位置先者为准（中军转龙头=中军）。
  for (const key of ['role', 'tier', 'level', 'tag', 'label']) {
    const text = row[key];
    if (typeof text !== 'string' || !text) continue;
    const hits = [];
    for (const role of ROLE_KEYS) {
      let idx = text.indexOf(role);
      while (idx >= 0) {
        const before = text.slice(Math.max(0, idx - 8), idx);
        const after = text.slice(idx + role.length, idx + role.length + 4);
        // batch23 M5：前龙头/准龙头（前缀）与龙头候选（后缀）不是当前角色
        if (!/(非|不是|不属于|未达|未成|没有|距离|还差|曾经|曾是|以前|过去|有望|冲击|挑战|转|向|疑似|前|准|拟|潜在|not\s*|non-?)$/.test(before.trimEnd()) &&
            !/(非|不是|不属于|未达|未成|没有|距离|曾经|曾是|以前|过去|有望|冲击|挑战|疑似)/.test(before) &&
            !/^(候选|储备|预备)/.test(after) &&
            // batch78: 龙头已退潮/退潮后不是当前龙头
            !/^[（(]?\s*(已)?(退潮|熄火|失效|结束)/.test(after))
          hits.push({ role, idx });
        idx = text.indexOf(role, idx + role.length);
      }
    }
    if (hits.length) return hits.sort((a, b) => a.idx - b.idx)[0].role;
  }
  return '未分类';
}

// 05: 缺省/空角色统一 unknown 默认拒绝，不冒充 view。
export function boardFromRoutes(defs, payloadByRoute, role = 'unknown') {
  if (!Array.isArray(defs)) return [];
  const effRole = (role && typeof role === 'object') ? role.role : role;

  return defs.flatMap((def) => {
    const item = isObject(def) ? def : {};
    const route = item.route ?? null;
    // batch21 B-H3：未知路由不建板块；edit-only/未知角色不透传行
    // （forbidden 口径同 poolBoard），默认 role=unknown。
    if (!route || !permissionFor('edit', 'GET', route).allow) return [];
    if (!permissionFor(effRole ?? 'unknown', 'GET', route).allow) {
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

    // batch80: 载荷生成/更新时点在未来或垃圾此前整板 ok 透传行
    const stampBad = isObject(payload) && !Array.isArray(payload) &&
      ['generatedAt', 'updatedAt'].some((k) => {
        const v = payload[k];
        if (v == null || v === '') return false;
        const t = typeof v === 'number' ? v
          : typeof v === 'string' ? Date.parse(v) : NaN;
        return !Number.isFinite(t) || t <= 0 || t > Date.now() + 5 * 60000;
      });
    if (stampBad && ['ok', 'empty', 'partial', 'closed'].includes(state))
      state = 'error';
    // batch79: 行代码非六位/行日期在未来此前整板 ok 透传
    // batch80: 行 pct=999/量额为负/非法日历日/同股同日重复此前 ok
    const rawRows = ['ok', 'empty', 'partial', 'closed'].includes(state)
      ? safeExtractRows(payload) : [];
    const seenRow = new Set();
    const goodRows = rawRows.filter((r) => {
      if (simulatedMarker(r) || rowRejection(r)) return false;
      if (!r || typeof r !== 'object') return false;
      if (r.code != null && !/^\d{6}$/.test(String(r.code)) &&
          !/^BK\d{4}$/i.test(String(r.code))) return false;
      const rd = r.date ?? r.tradeDate ?? r.day;
      if (rd != null && rd !== '') {
        const ds = String(rd).slice(0, 10);
        const d = ds.replaceAll('-', '');
        if (!/^\d{8}$/.test(d) || d > todayShanghai().replaceAll('-', '') ||
            !isStrictDateString(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}`))
          return false;
      }
      const pct = r.pct ?? r.changePct;
      if (typeof pct === 'number' && (!Number.isFinite(pct) || Math.abs(pct) > 35))
        return false;
      for (const k of ['volume', 'amount'])
        if (typeof r[k] === 'number' && (!Number.isFinite(r[k]) || r[k] < 0))
          return false;
      if (r.code != null && rd != null && rd !== '') {
        const key = `${r.code}|${String(rd).slice(0, 10)}`;
        if (seenRow.has(key)) return false;
        seenRow.add(key);
      }
      return true;
    });
    if (state === 'ok' && rawRows.length && goodRows.length < rawRows.length)
      state = goodRows.length ? 'partial' : 'error';
    return [{
      key: item.key ?? null,
      label: item.label ?? null,
      route,
      state,
      stateText: stateTextFor(state),
      rows: stripSensitive(goodRows),
      note: state === 'missing'
        ? MISSING_NOTE
        : item.readOnly
          ? '只读'
          : ''
    }];
  });
}

export function reviewBoard(payloadByRoute, role = 'unknown') {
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

export function sectorBoard(payloadByRoute, role = 'unknown') {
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

export function learningBoard(payloadByRoute, role = 'unknown') {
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
  // batch22 H7：错误行过滤、旧/未来日期不 ok
  // batch78: 指数行负价/涨跌幅 999%/同指数重复此前整板 ok;
  // 字段存在才校验(只有名称的行保留),重复只留首行并标 partial。
  const seenIndex = new Set();
  const goodIndices = indices.filter((r) => {
    if (simulatedMarker(r) || rowRejection(r)) return false;
    if (!r || typeof r !== 'object') return false;
    const price = r.price ?? r.value ?? r.close;
    if (price != null &&
        (typeof price !== 'number' || !Number.isFinite(price) || price <= 0))
      return false;
    const pct = r.pct ?? r.changePct;
    if (pct != null &&
        (typeof pct !== 'number' || !Number.isFinite(pct) || Math.abs(pct) > 35))
      return false;
    // batch80: 指数行代码垃圾/行日期在未来或非法日历此前整板 ok
    if (r.code != null && !/^\d{6}$/.test(String(r.code)) &&
        !/^BK\d{4}$/i.test(String(r.code))) return false;
    const rd = r.date ?? r.tradeDate ?? r.day;
    if (rd != null && rd !== '') {
      const d = String(rd).slice(0, 10).replaceAll('-', '');
      if (!/^\d{8}$/.test(d) || d > todayShanghai().replaceAll('-', '') ||
          !isStrictDateString(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}`))
        return false;
    }
    const key = r.code ?? r.name;
    if (key != null) {
      if (seenIndex.has(String(key))) return false;
      seenIndex.add(String(key));
    }
    return true;
  });
  const dayOf = (v) => {
    const t = String(v ?? '').trim();
    if (/^\d{8}$/.test(t)) return `${t.slice(0,4)}-${t.slice(4,6)}-${t.slice(6,8)}`;
    return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null;
  };
  const refDay = todayShanghai();
  const dateStale = [currentQuote.tradeDate, state.snapshotDay,
    digest.snapshotDay].some((v) => {
    if (v == null || v === '') return false;
    const d = dayOf(v);
    if (!d || !isStrictDateString(d)) return true;
    return d > refDay ||
      (Date.parse(refDay) - Date.parse(d)) > 30 * 86400000;
  });
  // batch23 M5：双空对象无任何业务字段不 ok
  const hasBusiness = goodIndices.length > 0 ||
    (dashboard.mood ?? digest.mood) != null ||
    currentQuote.tradeDate != null || state.snapshotDay != null ||
    digest.snapshotDay != null ||
    (state.sessionRole ?? dashboard.sessionRole ?? digest.sessionRole) != null;
  const emptyBusiness = !clear && !hasBusiness;
  const rowBad = indices.length > 0 && goodIndices.length === 0;
  const partialRows = (goodIndices.length > 0 && goodIndices.length < indices.length) ||
    // batch79: 指数数组明确为空仅剩 mood 此前整板 ok
    (Array.isArray(dashboard.indices) && dashboard.indices.length === 0 &&
     !Array.isArray(digest.indices));
  const clearAll = clear || dateStale || rowBad || emptyBusiness;
  return {
    state: sim ? 'simulated' : (bad || envBad || rowBad) ? 'error'
      : (missing || emptyBusiness) ? 'missing' : dateStale ? 'stale'
      : partialRows ? 'partial' : 'ok',
    indices: clearAll ? [] : stripSensitive(goodIndices),
    mood: clearAll ? null : stripSensitive(dashboard.mood ?? digest.mood ?? null),
    tradeDate: clearAll ? null : currentQuote.tradeDate ?? null,
    snapshotDay: clearAll ? null : state.snapshotDay ?? digest.snapshotDay ?? null,
    // batch80: sessionRole 为对象时此前原样泄漏敏感键,统一脱敏
    sessionRole: clearAll ? null : stripSensitive(
      state.sessionRole ?? dashboard.sessionRole ?? digest.sessionRole ?? null)
  };
}

export function analyzeView(payload, expect = {}) {
  if (!expect || typeof expect !== 'object') expect = {}; // batch78: null 不抛错
  const sim = observationSimulated('/api/analyze', payload);
  const bad = !!payloadRejection(payload);
  const envBad = payload != null &&
    (!isObject(payload) || Array.isArray(payload) ||
     !validateEnvelope(payload, { kind: 'analyze', structuralOnly: true }).ok);
  const value = isObject(payload) && !bad && !sim && !envBad ? payload : {};
  const identityBad = !sim && !bad && !envBad && expect.code != null &&
    (value.code == null || String(value.code) !== String(expect.code));
  const missing = !sim && !bad && !envBad && !identityBad && value.code == null;
  // batch23 M5：代码非六位（ABC）/无价不 ok
  const codeBad = value.code != null && !/^\d{6}$/.test(String(value.code));
  // price 缺失/负/非数值、pct 非数值、asOf 日期垃圾不 ok（batch21 B-H4）
  const priceBad = value.price == null ||
    (typeof value.price !== 'number' || !Number.isFinite(value.price) || value.price <= 0);
  const pctBad = value.pct != null &&
    (typeof value.pct !== 'number' || !Number.isFinite(value.pct) ||
     Math.abs(value.pct) > 35); // batch79: pct=999 此前 ok
  const dateBad = value.asOf != null &&
    (typeof value.asOf !== 'string' || !isStrictDateString(value.asOf));
  // batch22 H7：asOf 未来/过旧不 ok（期望日已知时以期望日为参照）
  const refDay = expect.date ?? expect.day ?? todayShanghai();
  const asOfDay = typeof value.asOf === 'string' ? value.asOf.slice(0, 10) : null;
  const dateFuture = !dateBad && asOfDay != null && asOfDay > String(refDay).slice(0, 10);
  const dateStale = !dateBad && asOfDay != null &&
    (Date.parse(String(refDay).slice(0, 10)) - Date.parse(asOfDay)) > 30 * 86400000;
  // batch78: ma 负值/字符串/与现价差数量级此前 ok 暴露;
  // 已知均线字段存在须为正有限且与现价同数量级(5 倍内)。
  const maBad = value.ma != null && (!isObject(value.ma) || Array.isArray(value.ma) ||
    ['ma5', 'ma10', 'ma20', 'ma60'].some((k) => value.ma[k] != null &&
      (typeof value.ma[k] !== 'number' || !Number.isFinite(value.ma[k]) ||
       value.ma[k] <= 0 || (!priceBad &&
         (value.ma[k] > value.price * 5 || value.ma[k] < value.price / 5)))));
  // batch80: 量额为负/高低倒挂/开收前收非正/涨跌停倒挂此前 ok
  const numBad = (v, pos) => v != null &&
    (typeof v !== 'number' || !Number.isFinite(v) || (pos ? v <= 0 : v < 0));
  const ohlcBad = numBad(value.volume, false) || numBad(value.amount, false) ||
    numBad(value.open, true) || numBad(value.close, true) ||
    numBad(value.prevClose, true) || numBad(value.high, true) ||
    numBad(value.low, true) ||
    (typeof value.high === 'number' && typeof value.low === 'number' &&
     value.high < value.low) ||
    (typeof value.limitUp === 'number' && typeof value.limitDown === 'number' &&
     value.limitUp < value.limitDown);
  // batch81: pct 与现价/前收严重不一致、现价越出 [low,high] 此前 ok
  const pctMismatch = !priceBad && typeof value.prevClose === 'number' &&
    value.prevClose > 0 && typeof value.pct === 'number' &&
    Number.isFinite(value.pct) &&
    Math.abs(value.pct - (value.price / value.prevClose - 1) * 100) > 1;
  const priceOutOfRange = !priceBad &&
    ((typeof value.high === 'number' && value.price > value.high + 0.01) ||
     (typeof value.low === 'number' && value.price < value.low - 0.01));
  // batch82: 开/收越出 [low,high]、涨停价低于现价/跌停价高于现价此前 ok
  const ohlcRangeBad = ['open', 'close'].some((k) =>
      typeof value[k] === 'number' &&
      ((typeof value.high === 'number' && value[k] > value.high + 0.01) ||
       (typeof value.low === 'number' && value[k] < value.low - 0.01))) ||
    (!priceBad && typeof value.limitUp === 'number' &&
      value.limitUp < value.price - 0.01) ||
    (!priceBad && typeof value.limitDown === 'number' &&
      value.limitDown > value.price + 0.01);
  // batch82: 零量有额、额/量均价在股/手双单位下均出高低外此前 ok
  const amountBad = (value.volume === 0 &&
      typeof value.amount === 'number' && value.amount > 0) ||
    (typeof value.volume === 'number' && value.volume > 0 &&
     typeof value.amount === 'number' && value.amount > 0 &&
     typeof value.high === 'number' && typeof value.low === 'number' &&
     ![value.amount / value.volume, value.amount / (value.volume * 100)]
       .some((avg) => avg >= value.low * 0.98 && avg <= value.high * 1.02));
  // batch82: name 为对象此前显 [object Object] 且 ok
  const nameBad = value.name != null && typeof value.name !== 'string';
  const invalid = !sim && !bad && !envBad && !identityBad && !missing &&
    (codeBad || priceBad || pctBad || dateBad || dateFuture || maBad || ohlcBad ||
     pctMismatch || priceOutOfRange || ohlcRangeBad || amountBad || nameBad);
  const stale = !sim && !bad && !envBad && !identityBad && !missing &&
    !invalid && dateStale;
  const clear = sim || bad || envBad || identityBad || missing || invalid || stale;
  return {
    state: sim ? 'simulated' : (bad || envBad) ? 'error'
      : identityBad ? 'identity_mismatch' : missing ? 'missing'
      : invalid ? 'invalid' : stale ? 'stale' : 'ok',
    code: clear ? null : value.code ?? null,
    name: clear ? null : (value.name == null ? null : redactText(String(value.name))),
    price: clear ? null : value.price ?? null,
    pct: clear ? null : value.pct ?? null,
    asOf: clear ? null : value.asOf ?? null,
    ma: clear ? null : stripSensitive(value.ma ?? null)
  };
}

export function createSearchSession() {
  let generation = 0;
  let activeKeyword = null;
  let selectedContext = null;
  let active = true; // batch80: 已 invalidate 后 select 此前仍复活上下文(初始 select 为既有契约)

  const normalizeKeyword = (keyword) =>
    keyword == null ? '' : String(keyword);

  return {
    begin(keyword) {
      generation += 1;
      active = true;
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
      if (!active) { selectedContext = null; return null; }
      const value = isObject(item) && !simulatedMarker(item) && !payloadRejection(item) ? item : {};
      const rawCode = value.code;
      const code =
        (typeof rawCode === 'string' || typeof rawCode === 'number') &&
        /^\d{6}$/.test(String(rawCode))
          ? String(rawCode)
          : null;

      // batch81: 非模拟/非拒绝行代码垃圾此前仍建 code=null 上下文
      // 冒充已选;模拟/拒绝行保留既有 code=null 上下文契约
      if (code === null && isObject(item) && !simulatedMarker(item) &&
          !payloadRejection(item)) { selectedContext = null; return null; }
      selectedContext = {
        code,
        // batch82: name 非字符串不建 [object Object] 上下文名
        name: typeof value.name === 'string' ? redactText(value.name) : null,
        keyword: activeKeyword,
        sourceCard: sourceCard ?? null,
        generation
      };

      return { ...selectedContext };
    },

    context() {
      return selectedContext ? { ...selectedContext } : null;
    },

    invalidate() {
      generation += 1;
      active = false;
      activeKeyword = null;
      selectedContext = null;
    }
  };
}