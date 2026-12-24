import { stripSensitive, redactText } from './muse-wiring-sensitive.mjs';
import { payloadRejection, simulatedMarker, rowRejection, todayShanghai } from './muse-wiring-state.mjs';
export function readArrayField(payload, path) {
  if (typeof path !== "string" || !path.trim()) return undefined;

  const tokens = path
    .split(".")
    .filter(Boolean)
    .map((part) => {
      const array = part.endsWith("[]");
      return {
        key: array ? part.slice(0, -2) : part,
        array
      };
    });

  function read(value, index) {
    if (index >= tokens.length) return value;

    const { key, array } = tokens[index];
    // batch78: constructor/__proto__/prototype 路径此前返回原型
    // 对象/函数,字段读取只认自有数据属性。
    if (key === '__proto__' || key === 'constructor' || key === 'prototype')
      return undefined;
    const next = value == null ||
      !Object.prototype.hasOwnProperty.call(value, key)
      ? undefined : value[key];

    if (!array) return read(next, index + 1);
    if (!Array.isArray(next)) return undefined;

    if (index === tokens.length - 1) return next.slice();
    return next.map((item) => read(item, index + 1));
  }

  return read(payload, 0);
}

export function aggregateKline(rows, period, expect = {}) {
  // 红队2 H1:聚合层须接收期望代码。顶层 code 对、行内全是异股时,
  // 此前以首行代码为准聚合,异股 K 线被洗白成目标股证据。任一行
  // code/symbol 非空且 != 期望代码即整包 identity_mismatch:
  // 不聚合、不保留任何行(混排 [异,本,本] 同样整包拒绝,不挑行)。
  const expectCode = typeof expect === 'string' ? expect
    : (expect && typeof expect === 'object'
      ? (expect.code ?? expect.symbol) : null);
  if (expectCode != null && String(expectCode) !== '' && Array.isArray(rows)) {
    const mismatched = [...new Set(rows.flatMap((row) =>
      [row?.code, row?.symbol]
        .filter((c) => c != null && String(c) !== '' &&
          String(c) !== String(expectCode))
        .map(String)))];
    if (mismatched.length) {
      return { rows: [], skipped: rows.length,
        state: 'identity_mismatch', identityMismatch: true,
        expectedCode: String(expectCode), mismatchedCodes: mismatched };
    }
  }
  if (!["day", "week", "month"].includes(period) && !(period === "year" && expect?.yearly === true)) {
    // batch80: 未知周期此前抛错崩前端;如实空结果+全跳过,不冒充聚合
    return { rows: [], skipped: Array.isArray(rows) ? rows.length : 0 };
  }

  if (!Array.isArray(rows)) {
    return { rows: [], skipped: 0 };
  }

  const parsedRows = [];
  let skipped = 0;
  let aggCode = null; // batch78: 混股行此前聚合成一根周/月K

  rows.forEach((row, index) => {
    if (row && typeof row === 'object' && (simulatedMarker(row) || rowRejection(row))) { skipped++; return; }
    const date = parseDate(row?.date);
    const ohlc=[row?.open,row?.high,row?.low,row?.close];
    const rowCode = row?.code ?? row?.symbol ?? null;
    if (!date || !ohlc.every(v=>Number.isFinite(v)&&v>0) || row.high<Math.max(row.open,row.close) || row.low>Math.min(row.open,row.close) || (row.volume!=null&&((!Number.isSafeInteger(row.volume)&&!(row.volumeUnit==="lots"&&Number.isSafeInteger(row.volumeShares)&&row.volumeShares/100===row.volume))||row.volume<0)) || // batch80: 小数成交量此前原样聚合
        // batch78: 负/非有限成交额、零额有量此前原样聚合暴露
        (row.amount!=null&&(!Number.isFinite(row.amount)||row.amount<0)) ||
        (row.amount===0&&Number.isFinite(row.volume)&&row.volume>0) ||
        // batch79: 未来日期行、零量有额此前原样聚合(日期兼容
        // YYYYMMDD;amount 单位未定不在聚合层判均价)
        String(row.date).replaceAll('-','').slice(0,8) >
          todayShanghai().replaceAll('-','') ||
        (Number.isFinite(row.amount)&&row.amount>0&&row.volume===0) ||
        (rowCode!=null&&!/^\d{6}$/.test(String(rowCode))) ||
        (rowCode!=null&&aggCode!=null&&String(rowCode)!==aggCode)) {
      skipped++;
      return;
    }
    if (rowCode!=null&&aggCode==null) aggCode = String(rowCode);
    if (parsedRows.some(p=>p.date.getTime()===date.getTime())) { skipped++; return; }
    parsedRows.push({ row, date, index });
  });

  parsedRows.sort(
    (a, b) => a.date.getTime() - b.date.getTime() || a.index - b.index
  );

  const groups = new Map();

  for (const item of parsedRows) {
    const key = periodKey(item.date, period);
    let group = groups.get(key);

    if (!group) {
      group = {
        date: key,
        values: {
          open: [],
          close: [],
          high: [],
          low: [],
          volume: [],
          amount: []
        }
      };
      groups.set(key, group);
    }

    for (const field of Object.keys(group.values)) {
      group.values[field].push(item.row?.[field]);
    }
  }

  const result = [];

  for (const group of groups.values()) {
    const { values } = group;

    result.push({
      date: group.date,
      open: validSeries(values.open) ? values.open[0] : null,
      close: validSeries(values.close)
        ? values.close[values.close.length - 1]
        : null,
      high: validSeries(values.high) ? Math.max(...values.high) : null,
      low: validSeries(values.low) ? Math.min(...values.low) : null,
      volume: validSeries(values.volume)
        ? values.volume.reduce((sum, value) => sum + value, 0)
        : null,
      amount: validSeries(values.amount)
        ? values.amount.reduce((sum, value) => sum + value, 0)
        : null
    });
  }

  const lastValidDay = parsedRows.length
    ? periodKey(parsedRows.at(-1).date, 'day') : null;
  return { rows: result, skipped, lastValidDay };

  function validSeries(values) {
    return (
      values.length > 0 &&
      values.every(
        (value) => typeof value === "number" && Number.isFinite(value)
      )
    );
  }

  function periodKey(date, targetPeriod) {
    const value = new Date(date.getTime());

    if (targetPeriod === "year") {
      value.setUTCMonth(0, 1);
    } else if (targetPeriod === "week") {
      const day = value.getUTCDay() || 7;
      value.setUTCDate(value.getUTCDate() - day + 1);
    } else if (targetPeriod === "month") {
      value.setUTCDate(1);
    }

    return [
      value.getUTCFullYear(),
      String(value.getUTCMonth() + 1).padStart(2, "0"),
      String(value.getUTCDate()).padStart(2, "0")
    ].join("-");
  }

  function parseDate(value) {
    if (value instanceof Date) {
      return Number.isNaN(value.getTime())
        ? null
        : new Date(value.getTime());
    }

    if (typeof value === "string" && /^\d{8}$/.test(value)) {
      value = `${value.slice(0,4)}-${value.slice(4,6)}-${value.slice(6,8)}`;
    }
    if (
      typeof value === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(value)
    ) {
      const [year, month, day] = value.split("-").map(Number);
      const date = new Date(Date.UTC(year, month - 1, day));

      if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
      ) {
        return null;
      }

      return date;
    }

    if (
      typeof value !== "string" &&
      typeof value !== "number"
    ) {
      return null;
    }

    if (typeof value === "string" && !value.trim()) return null;

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
}

export function hitReasons(payload, expect = {}) {
  if (simulatedMarker(payload) || payloadRejection(payload)) return [];
  const result = [];
  const visited = new WeakSet();

  function walk(value, inheritedPattern) {
    if (value == null || typeof value !== "object") return;
    if (visited.has(value)) return;
    visited.add(value);

    if (Array.isArray(value)) {
      for (const item of value) walk(item, inheritedPattern);
      return;
    }

    const hasPattern = Object.prototype.hasOwnProperty.call(value, "pattern");
    const hasReason = Object.prototype.hasOwnProperty.call(value, "reason");
    const hasConditions = Object.prototype.hasOwnProperty.call(
      value,
      "conditions"
    );
    const pattern = hasPattern ? value.pattern : inheritedPattern;

    const rowCode = value.code ?? value.symbol;
    if ((hasReason || hasConditions) && pattern !== undefined &&
        !simulatedMarker(value) && !rowRejection(value) &&
        /^\d{6}$/.test(String(rowCode ?? '')) &&
        (expect?.code == null || String(rowCode) === String(expect.code))) {
      result.push({
        code: value.code ?? value.symbol,
        pattern: typeof pattern === 'string' ? redactText(pattern) : stripSensitive(pattern), // batch78: 对象形态 pattern 此前原样泄漏敏感键
        reason: hasReason && typeof value.reason === 'string'
          ? redactText(value.reason) : hasReason ? stripSensitive(value.reason) : undefined,
        // batch23 M5：conditions 内异股/error/模拟行过滤不保留
        conditions: hasConditions
          ? stripSensitive(Array.isArray(value.conditions)
              ? value.conditions.filter((c) =>
                  !(c && typeof c === 'object' &&
                    (simulatedMarker(c) || rowRejection(c) ||
                     ((c.code ?? c.symbol) != null &&
                      String(c.code ?? c.symbol) !== String(rowCode)) ||
                     (expect?.code != null && (c.code ?? c.symbol) != null &&
                      String(c.code ?? c.symbol) !== String(expect.code)))))
              : (value.conditions && typeof value.conditions === 'object' &&
                  (simulatedMarker(value.conditions) ||
                   rowRejection(value.conditions) ||
                   ((value.conditions.code ?? value.conditions.symbol) != null &&
                    String(value.conditions.code ?? value.conditions.symbol) !==
                      String(rowCode))))
                ? undefined : value.conditions)
          : undefined
      });
    }

    for (const key of Object.keys(value)) {
      const child = value[key];
      if (child && typeof child === "object") {
        walk(child, pattern);
      }
    }
  }

  walk(payload, undefined);
  return result;
}

export function boardShell(kind, payload, expect = {}) {
  if (!expect || typeof expect !== 'object') expect = {}; // batch78: null 不抛错
  const labels = {
    radar: "雷达",
    review: "复盘",
    paper: "模拟盘",
    risk: "风控"
  };

  if (!Object.prototype.hasOwnProperty.call(labels, kind)) {
    // batch95: 未知 kind 此前抛错崩前端;如实 error 空板不显正常。
    return { kind: typeof kind === 'string' ? kind : null,
      label: '未知板块', state: 'error', rows: [],
      note: '未知板块类型，未判定' };
  }

  const root =
    payload &&
    typeof payload === "object" &&
    !Array.isArray(payload) &&
    payload[kind] != null
      ? payload[kind]
      : payload;

  const bad = [payload, root].some(v => v && typeof v === 'object' && !Array.isArray(v) &&
    !!payloadRejection(v)) || (Array.isArray(root) && !!payloadRejection(root));
  // 第八轮视图层：模拟载荷（含数组行模拟标记）标 simulated、行不透传，
  // 不报 ready（paper 亦然：显式模拟标记不是真实模拟盘账户回包）。
  const sim = simulatedMarker(payload) || simulatedMarker(root);
  const identityBad = expect.code != null && root && typeof root === 'object' &&
    (!Array.isArray(root)
      ? (root.code == null || String(root.code) !== String(expect.code))
      : !root.some((r) => String(r?.code ?? r?.symbol ?? '') === String(expect.code)));
  const dayBad = expect.date != null && root && typeof root === 'object' &&
    (!Array.isArray(root)
      ? ((root.tradeDate ?? root.day ?? root.date) == null ||
         String(root.tradeDate ?? root.day ?? root.date).slice(0, 10) !== String(expect.date).slice(0, 10))
      : !root.some((r) => String(r?.tradeDate ?? r?.day ?? r?.date ?? '')
          .slice(0, 10) === String(expect.date).slice(0, 10)));

  let rows = [];
  let explicitRows = false;
  if (Array.isArray(root)) {
    rows = root; explicitRows = true;
  } else if (root && typeof root === "object") {
    if (Array.isArray(root.rows)) { rows = root.rows; explicitRows = true; }
    else if (Array.isArray(root.items)) { rows = root.items; explicitRows = true; }
    else if (Array.isArray(root.data)) { rows = root.data; explicitRows = true; }
  }

  const noteRaw =
    (root && !Array.isArray(root) && typeof root === "object" ? root.note : undefined) ??
    (payload && !Array.isArray(payload) && typeof payload === "object" ? payload.note : undefined) ??
    "";
  const note = redactText(String(noteRaw ?? ''));

  const rawRowCount = rows.length;
  rows = rows.filter((r) => !simulatedMarker(r) && !rowRejection(r));
  // batch78: 根 code/日期对上但行全是异股/旧日此前仍 ready;
  // 行自带 code/日期与期望不符即整板不放行。
  const rowIdentityBad = expect.code != null && rows.some((r) => {
    const c = r?.code ?? r?.symbol;
    return c != null && String(c) !== String(expect.code);
  });
  const rowDayBad = expect.date != null && rows.some((r) => {
    const d = r?.tradeDate ?? r?.day ?? r?.date;
    return d != null && String(d).slice(0, 10) !== String(expect.date).slice(0, 10);
  });
  const allRowsBad = explicitRows && rawRowCount > 0 && rows.length === 0;
  let state;
  if (sim) state = 'simulated';
  else if (allRowsBad) state = 'error';
  else if (bad) state = 'error';
  else if (identityBad || rowIdentityBad) state = 'identity_mismatch';
  else if (dayBad || rowDayBad) state = 'stale';
  else if (!explicitRows) state = 'missing';
  else if (rows.length === 0) state = 'empty';
  else {
    const declared = (root && !Array.isArray(root) && typeof root === "object"
        ? (root.state ?? root.status) : undefined) ??
      (payload && !Array.isArray(payload) && typeof payload === "object"
        ? (payload.state ?? payload.status) : undefined);
    const d = String(declared ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-');
    // batch23 M5：simulated-data/mock-data 等模拟状态词不 ready
    state = /simulat|mock|demo|fake|模拟|演示/.test(d) ? 'simulated'
      : ['missing', 'unknown', 'error', 'failed', 'pending', 'queued',
        'loading', 'processing', 'waiting', 'not-ready']
        .includes(d) ? 'missing'
      : ['partial', 'incomplete', 'warning', 'degraded'].includes(d) ? 'partial'
      : ['stale', 'expired'].includes(d) ? 'stale' : 'ready';
  }

  return {
    kind,
    label: labels[kind],
    state,
    rows: ['ready', 'empty'].includes(state) ? stripSensitive(rows) : [],
    note: sim ? '模拟数据（非真实）' : note
  };
}
