/**
 * 四域核心链路集成闸门：在 deriveCoreInputs 与 runCoreChain 之间复核雷达、复盘、
 * 纸面账户和风险证据，隔离不可验证、冲突、未来或模拟来源的数据。
 * complete 仅表示证据链完整，不代表正式验收、风险批准或交易许可。
 */

import {
  receiverView,
  capitalPolicyView,
  reviewView,
  learningView
} from './muse-wiring-batch14.mjs';
import {
  holdingsView,
  riskCenterView
} from './muse-wiring-batch15.mjs';
import { paperView } from './muse-wiring-batch10.mjs';
import { payloadRejection } from './muse-wiring-state.mjs'; // 判定真源

const PATCH_FIELDS = [
  'radar',
  'reviewEvidence',
  'reviewReturns',
  'reviewSamples',
  'reviewReturnsMeta',
  'learning',
  'account',
  'positions',
  'ledgerA',
  'ledgerB',
  'paperEquity',
  'peakEquity',
  'declaredAccount',
  'riskLimits',
  'radarReceiver',
  'capitalPolicy',
  'riskCenter',
  'paperAccounts'
];

function isObject(value) {
  return value !== null && typeof value === 'object';
}

function copyValue(value) {
  if (Array.isArray(value)) return value.slice();
  if (isObject(value)) return { ...value };
  return value == null ? null : value;
}

function initialPatch(derived) {
  const source = isObject(derived) ? derived : {};
  const patch = {};

  for (const field of PATCH_FIELDS) {
    patch[field] = field in source ? copyValue(source[field]) : null;
  }

  patch.radarReceiver = null;
  patch.capitalPolicy = null;
  patch.riskCenter = null;
  patch.paperAccounts = null;
  return patch;
}

function emptyDomains(issue = null) {
  const make = () => ({
    status: 'blocked',
    issues: issue ? [issue] : []
  });

  return {
    radar: make(),
    review: make(),
    paper: make(),
    risk: {
      ...make(),
      riskLevel: 'unknown'
    }
  };
}

function parseNow(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function validDay(value) {
  if (typeof value !== 'string') return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return value;
}

function shanghaiDay(nowMs) {
  if (!Number.isFinite(nowMs)) return null;
  return new Date(nowMs + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function simulated(payload) {
  return isObject(payload) &&
    typeof payload.source === 'string' &&
    /mock|simulat|demo|fixture/i.test(payload.source);
}

function present(value) {
  return value !== null && value !== undefined;
}

function safeView(fn, args, fallback = {}) {
  try {
    const value = fn(...args);
    return isObject(value) || Array.isArray(value)
      ? value
      : { state: 'error', ...fallback };
  } catch {
    return { state: 'error', ...fallback };
  }
}

function addIssue(domain, issue) {
  if (!domain.issues.includes(issue)) domain.issues.push(issue);
}

function quarantineReview(patch) {
  patch.reviewEvidence = null;
  patch.reviewReturns = null;
  patch.reviewSamples = null;
  patch.reviewReturnsMeta = null;
}

function quarantinePaper(patch) {
  patch.account = null;
  patch.positions = null;
  patch.ledgerA = null;
  patch.ledgerB = null;
  patch.paperEquity = null;
  patch.peakEquity = null;
}

function usableRolePayload(role, payload, domain, name, prefix, skipped) {
  if (!present(payload)) return false;

  if (role !== 'edit') {
    addIssue(domain, `${name}-edit-role-required`);
    skipped.push(`${prefix}:${name}-edit-role-required`);
    return false;
  }

  return true;
}

function processRadar({
  input,
  patch,
  domain,
  code,
  nowMs,
  role,
  wired,
  skipped
}) {
  const sourceRadar = Array.isArray(patch.radar) ? patch.radar : [];
  let kept = [];
  let hadQuarantinableRadar = false;

  if (sourceRadar.length && !Number.isFinite(nowMs)) {
    patch.radar = null;
    addIssue(domain, 'radar-now-invalid');
    domain.status = 'error';
    hadQuarantinableRadar = true;
  } else {
    const eligible = [];
    let futureCount = 0;

    for (const event of sourceRadar) {
      if (!isObject(event) || event.code !== code) continue;

      const at = typeof event.at === 'number' ? event.at : Number(event.at);
      if (!Number.isFinite(at)) continue;

      if (at > nowMs) {
        futureCount += 1;
        hadQuarantinableRadar = true;
        continue;
      }

      eligible.push({ event, at });
    }

    if (futureCount) {
      addIssue(domain, `radar-future-event:${futureCount}`);
      skipped.push(`radar:future-event:${futureCount}`);
    }

    const conflictedIds = new Set();
    const idSignatures = new Map();

    for (const { event, at } of eligible) {
      if (event.id === null || event.id === undefined) continue;

      const id = String(event.id);
      const signature = `${String(event.type)}\u0000${at}`;

      if (!idSignatures.has(id)) {
        idSignatures.set(id, signature);
      } else if (idSignatures.get(id) !== signature) {
        conflictedIds.add(id);
      }
    }

    if (conflictedIds.size) {
      addIssue(domain, 'radar-id-conflict');
      skipped.push('radar:id-conflict');
      hadQuarantinableRadar = true;
    }

    const deduped = new Set();

    for (const { event, at } of eligible) {
      if (
        event.id !== null &&
        event.id !== undefined &&
        conflictedIds.has(String(event.id))
      ) {
        continue;
      }

      const signature = `${String(event.type)}\u0000${at}`;
      if (deduped.has(signature)) continue;
      deduped.add(signature);
      kept.push(event);
    }

    patch.radar = kept.length ? kept : null;
  }

  const receiverUsable = usableRolePayload(
    role,
    input.receiverPayload,
    domain,
    'receiver',
    'radar',
    skipped
  );
  let receiverReadyOn = false;
  let receiverQuarantined = false;

  if (receiverUsable) {
    const view = safeView(receiverView, [input.receiverPayload]);
    patch.radarReceiver = {
      state: view.state,
      status: view.status ?? null,
      revision: view.revision ?? null,
      minimumPriority: view.minimumPriority ?? null,
      source: '/api/opportunity-radar/receiver'
    };
    wired.push('radar:receiver');

    if (view.state !== 'ready') {
      addIssue(domain, `receiver-state-${String(view.state)}`);
      receiverQuarantined = Boolean(patch.radar);
      patch.radar = null;
    } else if (
      new Set(['off', 'disabled', 'stopped', 'closed'])
        .has(String(view.status ?? '').toLowerCase())
    ) {
      addIssue(domain, 'receiver-off');
      receiverQuarantined = Boolean(patch.radar);
      patch.radar = null;
    } else {
      receiverReadyOn = true;
    }
  } else {
    patch.radarReceiver = null;
    addIssue(domain, 'receiver-unqueried');
    skipped.push('radar:receiver-unqueried');
  }

  const capitalUsable = usableRolePayload(
    role,
    input.capitalPayload,
    domain,
    'capital',
    'capital',
    skipped
  );
  let capitalPresent = false;

  if (capitalUsable) {
    const view = safeView(capitalPolicyView, [input.capitalPayload]);
    const denied =
      view.state !== 'ready' ||
      String(view.canTrade ?? '').startsWith('否') ||
      view.researchOnly === true ||
      view.researchOnly === 'true' ||
      /simulat|demo|mock|research/i.test(String(view.mode ?? ''));

    patch.capitalPolicy = {
      state: view.state,
      mode: view.mode ?? null,
      researchOnly: view.researchOnly ?? null,
      canTrade: !denied,
      source: '/api/research/deep/capital-policy'
    };
    capitalPresent = true;
    wired.push('capital:policy');

    if (denied && patch.declaredAccount) {
      patch.declaredAccount = {
        ...patch.declaredAccount,
        canTrade: false
      };
    }
  } else {
    patch.capitalPolicy = null;
    addIssue(domain, 'capital-unqueried');
    skipped.push('capital:unqueried');
  }

  if (domain.status === 'error') return;

  if (patch.radar && patch.radar.length) {
    domain.status =
      receiverReadyOn && capitalPresent ? 'ready' : 'partial';
  } else if (receiverQuarantined) {
    domain.status = 'blocked';
  } else if (hadQuarantinableRadar) {
    domain.status = 'missing';
  } else {
    domain.status = 'missing';
  }
}

function processReview({
  input,
  patch,
  domain,
  code,
  today,
  isoNow,
  role,
  wired,
  skipped
}) {
  const reviewUsable = usableRolePayload(
    role,
    input.pickReviewPayload,
    domain,
    'review',
    'review',
    skipped
  );
  const reviewOriginallyPresent = present(input.pickReviewPayload);
  let reviewViewNotReady = false;
  let reviewPayloadAccepted = false;
  let reviewQuarantined = false;

  if (reviewUsable) {
    const args = isoNow
      ? [input.pickReviewPayload, { now: isoNow }]
      : [input.pickReviewPayload];
    const view = safeView(reviewView, args, { rows: [] });
    wired.push('review:provenance');

    if (view.state !== 'ready') {
      quarantineReview(patch);
      addIssue(domain, `review-state-${String(view.state)}`);
      reviewViewNotReady = true;
      reviewQuarantined = true;
    } else if (today && typeof view.day === 'string' && view.day > today) {
      quarantineReview(patch);
      addIssue(domain, 'review-day-future');
      reviewQuarantined = true;
    } else {
      reviewPayloadAccepted = true;

      if (patch.reviewEvidence) {
        const rows = Array.isArray(view.rows) ? view.rows : [];
        const provenanceMatches =
          patch.reviewEvidence.signalDate === view.day &&
          rows.some(row =>
            isObject(row) &&
            row.code === code &&
            row.freezeHash === patch.reviewEvidence.freezeHash
          );

        if (!provenanceMatches) {
          quarantineReview(patch);
          addIssue(domain, 'review-provenance-mismatch');
          reviewQuarantined = true;
        }
      }

      // 12复盘学习：逐样本溯源必须与本次 pick-review 回包逐条对应，
      // 异源/异日/无对应行窗口的样本整组隔离，不让外来收益进健康判定。
      if (!reviewQuarantined && patch.reviewSamples != null) {
        const rows = Array.isArray(view.rows) ? view.rows : [];
        const samplesOk = Array.isArray(patch.reviewSamples) &&
          patch.reviewSamples.length > 0 &&
          patch.reviewSamples.every(sample =>
            isObject(sample) &&
            sample.signalDate === view.day &&
            sample.source === '/api/decision-center/pick-review' &&
            rows.some(row =>
              isObject(row) &&
              row.code === sample.code &&
              row.freezeHash === sample.freezeHash &&
              [...(row.windows?.observed ?? []), ...(row.windows?.zeroChange ?? [])]
                .some(win => {
                  const raw = win?.days ?? win?.window ?? win?.horizon;
                  const days = Number.isSafeInteger(raw) ? raw
                    : (typeof raw === 'string' && /^T\+(\d+)$/i.test(raw.trim())
                      ? Number(raw.trim().slice(2)) : null);
                  return days === sample.horizonDays && win.change === sample.returnPct;
                })
            )
          );
        if (!samplesOk) {
          patch.reviewReturns = null;
          patch.reviewSamples = null;
          patch.reviewReturnsMeta = null;
          addIssue(domain, 'review-samples-provenance-mismatch');
          skipped.push('review:samples-provenance-mismatch');
        }
      }
    }
  } else {
    if (patch.reviewEvidence || patch.reviewReturns) {
      quarantineReview(patch);
      addIssue(domain, 'review-unqueried-provenance');
      reviewQuarantined = true;
    } else {
      addIssue(domain, 'review-unqueried');
    }
    skipped.push('review:unqueried');
  }

  const learningUsable = usableRolePayload(
    role,
    input.learnPayload,
    domain,
    'learning',
    'learning',
    skipped
  );
  let learningIssue = false;

  if (learningUsable) {
    const view = safeView(learningView, [input.learnPayload]);
    wired.push('learning:provenance');

    if (view.state !== 'ready') {
      patch.learning = null;
      addIssue(domain, `learning-state-${String(view.state)}`);
      learningIssue = true;
    }

    if (simulated(input.learnPayload)) {
      patch.learning = null;
      addIssue(domain, 'learning-simulated-source');
      learningIssue = true;
    }
  } else if (patch.learning) {
    patch.learning = null;
    addIssue(domain, 'learning-unqueried-provenance');
    skipped.push('learning:unqueried-provenance');
    learningIssue = true;
  }

  if (reviewViewNotReady) {
    domain.status = 'error';
  } else if (patch.reviewEvidence && !learningIssue) {
    domain.status = 'ready';
  } else if (
    (patch.reviewEvidence && learningIssue) ||
    (reviewQuarantined && reviewOriginallyPresent) ||
    reviewPayloadAccepted
  ) {
    domain.status = 'partial';
  } else {
    domain.status = 'missing';
  }
}

function processPaper({
  input,
  patch,
  domain,
  today,
  wired,
  skipped
}) {
  if (!present(input.paperPayload) || !present(input.ledgerPayload)) {
    patch.paperAccounts = null;

    if (patch.account) {
      quarantinePaper(patch);
      addIssue(domain, 'paper-unqueried-provenance');
    } else {
      addIssue(domain, 'paper-unqueried');
    }

    skipped.push('paper:unqueried');
    domain.status = 'missing';
    return;
  }

  const rawViews = safeView(
    paperView,
    [input.paperPayload, input.ledgerPayload],
    {}
  );
  const views = Array.isArray(rawViews) ? rawViews : [];

  patch.paperAccounts = views.map(view => ({
    key: view?.key,
    state: view?.state,
    day: view?.day ?? null,
    accountId: view?.accountId ?? null
  }));
  wired.push('paper:accounts');

  const readyViews = views.filter(view =>
    isObject(view) &&
    view.state === 'ready' &&
    !(today && typeof view.day === 'string' && view.day > today)
  );

  let masked = false;

  for (const view of views) {
    if (!isObject(view)) continue;

    if (['conflict', 'partial', 'error'].includes(view.state)) {
      addIssue(domain, `paper-${view.state}-masked:${String(view.key)}`);
      masked = true;
    }

    if (
      view.state === 'ready' &&
      today &&
      typeof view.day === 'string' &&
      view.day > today
    ) {
      addIssue(domain, `paper-day-future:${String(view.key)}`);
      masked = true;
    }
  }

  if (patch.account) {
    const accountId = patch.account.accountId;
    const verified = readyViews.some(view =>
      String(view.accountId) === String(accountId)
    );

    if (!verified) {
      quarantinePaper(patch);
      addIssue(domain, 'paper-account-unverifiable');
    }
  }

  if (!readyViews.length) {
    quarantinePaper(patch);
    domain.status = 'error';
    return;
  }

  if (!patch.account) {
    domain.status = 'partial';
    return;
  }

  const allAcceptable = views.every(view =>
    isObject(view) &&
    (
      view.state === 'missing' ||
      (
        view.state === 'ready' &&
        !(today && typeof view.day === 'string' && view.day > today)
      )
    )
  );

  domain.status = allAcceptable && !masked ? 'ready' : 'partial';
}

function processRisk({
  input,
  patch,
  domain,
  isoNow,
  role,
  wired,
  skipped
}) {
  const holdingsUsable = usableRolePayload(
    role,
    input.holdingsPayload,
    domain,
    'holdings',
    'risk',
    skipped
  );
  let holdingsBad = false;

  if (holdingsUsable) {
    const view = safeView(holdingsView, [input.holdingsPayload]);
    const items = Array.isArray(input.holdingsPayload?.items)
      ? input.holdingsPayload.items
      : [];
    const itemAccts = [
      ...new Set(
        items
          .map(item => item?.accountId)
          .filter(value => value !== null && value !== undefined && String(value) !== '')
          .map(String)
      )
    ];
    const cross =
      itemAccts.length > 1 ||
      (
        input.holdingsPayload.account !== null &&
        input.holdingsPayload.account !== undefined &&
        itemAccts.length === 1 &&
        itemAccts[0] !== String(input.holdingsPayload.account)
      );

    wired.push('risk:holdings');

    if (simulated(input.holdingsPayload)) {
      addIssue(domain, 'holdings-simulated-source');
      holdingsBad = true;
    }

    if (view.state !== 'ready') {
      addIssue(domain, `holdings-state-${String(view.state)}`);
      holdingsBad = true;
    }

    if (cross) {
      addIssue(domain, 'holdings-account-cross');
      holdingsBad = true;
    }

    if (holdingsBad) {
      patch.riskLimits = null;
      patch.declaredAccount = null;
    }
  } else {
    if (patch.riskLimits || patch.declaredAccount) {
      patch.riskLimits = null;
      patch.declaredAccount = null;
      addIssue(domain, 'holdings-unqueried-provenance');
    } else {
      addIssue(domain, 'holdings-unqueried');
    }
    skipped.push('risk:holdings-unqueried');
  }

  const riskCenterUsable = usableRolePayload(
    role,
    input.riskCenterPayload,
    domain,
    'risk-center',
    'risk',
    skipped
  );
  let riskCenterReady = false;
  let riskCenterBad = false;

  if (riskCenterUsable) {
    const args = isoNow
      ? [input.riskCenterPayload, { now: isoNow }]
      : [input.riskCenterPayload];
    const view = safeView(riskCenterView, args);
    wired.push('risk:center');

    if (view.state === 'ready') {
      riskCenterReady = true;
      patch.riskCenter = {
        state: 'ready',
        day: view.day,
        riskLevel: view.riskLevel,
        evidenceCount: view.evidenceCount,
        acceptance: 'not-formally-accepted',
        source: '/api/research/risk-center'
      };

      if (view.riskLevel === 'high') {
        addIssue(domain, 'risk-center-high-evidence-only');
      }
    } else {
      riskCenterBad = true;
      patch.riskCenter = {
        state: view.state,
        day: view.day ?? null,
        riskLevel: 'unknown',
        evidenceCount: view.evidenceCount ?? null,
        acceptance: 'not-formally-accepted',
        source: '/api/research/risk-center'
      };
      addIssue(domain, `risk-center-state-${String(view.state)}`);
    }
  } else {
    patch.riskCenter = null;
    addIssue(domain, 'risk-center-unqueried');
    skipped.push('risk:center-unqueried');
  }

  domain.riskLevel = patch.riskCenter?.riskLevel ?? 'unknown';

  const limitsKept = patch.riskLimits !== null && patch.riskLimits !== undefined;

  if (limitsKept && riskCenterReady) {
    domain.status = 'ready';
  } else if (limitsKept || riskCenterReady) {
    domain.status = 'partial';
  } else if (
    (holdingsBad || riskCenterBad) &&
    !limitsKept &&
    !riskCenterReady
  ) {
    domain.status = 'error';
  } else if (!holdingsUsable && !riskCenterUsable) {
    domain.status = 'missing';
  } else {
    domain.status = 'partial';
  }
}

export function linkFourDomainCore(input = {}) {
  input = isObject(input) ? input : {};
  // 判定真源：被拒绝的域回包整包隔离（置空），不进入四域复核
  const rejectedPayloads = [];
  input = { ...input };
  for (const k of Object.keys(input))
    if (k.endsWith('Payload') && payloadRejection(input[k])) {
      rejectedPayloads.push(k); input[k] = null;
    }

  const code = typeof input.code === 'string' ? input.code : '';
  const nowMs = parseNow(input.now);
  const today = validDay(input.today) ?? shanghaiDay(nowMs);
  const isoNow = Number.isFinite(nowMs)
    ? new Date(nowMs).toISOString()
    : null;
  const role = input.role;
  const patch = initialPatch(input.derived);
  const wired = [];
  const skipped = [];

  if (!/^\d{6}$/.test(code)) {
    for (const field of PATCH_FIELDS) patch[field] = null;

    return {
      status: 'blocked',
      patch,
      wired,
      rejectedPayloads,
      skipped: ['radar:code-invalid', 'review:code-invalid', 'paper:code-invalid', 'risk:code-invalid'],
      domains: emptyDomains('code-invalid')
    };
  }

  const domains = {
    radar: { status: 'missing', issues: [] },
    review: { status: 'missing', issues: [] },
    paper: { status: 'missing', issues: [] },
    risk: { status: 'missing', issues: [], riskLevel: 'unknown' }
  };

  processRadar({
    input,
    patch,
    domain: domains.radar,
    code,
    nowMs,
    role,
    wired,
    skipped
  });

  processReview({
    input,
    patch,
    domain: domains.review,
    code,
    today,
    isoNow,
    role,
    wired,
    skipped
  });

  processPaper({
    input,
    patch,
    domain: domains.paper,
    today,
    wired,
    skipped
  });

  processRisk({
    input,
    patch,
    domain: domains.risk,
    isoNow,
    role,
    wired,
    skipped
  });

  const statuses = Object.values(domains).map(domain => domain.status);
  let status;

  if (statuses.every(value => value === 'ready')) {
    status = 'complete';
  } else if (statuses.every(value => value === 'missing')) {
    status = 'missing';
  } else if (
    statuses.some(value => value === 'blocked' || value === 'error') &&
    !statuses.some(value => value === 'ready' || value === 'partial')
  ) {
    status = 'blocked';
  } else {
    status = 'partial';
  }

  return {
    status,
    patch,
    wired,
    skipped,
    rejectedPayloads,
    domains
  };
}
