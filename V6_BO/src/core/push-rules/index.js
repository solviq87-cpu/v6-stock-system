'use strict';

// Decision-only policy. Event production, atomic reservations and transport
// remain owned by the original application; this module has no I/O.
const crypto = require('node:crypto');
const { reviewRecommendationEvidence } = require('../recommendation-evidence-review');
const { reviewPushContent } = require('./content-safety');
const mandatory = require('../../../config/push-rules/mandatory.v1.json');
const conditional = require('../../../config/push-rules/conditional-prohibited.v1.json');
const workflow = require('../../../config/push-rules/workflow-priority.v1.json');

const SCHEMA_VERSION = 1;
const RULE_SET_VERSION = '2026-11-30.2';
const catalog = [...mandatory.rules, ...conditional.rules, ...workflow.rules];
const byId = new Map(catalog.map(rule => [rule.id, rule]));
const purposes = new Set(['execution_hint', 'historical_research', 'news_digest', 'account_otp',
  'risk_alert', 'security_notice', 'system_alert', 'report']);
const changes = new Set(['first', 'update', 'escalated', 'resolved', 'correction', 'retraction', 'reopened']);
const reservedStatuses = new Set(['queued', 'accepted', 'unknown', 'receiver-confirmed']);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const time = value => Number.isSafeInteger(value) && value > 0 && value < 8e15;
const identifier = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 240 &&
  !/[\x00-\x1f\x7f]/.test(value);
const reference = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 2048 &&
  !/[\x00-\x1f\x7f]/.test(value);

function canonical(value, depth = 0) {
  if (depth > 32) throw Error('payload-depth');
  if (Array.isArray(value)) return value.map(item => canonical(item, depth + 1));
  if (object(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key], depth + 1)]));
  return value;
}

function payloadDigest(input) {
  const m = input?.message || {};
  const serialized = JSON.stringify(canonical({
    text: m.text, purpose: m.purpose, eventId: m.eventId, eventVersion: m.eventVersion,
    ruleIds: m.ruleIds, change: m.change, originalMessageId: m.originalMessageId || null,
    sensitivity: m.sensitivity || null, generatedAt: m.generatedAt, expiresAt: m.expiresAt ?? null,
    symbols: m.relatedSymbols || [], quote: input?.quote || null, historicalAsOf: m.historicalAsOf || null,
    requestId: m.requestId || null, requestEvidenceId: input?.requestEvidenceId || null,
    factEvidence: input?.factEvidence || {}, correction: input?.correction || null,
    presentation: m.presentation || null, sourceLabel: m.sourceLabel || null
  }));
  if (Buffer.byteLength(serialized, 'utf8') > 262144) throw Error('payload-size');
  return crypto.createHash('sha256').update(serialized).digest('hex');
}

function getRuleCatalog() { return JSON.parse(JSON.stringify(catalog)); }

function emptyResult() {
  return {
    schemaVersion: SCHEMA_VERSION, ruleSetVersion: RULE_SET_VERSION,
    decision: 'insufficient', scopeCategory: null, priority: null,
    matchedRules: [], reasons: [], freshness: null,
    checks: Array.from({ length: 11 }, (_, i) => ({ id: 'D' + String(i + 1).padStart(2, '0'),
      status: i >= 9 ? 'pending-integration' : 'not-evaluated' })),
    requiredActions: [
      { id: 'D10', action: 'final-recheck-and-original-send', status: 'pending-integration' },
      { id: 'D11', action: 'record-original-transport-receipt', status: 'pending-integration' }
    ],
    canExecute: false, deliveryVerified: false, requiresFinalRecheck: true
  };
}

function hasDirectGuarantee(text) {
  const pattern = /(?:保证|确保)(?:您|你|本次|今日|明日)?(?:一定)?(?:盈利|赚钱|涨停)|稳赚不赔|必定涨停/g;
  for (const match of text.matchAll(pattern)) {
    const before = text.slice(0, match.index).split(/[，。；\n]/).at(-1);
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 25);
    // Narrow exceptions preserve explicit negations and quoted prohibitions.
    // The trusted whole-message review remains required for semantic claims.
    if (/(?:不能(?:够)?|无法|不会|不得|不应|不敢|不承诺|不|禁止|严禁|避免|并非)\s*[“"‘'「『]*$/.test(before) ||
        /(?:禁止|严禁|不得|不应|避免)(?:出现|使用|描述为|宣称|声称|提供|作出|发布|写出)?\s*[“"‘'「『][^，。；\n]{0,40}$/.test(before) ||
        /^[”"’'」』\s]*(?:是|属于|为)?(?:不可能|不可信|不可靠|违规|误导)/.test(after)) continue;
    return true;
  }
  return false;
}

// H01 contract v1: the catalog stays at .2; the source fingerprint changes.
// Only an original server-owned, fenced reservation verifier may attest this.
// A projected unknown remains unknown unless the raw state is still sending
// AND the original owner can prove that transport has not yet been attempted.
const ACTIVE_RESERVATION_CONTRACT_VERSION = 1;
function matchesActiveReservation(input, options, row, now) {
  try {
    const m = input.message, c = input.context;
    const accountId = c.accountId ?? null;
    const systemId = c.systemId ?? null, channelOwnerId = c.channel.ownerId ?? null;
    if (typeof options.verifyActiveReservation !== 'function' ||
        (accountId !== null && !identifier(accountId)) ||
        (systemId !== null && !identifier(systemId)) ||
        (channelOwnerId !== null && !identifier(channelOwnerId)) ||
        !['queued', 'unknown'].includes(row.status) ||
        row.messageId !== m.id || row.eventId !== m.eventId ||
        row.eventVersion !== m.eventVersion || row.userId !== c.userId ||
        (row.accountId ?? null) !== accountId || row.change !== m.change)
      return false;
    const binding = Object.freeze({
      contractVersion: ACTIVE_RESERVATION_CONTRACT_VERSION,
      ruleSetVersion: RULE_SET_VERSION,
      messageId: m.id, eventId: m.eventId, eventVersion: m.eventVersion,
      userId: c.userId, accountId, change: m.change,
      systemId, channelVisibility: c.channel.visibility, channelOwnerId,
      payloadDigest: payloadDigest(input), projectedStatus: row.status,
      checkedAt: now
    });
    const proof = options.verifyActiveReservation(binding);
    if (object(proof) && typeof proof.then === 'function') {
      Promise.resolve(proof).catch(() => {});
      return false;
    }
    if (!object(proof) || ![Object.prototype, null].includes(Object.getPrototypeOf(proof))) return false;
    const ownData = key => {
      const field = Object.getOwnPropertyDescriptor(proof, key);
      return !!field && Object.hasOwn(field, 'value') && field.enumerable;
    };
    if (Object.hasOwn(proof, 'fixtureOnly') && (!ownData('fixtureOnly') || proof.fixtureOnly !== false)) return false;
    if (Reflect.ownKeys(binding).some(key => !ownData(key) || proof[key] !== binding[key])) return false;
    // These attestations must come from the original durable claim, not from
    // the incoming message, a projection, an inferred receipt, or a fixture.
    const required = ['reservationId', 'claimId', 'sequence', 'reservedAt', 'leaseUntil',
      'rawStatus', 'durable', 'exclusiveClaim', 'transportStarted', 'receiptState'];
    if (required.some(key => !ownData(key)) ||
        !identifier(proof.reservationId) || !identifier(proof.claimId) ||
        !Number.isSafeInteger(proof.sequence) || proof.sequence < 1 ||
        !time(proof.reservedAt) || proof.reservedAt < m.generatedAt || proof.reservedAt > now ||
        !time(proof.leaseUntil) || proof.leaseUntil <= now ||
        proof.durable !== true || proof.exclusiveClaim !== true ||
        proof.transportStarted !== false || proof.receiptState !== 'not-attempted')
      return false;
    return (row.status === 'queued' && proof.rawStatus === 'queued' && proof.sequence === 1) ||
      (row.status === 'unknown' && proof.rawStatus === 'sending' && proof.sequence === 2);
  } catch { return false; }
}

function evaluate(input, options) {
  const { now = Date.now(), resolveEvidence, timingPolicies = {} } = options;
  const result = emptyResult();
  const check = (id, status) => { result.checks.find(row => row.id === id).status = status; };
  const finish = (decision, ruleId, code, message, evidenceIds = []) => {
    result.decision = decision;
    if (ruleId) result.reasons.push({ ruleId, code, message, evidenceIds });
    if (['deny', 'insufficient'].includes(decision)) {
      const step = /^D\d{2}$/.test(ruleId) ? ruleId : /^C04/.test(ruleId) ? 'D09' :
        /^C03/.test(ruleId) ? 'D08' : 'D02';
      check(step, decision === 'deny' ? 'denied' : 'insufficient');
      if (decision === 'deny' && /^C\d{2}/.test(ruleId)) {
        result.scopeCategory = 'C';
        if (byId.has(ruleId) && !result.matchedRules.includes(ruleId)) result.matchedRules.push(ruleId);
      }
    }
    return result;
  };
  const deny = (id, code, message) => finish('deny', id, code, message);
  const insufficient = (id, code, message) => finish('insufficient', id, code, message);
  const m = input?.message, c = input?.context;
  if (input?.schemaVersion !== SCHEMA_VERSION || !object(m) || !object(c) || !time(now) ||
      !identifier(m.id) || !identifier(m.eventId) || !Number.isSafeInteger(m.eventVersion) || m.eventVersion < 1 ||
      !Array.isArray(m.ruleIds) || !m.ruleIds.length || m.ruleIds.length > 142 || new Set(m.ruleIds).size !== m.ruleIds.length ||
      m.ruleIds.some(id => !byId.has(id) || !['A', 'B', 'C'].includes(byId.get(id).category)) ||
      !purposes.has(m.purpose) || !changes.has(m.change) || !time(m.generatedAt) || m.generatedAt > now ||
      m.sourceLabel !== undefined && !['official', 'reported', 'hypothesis'].includes(m.sourceLabel) ||
      typeof m.text !== 'string' || !m.text.trim() || Buffer.byteLength(m.text, 'utf8') > 65536 ||
      !object(input.factEvidence) || Object.keys(input.factEvidence).length > 142 ||
      Object.keys(input.factEvidence).some(id => !byId.has(id) || !['A', 'B', 'C'].includes(byId.get(id).category)))
    return deny('D01', 'INVALID_INPUT', '消息身份、分类、用途、版本、正文或原时点无效。');
  check('D01', 'passed');
  if (m.expiresAt !== undefined && (!time(m.expiresAt) || m.expiresAt <= m.generatedAt))
    return deny('D03', 'INVALID_EXPIRY', '消息原截止时间无效，不能通过重试重置。');
  if (m.expiresAt !== undefined && now >= m.expiresAt)
    return deny('C03.10', 'MESSAGE_EXPIRED', '消息已过期，禁止恢复网络后集中补发。');
  if (!identifier(c.userId) || c.authorized !== true)
    return insufficient('D09', 'USER_AUTHORIZATION_REQUIRED', '缺少当前用户的有效授权。');
  if (m.purpose === 'execution_hint' && !identifier(c.accountId))
    return insufficient('D09', 'TARGET_ACCOUNT_REQUIRED', '即时参与提示必须绑定目标账户及原风险权限。');
  if (!object(c.channel) || c.channel.authorized !== true)
    return insufficient('D09', 'CHANNEL_AUTHORIZATION_REQUIRED', '通道缺少当前授权，不能切换其他接收目标。');
  if (!['private', 'public'].includes(c.channel.visibility))
    return deny('D09', 'INVALID_CHANNEL_KIND', '通道隐私等级无效。');
  const privateContent = m.ruleIds.some(id => byId.get(id).privacy === 'private') ||
    ['account', 'holdings', 'device', 'security', 'private', 'otp'].includes(m.sensitivity) || m.purpose === 'account_otp';
  if (privateContent && c.channel.visibility !== 'private')
    return deny(m.purpose === 'account_otp' ? 'C04.05' : 'C04.06', 'PRIVATE_CONTENT_PUBLIC_ROUTE', '此消息必须使用本人授权的私密通道。');
  if (c.channel.visibility === 'private' && c.channel.ownerId !== c.userId)
    return deny('C04.08', 'PRIVATE_RECIPIENT_MISMATCH', '私密通道接收人与当前用户不一致。');
  if (!['active', 'revoked', 'resolved'].includes(c.eventState))
    return insufficient('D02', 'UNKNOWN_EVENT_STATE', '当前事件状态无法核验。');
  if (c.eventState === 'revoked' && !['correction', 'retraction'].includes(m.change))
    return deny('C02.04', 'EVENT_REVOKED', '原机会或事件已撤销，旧版本不得继续发送。');
  if (c.eventState === 'resolved' && !['resolved', 'correction', 'retraction'].includes(m.change))
    return deny('C02.04', 'EVENT_ALREADY_RESOLVED', '当前事件已经解除，不能发送原活动版本。');
  if (m.ruleIds.some(id => /^A07\.0[1-3]$/.test(id)) && m.purpose !== 'account_otp')
    return insufficient('A07', 'OTP_PURPOSE_REQUIRED', '验证码规则必须使用绑定原请求的验证码用途。');
  if (m.ruleIds.some(id => id.startsWith('A06.')) && !['correction', 'retraction'].includes(m.change))
    return insufficient('A06', 'CORRECTION_CHANGE_REQUIRED', '原判断修正规则必须按更正或撤回消息关联原推送。');
  if (m.ruleIds.some(id => ['A05.10', 'A08.09'].includes(id)) && m.change !== 'resolved')
    return insufficient('D02', 'RECOVERY_CHANGE_REQUIRED', '风险解除及故障恢复规则必须使用确认恢复阶段。');

  const cache = new Map();
  const evidence = id => {
    if (!identifier(id) || typeof resolveEvidence !== 'function') return null;
    if (cache.has(id)) return cache.get(id);
    let record = null;
    try {
      const found = resolveEvidence(id);
      if (object(found) && typeof found.then === 'function') Promise.resolve(found).catch(() => {});
      else if (object(found) && found.id === id) record = found;
    } catch { /* Unknown original evidence never becomes approval. */ }
    cache.set(id, record);
    return record;
  };
  const common = record => record && time(record.observedAt) && record.observedAt <= now &&
    reference(record.sourceRef) && record.eventId === m.eventId && record.eventVersion === m.eventVersion &&
    record.current !== false && (record.expiresAt === undefined || time(record.expiresAt) && now < record.expiresAt);
  const fact = id => {
    const refs = input.factEvidence[id];
    if (!Array.isArray(refs) || !refs.length || refs.length > 20 || new Set(refs).size !== refs.length)
      return { id, status: 'unknown', refs: [] };
    const records = [], values = [], rule = byId.get(id);
    for (const ref of refs) {
      const r = evidence(ref);
      if (!common(r) || r.kind !== 'fact' || r.status !== 'verified' || !identifier(r.sourceKind) ||
          !object(r.assertions) || typeof r.assertions[id] !== 'boolean') return { id, status: 'unknown', refs: [] };
      if (r.userId !== undefined && r.userId !== c.userId ||
          ['holdings', 'account', 'subscribed', 'system-owner'].includes(rule.relevance) && r.userId !== c.userId ||
          rule.relevance === 'holdings' && (!identifier(c.accountId) || r.accountId !== c.accountId) ||
          rule.relevance === 'system-owner' && (!identifier(c.systemId) || r.systemId !== c.systemId))
        return { id, status: 'owner-mismatch', refs: [] };
      records.push(r); values.push(r.assertions[id]);
    }
    return { id, status: new Set(values).size > 1 ? 'conflict' : values[0] ? 'true' : 'false', refs, records };
  };
  let digest;
  try { digest = payloadDigest(input); }
  catch { return deny('D01', 'UNSERIALIZABLE_PAYLOAD', '消息无法按固定有界格式核验。'); }
  const review = (name, kind) => {
    const r = evidence(input.reviews?.[name]);
    if (!common(r) || r.current !== true || r.observedAt < m.generatedAt || r.kind !== kind ||
        r.messageId !== m.id || r.payloadDigest !== digest || !['passed', 'rejected', 'unknown'].includes(r.status) ||
        r.userId !== c.userId || kind === 'risk-review' && (r.accountId ?? null) !== (c.accountId ?? null)) return { status: 'unknown' };
    if (kind === 'source-review' && (r.coverage !== 'complete' || !Array.isArray(r.violations) ||
        r.violations.some(id => byId.get(id)?.category !== 'C'))) return { status: 'unknown' };
    return r;
  };

  let request = null;
  if (m.purpose === 'account_otp') {
    if (m.ruleIds.length !== 1 || !/^A07\.0[1-3]$/.test(m.ruleIds[0]))
      return deny('A07', 'OTP_EXCLUSIVE_PURPOSE_REQUIRED', '验证码必须限定单一登录、改密或找回用途。');
    request = evidence(input.requestEvidenceId);
    if (!identifier(m.requestId) || !request || request.kind !== 'user-request' ||
        request.requestId !== m.requestId || request.userId !== c.userId ||
        !time(request.createdAt) || request.createdAt > now || !time(request.expiresAt) || request.expiresAt <= request.createdAt)
      return insufficient('A07', 'REQUEST_BINDING_REQUIRED', '验证码缺少本人主动请求及原操作绑定。');
    if (request.payloadDigest !== digest)
      return deny('A07', 'OTP_CONTENT_BINDING_MISMATCH', '验证码正文与原请求冻结的内容不一致。');
    if (request.status !== 'active' || request.current !== true || now >= request.expiresAt)
      return deny('C02.04', 'OTP_REQUEST_INACTIVE', '验证码请求已过期、取消、替换或消费。');
    const operations = { 'A07.01': 'login', 'A07.02': 'change-password', 'A07.03': 'reset-password' };
    if (request.operation !== operations[m.ruleIds[0]])
      return deny('A07', 'OTP_OPERATION_MISMATCH', '验证码操作与原请求不一致。');
    if (m.expiresAt !== undefined && m.expiresAt > request.expiresAt)
      return deny('A07', 'OTP_DEADLINE_EXTENDED', '不得延长原验证码请求期限。');
  }
  const content = reviewPushContent(m.text, { privateChannel: c.channel.visibility === 'private',
    sensitiveKind: request ? 'otp' : privateContent ? 'private' : m.sensitivity || 'none', allowOtp: !!request });
  if (!content.ok) return deny(content.ruleId || 'C04', content.reason, '正文未通过隐私、凭据或用途检查。');
  if (hasDirectGuarantee(m.text)) return deny('C01.08', 'GUARANTEED_RETURN_CLAIM', '不得保证盈利、保证涨停或宣称稳赚不赔。');
  const source = request ? null : review('source', 'source-review');
  for (const rule of catalog.filter(row => row.category === 'C')) {
    const f = fact(rule.id);
    if (f.status === 'true' || source?.violations?.includes(rule.id))
      return deny(rule.id, 'PROHIBITED_RULE_MATCH', rule.denyReason);
    if (Object.hasOwn(input.factEvidence, rule.id) && ['unknown', 'conflict', 'owner-mismatch'].includes(f.status))
      return insufficient(rule.id, 'PROHIBITION_EVIDENCE_UNRESOLVED', '存在待核对的禁止事项依据，不能忽略。');
  }
  if (source?.status === 'rejected') return deny('D02', 'SOURCE_REVIEW_REJECTED', '原来源与真实性审核明确拒绝。');
  if (source && source.status !== 'passed') return insufficient('D02', 'SOURCE_REVIEW_REQUIRED', '缺少与当前正文及原数据绑定的完整来源审核。');
  check('D02', 'passed');

  let requested = m.ruleIds.filter(id => byId.get(id).category !== 'C');
  if (requested.some(id => id.startsWith('A04.')))
    requested = [...new Set([...requested, ...Array.from({ length: 9 }, (_, i) => 'A04.' + String(i + 1).padStart(2, '0'))])];
  const evaluated = requested.map(fact);
  const opportunity = evaluated.filter(row => row.id.startsWith('A04.'));
  if (opportunity.some(row => row.status === 'false')) return deny('A04', 'OPPORTUNITY_CONDITION_FAILED', '高质量机会的九项准入条件必须同时成立。');
  if (opportunity.some(row => row.status !== 'true')) return insufficient('A04', 'OPPORTUNITY_CONDITIONS_INCOMPLETE', '高质量机会九项依据尚未齐备。');
  if (evaluated.some(row => row.status === 'conflict')) return deny('C02.02', 'CONFLICTING_RULE_EVIDENCE', '同一触发条件的可信来源存在冲突。');
  if (evaluated.some(row => ['unknown', 'owner-mismatch'].includes(row.status)))
    return insufficient('D02', 'TRIGGER_EVIDENCE_REQUIRED', '消息触发条件或用户归属依据未全部核实。');
  if (!evaluated.length || evaluated.some(row => row.status === 'false'))
    return deny('D06', 'NO_RULE_TRIGGER', '现有核验结果未触发所请求的全部规则。');
  const matched = evaluated;
  result.matchedRules = matched.map(row => row.id);
  result.scopeCategory = matched.some(row => byId.get(row.id).category === 'A') ? 'A' : 'B';
  if (c.relevant !== true) return insufficient('D06', 'USER_RELEVANCE_REQUIRED', '未确认与当前用户持仓、关注方向或订阅的相关性。');
  for (const row of matched) {
    const moduleId = byId.get(row.id).moduleId;
    if (c.enabledModules?.[moduleId] === false) return deny('C03.09', 'USER_CATEGORY_DISABLED', '用户已关闭该推送类别。');
    if (moduleId === 'A04' && c.enabledModules?.A04 !== true)
      return insufficient('D06', 'OPPORTUNITY_OPT_IN_REQUIRED', '个股机会需要用户显式开启相关推送。');
  }
  check('D06', 'passed');

  if (c.fullSystemOffline === true) {
    const monitor = evidence(c.monitorEvidenceId);
    if (!monitor || monitor.kind !== 'independent-monitor-capability' || monitor.status !== 'verified' ||
        monitor.authorized !== true || monitor.independent !== true || !reference(monitor.sourceRef) ||
        !time(monitor.observedAt) || monitor.observedAt > now || !time(monitor.expiresAt) || now >= monitor.expiresAt ||
        monitor.userId !== c.userId || !identifier(c.systemId) || monitor.systemId !== c.systemId)
      return insufficient('A08', 'INDEPENDENT_MONITOR_REQUIRED', '缺少属于本用户和系统的合法独立监控能力证据。');
  }
  if (m.change === 'resolved' && c.resolutionConfirmed !== true)
    return insufficient('A05.10', 'RESOLUTION_EVIDENCE_REQUIRED', '风险或故障恢复须有确认依据，缺数据不能当作解除。');
  if (m.change === 'resolved' && c.eventState !== 'resolved')
    return deny('D02', 'CONFLICTING_RECOVERY_STATE', '事件仍为活动状态，不能同时发送已解除结论。');

  const records = matched.flatMap(row => row.records);
  const observedAt = Math.min(...records.map(row => row.observedAt));
  const kinds = new Set(records.map(row => row.sourceKind));
  const sourceLabel = m.sourceLabel || m.presentation;
  if ([...kinds].some(kind => ['rumor', 'unconfirmed'].includes(kind))) {
    if (sourceLabel !== 'hypothesis')
      return deny('C01.09', 'UNCONFIRMED_AS_FACT', '传闻和未证实信息不能描述为确定事实。');
    if (result.scopeCategory === 'A')
      return insufficient('D02', 'MANDATORY_FACT_UNCONFIRMED', '未证实的信息不能作为必须推送事件的已确认触发事实。');
  }
  if (kinds.has('media') && !['reported', 'hypothesis'].includes(sourceLabel))
    return insufficient('D02', 'MEDIA_LABEL_REQUIRED', '媒体来源须明确报道属性，不能通过改换消息用途冒充正式文件。');
  for (const row of matched) {
    if (/^A02\.0[1-4]$|^A02\.07$/.test(row.id) && !row.records.some(record => record.sourceKind === 'official'))
      return insufficient('D02', 'OFFICIAL_POLICY_REQUIRED', '正式政策或正式澄清须有相应原始正式来源依据。');
  }
  const freshness = (profile, originalAt, expiresAt) => {
    result.freshness = { profile, originalAt,
      expiresAt: expiresAt === null ? m.expiresAt ?? null : Math.min(expiresAt, m.expiresAt ?? Infinity) };
  };
  if (m.purpose === 'execution_hint') {
    if (input.quote?.sourceConflict === true || input.quote?.conflict === true)
      return deny('C02.02', 'QUOTE_SOURCE_CONFLICT', '执行报价的来源冲突尚未解决。');
    const eligibility = reviewRecommendationEvidence(input.quote || {}, { purpose: 'intraday-recommendation', now });
    freshness('execution-quote-15s', input.quote?.quoteAt ?? null, time(input.quote?.quoteAt) ? input.quote.quoteAt + 15000 : null);
    if (!eligibility.canRecommend) return eligibility.decision === 'missing'
      ? insufficient('D03', 'ORIGINAL_QUOTE_REQUIRED', '缺少原执行报价、时点、来源、成交或用途依据。')
      : deny('C02.01', 'EXECUTION_QUOTE_REJECTED', '原报价未通过现有15秒、来源、状态及时序门禁。');
  } else if (request) freshness('request-bound', request.createdAt, request.expiresAt);
  else if (m.purpose === 'historical_research') {
    if (m.presentation !== 'historical' || !time(m.historicalAsOf) || m.historicalAsOf > now)
      return insufficient('D03', 'HISTORICAL_LABEL_AND_TIME_REQUIRED', '历史研究须标明原时点及非当前机会用途。');
    freshness('historical-research', m.historicalAsOf, null);
  } else {
    const policy = timingPolicies[m.purpose];
    if (!object(policy) || !Number.isSafeInteger(policy.maxAgeMs) || policy.maxAgeMs <= 0)
      return insufficient('D03', 'APPROVED_TIMING_POLICY_REQUIRED', '此用途缺少已批准的时效配置。');
    const originalAt = m.purpose === 'news_digest' ? Math.min(...records.map(row => row.publishedAt)) : observedAt;
    if (!time(originalAt) || originalAt > now || !time(originalAt + policy.maxAgeMs))
      return insufficient('D03', 'ORIGINAL_SOURCE_TIME_REQUIRED', '对应原发布时间或事件观察时点无效。');
    freshness(m.purpose, originalAt, originalAt + policy.maxAgeMs);
    if (now >= result.freshness.expiresAt) return deny('D03', 'SOURCE_EVENT_EXPIRED', '原事件已超过该用途的批准有效期。');
  }
  check('D03', 'passed');
  const investment = matched.some(row => /^A0[1-6]\.|^B0[1-4]\./.test(row.id));
  const riskNotice = m.purpose === 'risk_alert' && matched.every(row => byId.get(row.id).category === 'A' && !row.id.startsWith('A04.'));
  const needsReview = m.purpose === 'execution_hint' || opportunity.length > 0 || investment && !riskNotice;
  for (const [name, kind, node] of [['strategy', 'strategy-review', 'D04'], ['risk', 'risk-review', 'D05']]) {
    const r = review(name, kind);
    if (investment && r.status === 'rejected') return deny(node, name.toUpperCase() + '_REJECTED', '原策略或独立风险审核明确拒绝本用途。');
    if (needsReview) {
      if (r.status !== 'passed') return insufficient(node, name.toUpperCase() + '_REVIEW_REQUIRED', '缺少与本条内容、版本及用途绑定的独立审核。');
    }
    check(node, needsReview ? 'passed' : 'not-applicable-to-purpose');
  }
  if (c.modelDriven === true && m.purpose === 'execution_hint' && review('model', 'model-validation').status !== 'passed')
    return insufficient('C02.07', 'INDEPENDENT_MODEL_VALIDATION_REQUIRED', '模型正式参与提示缺少独立验证依据。');
  if (c.autoTradeRequested === true) return deny('C02.08', 'AUTOTRADE_NOT_AUTHORIZED_BY_NOTIFICATION', '推送规则不授予自动交易或券商操作权限。');

  if (!Array.isArray(c.previousDeliveries) || c.previousDeliveries.length > 10000 || c.previousDeliveries.some(row =>
    !object(row) || !identifier(row.messageId) || !identifier(row.eventId) || !identifier(row.userId) ||
    !Number.isSafeInteger(row.eventVersion) || row.eventVersion < 1 ||
    !['queued', 'accepted', 'unknown', 'receiver-confirmed', 'rejected'].includes(row.status)))
    return insufficient('D08', 'DELIVERY_HISTORY_REQUIRED', '去重台账缺失、损坏或状态无法核验，不能当作空记录。');
  if (c.accountId && c.previousDeliveries.some(row => row.userId === c.userId && row.eventId === m.eventId && !identifier(row.accountId)))
    return insufficient('D08', 'DELIVERY_ACCOUNT_SCOPE_REQUIRED', '同一用户事件的历史账户范围缺失。');
  const history = c.previousDeliveries.filter(row => row.userId === c.userId && (!c.accountId || row.accountId === c.accountId));
  const occupied = history.filter(row => row.eventId === m.eventId && reservedStatuses.has(row.status));
  const current = occupied.filter(row => row.eventVersion === m.eventVersion);
  if (current.length) {
    const sameVersion = history.filter(row => row.eventId === m.eventId && row.eventVersion === m.eventVersion);
    if (current.length !== 1 || sameVersion.length !== 1 ||
        !matchesActiveReservation(input, options, current[0], now))
      return deny('C03.01', 'DUPLICATE_EVENT_VERSION', '相同事件版本已排队、受理或结果未知，不重复发送。');
  }
  // Keep the full ledger and all earlier/newer versions. The verified active
  // claim is not an earlier delivery and cannot satisfy a correction/recovery.
  const prior = occupied.filter(row => row.eventVersion !== m.eventVersion);
  if (prior.some(row => row.eventVersion > m.eventVersion)) return deny('C02.04', 'SUPERSEDED_EVENT_VERSION', '此消息版本已落后于原事件记录。');
  const latest = prior.reduce((a, b) => !a || b.eventVersion > a.eventVersion ? b : a, null);
  if (m.change === 'resolved' && latest) {
    if (!changes.has(latest.change)) return insufficient('D08', 'PRIOR_EVENT_PHASE_REQUIRED', '原事件阶段缺失，无法判断是否重复恢复。');
    if (latest.change === 'resolved' && !(c.materialChange === true && records.some(row =>
      row.transition?.from === 'active' && row.transition?.to === 'resolved' &&
      Number.isSafeInteger(row.transition.previousEventVersion) && row.transition.previousEventVersion > latest.eventVersion &&
      row.transition.previousEventVersion < m.eventVersion)))
      return deny('C03.08', 'DUPLICATE_RESOLUTION', '同一已解除事件不能只提高版本号重复发送恢复通知。');
  }
  if (['correction', 'retraction'].includes(m.change)) {
    if (!identifier(m.originalMessageId) || !prior.some(row => row.messageId === m.originalMessageId && row.eventVersion < m.eventVersion))
      return insufficient('A06', 'ORIGINAL_MESSAGE_LINK_REQUIRED', '更正或撤回必须关联同一事件的原推送编号和旧版本。');
    if (c.materialChange !== true) return insufficient('A06', 'CORRECTION_EVIDENCE_REQUIRED', '更正或撤回需要实质变化依据。');
    if (!object(input.correction) || ['originalStatement', 'latestChange', 'reason'].some(key => !reference(input.correction[key])))
      return insufficient('A06', 'CORRECTION_EXPLANATION_REQUIRED', '更正须说明原判断、最新变化和原因。');
  } else if (m.change === 'reopened') {
    if (c.materialChange !== true || !records.some(row => row.transition?.from === 'resolved' && row.transition?.to === 'active' &&
      Number.isSafeInteger(row.transition.previousEventVersion) && row.transition.previousEventVersion >= 1 &&
      row.transition.previousEventVersion < m.eventVersion && (!latest || row.transition.previousEventVersion >= latest.eventVersion)))
      return insufficient('C03.08', 'REOPEN_TRANSITION_REQUIRED', '重新发生须有解除之后再次活动的原状态证据。');
  } else if (latest && ['first', 'update', 'escalated'].includes(m.change) && c.materialChange !== true)
    return deny('C03.08', 'NO_MATERIAL_CHANGE', '持续事件没有实质变化，不能改写版本反复提醒。');
  check('D08', 'passed'); check('D09', 'passed');

  const modules = new Set(matched.map(row => byId.get(row.id).moduleId));
  const critical = result.scopeCategory === 'A' && c.severity === 'critical' &&
    ['risk_alert', 'system_alert', 'security_notice'].includes(m.purpose) && m.change !== 'resolved';
  result.priority = request || critical ? 'P0' : result.scopeCategory === 'A' ? 'P1' :
    m.purpose === 'report' || modules.has('B01') || modules.has('B05') ? 'P3' : 'P2';
  check('D07', 'passed');
  if (result.priority === 'P2' && c.deliveryMode !== 'digest')
    return finish('digest', 'E03', 'WAIT_DIGEST', '普通研究应优先合并到摘要。');
  if (result.priority === 'P3') {
    const schedule = c.schedule;
    if (!object(schedule) || !identifier(schedule.id) || schedule.enabled !== true || schedule.timeZone !== 'Asia/Shanghai' ||
        !time(schedule.at) || !time(schedule.windowEnd) || schedule.windowEnd <= schedule.at)
      return insufficient('E04', 'APPROVED_SCHEDULE_REQUIRED', '日常报告缺少已启用的北京时间发送窗口。');
    if (now >= schedule.windowEnd) return deny('C03.10', 'SCHEDULE_WINDOW_EXPIRED', '汇总发送窗口已结束，不集中补发。');
    if (now < schedule.at || c.deliveryMode !== 'scheduled') return finish('digest', 'E04', 'WAIT_SCHEDULE', '等待用户配置的汇总时间。');
  }
  for (const row of matched) result.reasons.push({ ruleId: row.id, code: 'RULE_ALLOWED',
    message: byId.get(row.id).allowReason, evidenceIds: row.refs });
  return finish('allow');
}

function evaluatePushRules(input, options = {}) {
  try {
    if (!object(options)) throw Error('invalid-options');
    return evaluate(input, options);
  } catch {
    const result = emptyResult();
    result.reasons.push({ ruleId: 'D01', code: 'EVALUATION_UNAVAILABLE',
      message: '规则计算或输入解析未完成，禁止按通过处理。', evidenceIds: [] });
    result.checks[0].status = 'insufficient';
    return result;
  }
}

module.exports = { SCHEMA_VERSION, RULE_SET_VERSION, ACTIVE_RESERVATION_CONTRACT_VERSION, evaluatePushRules, payloadDigest, getRuleCatalog };
