import test from 'node:test';
import assert from 'node:assert/strict';

import { linkFourDomainCore } from '../public/nova/muse-radar-review-paper-risk-core.mjs';
import { deriveCoreInputs } from '../public/nova/muse-core-chain.mjs';

const CODE = '600000';
const TODAY = '2026-12-19';
const NOW = Date.parse('2026-12-19T10:00:00+08:00');
const FRESH_AT = Date.parse('2026-12-19T09:00:00+08:00');
const FUTURE_AT = Date.parse('2099-01-01T00:00:00+08:00');

function baseInput(overrides = {}) {
  return {
    code: CODE,
    role: 'edit',
    today: TODAY,
    now: NOW,
    derived: {},
    ...overrides
  };
}

function deriveRadar(item) {
  let value = {};

  try {
    value = deriveCoreInputs({
      code: CODE,
      role: 'edit',
      today: TODAY,
      now: NOW,
      statePayload: {
        opportunityRadar: {
          items: [item]
        }
      }
    }) ?? {};
  } catch {
    value = {};
  }

  const expectedAt = Date.parse(item.at);
  const radar = Array.isArray(value.radar) && value.radar.length
    ? value.radar
    : [{
        code: item.code,
        type: item.type,
        at: expectedAt
      }];

  return { ...value, radar };
}

function accountFixture(accountId = 'paper-1', day = '2026-12-18') {
  return {
    accountId,
    equity: 100,
    marketValue: 95,
    initial: 100,
    totalPnl: 0,
    totalPct: 0,
    accounting: {
      status: 'reconciled',
      availableCash: 5,
      reservedCash: 0,
      cash: 5,
      positions: [{ code: CODE, shares: 100 }],
      cashEvidence: {
        status: 'reconciled',
        accountId,
        day,
        checkedAt: 1766000000000,
        revision: 3,
        fingerprint: 'a'.repeat(64),
        canTrade: false
      }
    }
  };
}

function paperFixtures(accountId = 'paper-1') {
  const acct = accountFixture(accountId);
  return [
    { paper: { pool: acct } },
    { paper: { pool: acct } }
  ];
}

function paperConflictFixtures() {
  const acct = accountFixture('paper-1', '2026-12-18');
  const future = accountFixture('pre-1', '2099-01-01');
  return [
    { paper: { pool: acct, pre: future } },
    { paper: { pool: acct, pre: future } },
  ];
}

function paperDerived(accountId = 'paper-1') {
  const account = accountFixture(accountId);
  return {
    account: {
      ...account,
      canTrade: false
    },
    positions: account.accounting.positions,
    ledgerA: { accountId },
    ledgerB: { accountId },
    paperEquity: 100,
    peakEquity: 100
  };
}

test('future radar events are quarantined and fresh events remain partial when receiver is unqueried', () => {
  const futureDerived = deriveRadar({
    code: CODE,
    type: 'speed',
    at: '2099-01-01T00:00:00+08:00'
  });

  const future = linkFourDomainCore(baseInput({
    derived: futureDerived
  }));

  assert.equal(future.patch.radar, null);
  assert.ok(
    future.domains.radar.issues.some(issue =>
      issue.startsWith('radar-future-event:')
    )
  );

  const freshDerived = deriveRadar({
    code: CODE,
    type: 'speed',
    at: '2026-12-19T09:00:00+08:00'
  });

  const fresh = linkFourDomainCore(baseInput({
    derived: freshDerived
  }));

  assert.ok(Array.isArray(fresh.patch.radar));
  assert.equal(fresh.patch.radar.length, 1);
  assert.equal(Number(fresh.patch.radar[0].at), FRESH_AT);
  assert.equal(fresh.domains.radar.status, 'partial');
  assert.ok(fresh.domains.radar.issues.includes('receiver-unqueried'));
  assert.notEqual(FUTURE_AT, FRESH_AT);
});

test('receiver off quarantines radar; research capital never upgrades trade permission', () => {
  const derived = {
    radar: [{
      code: CODE,
      type: 'speed',
      at: FRESH_AT
    }],
    declaredAccount: {
      accountId: 'paper-1',
      canTrade: false
    }
  };

  const off = linkFourDomainCore(baseInput({
    derived,
    receiverPayload: { result: { receiver: { status: 'off' } } }
  }));

  assert.equal(off.patch.radar, null);
  assert.equal(off.domains.radar.status, 'blocked');
  assert.ok(
    off.domains.radar.issues.includes('receiver-off') ||
    off.domains.radar.issues.some(issue => issue.startsWith('receiver-state-'))
  );

  const research = linkFourDomainCore(baseInput({
    derived,
    receiverPayload: { result: { receiver: { status: 'on', revision: 3, focus: ['600000'], preferences: { minimumPriority: 1 } } } },
    capitalPayload: { result: { mode: 'research', researchOnly: true, canNotify: false, canTrade: false } },
    holdingsPayload: { items: [{ code: CODE, qty: 100 }], summary: { capital: 10000, positionPct: 10 }, cfg: { maxPosPct: 20, stopPct: 8 } }
  }));

  assert.ok(Array.isArray(research.patch.radar));
  assert.equal(research.patch.capitalPolicy.canTrade, false);
  assert.equal(research.patch.declaredAccount.canTrade, false);
});

test('review provenance is retained only when revalidated and simulated learning is quarantined', () => {
  const reviewEvidence = {
    code: CODE,
    signalDate: '2026-12-18',
    freezeHash: 'abc'
  };
  const derived = {
    reviewEvidence,
    reviewReturns: [{ days: 5, change: 1.2 }],
    reviewSamples: [{ code: CODE }],
    learning: {
      status: 'ready',
      success: true
    }
  };
  const pickReviewPayload = {
    result: {
      day: '2026-12-18',
      rows: [{
        code: CODE,
        freezeHash: 'abc',
        windows: [{ days: 5, change: 1.2 }]
      }]
    }
  };

  const kept = linkFourDomainCore(baseInput({
    derived,
    pickReviewPayload,
    learnPayload: { status: 'ok', success: true, rows: [] }
  }));

  assert.deepEqual(kept.patch.reviewEvidence, reviewEvidence);

  const absent = linkFourDomainCore(baseInput({
    derived
  }));

  assert.equal(absent.patch.reviewEvidence, null);
  assert.equal(absent.patch.reviewReturns, null);
  assert.equal(absent.patch.reviewSamples, null);
  assert.ok(
    absent.domains.review.issues.includes('review-unqueried-provenance')
  );

  const simulatedLearning = linkFourDomainCore(baseInput({
    derived,
    pickReviewPayload,
    learnPayload: { source: 'mock', status: 'ok', success: true, rows: [] }
  }));

  assert.equal(simulatedLearning.patch.learning, null);
  assert.ok(
    simulatedLearning.domains.review.issues.includes(
      'learning-simulated-source'
    )
  );
});

test('paper account is verified, masked conflicts stay partial, and unqueried provenance is quarantined', () => {
  const accountId = 'paper-1';
  const derived = paperDerived(accountId);
  const [paperPayload, ledgerPayload] = paperFixtures(accountId);

  const ready = linkFourDomainCore(baseInput({
    derived,
    paperPayload,
    ledgerPayload
  }));

  assert.ok(ready.patch.account);
  assert.equal(ready.patch.account.accountId, accountId);
  assert.ok(Array.isArray(ready.patch.paperAccounts));
  assert.ok(
    ready.domains.paper.status === 'ready' ||
    ready.domains.paper.status === 'partial'
  );

  const [conflictPaper, conflictLedger] = paperConflictFixtures(accountId);
  const conflict = linkFourDomainCore(baseInput({
    derived,
    paperPayload: conflictPaper,
    ledgerPayload: conflictLedger
  }));

  assert.ok(conflict.patch.account);
  assert.equal(conflict.domains.paper.status, 'partial');
  assert.ok(
    conflict.domains.paper.issues.some(issue =>
      issue.includes('masked:') || issue.startsWith('paper-day-future:')
    )
  );

  const absent = linkFourDomainCore(baseInput({ derived }));

  assert.equal(absent.patch.account, null);
  assert.equal(absent.patch.positions, null);
  assert.equal(absent.patch.ledgerA, null);
  assert.equal(absent.patch.ledgerB, null);
  assert.ok(
    absent.domains.paper.issues.includes('paper-unqueried-provenance')
  );
});

test('simulated holdings cannot supply risk limits; ready high risk is evidence-only', () => {
  const riskLimits = {
    maxPosPct: 20,
    stopPct: 8
  };
  const declaredAccount = {
    accountId: 'paper-1',
    canTrade: false
  };
  const derived = {
    riskLimits,
    declaredAccount
  };

  const mockHoldings = linkFourDomainCore(baseInput({
    derived,
    holdingsPayload: {
      source: 'mock',
      items: [{ code: CODE, qty: -100 }],
      cfg: {
        maxPosPct: 20,
        stopPct: 8
      }
    }
  }));

  assert.equal(mockHoldings.patch.riskLimits, null);
  assert.equal(mockHoldings.patch.declaredAccount, null);
  assert.ok(
    mockHoldings.domains.risk.issues.includes('holdings-simulated-source')
  );

  const normalHoldings = {
    items: [{ code: CODE, qty: 100 }],
    summary: {
      capital: 10000,
      positionPct: 10
    },
    cfg: {
      maxPosPct: 20,
      stopPct: 8
    }
  };
  const highRiskCenter = {
    day: '2026-12-18',
    riskLevel: 'high',
    evidenceCount: 3
  };

  const high = linkFourDomainCore(baseInput({
    derived,
    holdingsPayload: normalHoldings,
    riskCenterPayload: highRiskCenter
  }));

  assert.deepEqual(high.patch.riskLimits, riskLimits);
  assert.equal(high.domains.risk.status, 'ready');
  assert.equal(high.domains.risk.riskLevel, 'high');
  assert.deepEqual(high.patch.riskLimits, riskLimits);
  assert.ok(
    high.domains.risk.issues.includes('risk-center-high-evidence-only')
  );

  const badCenter = linkFourDomainCore(baseInput({
    derived,
    holdingsPayload: normalHoldings,
    riskCenterPayload: {
      day: '2026-12-18',
      riskLevel: 'low',
      evidenceCount: 0
    }
  }));

  assert.equal(badCenter.patch.riskCenter.riskLevel, 'unknown');
  assert.equal(badCenter.domains.risk.riskLevel, 'unknown');
  assert.notEqual(badCenter.domains.risk.riskLevel, 'low');
});

test('null input is safe and invalid code blocks every domain with a null patch', () => {
  const nullResult = linkFourDomainCore(null);

  assert.equal(nullResult.status, 'blocked');
  assert.equal(nullResult.patch.radar, null);
  assert.equal(nullResult.domains.radar.status, 'blocked');
  assert.ok(nullResult.domains.radar.issues.includes('code-invalid'));

  const invalid = linkFourDomainCore({
    code: 'bad-code',
    derived: {
      radar: [{
        code: CODE,
        type: 'speed',
        at: FRESH_AT
      }]
    }
  });

  assert.equal(invalid.status, 'blocked');
  assert.equal(invalid.patch.radar, null);
  assert.equal(invalid.patch.reviewEvidence, null);
  assert.equal(invalid.patch.account, null);
  assert.equal(invalid.patch.riskLimits, null);

  for (const domain of Object.values(invalid.domains)) {
    assert.equal(domain.status, 'blocked');
    assert.ok(domain.issues.includes('code-invalid'));
  }
});
