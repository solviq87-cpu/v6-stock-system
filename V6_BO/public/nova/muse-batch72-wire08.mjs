import { payloadRejection, rowRejection, simulatedMarker } from './muse-wiring-state.mjs';
// public/nova/muse-batch72-wire08.mjs
import { fieldSemantic } from './muse-wiring-field-semantics.mjs';

export const WIRE08_IDS = Object.freeze([
  'FD138',
  'FD160',
  'FD024',
  'FD025',
  'FD105',
  'FD157',
  'FD182',
  'FD200',
  'FD229',
]);

const spec = (id, route, path) => Object.freeze({
  id,
  method: 'GET',
  route,
  path,
  label: `${id} ${path}`,
});

export const WIRE08_SPECS = Object.freeze([
  spec('FD138', '/api/state', 'dashboard.indices[]'),
  spec('FD160', '/api/fast-stock-moves/watch', 'items[].name'),
  spec('FD024', '/api/kline', 'rows[].volume'),
  spec('FD025', '/api/kline', 'rows[].amount'),
  spec('FD105', '/api/holdings', 'summary.market'),
  spec('FD157', '/api/decision-center/pick-review', 'result.rows[].price'),
  spec('FD182', '/api/quant-picks', 'items[].currentCardObservation.quote'),
  spec('FD200', '/api/auction-resonance', 'items[].currentCardObservation.quote'),
  spec('FD229', '/api/intraday-strong', 'items[].currentCardObservation.quote'),
]);

const SPEC_BY_ID = Object.fromEntries(WIRE08_SPECS.map((item) => [item.id, item]));
const STATE_PRIORITY = { ok: 0, 'ok-null': 1, stale: 2, missing: 3, invalid: 4 };
const CODE_RE = /^\d{6}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const VOLUME_UNITS = new Set(['shares', 'hands']);
const AMOUNT_UNITS = new Set(['CNY', 'wanCNY']);
const PRICE_TYPES = new Set(['latest', 'close']);
const REVIEW_PRICE_TYPES = new Set(['latest', 'close', 'frozen-close']);
const AMOUNT_METHODS = new Set(['reported', 'close-times-volume-estimate']);

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function isDay(value) {
  if (typeof value !== 'string' || !DAY_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function pushUnique(target, text) {
  if (text && !target.includes(text)) target.push(text);
}

function setState(row, state, issue) {
  if (STATE_PRIORITY[state] > STATE_PRIORITY[row.state]) row.state = state;
  if (issue) pushUnique(row.issues, issue);
  return row;
}

function countStates(rows) {
  const counts = {
    total: rows.length,
    ok: 0,
    okNull: 0,
    missing: 0,
    invalid: 0,
    stale: 0,
  };
  for (const row of rows) {
    // batch96: rows 含 null 行读 state 抛错拖垮汇总。
    const state = row && typeof row === 'object' ? row.state : null;
    if (state === 'ok-null') counts.okNull += 1;
    else if (typeof state === 'string' && Object.hasOwn(counts, state))
      counts[state] += 1;
  }
  return counts;
}

function aggregateState(rows) {
  if (!rows.length) return 'missing';
  if (rows.some((row) => row.state === 'invalid')) return 'invalid';
  if (rows.some((row) => row.state === 'missing')) return 'missing';
  if (rows.some((row) => row.state === 'stale')) return 'stale';
  if (rows.every((row) => row.state === 'ok-null')) return 'ok-null';
  return 'ok';
}

function displayText(state, value, issues) {
  if (state === 'missing') return '—';
  if (state === 'invalid') return `⚠异常（${issues[0] || '数据不合法'}）`;
  if (state === 'ok-null') return '—（null，合契约）';
  let text;
  if (typeof value === 'string') text = value;
  else if (value === undefined) text = '—';
  else if (value === null) text = '—';
  else if (typeof value === 'object') text = JSON.stringify(value);
  else text = String(value);
  return state === 'stale' ? `${text}（已过期）` : text;
}

function semanticFor(item) {
  try {
    return fieldSemantic(item) || {};
  } catch {
    return {};
  }
}

function makeResult(id, unit, evidence = {}) {
  const item = SPEC_BY_ID[id];
  const meta = semanticFor(item);
  return {
    id,
    path: item.path,
    label: item.label,
    present: false,
    nullValue: false,
    text: '—',
    state: 'missing',
    valid: false,
    issues: [],
    notes: [],
    success: false,
    unit,
    meaning: meta.meaning ?? '',
    source: meta.source ?? '',
    calc: meta.calc ?? '',
    type: meta.type ?? '',
    freshness: meta.freshness ?? '',
    level: 'partial',
    acceptance: 'not-formally-accepted',
    evidence,
  };
}

function finish(result, value, detailRows) {
  if (detailRows) {
    result.evidence.rows = detailRows;
    result.counts = countStates(detailRows);
    result.state = aggregateState(detailRows);
    result.issues = [...new Set(detailRows.flatMap((row) => row.issues || []))];
    result.notes = [...new Set([
      ...result.notes,
      ...detailRows.flatMap((row) => row.notes || []),
    ])];
    result.present = detailRows.length > 0
      && detailRows.some((row) => !Object.is(row.present, false) && row.state !== 'missing');
    result.nullValue = detailRows.length > 0
      && detailRows.every((row) => row.state === 'ok-null');
  }
  result.valid = result.state === 'ok' || result.state === 'ok-null';
  result.text = displayText(result.state, value, result.issues);
  return result;
}

function detailBase(extra = {}) {
  return {
    state: 'ok',
    present: true,
    issues: [],
    notes: [],
    ...extra,
  };
}

function normalizeVolume(value, unit) {
  if (!VOLUME_UNITS.has(unit)) {
    return {
      ok: false,
      normalized: null,
      normalizedUnit: 'shares',
      issue: 'volumeUnit缺失/未知，不猜股/手',
    };
  }
  return {
    ok: true,
    normalized: unit === 'hands' ? value * 100 : value,
    normalizedUnit: 'shares',
  };
}

function normalizeAmount(value, unit) {
  if (!AMOUNT_UNITS.has(unit)) {
    return {
      ok: false,
      normalized: null,
      normalizedUnit: 'CNY',
      issue: 'amountUnit缺失/未知，不猜元/万元',
    };
  }
  return {
    ok: true,
    normalized: unit === 'wanCNY' ? value * 10000 : value,
    normalizedUnit: 'CNY',
  };
}

function volumeUnitLabel(rows) {
  const units = new Set(rows.map((row) => row.rawUnit === 'lots' ? 'hands' : row.rawUnit).filter(Boolean));
  if (units.size === 1 && units.has('hands')) return '股（原始手×100）';
  if (units.size === 1 && units.has('shares')) return '股';
  if (units.has('hands')) return '股（含原始手×100）';
  return '股';
}

function amountUnitLabel(rows) {
  const units = new Set(rows.map((row) => row.rawUnit).filter(Boolean));
  if (units.size === 1 && units.has('wanCNY')) return '元（原始万元×10000）';
  if (units.size === 1 && units.has('CNY')) return '元';
  if (units.has('wanCNY')) return '元（含原始万元×10000）';
  return '元';
}

function adaptFD138(input, ctx) {
  const result = makeResult('FD138', '点', { rows: [] });
  if (!Array.isArray(input.indices) || input.indices.length === 0) {
    result.issues.push('indices缺失或为空');
    return finish(result, undefined);
  }

  // /api/state uses qualified index codes and a reported percentage.
  // The archived source rows use exchange keys and an observed prior close.
  // A bare 000001 cannot identify the Shanghai index on its own.
  const identities = new Map([
    ['1.000001', ['sh000001', '上证', '上证指数', '上证综指']],
    ['0.399001', ['sz399001', '深成', '深证成指']],
    ['0.399006', ['sz399006', '创业板', '创业板指']],
    ['1.000300', ['sh000300', '沪深300']],
    ['1.000688', ['sh000688', '科创50', '科创板50']],
  ]);
  const validTime = t => Number.isSafeInteger(t) && t > 0 && t <= 8e15 && t <= ctx.now;
  const clockDay = t => new Date(t + 28800000).toISOString().slice(0, 10);
  const rows = Array.from(input.indices, (raw, index) => {
    const native = identities.get(raw?.code);
    const key = native ? native[0] : raw?.key;
    const date = native ? raw.tradeDate : raw?.date;
    const row = detailBase({
      index,
      key,
      code: native ? raw.code : key,
      raw,
      price: raw?.price,
      prevClose: raw?.prevClose,
      date,
    });
    if (!isPlainObject(raw)) return setState(row, 'invalid', '指数观察行无效');
    const identity = native || [...identities.values()].find(v => v[0] === key);
    if (!identity || !identity.slice(1).includes(raw.name)
        || (raw.key !== undefined && raw.key !== key)
        || (raw.symbol !== undefined && raw.symbol !== key && raw.symbol !== raw.code)
        || (!native && raw.code !== undefined && raw.code !== key && raw.code !== key.slice(2)))
      setState(row, 'invalid', '指数代码、市场和名称不一致');
    if (!isDay(date) || [raw.date, raw.tradeDate, raw.tradeDay].some(d => d !== undefined && d !== date))
      setState(row, 'invalid', '指数交易日缺失或冲突');
    if (rowRejection(raw) || simulatedMarker(raw) ||
        ['conflict','sourceConflict','quoteSourceConflict','retracted','withdrawn','delayed',
          'canTrade','canNotify','verifiedLive'].some(k => raw[k] !== undefined && raw[k] !== false))
      setState(row, 'invalid', '指数证据存在冲突、失效或权限异常');
    if ([raw.stale,raw.isStale].some(v => v !== undefined && v !== false))
      setState(row, 'stale', '声明已过期的指数不可作即时观察');
    for (const status of [raw.quoteStatus,raw.quoteFreshness,raw.freshness,raw.evidenceStatus]) {
      if (status === 'stale') setState(row, 'stale', '原始指数观察已过期');
      else if (status !== undefined && status !== 'recent-unverified')
        setState(row, 'invalid', '指数观察状态无效');
    }
    const at = native ? raw.quoteAt : raw.at;
    if (native || raw.priceType === 'latest' || at !== undefined || raw.quoteAt !== undefined || raw.receivedAt !== undefined) {
      if (!validTime(at) || clockDay(at) !== date ||
          [raw.quoteAt,raw.at,raw.vendorQuoteAt,raw.quoteTimestamp].some(t => t !== undefined && t !== at) ||
          ((native || raw.receivedAt !== undefined) && (!validTime(raw.receivedAt) || raw.receivedAt < at)))
        setState(row, 'invalid', '指数原始时点、接收时点或交易日不一致');
      else if ((native || raw.priceType === 'latest') && ctx.now - at > Math.min(15000,ctx.maxQuoteAgeMs))
        setState(row, 'stale', '指数观察超过即时窗口');
    }
    if (native) {
      // idxRt.at is publication time. The session overlay may instead use
      // the latest receipt. Neither is the A-share scan's stocksAt clock.
      if (input.indexObservedAt == null) setState(row, 'missing', '缺少指数观察批次时点');
      else if (!validTime(input.indexObservedAt) || !validTime(raw.receivedAt) || input.indexObservedAt < raw.receivedAt)
        setState(row, 'invalid', '指数批次时点早于接收或晚于当前时间');
      if (raw.quoteStatus === undefined) setState(row, 'missing', '缺少指数观察状态');
      if (raw.quoteAgeMs !== undefined && (!Number.isSafeInteger(raw.quoteAgeMs) || !validTime(at) || !validTime(raw.receivedAt) ||
          raw.quoteAgeMs < raw.receivedAt - at || raw.quoteAgeMs > ctx.now - at))
        setState(row, 'invalid', '指数原始报价年龄与接收时点不一致');
      if ([raw.missingReason,raw.quoteMissingReason].some(reason => reason != null &&
          !(raw.quoteStatus === 'stale' && ['stale','stale-original-time','different-trade-date'].includes(reason))))
        setState(row, 'invalid', '指数原始观察声明不可用');
      if (!['sina-index','tencent-index'].includes(raw.quoteSource) ||
          [raw.source,raw.quoteProvider].some(v => v !== undefined && v !== raw.quoteSource) ||
          [raw.mode,raw.quoteMode].some(v => v !== undefined && v !== 'index-observation'))
        setState(row, 'invalid', '指数来源或模式无效');
      if (!isDay(ctx.tradeDay)) setState(row, 'missing', '缺少可信交易日');
      if (raw.pct == null) setState(row, 'missing', '原始指数涨跌幅缺失');
      else if (!isFiniteNumber(raw.pct) || (raw.changePct !== undefined && raw.changePct !== raw.pct))
        setState(row, 'invalid', '指数涨跌幅无效或冲突');
      else row.changePctReported = raw.pct;
      row.notes.push('指数涨跌幅取原观察值，不反推昨收');
    }
    if (!isFiniteNumber(raw?.price) || raw.price <= 0) setState(row, 'invalid', 'price须大于0');
    if ((!native || raw.prevClose !== undefined) && (!isFiniteNumber(raw.prevClose) || raw.prevClose <= 0)) {
      setState(row, 'invalid', 'prevClose须大于0');
    }

    if (isFiniteNumber(raw?.price) && raw.price > 0
      && isFiniteNumber(raw?.prevClose) && raw.prevClose > 0) {
      row.changePctCalc = (raw.price / raw.prevClose - 1) * 100;
      const changePct = native ? raw.pct : raw.changePct;
      if (changePct === undefined) {
        row.notes.push('changePct由price/prevClose计算，calculated');
      } else if (!isFiniteNumber(changePct)
        || Math.abs(changePct - row.changePctCalc) > 0.11) {
        setState(row, 'invalid', 'changePct与price/prevClose不一致');
      }
    }

    if (raw?.volume !== undefined) {
      row.volume = {
        raw: raw.volume,
        rawUnit: raw.volumeUnit,
        normalized: null,
        normalizedUnit: 'shares',
      };
      if (!isFiniteNumber(raw.volume) || raw.volume < 0) {
        setState(row, 'invalid', 'volume须为非负有限数');
      } else {
        const normalized = normalizeVolume(raw.volume, raw.volumeUnit);
        row.volume.normalized = normalized.normalized;
        if (!normalized.ok) setState(row, 'missing', normalized.issue);
      }
    }

    if (raw?.amount !== undefined) {
      row.amount = {
        raw: raw.amount,
        rawUnit: raw.amountUnit,
        normalized: null,
        normalizedUnit: 'CNY',
      };
      if (!isFiniteNumber(raw.amount) || raw.amount < 0) {
        setState(row, 'invalid', 'amount须为非负有限数');
      } else {
        const normalized = normalizeAmount(raw.amount, raw.amountUnit);
        row.amount.normalized = normalized.normalized;
        if (!normalized.ok) setState(row, 'missing', normalized.issue);
      }
    }

    if (ctx.tradeDay && isDay(date) && date !== ctx.tradeDay) {
      setState(row, date > ctx.tradeDay ? 'invalid' : 'stale', `date与tradeDay不一致：${date}`);
    }
    return row;
  });

  const keyIndexes = new Map();
  rows.forEach((row, index) => {
    if (!isNonEmptyString(row.key)) return;
    const indexes = keyIndexes.get(row.key) || [];
    indexes.push(index);
    keyIndexes.set(row.key, indexes);
  });
  for (const [key, indexes] of keyIndexes) {
    if (indexes.length > 1) {
      indexes.forEach((index) => setState(rows[index], 'invalid', `key重复：${key}`));
    }
  }

  const dates = new Set(rows.map((row) => row.date).filter(isDay));
  if (dates.size > 1) {
    rows.forEach((row) => setState(row, 'invalid', '指数行date不一致'));
  }
  return finish(result, input.indices, rows);
}

function adaptFD160(input, ctx) {
  const result = makeResult('FD160', '字符串', { rows: [] });
  if (!Array.isArray(input.watchItems) || input.watchItems.length === 0) {
    result.issues.push('watchItems缺失或为空');
    return finish(result, undefined);
  }

  const hasRoster = isPlainObject(ctx.roster);
  const rows = input.watchItems.map((raw, index) => {
    const row = detailBase({
      index,
      code: raw?.code,
      key: 'name',
      raw: raw?.name,
      name: raw?.name,
    });
    if (!CODE_RE.test(raw?.code || '')) setState(row, 'invalid', 'code须为六位数字');
    if (!isNonEmptyString(raw?.name)) setState(row, 'invalid', 'name须为非空字符串');

    if (!hasRoster) {
      row.nameBinding = 'unverified';
      row.notes.push('未提供roster，code-name绑定未核');
    } else if (!Object.hasOwn(ctx.roster, raw?.code)) {
      row.nameBinding = 'unverified';
      row.notes.push('名册未覆盖，code-name绑定未核');
    } else if (raw.name !== ctx.roster[raw.code]) {
      row.nameBinding = 'mismatch';
      setState(row, 'invalid', 'name与roster中的code-name绑定不一致');
    } else {
      row.nameBinding = 'verified';
    }
    return row;
  });
  return finish(result, input.watchItems.map((item) => item?.name), rows);
}

function adaptFD024(input) {
  const result = makeResult('FD024', '股', { rows: [] });
  if (!Array.isArray(input.klineRows) || input.klineRows.length === 0) {
    result.issues.push('klineRows缺失或为空');
    return finish(result, undefined);
  }

  const rows = input.klineRows.map((raw, index) => {
    const unit = raw?.volumeUnit ?? input.klineVolumeUnit;
    const row = detailBase({
      index,
      key: 'volume',
      code: raw?.code,
      date: raw?.date,
      raw: raw?.volume,
      rawUnit: unit,
      normalized: null,
      normalizedUnit: 'shares',
    });

    if (raw?.volume === undefined) {
      row.present = false;
      setState(row, 'missing', 'volume缺失');
    } else if (raw.volume === null) {
      row.state = 'ok-null';
    } else if (!isFiniteNumber(raw.volume) || raw.volume < 0) {
      setState(row, 'invalid', 'volume须为非负有限数');
    } else {
      const normalized = normalizeVolume(raw.volume, unit === 'lots' ? 'hands' : unit);
      row.normalized = normalized.normalized;
      if (!normalized.ok) setState(row, 'missing', normalized.issue);
    }
    // chartSeries preserves fractional lots and the exact source share count.
    // Rounding whole lots would change the observation on STAR and THS bars.
    const shares = Math.round(row.normalized);
    if (raw?.volumeUnitConflict === true || ['conflict', 'invalid'].includes(raw?.volumeStatus)
        || (['lots', 'hands'].includes(unit) && raw?.sharesPerLot != null && raw.sharesPerLot !== 100)
        || (row.normalized != null && (!Number.isSafeInteger(shares)
          || Math.abs(shares - row.normalized) > Math.abs(row.normalized) * Number.EPSILON
          || (raw.volumeShares != null && raw.volumeShares !== shares)
          || (raw.reportedVolumeShares != null && raw.reportedVolumeShares !== shares)))) {
      row.normalized = null;
      setState(row, 'invalid', '成交量与原始股数、每手单位或行状态冲突');
    } else if (row.normalized != null) row.normalized = shares;
    return row;
  });
  result.unit = volumeUnitLabel(rows);
  return finish(result, rows.map((row) => row.normalized), rows);
}

function adaptFD025(input) {
  const result = makeResult('FD025', '元', { rows: [] });
  if (!Array.isArray(input.klineRows) || input.klineRows.length === 0) {
    result.issues.push('klineRows缺失或为空');
    return finish(result, undefined);
  }

  const rows = input.klineRows.map((raw, index) => {
    const unit = raw?.amountUnit ?? input.klineAmountUnit;
    const method = raw?.amountMethod ?? input.klineAmountMethod;
    const row = detailBase({
      index,
      key: 'amount',
      code: raw?.code,
      date: raw?.date,
      raw: raw?.amount,
      rawUnit: unit,
      normalized: null,
      normalizedUnit: 'CNY',
      amountMethod: method,
    });

    if (raw?.amount === undefined) {
      row.present = false;
      setState(row, 'missing', 'amount缺失');
    } else if (raw.amount === null) {
      row.state = 'ok-null';
    } else if (!isFiniteNumber(raw.amount) || raw.amount < 0) {
      setState(row, 'invalid', 'amount须为非负有限数');
    } else {
      const normalized = normalizeAmount(raw.amount, unit);
      row.normalized = normalized.normalized;
      if (!normalized.ok) setState(row, 'missing', normalized.issue);
    }

    if (!AMOUNT_METHODS.has(method)) {
      setState(row, 'missing', 'amountMethod缺失/未知');
    } else if (method === 'close-times-volume-estimate') {
      row.notes.push('估算额，不得进原生统计');
    } else if (raw?.amount === 0) {
      row.notes.push('reported零额待核');
    }
    if (['conflict', 'invalid'].includes(raw?.amountStatus)
        || (row.normalized != null && raw?.amountYuan != null
          && (method !== 'reported' || raw.amountYuan !== row.normalized))
        || (raw?.amountStatus === 'reported' && method === 'close-times-volume-estimate')
        || (raw?.amountStatus === 'estimate' && method === 'reported')) {
      row.normalized = null;
      setState(row, 'invalid', '成交额与来源口径或行状态冲突');
    }
    return row;
  });
  result.unit = amountUnitLabel(rows);
  return finish(result, rows.map((row) => row.normalized), rows);
}

function adaptFD105(input) {
  const result = makeResult('FD105', '元', { kind: 'calculated' });
  const summary = input.holdingsSummary;

  if (!isPlainObject(summary) || summary.market === undefined) {
    result.issues.push('holdingsSummary.market缺失');
    return finish(result, undefined);
  }

  result.present = true;
  const market = summary.market;

  if (market === null) {
    result.nullValue = true;
    if (['incomplete', 'pending', 'missing-price'].includes(summary.valuationStatus)) {
      result.state = 'ok-null';
      result.notes.push('缺价时整项null');
    } else {
      result.state = 'missing';
      result.issues.push('market为null但valuationStatus缺失/未知');
    }
  } else if (!isFiniteNumber(market) || market < 0) {
    result.state = 'invalid';
    result.issues.push('market须为非负有限数或合契约null');
  } else {
    result.state = 'ok';
  }

  if (!Array.isArray(input.holdingsItems)) {
    result.notes.push('未提供holdingsItems，未复算');
    return finish(result, market);
  }

  const items = input.holdingsItems;
  result.evidence.rows = [];
  let allPriced = true;
  let recomputed = 0;

  items.forEach((item, index) => {
    const qty = item?.qtyShares ?? item?.shares;
    const detail = {
      index,
      code: item?.code,
      qtyShares: qty,
      price: item?.price,
      issues: [],
    };

    if (!isFiniteNumber(qty) || qty < 0) {
      detail.issues.push('qtyShares/shares须为非负有限数');
      setState(result, 'invalid', `持仓${index} qtyShares/shares不合法`);
    }

    if (!isFiniteNumber(item?.price) || item.price <= 0) {
      allPriced = false;
      detail.issues.push('price缺失或不大于0');
      if (market !== null) {
        setState(result, 'invalid', '存在缺价时market应整项null，不得部分求和或填0');
      }
    }

    if (isFiniteNumber(qty) && qty >= 0 && isFiniteNumber(item?.price) && item.price > 0) {
      recomputed += qty * item.price;
    }
    result.evidence.rows.push(detail);
  });

  if (items.length === 0) {
    result.evidence.recomputedMarket = 0;
    if (market === 0) result.notes.push('空持仓market=0');
    else if (market !== null) setState(result, 'invalid', '空持仓market须为0');
  } else {
    if (market === 0) setState(result, 'invalid', '非空持仓market不得为0');
    if (allPriced) {
      result.evidence.recomputedMarket = recomputed;
      if (isFiniteNumber(market) && Math.abs(recomputed - market) > 1) {
        setState(result, 'invalid', 'market与Σ股数×现价复算不符');
      }
    }
  }

  return finish(result, market);
}

function adaptFD157(input, ctx) {
  const result = makeResult('FD157', '元', { rows: [], day: input.pickReview?.day });
  const review = input.pickReview;
  if (!isPlainObject(review) || !Array.isArray(review.rows) || review.rows.length === 0) {
    result.issues.push('pickReview.rows缺失或为空');
    return finish(result, undefined);
  }
  if (!isDay(review.day)) {
    result.issues.push('pickReview.day缺失或非法');
    return finish(result, undefined);
  }

  const rows = review.rows.map((raw, index) => {
    const row = detailBase({
      index,
      code: raw?.code,
      key: 'price',
      day: review.day,
      raw: raw?.price,
      price: raw?.price,
      priceType: raw?.priceType,
    });

    if (!CODE_RE.test(raw?.code || '')) setState(row, 'invalid', 'code须为六位数字');

    if (raw?.price === undefined) {
      row.present = false;
      setState(row, 'missing', 'price缺失');
    } else if (raw.price === null) {
      row.state = 'ok-null';
    } else if (!isFiniteNumber(raw.price) || raw.price <= 0) {
      setState(row, 'invalid', 'price须大于0');
    }

    if (!REVIEW_PRICE_TYPES.has(raw?.priceType)) {
      setState(row, 'missing', 'priceType缺失/未知，不猜latest或冻结close');
    } else if (raw.priceType === 'latest') {
      if (ctx.tradeDay && review.day !== ctx.tradeDay) {
        setState(row, 'stale', 'latest价格绑定旧day，已过期');
      }
    } else {
      row.notes.push('冻结/收盘价绑定day');
    }
    return row;
  });
  return finish(result, review.rows.map((row) => row?.price), rows);
}

function quoteRequiredChecks(row, quote, itemCode) {
  const required = ['code', 'price', 'priceType', 'at', 'source', 'tradeDay'];
  for (const key of required) {
    if (!Object.hasOwn(quote, key)) setState(row, 'invalid', `quote.${key}必填`);
  }

  for (const alias of ['close', 'ts', 'src', 'quoteAt', 'provider']) {
    if (Object.hasOwn(quote, alias)) {
      setState(row, 'invalid', `别名${alias}不接受，须使用规范键`);
    }
  }

  if (Object.hasOwn(quote, 'code')) {
    if (!CODE_RE.test(quote.code || '')) setState(row, 'invalid', 'quote.code须为六位数字');
    else if (quote.code !== itemCode) setState(row, 'invalid', 'quote.code与行code不一致，疑似串股');
  }
  if (Object.hasOwn(quote, 'price') && (!isFiniteNumber(quote.price) || quote.price <= 0)) {
    setState(row, 'invalid', 'quote.price须大于0');
  }
  if (Object.hasOwn(quote, 'priceType') && !PRICE_TYPES.has(quote.priceType)) {
    setState(row, 'invalid', 'quote.priceType须为latest或close');
  }
  if (Object.hasOwn(quote, 'at')
    && (!isFiniteNumber(quote.at) || quote.at <= 0)) {
    setState(row, 'invalid', 'quote.at须为正数epoch ms，字符串/ISO不接受');
  }
  if (Object.hasOwn(quote, 'source') && !isNonEmptyString(quote.source)) {
    setState(row, 'invalid', 'quote.source须为非空字符串');
  }
  if (Object.hasOwn(quote, 'tradeDay') && !isDay(quote.tradeDay)) {
    setState(row, 'invalid', 'quote.tradeDay须为合法YYYY-MM-DD');
  }
}

function adaptQuotePool(id, input, ctx) {
  const result = makeResult(id, '元', { rows: [] });
  const pool = input.pools?.[id];
  const items = Array.isArray(pool) ? pool : pool?.items;

  if (!Array.isArray(items) || items.length === 0) {
    result.issues.push(`${id} items缺失或为空`);
    return finish(result, undefined);
  }

  const rows = items.map((item, index) => {
    const quote = item?.currentCardObservation?.quote;
    const row = detailBase({
      index,
      code: item?.code,
      key: 'currentCardObservation.quote',
      raw: quote,
    });

    if (!CODE_RE.test(item?.code || '')) setState(row, 'invalid', '行code须为六位数字');

    if (!isPlainObject(item?.currentCardObservation) || quote === undefined) {
      row.present = false;
      setState(row, 'missing', 'currentCardObservation.quote缺失');
      return row;
    }
    if (quote === null) {
      row.state = 'ok-null';
      return row;
    }
    if (!isPlainObject(quote)) {
      setState(row, 'invalid', 'quote须为普通对象或null');
      return row;
    }

    row.quote = {
      code: quote.code,
      price: quote.price,
      priceType: quote.priceType,
      at: quote.at,
      source: quote.source,
      tradeDay: quote.tradeDay,
    };
    quoteRequiredChecks(row, quote, item?.code);

    if (quote.volume !== undefined) {
      row.volume = {
        raw: quote.volume,
        rawUnit: quote.volumeUnit,
        normalized: null,
        normalizedUnit: 'shares',
      };
      if (!isFiniteNumber(quote.volume) || quote.volume < 0) {
        setState(row, 'invalid', 'quote.volume须为非负有限数');
      } else {
        const normalized = normalizeVolume(quote.volume, quote.volumeUnit);
        row.volume.normalized = normalized.normalized;
        if (!normalized.ok) setState(row, 'missing', normalized.issue);
      }
    }

    if (quote.amount !== undefined) {
      row.amount = {
        raw: quote.amount,
        rawUnit: quote.amountUnit,
        normalized: null,
        normalizedUnit: 'CNY',
      };
      if (!isFiniteNumber(quote.amount) || quote.amount < 0) {
        setState(row, 'invalid', 'quote.amount须为非负有限数');
      } else {
        const normalized = normalizeAmount(quote.amount, quote.amountUnit);
        row.amount.normalized = normalized.normalized;
        if (!normalized.ok) setState(row, 'missing', normalized.issue);
      }
    }

    if (isFiniteNumber(quote.at) && quote.at > ctx.now + 60000) {
      setState(row, 'invalid', 'quote.at为未来时点');
    }

    if (quote.priceType === 'latest' && isFiniteNumber(quote.at)) {
      if (ctx.now - quote.at > ctx.maxQuoteAgeMs) {
        setState(row, 'stale', 'latest报价超过maxQuoteAgeMs');
      }
      if (ctx.tradeDay && quote.tradeDay !== ctx.tradeDay) {
        setState(row, 'stale', 'latest报价tradeDay与当前交易日不一致');
      }
    } else if (quote.priceType === 'close' && isDay(quote.tradeDay)) {
      row.notes.push('收盘价日级绑定tradeDay');
    }
    return row;
  });

  return finish(result, items.map((item) => item?.currentCardObservation?.quote), rows);
}

export function adaptWire08(input = {}, ctx = {}) {
  input = input && typeof input === 'object' ? input : {};
  ctx = ctx && typeof ctx === 'object' ? ctx : {};
  const normalizedContext = {
    now: isFiniteNumber(ctx.now) ? ctx.now : Date.now(),
    tradeDay: ctx.tradeDay,
    roster: ctx.roster,
    maxQuoteAgeMs: isFiniteNumber(ctx.maxQuoteAgeMs) ? ctx.maxQuoteAgeMs : 15000,
  };

  return [
    adaptFD138(input, normalizedContext),
    adaptFD160(input, normalizedContext),
    adaptFD024(input),
    adaptFD025(input),
    adaptFD105(input),
    adaptFD157(input, normalizedContext),
    adaptQuotePool('FD182', input, normalizedContext),
    adaptQuotePool('FD200', input, normalizedContext),
    adaptQuotePool('FD229', input, normalizedContext),
  ];
}

function normalizeDualSide(side, label, issues) {
  const evidence = {
    source: side?.source,
    code: side?.code,
    name: side?.name,
    price: side?.price,
    volume: {
      raw: side?.volume,
      rawUnit: side?.volumeUnit,
      normalized: null,
      normalizedUnit: 'shares',
    },
    amount: {
      raw: side?.amount,
      rawUnit: side?.amountUnit,
      normalized: null,
      normalizedUnit: 'CNY',
    },
  };

  if (!isNonEmptyString(side?.code)) issues.push(`${label}.code缺失`);
  if (!isNonEmptyString(side?.name)) issues.push(`${label}.name缺失`);
  if (!isFiniteNumber(side?.price) || side.price <= 0) issues.push(`${label}.price缺失或不合法`);

  if (side?.volume !== undefined) {
    if (!isFiniteNumber(side.volume) || side.volume < 0) {
      issues.push(`${label}.volume不合法`);
    } else {
      const normalized = normalizeVolume(side.volume, side.volumeUnit);
      evidence.volume.normalized = normalized.normalized;
      if (!normalized.ok) issues.push(`${label}.${normalized.issue}`);
    }
  }

  if (side?.amount !== undefined) {
    if (!isFiniteNumber(side.amount) || side.amount < 0) {
      issues.push(`${label}.amount不合法`);
    } else {
      const normalized = normalizeAmount(side.amount, side.amountUnit);
      evidence.amount.normalized = normalized.normalized;
      if (!normalized.ok) issues.push(`${label}.${normalized.issue}`);
    }
  }
  return evidence;
}

export function crossCheckDualSource(a, b, ctx = {}) {
  const issues = [];
  const notes = [];
  const evidence = {
    a: normalizeDualSide(a, 'a', issues),
    b: normalizeDualSide(b, 'b', issues),
  };
  const base = {
    state: 'ok',
    valid: true,
    success: false,
    level: 'partial',
    issues,
    notes,
    evidence,
  };

  if (issues.length) {
    base.state = 'missing';
    base.valid = false;
    return base;
  }

  const invalid = (message) => {
    pushUnique(issues, message);
    base.state = 'invalid';
    base.valid = false;
  };

  if (a.code !== b.code) invalid('双源code不一致');
  if (a.name !== b.name) invalid('双源name不一致');

  evidence.priceDiff = Math.abs(a.price - b.price);
  if (evidence.priceDiff > 0.005) invalid('双源price差超过0.005元');

  if (a.volume !== undefined && b.volume !== undefined) {
    evidence.volumeDiffShares = Math.abs(
      evidence.a.volume.normalized - evidence.b.volume.normalized,
    );
    const tolerance = isFiniteNumber(ctx.volumeToleranceShares)
      ? ctx.volumeToleranceShares
      : 100;
    if (evidence.volumeDiffShares > tolerance) {
      invalid('双源量差超限，疑似股/手单位误标');
    }
  }

  if (a.amount !== undefined && b.amount !== undefined) {
    evidence.amountDiffYuan = Math.abs(
      evidence.a.amount.normalized - evidence.b.amount.normalized,
    );
    const tolerance = isFiniteNumber(ctx.amountToleranceYuan)
      ? ctx.amountToleranceYuan
      : 100;
    if (evidence.amountDiffYuan > tolerance) {
      invalid('双源额差超限，疑似元/万元误标');
    }
  }
  return base;
}

export function summarizeWire08(rows) {
  return {
    total: Array.isArray(rows) ? rows.length : 0,
    counts: countStates(Array.isArray(rows) ? rows : []),
    level: 'partial',
    success: false,
    acceptance: 'not-formally-accepted',
    note: '离线适配，后端真回包/盘中未验，不冒充签收',
  };
}

// 中央集成：接判定真源，拒绝回包先经 payloadRejection 判定。
export const wire08PayloadRejection = payloadRejection;
