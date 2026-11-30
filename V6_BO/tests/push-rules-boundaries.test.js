'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluatePushRules } = require('../src/core/push-rules');
const { fixture, NOW } = require('./helpers/push-rule-fixture');
const expect = (f, decision, code, priority) => {
  const r = evaluatePushRules(f.input, f.options);
  assert.equal(r.decision, decision, JSON.stringify(r.reasons));
  if (code) assert.ok(r.reasons.some(row => row.code === code), JSON.stringify(r.reasons));
  if (priority) assert.equal(r.priority, priority);
  assert.equal(r.canExecute, false); assert.equal(r.deliveryVerified, false);
  return r;
};

test('unreadable and malformed delivery history never become an empty successful read', () => {
  for (const history of [undefined, null, {}, [null], [{ status: 'accepted' }], [fixture().delivery({ status: 'mystery' })]]) {
    const f = fixture(); f.input.context.previousDeliveries = history;
    expect(f, 'insufficient', 'DELIVERY_HISTORY_REQUIRED');
  }
});

test('queued, accepted, unknown and confirmed original versions all retain their reservation', () => {
  for (const status of ['queued', 'accepted', 'unknown', 'receiver-confirmed']) {
    const f = fixture(); f.input.context.previousDeliveries = [f.delivery({ status })];
    f.input.message.id = 'new-generated-id'; f.seal(); expect(f, 'deny', 'DUPLICATE_EVENT_VERSION');
  }
});

test('an explicitly rejected attempt can be reevaluated while unknown cannot', () => {
  const f = fixture(); f.input.context.previousDeliveries = [f.delivery({ status: 'rejected' })];
  expect(f, 'allow'); f.input.context.previousDeliveries[0].status = 'unknown';
  expect(f, 'deny', 'DUPLICATE_EVENT_VERSION');
});

test('a same-user event with missing historical account scope cannot be filtered out as another account', () => {
  const f = fixture(); const row = f.delivery({ status: 'unknown' }); delete row.accountId;
  f.input.context.previousDeliveries = [row]; expect(f, 'insufficient', 'DELIVERY_ACCOUNT_SCOPE_REQUIRED');
});

test('clearly separate account/user/event histories do not falsely consume this event reservation', () => {
  for (const patch of [{ accountId: 'other-account' }, { userId: 'other-user' }, { eventId: 'other-event' }]) {
    const f = fixture(); f.input.context.previousDeliveries = [f.delivery(patch)]; expect(f, 'allow');
  }
});

test('a newer event version prevents stale queued content from reappearing', () => {
  const f = fixture(); f.input.context.previousDeliveries = [f.delivery({ eventVersion: 2 })];
  expect(f, 'deny', 'SUPERSEDED_EVENT_VERSION');
});

test('changing only a version, first/update/escalated label or generated text cannot re-alert a continuous event', () => {
  for (const change of ['first', 'update', 'escalated']) {
    const f = fixture('A08.01'); f.version(2); f.input.message.change = change;
    f.input.context.previousDeliveries = [f.delivery()]; f.seal(); expect(f, 'deny', 'NO_MATERIAL_CHANGE');
    f.input.context.materialChange = true; expect(f, 'allow');
  }
});

test('the revoked original event is rejected but a linked independently reviewed retraction can be sent', () => {
  const f = fixture(); f.input.context.eventState = 'revoked'; expect(f, 'deny', 'EVENT_REVOKED');
  const r = fixture('A06.01'); r.correction('retraction'); r.input.context.eventState = 'revoked'; r.seal();
  expect(r, 'allow', 'RULE_ALLOWED', 'P1');
});

test('all A06 corrections require a correction/retraction phase even when caller changes the purpose', () => {
  const f = fixture('A06.02'); f.input.message.change = 'first'; f.seal();
  expect(f, 'insufficient', 'CORRECTION_CHANGE_REQUIRED');
});

test('corrections must reference a reserved earlier message from the same event and account', () => {
  const edits = [f => { delete f.input.message.originalMessageId; },
    f => { f.input.message.originalMessageId = 'missing-original'; },
    f => { f.input.context.previousDeliveries[0].eventId = 'other-event'; },
    f => { f.input.context.previousDeliveries[0].accountId = 'other-account'; },
    f => { f.input.context.previousDeliveries[0].status = 'rejected'; }];
  for (const edit of edits) { const f = fixture('A06.01'); edit(f); f.seal(); expect(f, 'insufficient', 'ORIGINAL_MESSAGE_LINK_REQUIRED'); }
});

test('corrections require all three explanations and a material evidence change', () => {
  for (const key of ['originalStatement', 'latestChange', 'reason']) {
    const f = fixture('A06.01'); delete f.input.correction[key]; f.seal();
    expect(f, 'insufficient', 'CORRECTION_EXPLANATION_REQUIRED');
  }
  const f = fixture('A06.01'); f.input.context.materialChange = false; expect(f, 'insufficient', 'CORRECTION_EVIDENCE_REQUIRED');
});

test('editing an already reviewed correction explanation invalidates its whole-message review', () => {
  const f = fixture('A06.01'); f.input.correction.reason = '未经原评审的新原因。';
  expect(f, 'insufficient', 'SOURCE_REVIEW_REQUIRED');
});

test('A05.10 and A08.09 cannot evade recovery checks by using a first-event label', () => {
  for (const id of ['A05.10', 'A08.09']) {
    const f = fixture(id); f.input.context.eventState = 'active'; f.input.message.change = 'first'; f.seal();
    expect(f, 'insufficient', 'RECOVERY_CHANGE_REQUIRED');
  }
});

test('recovery requires affirmative confirmation and consistent current state', () => {
  const f = fixture('A05.10'); delete f.input.context.resolutionConfirmed;
  expect(f, 'insufficient', 'RESOLUTION_EVIDENCE_REQUIRED');
  const g = fixture('A08.09'); g.input.context.eventState = 'active';
  expect(g, 'deny', 'CONFLICTING_RECOVERY_STATE');
});

test('a confirmed recovery is P1 and does not resurface the old active version', () => {
  const f = fixture('A05.10'); expect(f, 'allow', 'RULE_ALLOWED', 'P1');
  const g = fixture('A05.01'); g.input.context.eventState = 'resolved'; expect(g, 'deny', 'EVENT_ALREADY_RESOLVED');
});

test('missing previous event phase leaves a recovery undecidable', () => {
  const f = fixture('A08.09'); f.version(2); const prior = f.delivery(); delete prior.change;
  f.input.context.previousDeliveries = [prior]; f.seal(); expect(f, 'insufficient', 'PRIOR_EVENT_PHASE_REQUIRED');
});

test('a repeated recovery cannot be authorized merely by increasing the version and asserting material change', () => {
  const f = fixture('A08.09'); f.version(3); f.input.context.materialChange = true;
  f.input.context.previousDeliveries = [f.delivery({ eventVersion: 2, change: 'resolved' })]; f.seal();
  expect(f, 'deny', 'DUPLICATE_RESOLUTION');
});

test('a new trusted active-to-resolved cycle after the earlier recovery may notify once', () => {
  const f = fixture('A08.09'); f.version(4); f.input.context.materialChange = true;
  f.input.context.previousDeliveries = [f.delivery({ eventVersion: 2, change: 'resolved' })];
  f.records['fact-A08.09'].transition = { from: 'active', to: 'resolved', previousEventVersion: 3 }; f.seal();
  expect(f, 'allow', 'RULE_ALLOWED', 'P1');
  f.input.context.previousDeliveries.push(f.delivery({ eventVersion: 4, change: 'resolved' }));
  expect(f, 'deny', 'DUPLICATE_EVENT_VERSION');
});

test('reopened events require a real resolved-to-active transition and a valid preceding version', () => {
  for (const previous of [-1, 0, 2, 3, undefined]) {
    const f = fixture('A08.01'); f.version(2); f.input.message.change = 'reopened'; f.input.context.materialChange = true;
    f.records['fact-A08.01'].transition = { from: 'resolved', to: 'active', previousEventVersion: previous }; f.seal();
    expect(f, 'insufficient', 'REOPEN_TRANSITION_REQUIRED');
  }
  const f = fixture('A08.01'); f.version(2); f.input.message.change = 'reopened'; f.input.context.materialChange = true;
  f.records['fact-A08.01'].transition = { from: 'resolved', to: 'active', previousEventVersion: 1 }; f.seal();
  expect(f, 'allow', 'RULE_ALLOWED', 'P0');
});

test('a reopened transition cannot predate an already recorded later phase', () => {
  const f = fixture('A08.01'); f.version(4); f.input.message.change = 'reopened'; f.input.context.materialChange = true;
  f.input.context.previousDeliveries = [f.delivery({ eventVersion: 3, change: 'resolved' })];
  f.records['fact-A08.01'].transition = { from: 'resolved', to: 'active', previousEventVersion: 1 }; f.seal();
  expect(f, 'insufficient', 'REOPEN_TRANSITION_REQUIRED');
});

test('all three OTP rules bind their corresponding original user operation', () => {
  for (const id of ['A07.01', 'A07.02', 'A07.03']) {
    const f = fixture(id); expect(f, 'allow', 'RULE_ALLOWED', 'P0');
    f.records[f.input.requestEvidenceId].operation = 'unrelated-operation';
    expect(f, 'deny', 'OTP_OPERATION_MISMATCH');
  }
});

test('OTP cannot be blended with an investment rule or relabeled as an ordinary security notice', () => {
  const f = fixture('A07.01'); f.input.message.ruleIds.push('A05.01'); f.addFact('A05.01'); f.seal();
  expect(f, 'deny', 'OTP_EXCLUSIVE_PURPOSE_REQUIRED');
  const g = fixture('A07.01'); g.input.message.purpose = 'security_notice'; g.seal();
  expect(g, 'insufficient', 'OTP_PURPOSE_REQUIRED');
});

test('OTP requires an original request, a nonempty request ID and the matching user', () => {
  const edits = [f => { delete f.input.message.requestId; }, f => { delete f.input.requestEvidenceId; },
    f => { f.records[f.input.requestEvidenceId].requestId = 'other'; },
    f => { f.records[f.input.requestEvidenceId].userId = 'other'; }];
  for (const edit of edits) { const f = fixture('A07.01'); edit(f); expect(f, 'insufficient', 'REQUEST_BINDING_REQUIRED'); }
});

test('changing OTP text or adding content breaks the immutable request binding', () => {
  for (const text of ['本次验证码：654321', '本次验证码：123456。追加其他未经批准内容。']) {
    const f = fixture('A07.01'); f.input.message.text = text; expect(f, 'deny', 'OTP_CONTENT_BINDING_MISMATCH');
  }
});

test('expired, consumed, cancelled and replaced OTP requests remain unusable', () => {
  for (const patch of [{ expiresAt: NOW }, { status: 'consumed' }, { status: 'cancelled' }, { current: false }]) {
    const f = fixture('A07.01'); Object.assign(f.records[f.input.requestEvidenceId], patch);
    expect(f, 'deny', 'OTP_REQUEST_INACTIVE');
  }
});

test('OTP uses the original request deadline rather than a 15-second quote window', () => {
  const f = fixture('A07.01'); f.records[f.input.requestEvidenceId].createdAt = NOW - 60000;
  const result = expect(f, 'allow', 'RULE_ALLOWED', 'P0');
  assert.equal(result.freshness.profile, 'request-bound');
  assert.equal(result.freshness.expiresAt, f.records[f.input.requestEvidenceId].expiresAt);
  f.input.message.expiresAt = f.records[f.input.requestEvidenceId].expiresAt + 1; f.seal();
  expect(f, 'deny', 'OTP_DEADLINE_EXTENDED');
});

test('private-channel authorization loss has no public fallback and exposes no OTP in the decision', () => {
  const f = fixture('A07.01'); f.input.context.channel.authorized = false;
  const r = expect(f, 'insufficient', 'CHANNEL_AUTHORIZATION_REQUIRED');
  assert.ok(!JSON.stringify(r).includes('123456')); assert.equal(r.fallbackChannel, undefined);
  f.input.context.channel.authorized = true; f.input.context.channel.visibility = 'public';
  expect(f, 'deny', 'PRIVATE_CONTENT_PUBLIC_ROUTE');
});
