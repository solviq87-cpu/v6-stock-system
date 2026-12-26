import {
  recalcStudy21,
  strategyHealthRecalc
} from './muse-batch71-line04-recalc.mjs';
import {
  payloadRejection,
  simulatedMarker
} from './muse-wiring-state.mjs';

const MIN_SAMPLES = 30;
const VALUE_TOLERANCE = 0.011;
const ASSUMED_FIRST_KNOWN = 'firstKnownAt-assumed-equal-decisionAt';

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function unique(values) {
  return [
    ...new Set(
      values.filter(
        (value) => value !== null && value !== undefined && value !== ''
      )
    )
  ];
}

function safeMarked(payload) {
  try {
    return Boolean(payloadRejection(payload) || simulatedMarker(payload));
  } catch {
    return true;
  }
}

function safeMeta(meta) {
  return isObject(meta) ? meta : {};
}

function clampedCtx(ctx) {
  const input = isObject(ctx) ? ctx : {};
  const requested = finiteNumber(input.minSamples)
    ? input.minSamples
    : MIN_SAMPLES;

  return {
    ...input,
    minSamples: Math.max(MIN_SAMPLES, requested)
  };
}

function rejectedEvidence(reason, meta = {}, extras = {}) {
  const safe = safeMeta(meta);

  return {
    kind: 'strategy-health-recalc-evidence',
    status: 'rejected',
    health: 'unknown',
    samples: finiteNumber(safe.samples) ? safe.samples : 0,
    horizonDays: finiteNumber(safe.horizonDays) ? safe.horizonDays : null,
    signalDate: typeof safe.signalDate === 'string' ? safe.signalDate : null,
    source: typeof safe.source === 'string' ? safe.source : null,
    sources: [],
    evidenceTier: 'no-return-rows',
    computed: null,
    violations: [reason],
    invalidRows: [],
    mismatches: [],
    uncomparedClaimedKeys: [],
    duplicatesExcluded: 0,
    sampleSpan: null,
    dropped: [],
    reasons: [reason],
    acceptance: 'not-formally-accepted',
    conclusionScope: 'offline-adapter-only',
    longCycleConclusion: 'not-assessed-no-long-cycle-promise',
    note: reason,
    ...extras
  };
}

function noProvenanceEvidence(meta, reviewReturns, reasons = []) {
  const safe = safeMeta(meta);
  const returns = Array.isArray(reviewReturns) ? reviewReturns : [];
  const violations = [];

  if (returns.some((value) => !finiteNumber(value))) {
    violations.push('reviewReturns-contains-non-finite-value');
  }

  const baseReasons = unique([
    'no-per-sample-provenance',
    'bare-reviewReturns-cannot-be-promoted-to-recalculated-health',
    ...reasons,
    ...violations
  ]);

  return {
    kind: 'strategy-health-recalc-evidence',
    status: violations.length ? 'rejected' : 'unknown-no-provenance',
    health: 'unknown',
    samples:
      returns.length || (finiteNumber(safe.samples) ? safe.samples : 0),
    horizonDays: finiteNumber(safe.horizonDays) ? safe.horizonDays : null,
    signalDate: typeof safe.signalDate === 'string' ? safe.signalDate : null,
    source: typeof safe.source === 'string' ? safe.source : null,
    sources: typeof safe.source === 'string' ? [safe.source] : [],
    evidenceTier: 'no-return-rows',
    computed: null,
    violations,
    invalidRows: [],
    mismatches: [],
    uncomparedClaimedKeys: [],
    duplicatesExcluded: 0,
    sampleSpan: null,
    dropped: [],
    reasons: baseReasons,
    acceptance: 'not-formally-accepted',
    conclusionScope: 'offline-adapter-only',
    longCycleConclusion: 'not-assessed-no-long-cycle-promise',
    note: baseReasons.join('; ')
  };
}

function parseShanghaiDate(signalDate) {
  if (typeof signalDate !== 'string') return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(signalDate);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const calendarDate = new Date(0);
  calendarDate.setUTCHours(0, 0, 0, 0);
  calendarDate.setUTCFullYear(year, month - 1, day);

  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    return null;
  }

  const parsed = calendarDate.getTime() - 8 * 60 * 60 * 1000;
  if (!Number.isFinite(parsed)) return null;

  const roundTrip = new Date(parsed + 8 * 60 * 60 * 1000);
  const roundTripText = [
    String(roundTrip.getUTCFullYear()).padStart(4, '0'),
    String(roundTrip.getUTCMonth() + 1).padStart(2, '0'),
    String(roundTrip.getUTCDate()).padStart(2, '0')
  ].join('-');

  return roundTripText === signalDate ? parsed : null;
}

function sampleIdentity(sample) {
  if (
    sample.sampleId !== undefined &&
    sample.sampleId !== null &&
    String(sample.sampleId) !== ''
  ) {
    return String(sample.sampleId);
  }

  const hasCode =
    sample.code !== undefined &&
    sample.code !== null &&
    String(sample.code) !== '';
  const hasFreezeHash =
    sample.freezeHash !== undefined &&
    sample.freezeHash !== null &&
    String(sample.freezeHash) !== '';
  const hasHorizon = finiteNumber(sample.horizonDays);

  if (hasCode && hasFreezeHash && hasHorizon) {
    return `${sample.code}|${sample.freezeHash}|T+${sample.horizonDays}`;
  }

  return null;
}

function resolveSamples(core, opts) {
  if (Array.isArray(opts.samples)) return opts.samples;
  if (Array.isArray(core.reviewSamples)) return core.reviewSamples;
  return null;
}

function convertSamples(samples, fallbackSource, expectedSource) {
  const rows = [];
  const dropped = [];
  const notes = [];
  const violations = [];

  samples.forEach((sample, index) => {
    if (!isObject(sample)) {
      dropped.push({ index, reason: 'sample-not-object' });
      return;
    }

    const sampleId = sampleIdentity(sample);
    if (!sampleId) {
      dropped.push({ index, reason: 'missing-sample-identity' });
      return;
    }

    const source =
      typeof sample.source === 'string' && sample.source
        ? sample.source
        : typeof fallbackSource === 'string' && fallbackSource
          ? fallbackSource
          : null;

    if (!source) {
      dropped.push({ index, reason: 'missing-source' });
      return;
    }

    let decisionAt = null;

    if (sample.decisionAt !== undefined && sample.decisionAt !== null) {
      if (!finiteNumber(sample.decisionAt)) {
        dropped.push({ index, reason: 'invalid-decisionAt' });
        return;
      }

      decisionAt = sample.decisionAt;
    } else {
      decisionAt = parseShanghaiDate(sample.signalDate);

      if (!finiteNumber(decisionAt)) {
        dropped.push({
          index,
          reason: 'missing-decisionAt-and-valid-signalDate'
        });
        return;
      }
    }

    let firstKnownAt = null;

    if (sample.firstKnownAt !== undefined && sample.firstKnownAt !== null) {
      if (!finiteNumber(sample.firstKnownAt)) {
        dropped.push({ index, reason: 'invalid-firstKnownAt' });
        return;
      }

      firstKnownAt = sample.firstKnownAt;
    } else {
      firstKnownAt = decisionAt;
      notes.push(`${ASSUMED_FIRST_KNOWN}:${index}`);
    }

    if (
      typeof expectedSource === 'string' &&
      expectedSource &&
      source !== expectedSource
    ) {
      violations.push(
        `source-mismatch:${index}:${source}!=${expectedSource}`
      );
    }

    const row = {
      ...sample,
      sampleId,
      source,
      decisionAt,
      firstKnownAt
    };

    if (row.returnPct === undefined && row.change !== undefined) {
      row.returnPct = row.change;
    }

    rows.push(row);
  });

  return {
    rows,
    dropped,
    notes: unique(notes),
    violations: unique(violations)
  };
}

export function coreChainSamplesToRows(core, opts = {}) {
  try {
    if (!isObject(core)) {
      return {
        rows: [],
        dropped: [],
        notes: [],
        violations: ['core-input-must-be-object']
      };
    }

    if (safeMarked(core)) {
      return {
        rows: [],
        dropped: [],
        notes: [],
        violations: ['core-input-rejected-or-simulated']
      };
    }

    const safeOpts = isObject(opts) ? opts : {};
    const meta = safeMeta(core.reviewReturnsMeta);
    const samples = resolveSamples(core, safeOpts);

    if (!samples) {
      return {
        rows: [],
        dropped: [],
        notes: [],
        violations: []
      };
    }

    if (safeMarked(samples)) {
      return {
        rows: [],
        dropped: [],
        notes: [],
        violations: ['samples-rejected-or-simulated']
      };
    }

    const fallbackSource =
      typeof safeOpts.source === 'string' && safeOpts.source
        ? safeOpts.source
        : meta.source;

    return convertSamples(
      samples,
      fallbackSource,
      safeOpts.expectedSource
    );
  } catch {
    return {
      rows: [],
      dropped: [],
      notes: [],
      violations: ['adapter-getter-or-conversion-error']
    };
  }
}

function compareSortedReturns(sampleReturns, reviewReturns) {
  if (sampleReturns.length !== reviewReturns.length) return false;

  const left = [...sampleReturns].sort((a, b) => a - b);
  const right = [...reviewReturns].sort((a, b) => a - b);

  return left.every(
    (value, index) =>
      Math.abs(value - right[index]) <= VALUE_TOLERANCE
  );
}

function alignmentChecks(samples, rows, meta, reviewReturns) {
  const violations = [];
  const mismatchReasons = [];
  let hardReject = false;

  if (
    Array.isArray(reviewReturns) &&
    reviewReturns.some((value) => !finiteNumber(value))
  ) {
    violations.push('reviewReturns-contains-non-finite-value');
    hardReject = true;
  }

  if (finiteNumber(meta.samples) && samples.length !== meta.samples) {
    mismatchReasons.push(
      `meta-samples-mismatch:${samples.length}!=${meta.samples}`
    );
  }

  if (finiteNumber(meta.horizonDays)) {
    rows.forEach((row, index) => {
      if (
        finiteNumber(row.horizonDays) &&
        row.horizonDays !== meta.horizonDays
      ) {
        violations.push(
          `horizonDays-conflict:${index}:${row.horizonDays}!=${meta.horizonDays}`
        );
      }
    });
  }

  const finiteHorizons = unique(
    rows.map((row) =>
      finiteNumber(row.horizonDays) ? row.horizonDays : null
    )
  );

  if (finiteHorizons.length > 1) {
    violations.push(`mixed-horizonDays:${finiteHorizons.join(',')}`);
  }

  if (
    Array.isArray(reviewReturns) &&
    reviewReturns.every(finiteNumber) &&
    rows.length === samples.length
  ) {
    const sampleReturns = rows.map((row) => row.returnPct);

    if (
      sampleReturns.every(finiteNumber) &&
      !compareSortedReturns(sampleReturns, reviewReturns)
    ) {
      mismatchReasons.push(
        'sample-returns-reviewReturns-mismatch'
      );
    }
  }

  return {
    violations: unique(violations),
    mismatchReasons: unique(mismatchReasons),
    hardReject
  };
}

function recalcHealthValue(recalcOut) {
  const value = recalcOut?.computed?.health;

  return value === 'healthy' ||
    value === 'degraded' ||
    value === 'unknown'
    ? value
    : 'unknown';
}

function isOkOrRecalculatedUnclaimed(status) {
  return (
    status === 'ok' ||
    status.startsWith('ok-') ||
    status === 'recalculated-unclaimed'
  );
}

export function normalizeRecalcEvidence(recalcOut, meta = {}) {
  try {
    const safe = safeMeta(meta);

    if (!isObject(recalcOut)) {
      return rejectedEvidence('invalid-recalc-output', safe);
    }

    const computed = isObject(recalcOut.computed)
      ? recalcOut.computed
      : null;
    const samples = finiteNumber(computed?.total)
      ? computed.total
      : finiteNumber(safe.samples)
        ? safe.samples
        : 0;

    let status =
      typeof recalcOut.status === 'string'
        ? recalcOut.status
        : 'insufficient-or-unknown';
    let health = recalcHealthValue(recalcOut);

    const reasons = unique([
      ...(Array.isArray(recalcOut.reasons)
        ? recalcOut.reasons
        : []),
      ...(Array.isArray(recalcOut.violations)
        ? recalcOut.violations
        : [])
    ]);

    if (samples < MIN_SAMPLES) {
      health = 'unknown';

      if (isOkOrRecalculatedUnclaimed(status)) {
        status = 'insufficient-samples';
      }

      reasons.push('sample-count-below-30');
    }

    if (
      status === 'rejected' ||
      status === 'mismatch' ||
      status === 'incomplete-denominator' ||
      status === 'incomplete-adapter-input' ||
      status === 'insufficient-or-unknown' ||
      status === 'unknown-no-provenance' ||
      status.startsWith('insufficient')
    ) {
      health = 'unknown';
    }

    const sources = Array.isArray(recalcOut.sources)
      ? unique(recalcOut.sources)
      : typeof safe.source === 'string'
        ? [safe.source]
        : [];

    return {
      kind: 'strategy-health-recalc-evidence',
      status,
      health,
      samples,
      horizonDays: finiteNumber(safe.horizonDays)
        ? safe.horizonDays
        : null,
      signalDate:
        typeof safe.signalDate === 'string'
          ? safe.signalDate
          : null,
      source:
        typeof safe.source === 'string' ? safe.source : null,
      sources,
      evidenceTier:
        typeof recalcOut.evidenceTier === 'string'
          ? recalcOut.evidenceTier
          : 'no-return-rows',
      computed,
      violations: Array.isArray(recalcOut.violations)
        ? recalcOut.violations
        : [],
      invalidRows: Array.isArray(recalcOut.invalidRows)
        ? recalcOut.invalidRows
        : [],
      mismatches: Array.isArray(recalcOut.mismatches)
        ? recalcOut.mismatches
        : [],
      uncomparedClaimedKeys: Array.isArray(
        recalcOut.uncomparedClaimedKeys
      )
        ? recalcOut.uncomparedClaimedKeys
        : [],
      duplicatesExcluded: finiteNumber(
        recalcOut.duplicatesExcluded
      )
        ? recalcOut.duplicatesExcluded
        : 0,
      sampleSpan: recalcOut.sampleSpan ?? null,
      dropped: [],
      reasons: unique(reasons),
      acceptance: 'not-formally-accepted',
      conclusionScope: 'offline-adapter-only',
      longCycleConclusion:
        'not-assessed-no-long-cycle-promise',
      note:
        typeof recalcOut.note === 'string'
          ? recalcOut.note
          : unique(reasons).join('; ')
    };
  } catch {
    return rejectedEvidence(
      'normalize-recalc-evidence-error',
      meta
    );
  }
}

function applyAdapterFindings(normalized, conversion, checks) {
  const out = {
    ...normalized,
    violations: unique([
      ...normalized.violations,
      ...conversion.violations,
      ...checks.violations
    ]),
    dropped: conversion.dropped,
    reasons: unique([
      ...normalized.reasons,
      ...conversion.notes,
      ...conversion.violations,
      ...checks.violations,
      ...checks.mismatchReasons,
      ...(conversion.dropped.length
        ? ['adapter-dropped-samples']
        : [])
    ])
  };

  const incomplete =
    conversion.dropped.length > 0 ||
    conversion.violations.length > 0 ||
    checks.violations.length > 0 ||
    checks.mismatchReasons.length > 0;

  if (checks.hardReject) {
    out.status = 'rejected';
    out.health = 'unknown';
  } else if (incomplete) {
    if (
      out.status !== 'rejected' &&
      out.status !== 'mismatch'
    ) {
      out.status = 'incomplete-adapter-input';
    }

    out.health = 'unknown';
  }

  out.note = out.reasons.join('; ');
  return out;
}

function pipelineClaimedHealth(pipelineOut) {
  const health = pipelineOut.stages.review.detail.health;

  return {
    health: health.health ?? null,
    expectancy: health.expectancy ?? null,
    winRate: health.winRate ?? null,
    total: health.total ?? null
  };
}

function withoutNullishValues(value) {
  if (!isObject(value)) return {};

  return Object.fromEntries(
    Object.entries(value).filter(
      ([, item]) => item !== null && item !== undefined
    )
  );
}

function addPipelineClaimMismatch(evidence, claimed) {
  const mismatches = [...evidence.mismatches];
  const computed = evidence.computed;

  if (!computed) return evidence;

  for (const key of [
    'health',
    'expectancy',
    'winRate',
    'total'
  ]) {
    const claimedValue = claimed[key];
    const computedValue = computed[key];

    if (
      claimedValue === null ||
      claimedValue === undefined
    ) {
      continue;
    }

    if (
      computedValue === null ||
      computedValue === undefined
    ) {
      continue;
    }

    const equal =
      typeof claimedValue === 'number' &&
      typeof computedValue === 'number'
        ? Math.abs(claimedValue - computedValue) <=
          VALUE_TOLERANCE
        : claimedValue === computedValue;

    if (
      !equal &&
      !mismatches.some((item) =>
        String(item).includes(key)
      )
    ) {
      mismatches.push(`claimed-${key}-mismatch`);
    }
  }

  if (mismatches.length > evidence.mismatches.length) {
    const reasons = unique([
      ...evidence.reasons,
      'pipeline-claimed-health-mismatch'
    ]);

    return {
      ...evidence,
      status: 'mismatch',
      mismatches,
      reasons,
      note: reasons.join('; ')
    };
  }

  return evidence;
}

export function adaptCoreChainHealth(core, opts = {}) {
  try {
    if (!isObject(core) || safeMarked(core)) {
      return rejectedEvidence(
        'core-input-invalid-rejected-or-simulated'
      );
    }

    const safeOpts = isObject(opts) ? opts : {};
    const meta = safeMeta(core.reviewReturnsMeta);
    const samples = resolveSamples(core, safeOpts);
    const reviewReturns = Array.isArray(core.reviewReturns)
      ? core.reviewReturns
      : null;

    if (!samples) {
      return noProvenanceEvidence(meta, reviewReturns);
    }

    if (safeMarked(samples)) {
      return rejectedEvidence(
        'samples-rejected-or-simulated',
        { ...meta, samples: samples.length }
      );
    }

    const ctx = clampedCtx(safeOpts.ctx);
    const conversion = coreChainSamplesToRows(core, {
      samples,
      source: meta.source,
      expectedSource: ctx.expectedSource
    });
    const checks = alignmentChecks(
      samples,
      conversion.rows,
      meta,
      reviewReturns
    );

    const recalc = strategyHealthRecalc({
      rows: conversion.rows,
      ctx,
      claimed: safeOpts.claimed
    });

    return applyAdapterFindings(
      normalizeRecalcEvidence(recalc, {
        ...meta,
        samples: samples.length
      }),
      conversion,
      checks
    );
  } catch {
    return rejectedEvidence(
      'adapt-core-chain-health-error'
    );
  }
}

export function adaptPipelineHealth(
  pipelineOut,
  opts = {}
) {
  try {
    if (
      !isObject(pipelineOut) ||
      safeMarked(pipelineOut)
    ) {
      return rejectedEvidence(
        'pipeline-input-invalid-rejected-or-simulated'
      );
    }

    const review = pipelineOut.stages?.review;
    const detail = review?.detail;

    if (
      !isObject(review) ||
      !isObject(detail) ||
      !isObject(detail.health)
    ) {
      return rejectedEvidence(
        'pipeline-review-health-shape-invalid'
      );
    }

    const safeOpts = isObject(opts) ? opts : {};
    const meta = safeMeta(safeOpts.meta);
    const samples = Array.isArray(safeOpts.samples)
      ? safeOpts.samples
      : null;
    const reviewReturns = Array.isArray(
      safeOpts.reviewReturns
    )
      ? safeOpts.reviewReturns
      : null;
    const pipelineClaimed =
      pipelineClaimedHealth(pipelineOut);

    if (!samples) {
      const out = noProvenanceEvidence(
        meta,
        reviewReturns,
        ['pipeline-bare-array-health-not-recalculated']
      );

      return {
        ...out,
        claimedHealth: pipelineClaimed,
        downgradeReasons: [
          'pipeline-health-derived-without-per-sample-provenance'
        ]
      };
    }

    if (safeMarked(samples)) {
      return rejectedEvidence(
        'samples-rejected-or-simulated',
        { ...meta, samples: samples.length },
        {
          claimedHealth: pipelineClaimed,
          downgradeReasons: []
        }
      );
    }

    const mergedClaimed = isObject(safeOpts.claimed)
      ? { ...pipelineClaimed, ...safeOpts.claimed }
      : pipelineClaimed;
    const claimed = withoutNullishValues(mergedClaimed);

    const pseudoCore = {
      reviewSamples: samples,
      reviewReturns,
      reviewReturnsMeta: meta
    };
    const ctx = clampedCtx(safeOpts.ctx);
    const conversion = coreChainSamplesToRows(pseudoCore, {
      samples,
      source: meta.source,
      expectedSource: ctx.expectedSource
    });
    const checks = alignmentChecks(
      samples,
      conversion.rows,
      meta,
      reviewReturns
    );
    const recalc = strategyHealthRecalc({
      rows: conversion.rows,
      ctx,
      claimed
    });

    let out = applyAdapterFindings(
      normalizeRecalcEvidence(recalc, {
        ...meta,
        samples: samples.length
      }),
      conversion,
      checks
    );

    out = addPipelineClaimMismatch(out, claimed);

    const downgradeReasons = [];

    if (
      samples.length < MIN_SAMPLES &&
      pipelineClaimed.health === 'healthy'
    ) {
      downgradeReasons.push(
        'pipeline-claimed-healthy-below-30-samples'
      );
      out.health = 'unknown';
    }

    return {
      ...out,
      claimedHealth: pipelineClaimed,
      downgradeReasons
    };
  } catch {
    return rejectedEvidence(
      'adapt-pipeline-health-error'
    );
  }
}

export function adaptStudy21FromCore(
  id,
  core,
  opts = {}
) {
  try {
    if (!isObject(core) || safeMarked(core)) {
      return {
        ...rejectedEvidence(
          'core-input-invalid-rejected-or-simulated'
        ),
        id,
        studyStatus: 'rejected'
      };
    }

    const safeOpts = isObject(opts) ? opts : {};
    const meta = safeMeta(core.reviewReturnsMeta);
    const samples = resolveSamples(core, safeOpts);
    const reviewReturns = Array.isArray(core.reviewReturns)
      ? core.reviewReturns
      : null;

    if (!samples) {
      return {
        ...noProvenanceEvidence(meta, reviewReturns),
        id,
        studyStatus: 'unknown-no-provenance'
      };
    }

    if (safeMarked(samples)) {
      return {
        ...rejectedEvidence(
          'samples-rejected-or-simulated',
          { ...meta, samples: samples.length }
        ),
        id,
        studyStatus: 'rejected'
      };
    }

    const ctx = clampedCtx(safeOpts.ctx);
    const conversion = coreChainSamplesToRows(core, {
      samples,
      source: meta.source,
      expectedSource: ctx.expectedSource
    });
    const checks = alignmentChecks(
      samples,
      conversion.rows,
      meta,
      reviewReturns
    );
    const recalc = recalcStudy21(id, {
      rows: conversion.rows,
      ctx,
      claimed: safeOpts.claimed
    });

    const normalized = applyAdapterFindings(
      normalizeRecalcEvidence(recalc, {
        ...meta,
        samples: samples.length
      }),
      conversion,
      checks
    );

    return {
      ...normalized,
      id,
      kind: recalc.kind ?? normalized.kind,
      studyStatus: recalc.status
    };
  } catch {
    return {
      ...rejectedEvidence(
        'adapt-study21-from-core-error'
      ),
      id,
      studyStatus: 'rejected'
    };
  }
}
