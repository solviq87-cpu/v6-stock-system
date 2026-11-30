'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluatePushRules, payloadDigest } = require('../src/core/push-rules');
const { fixture, NOW } = require('./helpers/push-rule-fixture');
const run = f => evaluatePushRules(f.input, f.options);
const expect = (f, decision, code, priority) => {
  const r = run(f); assert.equal(r.decision, decision, JSON.stringify(r.reasons));
  if (code) assert.ok(r.reasons.some(row => row.code === code), JSON.stringify(r.reasons));
  if (priority) assert.equal(r.priority, priority);
  return r;
};

test('four conclusions preserve the separate scope/priority contract and pending sender obligations', () => {
  const allowed = fixture(), denied = fixture(), missing = fixture(), digest = fixture('B03.01');
  denied.input.context.channel.visibility = 'public';
  delete missing.records[missing.input.reviews.source]; digest.input.context.deliveryMode = 'direct';
  const cases = [[allowed, 'allow'], [denied, 'deny'], [missing, 'insufficient'], [digest, 'digest']];
  for (const [f, decision] of cases) {
    const before = JSON.stringify([f.input, f.records, f.options.timingPolicies]);
    const r = expect(f, decision);
    assert.equal(r.schemaVersion, 1); assert.equal(r.ruleSetVersion, '2026-11-30.3');
    assert.equal(r.canExecute, false); assert.equal(r.deliveryVerified, false); assert.equal(r.requiresFinalRecheck, true);
    assert.deepEqual(r.requiredActions.map(row => row.id), ['D10', 'D11']);
    assert.ok(r.requiredActions.every(row => row.status === 'pending-integration'));
    assert.equal(r.checks.length, 11); assert.ok(r.checks.slice(9).every(row => row.status === 'pending-integration'));
    assert.equal(JSON.stringify([f.input, f.records, f.options.timingPolicies]), before);
    assert.ok(!JSON.stringify(r).includes(f.input.message.text));
  }
});

test('caller-supplied verified records do not replace an original resolver', () => {
  const f = fixture(); f.input.evidence = structuredClone(f.records); f.input.verified = true;
  delete f.options.resolveEvidence; expect(f, 'insufficient', 'SOURCE_REVIEW_REQUIRED');
});

test('resolver errors, mismatched identifiers and absent records remain insufficient', () => {
  for (const resolver of [() => { throw Error('private resolver detail'); }, () => null, () => ({ id: 'different' })]) {
    const f = fixture(); f.options.resolveEvidence = resolver;
    const r = expect(f, 'insufficient'); assert.ok(!JSON.stringify(r).includes('private resolver detail'));
  }
});

test('async and rejected resolver promises cannot accidentally pass or become unhandled rejections', async () => {
  for (const fail of [false, true]) {
    const f = fixture(); f.options.resolveEvidence = id => fail ? Promise.reject(Error('unavailable')) : Promise.resolve(f.records[id]);
    expect(f, 'insufficient');
  }
  await new Promise(resolve => setImmediate(resolve));
});

test('invalid schema, IDs, rule sets, original clocks and messages fail closed', () => {
  const edits = [f => { f.input.schemaVersion = 2; }, f => { f.input.message.id = ''; },
    f => { f.input.message.eventVersion = 0; }, f => { f.input.message.ruleIds = ['A99.01']; },
    f => { f.input.message.ruleIds.push('A05.01'); }, f => { f.input.message.generatedAt = NOW + 1; },
    f => { f.input.message.text = ''; }, f => { f.input.factEvidence['unknown'] = []; },
    f => { f.options.now = NaN; }];
  for (const edit of edits) { const f = fixture(); edit(f); expect(f, 'deny', 'INVALID_INPUT'); }
  assert.equal(evaluatePushRules(null).decision, 'deny');
  assert.equal(evaluatePushRules({}, null).decision, 'insufficient');
});

test('review must be current, complete and scoped to this message version and user', () => {
  const patches = [{ current: false }, { coverage: 'partial' }, { violations: undefined }, { userId: 'other' },
    { eventVersion: 2 }, { eventId: 'other' }, { messageId: 'other' }, { observedAt: NOW - 101 }];
  for (const patch of patches) {
    const f = fixture(); Object.assign(f.records[f.input.reviews.source], patch);
    expect(f, 'insufficient', 'SOURCE_REVIEW_REQUIRED');
  }
  const rejected = fixture(); rejected.records[rejected.input.reviews.source].status = 'rejected';
  expect(rejected, 'deny', 'SOURCE_REVIEW_REJECTED');
});

test('body, purpose, symbol, quote and fact-reference edits invalidate an existing review', () => {
  const edits = [f => { f.input.message.text += ' 新内容'; }, f => { f.input.message.relatedSymbols = ['600000']; },
    f => { f.input.message.purpose = 'news_digest'; }, f => { f.input.quote = { price: 100 }; },
    f => { f.input.message.expiresAt = NOW + 500; }];
  for (const edit of edits) { const f = fixture(); edit(f); expect(f, 'insufficient', 'SOURCE_REVIEW_REQUIRED'); }
  const f = fixture(); f.addFact('C01.01', { assertions: { 'C01.01': false } }); f.seal();
  delete f.input.factEvidence['C01.01']; expect(f, 'insufficient', 'SOURCE_REVIEW_REQUIRED');
});

test('canonical hashing ignores object-key order but binds the complete fact-reference set', () => {
  const f = fixture(); const copy = structuredClone(f.input);
  copy.message = Object.fromEntries(Object.entries(copy.message).reverse());
  assert.equal(payloadDigest(copy), payloadDigest(f.input));
  copy.factEvidence['C01.01'] = ['known-negative']; assert.notEqual(payloadDigest(copy), payloadDigest(f.input));
});

test('missing and conflicting trigger evidence cannot be skipped inside a multi-rule message', () => {
  const f = fixture(['A01.01', 'A01.02']); delete f.records['fact-A01.02'];
  expect(f, 'insufficient', 'TRIGGER_EVIDENCE_REQUIRED');
  const g = fixture('A01.01');
  g.records['fact-opposing'] = { ...g.records['fact-A01.01'], id: 'fact-opposing', assertions: { 'A01.01': false } };
  g.input.factEvidence['A01.01'].push('fact-opposing'); g.seal();
  expect(g, 'deny', 'CONFLICTING_RULE_EVIDENCE');
});

test('risk warnings can report verified risk without requiring a nonexistent no-risk approval', () => {
  const f = fixture('A05.01'); delete f.records[f.input.reviews.risk]; delete f.records[f.input.reviews.strategy];
  expect(f, 'allow', 'RULE_ALLOWED', 'P0');
});

test('a verified risk warning cannot override an explicit review rejection bound to that warning', () => {
  for (const name of ['strategy', 'risk']) {
    const f = fixture('A05.01'); f.records[f.input.reviews[name]].status = 'rejected';
    expect(f, 'deny', name.toUpperCase() + '_REJECTED');
  }
});

test('ordinary research still needs strategy and independent risk reviews, including a mislabeled risk purpose', () => {
  for (const name of ['strategy', 'risk']) {
    for (const purpose of ['historical_research', 'risk_alert']) {
      const f = fixture('B03.01', purpose); delete f.records[f.input.reviews[name]];
      expect(f, 'insufficient', name.toUpperCase() + '_REVIEW_REQUIRED');
    }
  }
});

test('explicit strategy and independent risk rejection block opportunities', () => {
  for (const name of ['strategy', 'risk']) {
    const f = fixture('A04.01'); f.records[f.input.reviews[name]].status = 'rejected';
    expect(f, 'deny', name.toUpperCase() + '_REJECTED');
  }
});

test('account removal or cross-account approvals cannot weaken execution review', () => {
  const missing = fixture('A04.01'); delete missing.input.context.accountId;
  expect(missing, 'insufficient', 'TARGET_ACCOUNT_REQUIRED');
  const cross = fixture('A04.01'); cross.records[cross.input.reviews.risk].accountId = 'other';
  expect(cross, 'insufficient', 'RISK_REVIEW_REQUIRED');
  const research = fixture('B03.01'); delete research.input.context.accountId;
  expect(research, 'insufficient', 'RISK_REVIEW_REQUIRED');
});

test('model-driven execution requires independent validation and no decision grants auto-trading', () => {
  const f = fixture('A04.01'); f.input.context.modelDriven = true; delete f.records[f.input.reviews.model];
  expect(f, 'insufficient', 'INDEPENDENT_MODEL_VALIDATION_REQUIRED');
  const g = fixture(); g.input.context.autoTradeRequested = true;
  expect(g, 'deny', 'AUTOTRADE_NOT_AUTHORIZED_BY_NOTIFICATION');
});

test('A04 opt-in and all nine evidence conditions are required even when only one rule is requested', () => {
  const f = fixture('A04.01'); delete f.input.context.enabledModules.A04;
  expect(f, 'insufficient', 'OPPORTUNITY_OPT_IN_REQUIRED');
  const g = fixture('A04.01'); delete g.records['fact-A04.09'];
  expect(g, 'insufficient', 'OPPORTUNITY_CONDITIONS_INCOMPLETE');
});

test('quote ages 14999ms and 15000ms pass, 15001ms fails using the original quote clock', () => {
  for (const age of [14999, 15000, 15001]) {
    const f = fixture('A04.01'); f.quote({ quoteAt: NOW - age, receivedAt: NOW - 1 }); f.seal();
    expect(f, age <= 15000 ? 'allow' : 'deny', age <= 15000 ? 'RULE_ALLOWED' : 'EXECUTION_QUOTE_REJECTED');
  }
});

test('missing, future and reversed original quote clocks cannot become fresh on reception', () => {
  for (const patch of [{ quoteAt: undefined }, { quoteAt: NOW + 1 }, { quoteAt: NOW - 1, receivedAt: NOW - 2 },
    { quoteAt: NOW - 86400000, receivedAt: NOW }]) {
    const f = fixture('A04.01'); f.quote(patch); f.seal(); assert.notEqual(run(f).decision, 'allow');
  }
});

test('source conflicts, suspension, zero activity and explicit quote-use refusal block execution', () => {
  for (const patch of [{ sourceConflict: true }, { suspended: true }, { volume: 0, amount: 0 },
    { canNotify: false }, { tradable: false }, { isST: true }, { price: -1 }, { readOnlyBackup: true }]) {
    const f = fixture('A04.01'); f.quote(patch); f.seal(); assert.equal(run(f).decision, 'deny', JSON.stringify(patch));
  }
});

test('historical research uses an explicit dated purpose and can retain an old attached price', () => {
  const f = fixture('B03.01'); f.quote({ quoteAt: NOW - 30 * 86400000, canNotify: false }); f.seal();
  const r = expect(f, 'allow', 'RULE_ALLOWED', 'P2'); assert.equal(r.freshness.profile, 'historical-research');
  delete f.input.message.presentation; f.seal(); expect(f, 'insufficient', 'HISTORICAL_LABEL_AND_TIME_REQUIRED');
});

test('news freshness uses original publication time rather than an attached quote or receivedAt', () => {
  const f = fixture('A02.05'); f.quote({ quoteAt: NOW - 86400000, canNotify: false }); f.seal();
  expect(f, 'allow', 'RULE_ALLOWED');
  f.records['fact-A02.05'].publishedAt = NOW - 60000;
  expect(f, 'deny', 'SOURCE_EVENT_EXPIRED');
});

test('a separately verified current data-risk alert may report an unavailable old quote', () => {
  const f = fixture('A08.02'); f.quote({ quoteAt: NOW - 86400000, canNotify: false }); f.seal();
  expect(f, 'allow', 'RULE_ALLOWED', 'P0');
});

test('nonexecution event purposes require their own approved timing policy', () => {
  for (const id of ['A01.01', 'A02.05', 'A07.05', 'A08.02', 'B05.01']) {
    const f = fixture(id); delete f.options.timingPolicies[f.input.message.purpose];
    expect(f, 'insufficient', 'APPROVED_TIMING_POLICY_REQUIRED');
  }
});

test('expired message and malformed expiry are rejected before a queue retry', () => {
  const f = fixture(); f.input.message.expiresAt = NOW; f.seal(); expect(f, 'deny', 'MESSAGE_EXPIRED');
  const g = fixture(); g.input.message.expiresAt = g.input.message.generatedAt; g.seal(); expect(g, 'deny', 'INVALID_EXPIRY');
});

test('media must be labeled and unconfirmed information must not masquerade as established facts', () => {
  const f = fixture('A02.05'); f.records['fact-A02.05'].sourceKind = 'media';
  expect(f, 'insufficient', 'MEDIA_LABEL_REQUIRED');
  f.input.message.presentation = 'reported'; f.seal(); expect(f, 'allow');
  f.records['fact-A02.05'].sourceKind = 'unconfirmed'; expect(f, 'deny', 'UNCONFIRMED_AS_FACT');
});

test('changing a rumor into a risk-alert purpose cannot turn it into a formal policy fact', () => {
  const f = fixture('A02.01', 'risk_alert'); f.input.message.presentation = 'official';
  f.records['fact-A02.01'].sourceKind = 'rumor'; f.seal(); expect(f, 'deny', 'UNCONFIRMED_AS_FACT');
  f.input.message.sourceLabel = 'hypothesis'; f.seal(); expect(f, 'insufficient', 'MANDATORY_FACT_UNCONFIRMED');
  f.records['fact-A02.01'].sourceKind = 'media'; f.input.message.sourceLabel = 'reported'; f.seal();
  expect(f, 'insufficient', 'OFFICIAL_POLICY_REQUIRED');
});

test('historical hypothetical research carries both its original period and uncertainty label', () => {
  const f = fixture('B04.06'); f.records['fact-B04.06'].sourceKind = 'unconfirmed';
  f.input.message.sourceLabel = 'hypothesis'; f.seal(); expect(f, 'allow', 'RULE_ALLOWED', 'P2');
  delete f.input.message.sourceLabel; f.seal(); expect(f, 'deny', 'UNCONFIRMED_AS_FACT');
});

test('invalidated user-configured holding conditions may be alerted before any prior push existed', () => {
  const f = fixture('A05.09'); assert.deepEqual(f.input.context.previousDeliveries, []);
  expect(f, 'allow', 'RULE_ALLOWED', 'P0');
  const correction = fixture('A06.04'); delete correction.input.message.originalMessageId; correction.seal();
  expect(correction, 'insufficient', 'ORIGINAL_MESSAGE_LINK_REQUIRED');
});

test('guaranteed-return claims are blocked while explicit negations and policy quotations remain usable', () => {
  for (const text of ['保证您盈利', '不能亏损但保证盈利', '稳赚不赔']) {
    const f = fixture(); f.input.message.text = text; f.seal(); expect(f, 'deny', 'GUARANTEED_RETURN_CLAIM');
  }
  for (const text of ['不能保证您盈利，风险仍需核对。', '规则禁止出现“保证盈利”“稳赚不赔”等误导性描述。']) {
    const f = fixture(); f.input.message.text = text; f.seal(); expect(f, 'allow');
  }
});

test('subscription, relevance and authorization cannot be bypassed with priority or force flags', () => {
  const f = fixture(); f.input.context.enabledModules.A05 = false; f.input.context.force = true; f.input.requestedPriority = 'P0';
  expect(f, 'deny', 'USER_CATEGORY_DISABLED');
  const g = fixture(); g.input.context.relevant = false; expect(g, 'insufficient', 'USER_RELEVANCE_REQUIRED');
  const h = fixture(); h.input.context.authorized = false; expect(h, 'insufficient', 'USER_AUTHORIZATION_REQUIRED');
});

test('catalog privacy cannot be downgraded by a public sensitivity label', () => {
  for (const id of ['A03.06', 'A05.01', 'A07.01', 'B03.01', 'B05.01']) {
    const f = fixture(id); f.input.message.sensitivity = 'public'; f.input.context.channel.visibility = 'public'; f.seal();
    expect(f, 'deny', 'PRIVATE_CONTENT_PUBLIC_ROUTE');
  }
});

test('private recipient and private fact ownership remain bound to the current user', () => {
  const recipient = fixture(); recipient.input.context.channel.ownerId = 'other';
  expect(recipient, 'deny', 'PRIVATE_RECIPIENT_MISMATCH');
  const fact = fixture(); fact.records['fact-A05.01'].accountId = 'other'; expect(fact, 'insufficient', 'TRIGGER_EVIDENCE_REQUIRED');
  const owner = fixture('B03.01'); owner.records['fact-B03.01'].userId = 'other'; expect(owner, 'insufficient', 'TRIGGER_EVIDENCE_REQUIRED');
});

test('A02.04 watched-direction relevance does not require an actual holding', () => {
  const f = fixture('A02.04'); delete f.input.context.accountId; delete f.records['fact-A02.04'].accountId; f.seal();
  expect(f, 'allow', 'RULE_ALLOWED', 'P1');
});

test('ordinary research is P2 and waits for digest even when caller claims critical priority', () => {
  const f = fixture('B03.01'); f.input.context.deliveryMode = 'direct'; f.input.context.severity = 'critical';
  f.input.requestedPriority = 'P0'; expect(f, 'digest', 'WAIT_DIGEST', 'P2');
  f.input.context.deliveryMode = 'digest'; expect(f, 'allow', 'RULE_ALLOWED', 'P2');
});

test('P3 waits for its configured window, requires scheduled consumption and expires without backfill', () => {
  const f = fixture('B05.01'); f.scheduled({ at: NOW + 1 }); expect(f, 'digest', 'WAIT_SCHEDULE', 'P3');
  f.scheduled(); f.input.context.deliveryMode = 'direct'; expect(f, 'digest', 'WAIT_SCHEDULE', 'P3');
  f.input.context.deliveryMode = 'scheduled'; expect(f, 'allow', 'RULE_ALLOWED', 'P3');
  f.scheduled({ windowEnd: NOW }); expect(f, 'deny', 'SCHEDULE_WINDOW_EXPIRED');
  f.scheduled({ timeZone: 'UTC' }); expect(f, 'insufficient', 'APPROVED_SCHEDULE_REQUIRED');
});

test('system facts and independent offline monitor capabilities are scoped to the target system and user', () => {
  const f = fixture('A08.02'); f.input.context.fullSystemOffline = true; f.input.context.monitorEvidenceId = 'monitor-fixture';
  const monitor = { id: 'monitor-fixture', kind: 'independent-monitor-capability', status: 'verified',
    independent: true, authorized: true, userId: f.input.context.userId, systemId: f.input.context.systemId,
    sourceRef: 'approved-independent-monitor-record', observedAt: NOW - 1000, expiresAt: NOW + 60000 };
  expect(f, 'insufficient', 'INDEPENDENT_MONITOR_REQUIRED');
  f.records[monitor.id] = monitor; expect(f, 'allow');
  for (const patch of [{ userId: 'other' }, { systemId: 'other' }, { independent: false }, { expiresAt: NOW }]) {
    f.records[monitor.id] = { ...monitor, ...patch }; expect(f, 'insufficient', 'INDEPENDENT_MONITOR_REQUIRED');
  }
  f.records[monitor.id] = monitor; f.records['fact-A08.02'].systemId = 'other';
  expect(f, 'insufficient', 'TRIGGER_EVIDENCE_REQUIRED');
});
