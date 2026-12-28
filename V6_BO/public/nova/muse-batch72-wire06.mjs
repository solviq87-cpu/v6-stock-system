import { payloadRejection } from './muse-wiring-state.mjs';
import {
  extractBatch71Line06,
  extractC23,
  C23_HORIZONS
} from './muse-batch71-line06-extract.mjs';
import { auditCard } from './muse-card-evidence.mjs';

const REVIEW_ROUTE = '/api/decision-center/pick-review';
const LEARN_ROUTE = '/api/learn-status';
const C21_ROUTE = '/api/research/agent-status|/api/research/public-factors|/api/research/learning-runtime';
const HORIZONS = Array.isArray(C23_HORIZONS) && C23_HORIZONS.length
  ? C23_HORIZONS
  : [1, 3, 5, 10, 20];

const nil = value => value === null || value === undefined;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const text = value => typeof value === 'string' && value.trim() ? value.trim() : null;
const list = value => Array.isArray(value) ? value : [];
const unique = values => {
  const seen = new Set();
  return list(values).filter(value => {
    const key = typeof value === 'string' ? value : JSON.stringify(value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
const validDay = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
};
const validCode = value => /^\d{6}$/.test(String(value ?? ''));
const validFreezeHash = value => Boolean(text(value)) && text(value) !== '—';
const missingExtract = () => ({
  c23: {
    id: 'C23',
    route: REVIEW_ROUTE,
    originDay: null,
    status: null,
    asOf: null,
    rows: [],
    missing: ['payload'],
    state: 'missing',
    simulated: false
  },
  fn098: {
    id: 'FN098',
    route: LEARN_ROUTE,
    learnState: null,
    learnStatePath: null,
    updatedAt: null,
    updatedAtRaw: null,
    sampleCount: null,
    success: null,
    missing: ['payload'],
    invalid: [],
    state: 'missing',
    simulated: false
  },
  c21: {
    id: 'C21',
    modelVersion: null,
    modelVersionSource: null,
    outOfSample: [],
    outOfSampleCount: null,
    missingFactors: [],
    disabledFeatures: [],
    disabledCount: null,
    unlabeledDisabled: [],
    overlap: [],
    missing: ['payload'],
    state: 'missing'
  },
  gaps: {
    C23: { readyForSemantics: false, missing: ['payload'] },
    FN098: { readyForSemantics: false, missing: ['payload'] },
    C21: { readyForSemantics: false, missing: ['payload'] }
  }
});

function safeAudit(cardId) {
  let audit;
  try {
    audit = auditCard(cardId);
  } catch {
    audit = null;
  }
  return {
    evidenceLevel: audit?.evidenceLevel ?? null,
    status: audit?.status ?? 'missing',
    responseVerified: false,
    gaps: list(audit?.gaps)
  };
}

function gapValues(gap) {
  if (!gap || typeof gap !== 'object') return [];
  const values = [];
  for (const [key, value] of Object.entries(gap)) {
    if (key === 'readyForSemantics') continue;
    if (Array.isArray(value)) {
      for (const item of value) values.push(`${key}:${String(item)}`);
    } else if (!nil(value) && !Object.is(value, false) && value !== '') {
      values.push(`${key}:${String(value)}`);
    }
  }
  return values;
}

function invalidField(fn098, name) {
  return list(fn098?.invalid).some(item => {
    const value = typeof item === 'string'
      ? item
      : item?.path ?? item?.field ?? item?.name ?? '';
    return value === name
      || value.endsWith(`.${name}`)
      || value.endsWith(`[${name}]`);
  });
}

function field(name, value, state) {
  return { name, value: nil(value) ? null : value, state };
}

function makeSegments(extract, input) {
  const c23 = extract.c23 ?? missingExtract().c23;
  const fn098 = extract.fn098 ?? missingExtract().fn098;
  const c21 = extract.c21 ?? missingExtract().c21;
  const ownRow = text(input.code)
    ? list(c23.rows).find(row => String(row?.code ?? '') === String(input.code))
    : null;

  const c23Fields = [
    field('originDay', c23.originDay, nil(c23.originDay) ? 'missing' : 'present'),
    field('ownRow.code', ownRow?.code, nil(ownRow?.code) ? 'missing' : 'present'),
    field(
      'ownRow.freezeHash',
      ownRow?.freezeHash,
      validFreezeHash(ownRow?.freezeHash) ? 'present' : 'missing'
    )
  ];

  for (const days of HORIZONS) {
    const window = list(ownRow?.windows).find(item => Number(item?.days) === Number(days));
    const state = !window || window.state === 'missing'
      ? 'missing'
      : window.state === 'conflict'
        ? 'conflict'
        : 'present';
    c23Fields.push(field(
      `windows.T+${days}`,
      window
        ? {
            state: window.state ?? 'missing',
            change: nil(window.change) ? null : window.change,
            zeroChange: window.zeroChange === true
          }
        : null,
      state
    ));
  }

  const c23Gaps = gapValues(extract.gaps?.C23);
  for (const conflict of list(ownRow?.conflicts)) {
    c23Gaps.push(`conflict:${typeof conflict === 'string' ? conflict : JSON.stringify(conflict)}`);
  }
  if (!ownRow) c23Gaps.push('own-row:missing');
  if (c23.simulated) c23Gaps.push('simulated-not-wired');

  const fnFields = ['learnState', 'updatedAt', 'sampleCount', 'success'].map(name => {
    const value = fn098[name];
    const state = invalidField(fn098, name)
      ? 'invalid'
      : nil(value)
        ? 'missing'
        : 'present';
    return field(name, value, state);
  });
  const fnGaps = [
    ...gapValues(extract.gaps?.FN098),
    ...list(fn098.invalid).map(value => `invalid:${typeof value === 'string' ? value : JSON.stringify(value)}`)
  ];
  if (fn098.simulated) fnGaps.push('simulated-not-wired');

  const c21Specs = [
    ['modelVersion', c21.modelVersion, nil(c21.modelVersion) ? 'missing' : 'present'],
    [
      'missingFactors',
      c21.missingFactors,
      nil(c21.disabledCount) || !Array.isArray(c21.missingFactors) ? 'missing' : 'present'
    ],
    [
      'disabledFeatures',
      c21.disabledFeatures,
      nil(c21.disabledCount) || !Array.isArray(c21.disabledFeatures) ? 'missing' : 'present'
    ],
    [
      'outOfSample',
      c21.outOfSample,
      nil(c21.outOfSampleCount) || !Array.isArray(c21.outOfSample) ? 'missing' : 'present'
    ],
    [
      'overlap',
      c21.overlap,
      !Array.isArray(c21.overlap)
        ? 'missing'
        : c21.overlap.length
          ? 'conflict'
          : 'present'
    ]
  ];
  const c21Simulated = fn098.simulated === true;
  const c21Gaps = [
    ...gapValues(extract.gaps?.C21),
    'cross-card-source:learn-status三类学习行仅作C21跨卡来源，不冒充C21签收'
  ];
  if (list(c21.overlap).length) {
    c21Gaps.push(...list(c21.overlap).map(value =>
      `overlap:${typeof value === 'string' ? value : JSON.stringify(value)}`
    ));
  }
  if (c21Simulated) c21Gaps.push('simulated-not-wired');

  const segment = (id, cardId, route, source, fields, gaps, simulated) => ({
    id,
    cardId,
    route,
    state: source?.state ?? 'missing',
    simulated: simulated === true,
    responseVerified: false,
    readyForSemantics: extract.gaps?.[id]?.readyForSemantics === true,
    fields,
    gaps: unique(gaps),
    cardAudit: safeAudit(cardId)
  });

  return [
    segment('C23', 'C23', c23.route ?? REVIEW_ROUTE, c23, c23Fields, c23Gaps, c23.simulated),
    segment('FN098', 'C23', fn098.route ?? LEARN_ROUTE, fn098, fnFields, fnGaps, fn098.simulated),
    segment('C21', 'C21', C21_ROUTE, c21, c21Specs.map(args => field(...args)), c21Gaps, c21Simulated)
  ];
}

function reviewChain(extract, input, wired, skipped) {
  const c23 = extract.c23 ?? {};
  const code = text(input.code);
  const ownRow = code
    ? list(c23.rows).find(row => String(row?.code ?? '') === code)
    : null;
  const todayOkay = validDay(input.today);
  const originOkay = validDay(c23.originDay);
  const dayOkay = todayOkay && originOkay && c23.originDay <= input.today;

  const reasons = [];
  if (!code) reasons.push('no-code');
  if (c23.simulated) reasons.push('simulated');
  if (c23.state !== 'ready') reasons.push('dayMismatch-or-error');
  if (!ownRow) reasons.push('no-own-row');
  if (ownRow && !validFreezeHash(ownRow.freezeHash)) reasons.push('no-freezeHash');
  if (!todayOkay || !originOkay || (todayOkay && originOkay && c23.originDay > input.today)) {
    reasons.push('today-missing-or-future');
  }

  const baseOkay = reasons.length === 0;
  let review = null;
  if (baseOkay) {
    review = {
      day: c23.originDay,
      freezeHash: ownRow.freezeHash,
      observedWindows: ownRow.counts?.observed ?? null,
      notDue: ownRow.counts?.pending ?? null,
      unvaluable: ownRow.counts?.unvaluable ?? null,
      windows5: HORIZONS.map(days => {
        const window = list(ownRow.windows).find(item => Number(item?.days) === Number(days));
        return window
          ? {
              days,
              state: window.state ?? 'missing',
              change: nil(window.change) ? null : window.change,
              zeroChange: window.zeroChange === true
            }
          : { days, state: 'missing', change: null, zeroChange: false };
      }),
      counts: ownRow.counts ?? null
    };
    wired.push(`review:${c23.originDay}冻结证据已接入(${REVIEW_ROUTE},单入选不算命中率)`);
  } else {
    for (const reason of unique(reasons)) skipped.push(`review:${reason}`);
  }

  let reviewEvidence = null;
  if (baseOkay) {
    const candidates = list(ownRow.windows)
      .filter(window =>
        window?.state === 'observed'
        && finite(window.change)
        && !list(ownRow.conflicts).some(conflict => {
          if (typeof conflict === 'number') return Number(conflict) === Number(window.days);
          if (typeof conflict === 'string') return conflict.includes(String(window.days));
          return Number(conflict?.days ?? conflict?.horizonDays) === Number(window.days);
        })
      )
      .sort((a, b) => Number(b.days) - Number(a.days));

    if (candidates.length) {
      const longest = candidates[0];
      reviewEvidence = {
        code,
        signalDate: c23.originDay,
        window: Number(longest.days),
        returnPct: longest.change,
        freezeHash: ownRow.freezeHash,
        source: REVIEW_ROUTE
      };
      wired.push(
        `review:T+${longest.days}已观察${longest.change}%(${REVIEW_ROUTE},单入选不算命中率)`
      );
    } else {
      skipped.push('review:no-observed-window');
    }
  }

  return { reviewEvidence, review };
}

function allRowsReviewReturns(input, wired, skipped) {
  let c23;
  try {
    c23 = extractC23(input.pickReviewPayload, { day: input.day });
  } catch {
    c23 = null;
  }

  if (!c23 || c23.simulated || c23.state !== 'ready') {
    skipped.push(`reviewReturns:${c23?.simulated ? 'simulated' : 'dayMismatch-or-error'}`);
    return { reviewReturns: null, reviewReturnsMeta: null, reviewSamples: null };
  }
  if (!validDay(input.today)
    || !validDay(c23.originDay)
    || c23.originDay > input.today) {
    skipped.push('reviewReturns:today-missing-or-future');
    return { reviewReturns: null, reviewReturnsMeta: null, reviewSamples: null };
  }

  // 同一 code|freezeHash、同一期限出现异值时，该键该期限整体剔除。
  const byHorizon = new Map(HORIZONS.map(days => [Number(days), new Map()]));
  for (const row of list(c23.rows)) {
    if (!validCode(row?.code) || !validFreezeHash(row?.freezeHash)) continue;
    const key = `${row.code}|${row.freezeHash}`;
    for (const window of list(row.windows)) {
      const days = Number(window?.days);
      if (!byHorizon.has(days) || window?.state !== 'observed' || !finite(window.change)) continue;
      const entry = byHorizon.get(days).get(key) ??
        { values: new Set(), sample: { code: row.code, freezeHash: row.freezeHash,
          horizonDays: days, returnPct: window.change, signalDate: c23.originDay,
          source: REVIEW_ROUTE } };
      entry.values.add(window.change);
      byHorizon.get(days).set(key, entry);
    }
  }

  const candidates = [];
  for (const [days, keyed] of byHorizon) {
    const samples = [];
    for (const entry of keyed.values()) {
      if (entry.values.size === 1) samples.push(entry.sample);
    }
    if (samples.length) candidates.push({ days, samples });
  }
  candidates.sort((a, b) => b.samples.length - a.samples.length || b.days - a.days);
  if (!candidates.length) {
    skipped.push('reviewReturns:no-samples');
    return { reviewReturns: null, reviewReturnsMeta: null, reviewSamples: null };
  }

  const chosen = candidates[0];
  wired.push(
    `reviewReturns:T+${chosen.days}样本${chosen.samples.length}已接入；健康判定须>=30，当前不冒充通过`
  );
  return {
    reviewSamples: chosen.samples,
    reviewReturns: chosen.samples.map(v => v.returnPct),
    reviewReturnsMeta: {
      horizonDays: chosen.days,
      samples: chosen.samples.length,
      signalDate: c23.originDay,
      source: REVIEW_ROUTE
    }
  };
}

function learningChain(extract, input, wired, skipped) {
  const fn098 = extract.fn098 ?? {};
  const c21 = extract.c21 ?? {};

  if (fn098.simulated) {
    skipped.push('learning:simulated');
    return null;
  }
  if (!['ready', 'partial'].includes(fn098.state)) {
    skipped.push('learning:learn-status-not-ready');
    return null;
  }
  // success 缺失不阻断:核心链同口径判 pending;success=false 在提取层
  // 已被 payloadRejection 判拒绝信封(state=error)走不到这里,如实登记。
  if (fn098.success !== true) skipped.push('learning:success-not-true-pending');
  if (nil(c21.disabledCount) || nil(c21.outOfSampleCount)) {
    skipped.push('learning:count-missing');
    return null;
  }

  if (nil(fn098.updatedAt)) skipped.push('learning:updatedAt-missing');
  if (nil(fn098.sampleCount)) skipped.push('learning:sampleCount-missing');
  if (nil(c21.modelVersion)) skipped.push('learning:modelVersion-missing');

  const learnRows = list(input?.learnPayload?.rows);
  const missingFactorRows = learnRows.filter(row =>
    Array.isArray(row?.missingFactors) && row.missingFactors.length > 0).length;
  const coreSuccess = fn098.success === true && missingFactorRows === 0;
  const learning = {
    source: LEARN_ROUTE,
    status: fn098.learnState ?? null,
    success: coreSuccess,
    rawSuccess: fn098.success ?? null,
    disabled: c21.disabledCount,
    // 核心链 missingFactor 是缺因子行数,非去重因子名数,此处同口径复算
    missingFactor: missingFactorRows,
    outOfSample: c21.outOfSampleCount,
    learningState: coreSuccess ? 'reviewed' : 'pending',
    updatedAt: fn098.updatedAt ?? null,
    sampleCount: fn098.sampleCount ?? null,
    modelVersion: c21.modelVersion ?? null,
    modelVersionSource: c21.modelVersionSource ?? null,
    disabledFeatures: list(c21.disabledFeatures),
    missingFactors: list(c21.missingFactors),
    outOfSampleList: list(c21.outOfSample),
    overlap: list(c21.overlap)
  };
  wired.push(
    `learning:${coreSuccess ? 'success仅映射reviewed、不冒充learned' : '未成功映射pending'}(${LEARN_ROUTE})`
  );
  return learning;
}

export function wireBatch71Line06(input = {}) {
  const args = input && typeof input === 'object' ? input : {};
  let extract;
  try {
    extract = extractBatch71Line06({
      pickReviewPayload: args.pickReviewPayload,
      learnPayload: args.learnPayload,
      agentStatus: args.agentStatus,
      publicFactors: args.publicFactors,
      learningRuntime: args.learningRuntime,
      code: args.code,
      day: args.day
    });
  } catch {
    extract = missingExtract();
  }
  if (!extract || typeof extract !== 'object') extract = missingExtract();
  extract.c23 ??= missingExtract().c23;
  extract.fn098 ??= missingExtract().fn098;
  extract.c21 ??= missingExtract().c21;
  extract.gaps ??= missingExtract().gaps;

  const wired = [];
  const skipped = [];
  const { reviewEvidence, review } = reviewChain(extract, args, wired, skipped);
  const { reviewReturns, reviewReturnsMeta, reviewSamples } = allRowsReviewReturns(args, wired, skipped);
  const learning = learningChain(extract, args, wired, skipped);

  return {
    extract,
    evidenceSegments: makeSegments(extract, args),
    coreChain: {
      reviewEvidence,
      review,
      reviewReturns,
      reviewReturnsMeta,
      reviewSamples,
      learning,
      wired: unique(wired),
      skipped: unique(skipped)
    },
    gaps: extract.gaps
  };
}

export function applyWire06ToCoreInputs(coreInputs = {}, wire) {
  const source = coreInputs && typeof coreInputs === 'object' ? coreInputs : {};
  const output = {
    ...source,
    wired: list(source.wired).slice(),
    skipped: list(source.skipped).slice()
  };
  const chain = wire?.coreChain;
  if (!chain || typeof chain !== 'object'
    || !Array.isArray(chain.wired)
    || !Array.isArray(chain.skipped)) {
    output.skipped = unique([...output.skipped, 'wire06:invalid-wire']);
    return output;
  }

  const fill = key => {
    if (nil(output[key])) {
      if (!nil(chain[key])) output[key] = chain[key];
    } else if (!nil(chain[key])) {
      output.skipped.push(`wire06:${key}-already-present-not-overwritten`);
    }
  };

  fill('reviewEvidence');
  fill('review');

  if (nil(output.reviewReturns)) {
    if (!nil(chain.reviewReturns)) {
      output.reviewReturns = chain.reviewReturns;
      if (nil(output.reviewReturnsMeta) && !nil(chain.reviewReturnsMeta)) {
        output.reviewReturnsMeta = chain.reviewReturnsMeta;
      } else if (!nil(output.reviewReturnsMeta) && !nil(chain.reviewReturnsMeta)) {
        output.skipped.push('wire06:reviewReturnsMeta-already-present-not-overwritten');
      }
      // batch74: 溯源样本与收益同源同批填充,不与既有收益拼凑。
      if (nil(output.reviewSamples) && !nil(chain.reviewSamples))
        output.reviewSamples = chain.reviewSamples;
    }
  } else if (!nil(chain.reviewReturns)) {
    output.skipped.push('wire06:reviewReturns-already-present-not-overwritten');
  }

  fill('learning');
  output.wired = unique([...output.wired, ...chain.wired]);
  output.skipped = unique([...output.skipped, ...chain.skipped]);
  return output;
}

export function summarizeWire06(wire) {
  const segments = list(wire?.evidenceSegments);
  const state = id => segments.find(segment => segment?.id === id)?.state ?? 'missing';
  const chain = wire?.coreChain ?? {};
  const connected = ['reviewEvidence', 'review', 'reviewReturns', 'reviewSamples', 'learning']
    .filter(key => !nil(chain[key]));
  const missingCount = segments.reduce(
    (sum, segment) => sum + list(segment?.fields).filter(item => item?.state === 'missing').length,
    0
  );
  return `C23=${state('C23')}，FN098=${state('FN098')}，C21=${state('C21')}；核心链接通=${connected.length ? connected.join('/') : '无'}；缺失数=${missingCount}；responseVerified=false，未签收`;
}

// 中央集成：接判定真源，拒绝回包先经 payloadRejection 判定。
export const wire06PayloadRejection = payloadRejection;
