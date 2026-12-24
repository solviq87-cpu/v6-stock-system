// muse-wiring-module04.mjs

import { payloadRejection } from './muse-wiring-state.mjs';
import {
  strategy36View,
  fourteenView
} from './muse-wiring-batch10.mjs';
import { safeDisplay as safeText } from './muse-wiring-batch12.mjs';
import { redactText } from './muse-wiring-sensitive.mjs';

const isPresent = (value) => value !== null && value !== undefined;
const finiteOrNull = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const valueOrNull = (value) => isPresent(value) ? value : null;
const stringOrNull = (value) =>
  typeof value === 'string' ? value : null;

const isScalar = (value) =>
  typeof value === 'string' ||
  typeof value === 'boolean' ||
  (typeof value === 'number' && Number.isFinite(value));

function requestMessage(error) {
  if (error && typeof error === 'object' && 'message' in error) {
    if (error.message && typeof error.message === 'object') {
      return safeText(error.message);
    }

    if (isPresent(error.message)) {
      return String(error.message);
    }
  }

  if (error && typeof error === 'object') {
    return safeText(error);
  }

  return redactText(String(error));
}

function classifyError(error) {
  const status =
    error && typeof error === 'object'
      ? error.status ?? error.response?.status ?? null
      : null;

  const message = requestMessage(error);
  const networkLike =
    error instanceof TypeError ||
    /network|fetch|failed/i.test(message);

  if (status === 401 || status === 403) {
    return {
      kind: 'identity',
      label: '身份失效',
      message,
      retryable: false
    };
  }

  if (status === 404) {
    return {
      kind: 'missing',
      label: '资源不存在',
      message,
      retryable: false
    };
  }

  if (status === 429 || (status >= 500 && status <= 599)) {
    return {
      kind: 'server',
      label: '服务异常',
      message,
      retryable: true
    };
  }

  if (!isPresent(status) && networkLike) {
    return {
      kind: 'network',
      label: '网络异常',
      message,
      retryable: true
    };
  }

  return {
    kind: 'unknown',
    label: '未知错误',
    message,
    retryable: false
  };
}

export function routeErrorView(err, route) {
  const classified = classifyError(err);

  return {
    route: valueOrNull(route),
    state: 'error',
    kind: classified.kind,
    label: classified.label,
    message: classified.message,
    retryable: classified.retryable,
    sideEffect: false,
    rows: null
  };
}

function strategyEntries(payload) {
  if (Array.isArray(payload?.items)) {
    return payload.items.map((row) => ({
      key:
        row && typeof row === 'object'
          ? row.key ?? row.strategyKey ?? row.strategy ?? null
          : null,
      row
    }));
  }

  if (
    payload?.items &&
    typeof payload.items === 'object' &&
    !Array.isArray(payload.items)
  ) {
    return Object.entries(payload.items).map(([key, row]) => ({key, row}));
  }

  if (Array.isArray(payload?.strategies)) {
    return payload.strategies.map((row) => ({
      key:
        row && typeof row === 'object'
          ? row.key ?? row.strategyKey ?? row.strategy ?? null
          : null,
      row
    }));
  }

  return [];
}

function commonField(rows, names) {
  const values = [];

  for (const row of rows) {
    for (const name of names) {
      if (isPresent(row?.[name])) {
        values.push(row[name]);
        break;
      }
    }
  }

  if (values.length === 0) {
    return null;
  }

  return values.every((value) => value === values[0])
    ? values[0]
    : null;
}

export function strategyStatsView(payload, {role} = {}) {
  const roleUnknown = !isPresent(role);

  if (payloadRejection(payload)) {
    const error = safeText(payload.error ?? payload.message);

    return {
      state: 'error',
      rows: [],
      day: valueOrNull(payload.day ?? payload.date),
      version: valueOrNull(payload.version),
      note: `error: ${error}${roleUnknown ? '；角色未知' : ''}`
    };
  }

  const entries = strategyEntries(payload);
  const sourceRows = entries
    .map(({row}) => row)
    .filter((row) => row && typeof row === 'object');

  const day =
    valueOrNull(payload?.day ?? payload?.date) ??
    valueOrNull(commonField(sourceRows, ['day', 'date']));

  const version =
    valueOrNull(payload?.version) ??
    valueOrNull(commonField(sourceRows, ['version']));

  const rows = entries.map(({key, row}) => {
    const source = row && typeof row === 'object' ? row : {};
    const calibrated = source.calibrated === true;
    const winRate = calibrated ? finiteOrNull(source.winRate) : null;

    return {
      key: valueOrNull(key),
      name: valueOrNull(source.name ?? source.strategyName),
      count: finiteOrNull(source.count ?? source.candidates),
      sampleSize: finiteOrNull(source.sampleSize ?? source.n),
      score: finiteOrNull(source.score),
      scoreLabel: calibrated
        ? winRate !== null
          ? '已校准胜率'
          : null
        : '未校准分值（非胜率）',
      winRate,
      version: valueOrNull(source.version ?? version),
      day: valueOrNull(source.day ?? source.date ?? day),
      source: valueOrNull(source.source)
    };
  });

  const notes = [];

  if (roleUnknown) {
    notes.push('角色未知');
  }

  if (rows.length === 0) {
    notes.push('无策略统计行');
  }
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(String(day))) notes.push('交易日缺失/无效');
  if (!version) notes.push('版本缺失');
  if (rows.some(r => r.key == null || r.count == null || r.sampleSize == null)) {
    notes.push('策略行字段不完整');
  }

  return {
    state: rows.length === 0 ? 'missing' : notes.length ? 'partial' : 'ready',
    rows,
    day,
    version,
    note: notes.length > 0 ? notes.join('；') : null
  };
}

function normalizeCounts(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, count]) => [
      key,
      finiteOrNull(count)
    ])
  );
}

export function strategyDashboardView(payload) {
  if (!!payloadRejection(payload)) {
    return {
      state: 'error',
      marketScore: null,
      candidateCount: null,
      strategyCounts: null,
      day: valueOrNull(payload.day ?? payload.date),
      version: valueOrNull(payload.version),
      note: `error: ${safeText(payload.error ?? payload.message)}`
    };
  }

  const strategyCounts = normalizeCounts(payload?.strategyCounts);
  const notes = [];

  if (strategyCounts === null) {
    notes.push('未提供 strategyCounts，不猜测四套策略计数');
  } else if (Object.values(strategyCounts).some(v => v === null || v < 0)) {
    notes.push('strategyCounts 含无效计数');
  }
  const day = valueOrNull(payload?.day ?? payload?.date);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) notes.push('无数据');
  if (finiteOrNull(payload?.marketScore ?? payload?.score) === null) notes.push('marketScore 缺失');
  if (!Array.isArray(payload?.candidates)) notes.push('candidates 缺失');
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(String(day))) notes.push('交易日缺失/无效');
  if (!valueOrNull(payload?.version)) notes.push('版本缺失');

  return {
    state: !payload || typeof payload !== 'object' || Array.isArray(payload)
      ? 'missing' : notes.length ? 'partial' : 'ready',
    marketScore: finiteOrNull(payload?.marketScore ?? payload?.score),
    candidateCount: Array.isArray(payload?.candidates)
      ? payload.candidates.length
      : null,
    strategyCounts,
    day: valueOrNull(payload?.day ?? payload?.date),
    version: valueOrNull(payload?.version),
    note: notes.length > 0 ? notes.join('；') : null
  };
}

export function competitionView(stats, dashboard) {
  const statsDay = valueOrNull(stats?.day);
  const dashboardDay = valueOrNull(dashboard?.day);
  const statsVersion = valueOrNull(stats?.version);
  const dashboardVersion = valueOrNull(dashboard?.version);

  if (
    statsDay !== null &&
    dashboardDay !== null &&
    statsDay !== dashboardDay
  ) {
    return {
      state: 'conflict',
      rows: [],
      day: null,
      version:
        statsVersion !== null && statsVersion === dashboardVersion
          ? statsVersion
          : null,
      note: `同日不一致：stats=${String(statsDay)}，dashboard=${String(dashboardDay)}，停止合并`
    };
  }

  if (
    statsVersion !== null &&
    dashboardVersion !== null &&
    statsVersion !== dashboardVersion
  ) {
    return {
      state: 'conflict',
      rows: [],
      day: statsDay ?? dashboardDay,
      version: null,
      note: `版本不一致：stats=${String(statsVersion)}，dashboard=${String(dashboardVersion)}，停止合并`
    };
  }

  if (stats?.state === 'error' || dashboard?.state === 'error') {
    return {
      state: 'error',
      rows: [],
      day: statsDay ?? dashboardDay,
      version: statsVersion ?? dashboardVersion,
      note: '统计或看板处于错误态'
    };
  }

  const statRows = Array.isArray(stats?.rows) ? stats.rows : [];
  const counts =
    dashboard?.strategyCounts &&
    typeof dashboard.strategyCounts === 'object' &&
    !Array.isArray(dashboard.strategyCounts)
      ? dashboard.strategyCounts
      : null;

  const keys = new Set();

  for (const row of statRows) {
    if (isPresent(row?.key)) {
      keys.add(row.key);
    }
  }

  if (counts) {
    for (const key of Object.keys(counts)) {
      keys.add(key);
    }
  }

  const statByKey = new Map(
    statRows
      .filter((row) => isPresent(row?.key))
      .map((row) => [row.key, row])
  );

  const rows = [...keys].map((key) => {
    const row = statByKey.get(key) ?? {};
    const dashboardCount =
      counts && Object.prototype.hasOwnProperty.call(counts, key)
        ? finiteOrNull(counts[key])
        : null;

    return {
      key,
      name: valueOrNull(row.name),
      count: dashboardCount ?? finiteOrNull(row.count),
      sampleSize: finiteOrNull(row.sampleSize),
      score: finiteOrNull(row.score),
      scoreLabel: valueOrNull(row.scoreLabel),
      winRate: finiteOrNull(row.winRate),
      version: valueOrNull(row.version ?? statsVersion ?? dashboardVersion),
      day: valueOrNull(row.day ?? statsDay ?? dashboardDay),
      source: valueOrNull(row.source)
    };
  });

  const notes = [];

  if (counts === null) {
    notes.push('dashboard 未提供 strategyCounts');
  }
  if (!statsDay || !dashboardDay) notes.push('交易日缺失，未核同日');
  if (!statsVersion || !dashboardVersion) notes.push('版本缺失，未核同版本');
  if (stats?.state !== 'ready' || dashboard?.state !== 'ready') {
    notes.push('统计或看板未完整就绪');
  }

  if (rows.length === 0) {
    notes.push('无可合并策略行');
  }

  return {
    state: rows.length === 0 ? 'missing' : notes.length ? 'partial' : 'ready',
    rows,
    day: statsDay ?? dashboardDay,
    version: statsVersion ?? dashboardVersion,
    note: notes.length > 0 ? notes.join('；') : null
  };
}

function resultIdentity(payload) {
  const result =
    payload?.result && typeof payload.result === 'object'
      ? payload.result
      : null;

  return {
    code: valueOrNull(result?.code),
    date: valueOrNull(result?.date ?? result?.day ?? result?.tradeDate)
  };
}

export function ruleEvidenceView(payload, expect = {}) {
  if (!!payloadRejection(payload)) {
    return { state: 'error', counts: { researchCandidate: 0, notMatched: 0,
      insufficient: 0, disabled: 0, total: 0 }, rows: [],
      note: safeText(payload.error ?? payload.message) };
  }
  const identity = resultIdentity(payload);
  if ((isPresent(expect.code) && identity.code === null) ||
      (isPresent(expect.date) && identity.date === null)) {
    return { state: 'identity_mismatch', counts: { researchCandidate: 0, notMatched: 0,
      insufficient: 0, disabled: 0, total: 0 }, rows: [],
      note: '回包缺代码/日期身份，不展示判定' };
  }
  const codeMismatch =
    isPresent(expect.code) &&
    identity.code !== null &&
    expect.code !== identity.code;
  const dateMismatch =
    isPresent(expect.date) &&
    identity.date !== null &&
    expect.date !== identity.date;

  if (codeMismatch || dateMismatch) {
    return {
      state: 'identity_mismatch',
      counts: {
        researchCandidate: 0,
        notMatched: 0,
        insufficient: 0,
        disabled: 0,
        total: 0
      },
      rows: []
    };
  }

  const view = strategy36View(payload);
  const evaluations = Array.isArray(view?.evaluations)
    ? view.evaluations
    : [];

  const counts = {
    researchCandidate: 0,
    notMatched: 0,
    insufficient: 0,
    disabled: 0,
    total: evaluations.length
  };

  const rows = evaluations.map((evaluation) => {
    const status = valueOrNull(evaluation?.status);

    if (status === 'research_candidate') {
      counts.researchCandidate += 1;
    } else if (status === 'not_matched') {
      counts.notMatched += 1;
    } else if (status === 'insufficient_data') {
      counts.insufficient += 1;
    } else if (status === 'disabled') {
      counts.disabled += 1;
    }

    const checks = Array.isArray(evaluation?.checks)
      ? evaluation.checks.map((check) => ({
          field: valueOrNull(check?.field),
          observed: valueOrNull(check?.value ?? check?.observed),
          threshold: valueOrNull(check?.threshold),
          op: valueOrNull(check?.op),
          unit: valueOrNull(check?.unit),
          pass:
            typeof check?.pass === 'boolean'
              ? check.pass
              : null,
          source: valueOrNull(check?.evidence?.source),
          at: valueOrNull(
            check?.evidence?.observedAt ??
            check?.evidence?.availableAt
          ),
          reason: typeof (check?.reason ?? check?.missing) === 'string' ? (check.reason ?? check.missing) : check?.missing ? '证据缺失' : null,
          invalidation: valueOrNull(
            evaluation?.invalidation ?? check?.invalidation
          )
        }))
      : [];

    return {
      id: valueOrNull(evaluation?.id),
      name: valueOrNull(evaluation?.name),
      status,
      label: valueOrNull(evaluation?.label),
      checks
    };
  });

  const catalogCount = finiteOrNull(
    view?.catalogCount ?? payload?.catalogCount ?? payload?.result?.catalogCount
  );

  let state = 'ready';
  const knownStatuses = new Set(['research_candidate', 'not_matched', 'insufficient_data', 'disabled', 'matched']);
  if (evaluations.some(e => !knownStatuses.has(e?.status))) state = 'partial';
  else if (evaluations.some(e => !Array.isArray(e?.checks) || e.checks.length === 0)) state = 'partial';

  if (evaluations.length === 0 && catalogCount !== null && catalogCount > 0) {
    state = 'not_run';
  } else if (
    counts.total > 0 &&
    counts.notMatched === counts.total
  ) {
    state = 'zero_hit';
  } else if (evaluations.length === 0) {
    state = 'missing';
  }

  return {state, counts, rows};
}

export function fourteenEvidenceView(payload, expect = {}) {
  if (!expect || typeof expect !== 'object') expect = {};
  const expectCode = expect.code ?? expect.symbol ?? null;
  // 红队2 H2 残留绕过:fourteenView 只认 fourteenReview.code ??
  // payload.code,顶层异股/review 本股、review.symbol 异股、条目
  // 行级异股、无期望时顶层与 review 不一致此前仍 ready 14/14。
  // 顶层/review/条目(含 evidence)任一 code/symbol 非空且与期望
  // (无期望时与彼此)不一致,即整包 identity_mismatch 不展示不计可判;
  // 全缺失维持原 missing/partial 口径,不误杀。
  const review = payload && typeof payload === 'object'
    ? payload.fourteenReview : null;
  const identities = [payload?.code, payload?.symbol,
    review?.code, review?.symbol,
    ...(Array.isArray(review?.items) ? review.items.flatMap((item) =>
      [item?.code, item?.symbol, item?.evidence?.code,
        item?.evidence?.symbol]) : [])]
    .filter((c) => c != null && String(c) !== '').map(String);
  const identityBad = isPresent(expectCode) && String(expectCode) !== ''
    ? identities.some((c) => c !== String(expectCode))
    : new Set(identities).size > 1;
  if (identityBad) {
    return { tradeDate: null, quoteRecordId: null,
      state: 'identity_mismatch', judged: 0, total: 0, rows: [] };
  }
  const view = fourteenView(payload,
    isPresent(expectCode) ? { ...expect, code: expectCode } : expect);
  // 红队2 H2:state 非 ready/partial(如 identity_mismatch 异股、
  // error/simulated/missing)时不透传判定行、不计可判数。此前异股
  // 十四条件仍整表展示且清单计 14/14 可判,误导人工验收。
  if (view?.state !== 'ready' && view?.state !== 'partial') {
    return {
      tradeDate: null,
      quoteRecordId: null,
      state: valueOrNull(view?.state),
      judged: 0,
      total: 0,
      rows: []
    };
  }
  const sourceRows = Array.isArray(view?.rows)
    ? view.rows
    : Array.isArray(view?.items)
      ? view.items
      : [];

  const rows = sourceRows.map((item) => ({
    i: valueOrNull(item?.i),
    name: valueOrNull(item?.name),
    label: valueOrNull(item?.label),
    observed: valueOrNull(item?.val),
    threshold: valueOrNull(item?.threshold),
    unit: valueOrNull(item?.unit),
    source: valueOrNull(item?.source ?? item?.evidence?.source),
    at: valueOrNull(
      item?.at ??
      item?.evidence?.observedAt ??
      item?.evidence?.availableAt
    ),
    reason: typeof (item?.reason ?? item?.note) === 'string' ? (item.reason ?? item.note) : null,
    invalidation: valueOrNull(item?.invalidation),
    unknown:
      typeof item?.unknown === 'boolean'
        ? item.unknown
        : null
  }));

  return {
    tradeDate: valueOrNull(view?.tradeDate),
    quoteRecordId: valueOrNull(view?.quoteRecordId),
    state: valueOrNull(view?.state),
    judged: valueOrNull(view?.judged),
    total: valueOrNull(view?.total),
    rows
  };
}

export function klineFieldView(payload, expect = {}) {
  if (!expect || typeof expect !== 'object') expect = {};
  const expectCode = expect.code ?? expect.symbol ?? null;
  const code = valueOrNull(payload?.code ?? payload?.symbol);
  if (!!payloadRejection(payload)) {
    return { state: 'error', code, rows: null, hasMore: null, nextEnd: null,
      learningEligible: null, amountMethod: null, amountLabel: '成交额口径未知',
      note: safeText(payload.error ?? payload.message) };
  }
  const method = stringOrNull(payload?.dataQuality?.amountMethod ?? payload?.amountMethod);
  const amountLabel = method === null
    ? '成交额口径未知'
    : /estimate/i.test(method)
      ? '成交额为估算（非实报）'
      : '成交额口径见 amountMethod';

  const common = {
    code,
    hasMore:
      typeof payload?.hasMore === 'boolean'
        ? payload.hasMore
        : null,
    nextEnd: valueOrNull(payload?.nextEnd),
    learningEligible:
      typeof payload?.dataQuality?.learningEligible === 'boolean'
        ? payload.dataQuality.learningEligible
        : null,
    amountMethod: method,
    amountLabel,
    note: amountLabel
  };

  // 顶层 code/symbol 任一非空且异股(或期望存在但身份全缺失)
  // 即 identity_mismatch;无期望时顶层 code 与 symbol 互斥同样拒绝。
  const topIdentities = [payload?.code, payload?.symbol]
    .filter((c) => c != null && String(c) !== '').map(String);
  if (
    (isPresent(expectCode) && String(expectCode) !== '' &&
      (topIdentities.length === 0 ||
        topIdentities.some((c) => c !== String(expectCode)))) ||
    new Set(topIdentities).size > 1
  ) {
    return {
      state: 'identity_mismatch',
      code,
      rows: [],
      hasMore: common.hasMore,
      nextEnd: common.nextEnd,
      learningEligible: common.learningEligible,
      amountMethod: method,
      amountLabel,
      note: '代码身份不一致'
    };
  }

  // 红队2 H1:行级串股与顶层同口径。顶层 code 对但任一行
  // code/symbol 非空且异股,即整包 identity_mismatch、rows 清空,
  // 不得绘图/留存/进形态与核心链证据链。
  const rowExpectCode = isPresent(expectCode) && String(expectCode) !== ''
    ? expectCode : code;
  if (isPresent(rowExpectCode) && Array.isArray(payload?.rows) &&
      payload.rows.some((row) => [row?.code, row?.symbol].some((c) =>
        c != null && String(c) !== '' && String(c) !== String(rowExpectCode)))) {
    return {
      state: 'identity_mismatch',
      code,
      rows: [],
      hasMore: common.hasMore,
      nextEnd: common.nextEnd,
      learningEligible: common.learningEligible,
      amountMethod: method,
      amountLabel,
      note: 'K线行级代码身份不一致'
    };
  }

  if (!Array.isArray(payload?.rows)) {
    return {
      state: 'missing',
      code,
      rows: null,
      hasMore: common.hasMore,
      nextEnd: common.nextEnd,
      learningEligible: common.learningEligible,
      amountMethod: method,
      amountLabel,
      note: amountLabel
    };
  }

  const rows = payload.rows.map((row) => ({
    date: valueOrNull(row?.date),
    volume: finiteOrNull(row?.volume),
    amount: finiteOrNull(row?.amount)
  }));
  const dates = rows.map(r => String(r.date ?? ''));
  const invalidRow = rows.some(r => !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date ?? '')) ||
    (r.volume !== null && r.volume < 0) || (r.amount !== null && r.amount < 0));
  const dupDate = new Set(dates).size !== dates.length;
  const outOfOrder = dates.some((d, i) => i > 0 && d < dates[i - 1]);
  const missingMeta = common.hasMore === null || common.learningEligible === null ||
    method === null || (common.hasMore === true && common.nextEnd == null);
  const dateMismatch = isPresent(expect.date) && rows.length > 0 &&
    !dates.includes(String(expect.date));

  return {
    state: rows.length === 0 ? 'empty'
      : (invalidRow || dupDate || outOfOrder || missingMeta || dateMismatch) ? 'partial' : 'ready',
    code,
    rows,
    hasMore: common.hasMore,
    nextEnd: common.nextEnd,
    learningEligible: common.learningEligible,
    amountMethod: method,
    amountLabel,
    note: amountLabel
  };
}
