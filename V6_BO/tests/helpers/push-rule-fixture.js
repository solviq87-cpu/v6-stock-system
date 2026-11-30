'use strict';

// Synthetic policy inputs only. These records must never enter a live resolver.
const { getRuleCatalog, payloadDigest } = require('../../src/core/push-rules');
const NOW = Date.parse('2026-11-30T02:00:00Z');
const catalog = getRuleCatalog();
const byId = new Map(catalog.map(row => [row.id, row]));

function fixture(ruleIds = ['A05.01'], purpose) {
  if (typeof ruleIds === 'string') ruleIds = [ruleIds];
  const first = byId.get(ruleIds[0]), moduleId = first?.moduleId;
  purpose ||= moduleId === 'A04' ? 'execution_hint' : moduleId === 'A07'
    ? /^A07\.0[1-3]$/.test(ruleIds[0]) ? 'account_otp' : 'security_notice'
    : moduleId === 'A08' ? 'system_alert' : ['B01', 'B05'].includes(moduleId) ? 'report'
    : first?.category === 'B' ? 'historical_research' : ['A02', 'A03'].includes(moduleId) ? 'news_digest' : 'risk_alert';
  const input = {
    fixtureOnly: true, schemaVersion: 1,
    message: { id: 'msg-fixture-001', eventId: 'event-fixture-001', eventVersion: 1,
      ruleIds: [...ruleIds], purpose, text: '隔离验收：原证据已核对，请按已批准条件复核。',
      generatedAt: NOW - 100, change: 'first', sensitivity: 'private', relatedSymbols: ['000001'] },
    factEvidence: {}, reviews: {}, context: {
      userId: 'user-fixture', accountId: 'account-fixture', systemId: 'system-fixture', authorized: true,
      relevant: true, severity: ['A05', 'A07', 'A08'].includes(moduleId) ? 'critical' : 'important',
      enabledModules: { A04: true }, channel: { visibility: 'private', authorized: true, ownerId: 'user-fixture' },
      eventState: 'active', deliveryMode: 'direct', previousDeliveries: []
    }
  };
  const records = {};
  const addFact = (id, patch = {}) => {
    const key = 'fact-' + id;
    records[key] = { fixtureOnly: true, id: key, kind: 'fact', status: 'verified',
      eventId: input.message.eventId, eventVersion: input.message.eventVersion,
      observedAt: NOW - 1000, publishedAt: NOW - 1000, sourceKind: 'official', sourceRef: 'isolated-original-evidence',
      userId: input.context.userId, accountId: input.context.accountId, systemId: input.context.systemId,
      assertions: { [id]: true }, ...patch };
    input.factEvidence[id] = [key];
    return records[key];
  };
  ruleIds.forEach(id => addFact(id));
  const allOpportunityFacts = () => {
    for (let i = 1; i <= 9; i++) addFact('A04.' + String(i).padStart(2, '0'));
  };
  const quote = (patch = {}) => {
    input.quote = { code: '000001', name: '验收股票', price: 10, quoteAt: NOW - 1000, receivedAt: NOW - 500,
      quoteSource: 'vendor-original', quoteMode: 'public-live-unverified', canNotify: true,
      amount: 1000, volume: 100, ...patch };
  };
  const delivery = (patch = {}) => ({ messageId: 'msg-original-fixture', eventId: input.message.eventId,
    eventVersion: 1, userId: input.context.userId, accountId: input.context.accountId,
    change: 'first', status: 'accepted', ...patch });
  const version = number => {
    input.message.eventVersion = number;
    for (const record of Object.values(records)) if (record.kind === 'fact') record.eventVersion = number;
  };
  const correction = (change = 'correction') => {
    version(2); input.message.change = change; input.message.originalMessageId = 'msg-original-fixture';
    input.context.materialChange = true; input.context.previousDeliveries = [delivery()];
    input.correction = { originalStatement: '原条件成立。', latestChange: '新证据使原判断失效。', reason: '已核验原依据发生修订。' };
  };
  const recovered = () => {
    input.message.change = 'resolved'; input.context.eventState = 'resolved'; input.context.resolutionConfirmed = true;
  };
  const historical = () => { input.message.presentation = 'historical'; input.message.historicalAsOf = NOW - 86400000 * 30; };
  const scheduled = (patch = {}) => {
    input.context.schedule = { id: 'schedule-fixture', at: NOW - 1000, windowEnd: NOW + 60000,
      timeZone: 'Asia/Shanghai', enabled: true, ...patch };
    input.context.deliveryMode = 'scheduled';
  };
  const otp = operation => {
    input.message.text = '本次验证码：123456'; input.message.sensitivity = 'otp';
    input.message.requestId = 'request-fixture'; input.requestEvidenceId = 'request-record-fixture';
    records[input.requestEvidenceId] = { fixtureOnly: true, id: input.requestEvidenceId, kind: 'user-request',
      requestId: input.message.requestId, operation: operation || ({ 'A07.01': 'login', 'A07.02': 'change-password', 'A07.03': 'reset-password' })[ruleIds[0]],
      userId: input.context.userId, createdAt: NOW - 1000, expiresAt: NOW + 300000, status: 'active', current: true };
  };
  const seal = () => {
    // A test helper models existing authoritative reviews. Production must never
    // create passed records merely because a message generator requests them.
    for (const [name, kind] of [['source', 'source-review'], ['strategy', 'strategy-review'], ['risk', 'risk-review'], ['model', 'model-validation']]) {
      const id = name + '-review-fixture'; input.reviews[name] = id;
      records[id] = { fixtureOnly: true, id, kind, status: 'passed', current: true,
        userId: input.context.userId, accountId: input.context.accountId, messageId: input.message.id,
        eventId: input.message.eventId, eventVersion: input.message.eventVersion, observedAt: NOW,
        sourceRef: 'isolated-original-review', coverage: 'complete', violations: [], payloadDigest: payloadDigest(input) };
    }
    if (records[input.requestEvidenceId]) records[input.requestEvidenceId].payloadDigest = payloadDigest(input);
  };
  if (moduleId === 'A04') { allOpportunityFacts(); quote(); }
  if (moduleId === 'A06') correction();
  if (['A05.10', 'A08.09'].includes(ruleIds[0])) recovered();
  if (purpose === 'account_otp') otp();
  if (purpose === 'historical_research') { historical(); input.context.deliveryMode = 'digest'; }
  if (purpose === 'news_digest') input.message.presentation = 'official';
  if (purpose === 'report') scheduled();
  const timingPolicies = Object.fromEntries(['risk_alert', 'security_notice', 'system_alert', 'report', 'news_digest'].map(name => [name, { maxAgeMs: 60000 }]));
  const options = { now: NOW, resolveEvidence: id => records[id], timingPolicies };
  seal();
  return { input, records, options, seal, addFact, quote, otp, historical, scheduled, recovered, correction, version, delivery, allOpportunityFacts };
}

module.exports = { NOW, fixture };
