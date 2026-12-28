import {isSensitiveKey,redactText,maskSensitiveValue,stripSensitive} from './muse-wiring-sensitive.mjs';
import { payloadRejection, simulatedMarker } from './muse-wiring-state.mjs';
export const POOLS22 = Object.freeze([
  '系统精选',
  '量化发现',
  '竞价引力',
  '盘中动量',
  '一进二',
  '二进三',
  '连板接力',
  '异动轨迹',
  '十四条件',
  '重点跟踪',
  '全部命中',
  '趋势轨道',
  '形态前沿',
  '全市场扫描',
  '稳态上行',
  '小阳线',
  '蓄势池',
  '补涨链',
  '涨停图谱',
  '洗盘观察',
  '封板前哨',
  '短线信号'
]);

export const PATTERNS6 = Object.freeze([
  'N字反转',
  '倍量过左峰',
  '均线粘合',
  '箱体突破',
  '老鸭头',
  '强势趋势'
]);

export const STATE_LABELS = Object.freeze({
  loading: '加载中',
  error: '加载失败',
  permission: '无访问权限',
  offline: '网络不可用',
  empty: '暂无数据',
  missing: '数据缺失',
  stale: '数据可能已过期',
  partial: '数据不完整',
  closed: '市场已休市',
  simulated: '模拟数据（非真实）',
  ok: '数据正常'
});

const VALID_STATES = new Set(Object.keys(STATE_LABELS));
const CLOSED_STATUSES = new Set([
  'closed',
  'close',
  'market_closed',
  'market-closed',
  '休市',
  '已休市'
]);

const EMPTY_STATUSES = new Set(['empty', 'no_data', 'no-data']);
const PARTIAL_STATUSES = new Set(['partial', 'incomplete']);
const STALE_STATUSES = new Set(['stale', 'expired']);
const OFFLINE_STATUSES = new Set(['offline', 'network_error', 'network-error']);
const ERROR_STATUSES = new Set(['error', 'failed', 'failure']);

function normalizeStatus(status) {
  return typeof status === 'string'
    ? status.trim().toLowerCase().replace(/[\s_]+/g, '-') : status;
}
// batch21 中风险：标量/状态弱同义词不报 ok
const WEAK_STATUS_STATE = {
  pending: 'missing', queued: 'missing', queue: 'missing', waiting: 'missing',
  processing: 'missing', 'in-progress': 'missing', loading: 'missing',
  fetching: 'missing', syncing: 'missing', retrying: 'missing',
  scheduled: 'missing', draft: 'missing', submitted: 'missing',
  'not-ready': 'missing', unknown: 'missing', missing: 'missing',
  unjudged: 'missing', unavailable: 'missing', 'not-run': 'missing',
  simulated: 'simulated', simulation: 'simulated', mock: 'simulated',
  demo: 'simulated', fake: 'simulated', sandbox: 'simulated',
  partial: 'partial', incomplete: 'partial', warning: 'partial',
  degraded: 'partial', stale: 'stale', expired: 'stale',
  locked: 'permission', forbidden: 'permission', unauthorized: 'permission',
  error: 'error', failed: 'error', failure: 'error', rejected: 'error',
  denied: 'error', offline: 'offline',
};

function isEmptyData(data) {
  if (Array.isArray(data)) return data.length === 0;
  if (data && typeof data === 'object') return Object.keys(data).length === 0;
  return false;
}

/** 根据接口上下文判断卡片状态。假正常防护：ok:false/error/allowed:false/
 * ready:false/未知状态/身份与日期不一致一律不报 ok。 */
export function classifyState({
  loading = false,
  error = null,
  status = null,
  data,
  stale = false,
  partial = false,
  offline = false,
  expectCode = null,
  expectDate = null
} = {}) {
  const normalizedStatus = normalizeStatus(status);
  const errStatus = error && typeof error === 'object'
    ? (error.status ?? error.response?.status ?? null) : null;

  if (loading) return 'loading';

  const dataObj = data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  if (
    status === 401 || status === 403 || errStatus === 401 || errStatus === 403 ||
    normalizedStatus === '401' || normalizedStatus === '403' ||
    normalizedStatus === 'permission' ||
    normalizedStatus === 'unauthorized' ||
    normalizedStatus === 'forbidden' ||
    error?.code === 'PERMISSION' ||
    Object.is(dataObj?.allowed, false)
  ) {
    return 'permission';
  }

  if (typeof normalizedStatus === 'string' && WEAK_STATUS_STATE[normalizedStatus] &&
      !['ok'].includes(normalizedStatus))
    return WEAK_STATUS_STATE[normalizedStatus];
  // batch22 中风险：status 参数字符串同信封真源（'500'/auth-failed/
  // not-available 等不报 ok）；closed/empty 等业务状态真源不判拒。
  if (typeof normalizedStatus === 'string' && normalizedStatus &&
      !CLOSED_STATUSES.has(normalizedStatus) &&
      !EMPTY_STATUSES.has(normalizedStatus)) {
    const rej = payloadRejection({ status: normalizedStatus });
    if (rej) return rej === 'locked' ? 'permission'
      : rej === 'stale' ? 'stale' : 'error';
  }
  if (offline || OFFLINE_STATUSES.has(normalizedStatus)) return 'offline';
  if (error || ERROR_STATUSES.has(normalizedStatus)) return 'error';
  if (typeof status === 'number' && status >= 400) return 'error';

  if (data === null || data === undefined || data === '') return 'missing';
  if (Object.is(data, false)) return 'error';
  if (typeof data === 'string') {
    const t = normalizeStatus(data);
    if (WEAK_STATUS_STATE[t]) return WEAK_STATUS_STATE[t];
    if (/模拟|演示|处理中|等待中|待处理|未完成|加载中/.test(data)) return 'missing';
    // batch22：标量拒绝词（maintenance/revoked 等）同信封真源
    const rej = payloadRejection({ status: data });
    if (rej) return rej === 'locked' ? 'permission'
      : rej === 'stale' ? 'stale' : 'error';
    return 'ok';
  }
  if (typeof data === 'number' && !Number.isFinite(data)) return 'error';
  if (typeof data === 'number' && Number.isInteger(data) &&
      data >= 400 && data <= 599) return 'error';

  if (Array.isArray(data)) {
    // 第八轮：数组载荷与对象同口径——拒绝/模拟行不报 ok（此前仅查模拟，
    // [{ok:false,error}] 数组报正常）；期望代码/日期同样核行身份。
    if (simulatedMarker(data)) return 'simulated';
    const rej = payloadRejection(data);
    if (rej) return rej === 'locked' ? 'permission' : rej === 'stale' ? 'stale' : 'error';
    if (expectCode != null && expectCode !== '') {
      const codes = data.filter((r) => r && typeof r === 'object')
        .map((r) => r.code ?? r.symbol).filter((c) => c != null);
      if (!codes.length) return 'missing';
      if (!codes.some((c) => String(c) === String(expectCode))) return 'error';
    }
    if (expectDate != null && expectDate !== '') {
      const days = data.filter((r) => r && typeof r === 'object')
        .map((r) => r.tradeDate ?? r.day ?? r.date).filter((d) => d != null);
      if (!days.length) return 'missing';
      if (!days.some((d) => String(d).slice(0, 10) === String(expectDate).slice(0, 10)))
        return 'stale';
    }
  }
  if (dataObj) {
    if (simulatedMarker(dataObj)) return 'simulated';
    if (payloadRejection(dataObj)) {
      // diag 类分区错误由专用视图判 partial，通用分类不报正常
      return dataObj.financial?.error ? 'partial' : 'error';
    }
    if (dataObj.error != null && dataObj.error !== '') return 'error';
    if (Array.isArray(dataObj.errors) && dataObj.errors.length) return 'partial';
    const ds = normalizeStatus(dataObj.state ?? dataObj.status);
    if (typeof ds === 'string' && WEAK_STATUS_STATE[ds]) return WEAK_STATUS_STATE[ds];
    if (ERROR_STATUSES.has(ds) || ds === 'rejected' || ds === 'denied') return 'error';
    if (['missing', 'unknown', 'not-run', 'not_run', 'notrun', 'unjudged', 'unavailable', 'locked'].includes(ds)) {
      return ds === 'locked' ? 'permission' : 'missing';
    }
    // batch80: 生成/更新时点在未来或垃圾此前 classifyState 报 ok
    for (const k of ['generatedAt', 'updatedAt']) {
      const v = dataObj[k];
      if (v == null || v === '') continue;
      const t = typeof v === 'number' ? v
        : typeof v === 'string' ? Date.parse(v) : NaN;
      if (!Number.isFinite(t) || t <= 0 || t > Date.now() + 5 * 60000)
        return 'error';
    }
    // batch81: rows/items 等行载体非数组此前 ok;asOf/tradeDate 在
    // 未来此前 ok;shown>count 此前 ok(展示数不得超总数)
    for (const k of ['rows', 'items', 'list', 'results', 'candidates'])
      if (dataObj[k] != null && !Array.isArray(dataObj[k])) return 'error';
    if (dataObj.asOf != null && dataObj.asOf !== '') {
      const v = dataObj.asOf;
      const t = typeof v === 'number' ? v
        : typeof v === 'string' ? Date.parse(v) : NaN;
      if (!Number.isFinite(t) || t <= 0 || t > Date.now() + 5 * 60000)
        return 'error';
    }
    if (typeof dataObj.tradeDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}/.test(dataObj.tradeDate) &&
        dataObj.tradeDate.slice(0, 10) >
          new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10))
      return 'error';
    // batch82: shown 负/小数、tradeDate 垃圾、date 在未来此前 ok
    if (dataObj.shown != null &&
        (!Number.isSafeInteger(dataObj.shown) || dataObj.shown < 0))
      return 'error';
    if (dataObj.tradeDate != null && dataObj.tradeDate !== '' &&
        !(typeof dataObj.tradeDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}/.test(dataObj.tradeDate)))
      return 'error';
    if (typeof dataObj.date === 'string' &&
        /^\d{4}-\d{2}-\d{2}/.test(dataObj.date) &&
        dataObj.date.slice(0, 10) >
          new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10))
      return 'error';
    if (Number.isFinite(dataObj.shown) && Number.isFinite(dataObj.count) &&
        dataObj.shown > dataObj.count) return 'partial';
    if (dataObj.locked === true) return 'permission';
    if (Object.is(dataObj.ready, false) || dataObj.unavailable === true ||
        dataObj.freezeUnavailable === true || Object.is(dataObj.ran, false) ||
        Object.is(dataObj.judged, false)) return 'missing';
    // 身份核对：期望代码/日期与回包不一致或缺失，不报正常
    if (expectCode != null && expectCode !== '') {
      const code = dataObj.code ?? dataObj.symbol ?? dataObj.result?.code ?? null;
      if (code == null) return 'missing';
      if (String(code) !== String(expectCode)) return 'error';
    }
    if (expectDate != null && expectDate !== '') {
      const day = dataObj.tradeDate ?? dataObj.day ?? dataObj.date ??
        dataObj.result?.tradeDate ?? dataObj.result?.day ?? null;
      if (day == null) return 'missing';
      if (String(day).slice(0, 10) !== String(expectDate).slice(0, 10)) return 'stale';
    }
    if (dataObj.stale === true) stale = true;
    if (dataObj.partial === true) partial = true;
  }

  if (CLOSED_STATUSES.has(normalizedStatus)) return 'closed';
  if (isEmptyData(data) || EMPTY_STATUSES.has(normalizedStatus)) return 'empty';
  if (stale || STALE_STATUSES.has(normalizedStatus)) return 'stale';
  if (partial || PARTIAL_STATUSES.has(normalizedStatus)) return 'partial';

  return 'ok';
}

/** 格式化字段，缺失值不显示为零。 */
export function formatField(value, { unit = '', digits, key = null } = {}) {
  if (key != null && isSensitiveKey(key) && value != null && value !== '') return maskSensitiveValue(value);
  if (
    value === null ||
    value === undefined ||
    value === '' ||
    (typeof value === 'number' && !Number.isFinite(value)) ||
    (typeof value === 'object')
  ) {
    return '—';
  }

  if (typeof value !== 'number') {
    return `${redactText(String(value))}${unit || ''}`;
  }

  const options = {
    useGrouping: true,
    maximumFractionDigits: 20
  };

  if (Number.isInteger(digits) && digits >= 0) {
    // batch80: digits=999 此前 Intl 抛 RangeError 崩渲染
    const safeDigits = Math.min(digits, 20);
    options.minimumFractionDigits = safeDigits;
    options.maximumFractionDigits = safeDigits;
  }

  // batch82: -0/-0.001 此前显 -0.00,负零冒充跌幅;归一为 0
  const shown = Object.is(value, -0) ||
    (Number.isInteger(digits) && digits >= 0 &&
     Math.abs(value) < 0.5 * 10 ** -Math.min(digits, 20)) ? 0 : value;
  return `${new Intl.NumberFormat('zh-CN', options).format(shown)}${unit || ''}`;
}

/** 按关键词过滤行。 */
export function filterRows(rows, { query = '', fields } = {}) {
  if (!Array.isArray(rows)) return [];

  const keyword = String(query ?? '').trim().toLocaleLowerCase('zh-CN');
  // batch80: 搜索此前可按敏感字段值命中并原样返回敏感键
  if (!keyword) return stripSensitive(rows.slice());

  return stripSensitive(rows.filter((row) => {
    if (!row || typeof row !== 'object') return false;

    const keys = (Array.isArray(fields) && fields.length
      ? fields
      : Object.keys(row)).filter((k) => !isSensitiveKey(k));

    return keys.some((key) => {
      const value = row[key];
      if (value === null || value === undefined) return false;

      let text;
      if (typeof value === 'object') {
        try {
          // batch82: 嵌套敏感值此前可被搜索命中(存在性泄漏),
          // 搜索文本先脱敏再匹配
          text = JSON.stringify(stripSensitive(value));
        } catch {
          text = String(value);
        }
      } else {
        text = String(value);
      }

      return text.toLocaleLowerCase('zh-CN').includes(keyword);
    });
  }));
}

function isMissingSortValue(value) {
  return (
    value === null ||
    value === undefined ||
    value === '' ||
    (typeof value === 'number' && !Number.isFinite(value)) ||
    (typeof value === 'object')
  );
}

/** 稳定排序，缺失值始终排在最后。 */
export function sortRows(rows, key, dir = 'asc') {
  if (!Array.isArray(rows)) return [];

  const direction = String(dir).toLowerCase() === 'desc' ? -1 : 1;
  const collator = new Intl.Collator('zh-CN', {
    numeric: true,
    sensitivity: 'base'
  });

  return rows
    .map((row, index) => ({ row, index }))
    .sort((left, right) => {
      const a = left.row?.[key];
      const b = right.row?.[key];
      const aMissing = isMissingSortValue(a);
      const bMissing = isMissingSortValue(b);

      if (aMissing && bMissing) return left.index - right.index;
      if (aMissing) return 1;
      if (bMissing) return -1;

      let result = 0;

      if (typeof a === 'number' && typeof b === 'number') {
        result = a === b ? 0 : a < b ? -1 : 1;
      } else {
        result = collator.compare(String(a), String(b));
      }

      return result === 0 ? left.index - right.index : result * direction;
    })
    .map(({ row }) => row);
}

/** 返回指定页的数据切片，页码从1开始。 */
export function paginate(rows, page = 1, size = 20) {
  if (!Array.isArray(rows)) return [];

  const safePage = Math.max(1, Math.trunc(Number(page)) || 1);
  // batch79: size 负数此前钳成 1 导致页数虚增,非正回落默认 20
  const rawSize = Math.trunc(Number(size));
  const safeSize = rawSize > 0 ? rawSize : 20;
  const start = (safePage - 1) * safeSize;

  return rows.slice(start, start + safeSize);
}

function createFetchError(message, details = {}) {
  const error = new Error(message);
  Object.assign(error, details);
  return error;
}

/** 同源获取真实接口数据，不生成替代数据。 */
export async function fetchCard(
  url,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = 10000,
    expectCode = null,
    expectDate = null
  } = {}
) {
  const fetchedAt = () => new Date().toISOString();

  if (typeof fetchImpl !== 'function') {
    return {
      state: 'offline',
      data: null,
      error: createFetchError('当前环境不支持 fetch'),
      fetchedAt: fetchedAt()
    };
  }

  const controller = typeof AbortController === 'function'
    ? new AbortController()
    : null;

  const safeTimeout = Number.isFinite(Number(timeoutMs))
    ? Math.max(0, Number(timeoutMs))
    : 10000;

  let timer = null;
  let timedOut = false;

  if (controller && safeTimeout > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, safeTimeout);
  }

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      credentials: 'same-origin',
      mode: 'same-origin',
      headers: {
        Accept: 'application/json'
      },
      signal: controller?.signal
    });

    if (response.status === 401 || response.status === 403) {
      return {
        state: 'permission',
        data: null,
        error: createFetchError('无访问权限', {
          status: response.status
        }),
        fetchedAt: fetchedAt()
      };
    }

    if (!response.ok) {
      return {
        state: 'error',
        data: null,
        error: createFetchError(`请求失败：HTTP ${response.status}`, {
          status: response.status
        }),
        fetchedAt: fetchedAt()
      };
    }

    let data;

    try {
      data = await response.json();
    } catch (cause) {
      return {
        state: 'error',
        data: null,
        error: createFetchError('JSON 解析失败', { cause }),
        fetchedAt: fetchedAt()
      };
    }

    return {
      state: classifyState({ data, expectCode, expectDate }),
      data,
      error: null,
      fetchedAt: fetchedAt()
    };
  } catch (cause) {
    return {
      state: 'offline',
      data: null,
      error: createFetchError(
        timedOut ? '请求超时' : '网络连接失败',
        { cause, timeout: timedOut }
      ),
      fetchedAt: fetchedAt()
    };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/** 创建个股及卡片间的联动事件总线。 */
export function createLinkage() {
  const listeners = new Map();

  function on(eventName, handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('事件处理器必须是函数');
    }

    if (!listeners.has(eventName)) {
      listeners.set(eventName, new Set());
    }

    listeners.get(eventName).add(handler);
    return () => off(eventName, handler);
  }

  function emit(eventName, payload) {
    const handlers = listeners.get(eventName);
    if (!handlers) return 0;

    let count = 0;

    for (const handler of [...handlers]) {
      // batch80: 单个监听器抛错此前中断其余监听器(联动全灭)
      try { handler(payload); count += 1; } catch { /* 隔离坏监听器 */ }
    }

    return count;
  }

  function off(eventName, handler) {
    const handlers = listeners.get(eventName);
    if (!handlers) return false;

    if (handler === undefined) {
      listeners.delete(eventName);
      return true;
    }

    const removed = handlers.delete(handler);
    if (handlers.size === 0) listeners.delete(eventName);
    return removed;
  }

  return Object.freeze({ on, emit, off });
}

/** HTML转义，避免文本注入。 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizeColumns(columns, rows) {
  if (Array.isArray(columns) && columns.length) {
    return columns.map((column) => {
      if (typeof column === 'string') {
        return {
          key: column,
          label: column,
          unit: '',
          digits: undefined
        };
      }

      return {
        key: String(column?.key ?? column?.field ?? ''),
        label: String(column?.label ?? column?.title ?? column?.key ?? ''),
        unit: column?.unit ?? '',
        digits: column?.digits
      };
    }).filter((column) => column.key);
  }

  const firstRow = rows.find(
    (row) => row && typeof row === 'object' && !Array.isArray(row)
  );

  return firstRow
    ? Object.keys(firstRow).filter((key) => !isSensitiveKey(key)).map((key) => ({
        key,
        label: key,
        unit: '',
        digits: undefined
      }))
    : [];
}

function normalizeRenderState(state, rows) {
  if (typeof state === 'string' && VALID_STATES.has(state)) return state;
  if (state && typeof state === 'object') return classifyState(state);
  return classifyState({ data: rows });
}

function renderRowsHtml(rows, columns) {
  if (!rows.length) {
    return `<tr class="muse-card__empty"><td colspan="${Math.max(1, columns.length)}">—</td></tr>`;
  }

  return rows.map((row, index) => {
    const cells = columns.map((column) => {
      const formatted = formatField(row?.[column.key], {
        unit: column.unit,
        digits: column.digits,
        key: column.key
      });

      return `<td data-field="${escapeHtml(column.key)}">${escapeHtml(formatted)}</td>`;
    }).join('');

    return `<tr class="muse-card__row" data-row-index="${index}" tabindex="0">${cells}</tr>`;
  }).join('');
}

function buildCardHtml({
  title,
  state,
  rows,
  columns,
  query,
  expanded = false,
  limit = 10
}) {
  const filtered = filterRows(rows, {
    query,
    fields: columns.map((column) => column.key)
  });

  const visibleRows = expanded ? filtered : filtered.slice(0, limit);
  const canExpand = filtered.length > limit;
  const headers = columns.length
    ? columns.map((column) => `<th scope="col">${escapeHtml(redactText(column.label))}</th>`).join('')
    : '<th scope="col">数据</th>';

  return `
    <section class="muse-card" data-state="${escapeHtml(state)}">
      <header class="muse-card__header">
        <h3 class="muse-card__title">${escapeHtml(redactText(title || ''))}</h3>
        <div class="muse-card__tools">
          <label class="muse-card__search-label">
            <span>搜索</span>
            <input
              class="muse-card__search"
              type="search"
              value="${escapeHtml(query || '')}"
              placeholder="搜索"
              autocomplete="off"
            >
          </label>
          <button
            class="muse-card__toggle"
            type="button"
            ${canExpand ? '' : 'hidden'}
            aria-expanded="${expanded ? 'true' : 'false'}"
          >${expanded ? '收起' : '展开'}</button>
        </div>
      </header>
      <div class="muse-card__status muse-card__status--${escapeHtml(state)}" role="status">
        ${escapeHtml(STATE_LABELS[state] || STATE_LABELS.missing)}
      </div>
      <div class="muse-card__table-wrap">
        <table class="muse-card__table">
          <thead><tr>${headers}</tr></thead>
          <tbody>${renderRowsHtml(visibleRows, columns)}</tbody>
        </table>
      </div>
    </section>
  `.trim();
}

/**
 * 渲染真实数据卡片。
 * linkage 由 createLinkage() 创建，点击行时触发 stock:select。
 */
export function renderCard(
  el,
  {
    title = '',
    state,
    rows = [],
    columns = [],
    query = '',
    linkage = null
  } = {}
) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const safeColumns = normalizeColumns(columns, safeRows);
  const safeState = normalizeRenderState(state, safeRows);
  const initialQuery = String(query ?? '');
  const limit = 10;

  const initialHtml = buildCardHtml({
    title,
    state: safeState,
    rows: safeRows,
    columns: safeColumns,
    query: initialQuery,
    expanded: false,
    limit
  });

  if (typeof document === 'undefined') return initialHtml;

  const target = typeof el === 'string' ? document.querySelector(el) : el;
  if (!target || typeof target.innerHTML === 'undefined') return initialHtml;

  target.innerHTML = initialHtml;

  const root = target.querySelector('.muse-card');
  const searchInput = root?.querySelector('.muse-card__search');
  const toggleButton = root?.querySelector('.muse-card__toggle');
  const tbody = root?.querySelector('tbody');

  if (!root || !searchInput || !toggleButton || !tbody) return target;

  let currentQuery = initialQuery;
  let expanded = false;
  let visibleRows = [];

  const emitSelection = (row) => {
    if (linkage && typeof linkage.emit === 'function') {
      linkage.emit('stock:select', row);
    }
  };

  const bindRows = () => {
    tbody.querySelectorAll('.muse-card__row').forEach((rowElement) => {
      const index = Number(rowElement.dataset.rowIndex);

      const select = () => {
        const row = visibleRows[index];
        if (row !== undefined) emitSelection(row);
      };

      rowElement.addEventListener('click', select);
      rowElement.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          select();
        }
      });
    });
  };

  const paintRows = () => {
    const filtered = filterRows(safeRows, {
      query: currentQuery,
      fields: safeColumns.map((column) => column.key)
    });

    const canExpand = filtered.length > limit;
    if (!canExpand) expanded = false;

    visibleRows = expanded ? filtered : filtered.slice(0, limit);
    tbody.innerHTML = renderRowsHtml(visibleRows, safeColumns);

    toggleButton.hidden = !canExpand;
    toggleButton.textContent = expanded ? '收起' : '展开';
    toggleButton.setAttribute('aria-expanded', String(expanded));

    bindRows();
  };

  searchInput.addEventListener('input', () => {
    currentQuery = searchInput.value;
    expanded = false;
    paintRows();
  });

  toggleButton.addEventListener('click', () => {
    expanded = !expanded;
    paintRows();
  });

  paintRows();
  return target;
}