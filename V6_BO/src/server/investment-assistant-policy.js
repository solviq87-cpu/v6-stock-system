'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {MAX_MARKET_INSTANT} = require('../core/a-share-calendar');

// These modules belong to the separately delivered push-rules task. This
// adapter owns the handoff contract, never a second A/B/C rule implementation.
const RULE_FILES = Object.freeze(['push-admission-policy.js', 'push-content-safety.js']);
const CATALOG_RULE_FILES=Object.freeze(['../core/push-rules/index.js','../core/push-rules/content-safety.js',
  '../../config/push-rules/mandatory.v1.json','../../config/push-rules/conditional-prohibited.v1.json',
  '../../config/push-rules/workflow-priority.v1.json']);
// The delivered .2 bytes have no legal continuation for an already-persisted
// queued reservation. Pin that diagnostic to the exact reviewed runtime files,
// not just a version string. A different catalog remains unverified until its
// original contract has been reviewed; no status probe changes admission.
// The .3 rules are unchanged. The reviewed 2026-12-14 content detector now
// separates credential redaction from log whitespace formatting. Preserve the
// previous catalog and its evidence; only these exact reviewed bytes inherit
// H01 continuation support (content-safety-continuation-20261214/manifest.json).
const CONTINUATION_CATALOG_FINGERPRINT='8c9968db386779975aab3775d886c5060ee427a32150f88b854b90732f44ace8';
const DELIVERED_CATALOG_FINGERPRINT='4b35791b94fdc4e54b56b5c69bd7bc3b2123bfbc12f5bf02f331ab0f68b4ba1c';
const time = value => Number.isSafeInteger(value) && value > 0 && value <= MAX_MARKET_INSTANT;
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const safeCode = value => typeof value === 'string' && /^[a-zA-Z0-9_.:/-]{1,180}$/.test(value);
function asynchronous(value) {
  if (!value || typeof value.then !== 'function') return false;
  // Reject async verdicts without leaking a rejected promise into the original
  // server's process-wide unhandled-rejection path.
  Promise.resolve(value).catch(()=>{});
  return true;
}
const object = value => value && typeof value === 'object' && !Array.isArray(value) &&
  !asynchronous(value) && [Object.prototype,null].includes(Object.getPrototypeOf(value));
const SOURCE_POLICY_FIELDS = Object.freeze(['schemaVersion','messageId','category','priority','generatedAt','expiresAt','eventId',
  'eventVersion','phase','severity','privateChannel','sensitiveKind','bypassOrdinaryQuota','urgent','purpose']);
function sourcePolicyScalars(value,eventId,now,requestedExpiry) {
  if (!object(value) || value.schemaVersion !== 1 ||
      typeof value.messageId !== 'string' || !/^[a-f0-9]{64}$/.test(value.messageId) ||
      !/^[AB]\d{2}$/.test(value.category || '') || !/^P[0-3]$/.test(value.priority || '') ||
      value.eventId !== eventId || value.privateChannel !== true ||
      !time(value.generatedAt) || value.generatedAt > now ||
      !time(value.expiresAt) || value.expiresAt <= now || value.expiresAt > requestedExpiry ||
      typeof value.urgent !== 'boolean' || typeof value.bypassOrdinaryQuota !== 'boolean' ||
      !['info','warning','critical'].includes(value.severity) || !safeCode(value.phase) ||
      !safeCode(value.purpose) || !safeCode(value.sensitiveKind) ||
      !(value.eventVersion === null || safeCode(value.eventVersion) ||
        Number.isSafeInteger(value.eventVersion) && value.eventVersion >= 0)) return null;
  // This is a scalar transport contract, not a second admission policy.
  // Original rule callbacks receive the original object; responses and logs
  // receive an immutable snapshot with no opaque extensions or credentials.
  return Object.freeze(Object.fromEntries(SOURCE_POLICY_FIELDS.map(key=>[key,value[key]])));
}
function loadRepositoryRules() {
  const catalogPresent=CATALOG_RULE_FILES.some(name=>fs.existsSync(path.join(__dirname,name)));
  const legacyPresent=RULE_FILES.some(name=>fs.existsSync(path.join(__dirname,name)));
  if(catalogPresent&&legacyPresent)throw Object.assign(Error('multiple rule sources'),{code:'RULE_SOURCE_AMBIGUOUS'});
  const sourceFiles=catalogPresent||!legacyPresent?CATALOG_RULE_FILES:RULE_FILES;
  const files = sourceFiles.map(name => path.join(__dirname, name));
  const fingerprintOf = () => hash(Buffer.concat(files.map((file, index) => {
    const value = fs.readFileSync(file);
    return Buffer.concat([Buffer.from(sourceFiles[index] + '\0' + value.length + '\0'), value]);
  })));
  const fingerprint = fingerprintOf();
  const admission = sourceFiles===RULE_FILES?require(files[0]):null;
  const content = sourceFiles===RULE_FILES?require(files[1]):null;
  const catalog = sourceFiles===CATALOG_RULE_FILES?require(files[0]):null;
  if (fingerprintOf() !== fingerprint)
    throw Object.assign(Error('rule files changed during loading'),{code:'RULE_VERSION_CHANGED_RESTART_REQUIRED'});
  return {admission,content,catalog,fingerprint,sourceFiles:sourceFiles.slice(),
    ruleVersion:'sha256:' + fingerprint, sourceKind:catalog?'repository-rule-catalog':'repository-rules'};
}
function reason(value, fallback) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/.test(value) ? value : fallback;
}

function createAssistantPolicyBridge({loadRules=loadRepositoryRules, config=()=>({}), deliveryReview,
  buildRuleInput,resolveEvidence,timingPolicies,readDeliveryHistory,readDeliveryIdentity,prepareOriginalFacts}={}) {
  let pinned = null;
  function readiness(current,failureCode=null) {
    const missing=Object.entries({buildRuleInput,resolveEvidence,timingPolicies})
      .filter(([name,value])=>typeof value!=='function'&&!(name==='buildRuleInput'&&typeof prepareOriginalFacts==='function'))
      .map(([name])=>name);
    const item=(status,reasonCode=null,extra={})=>Object.freeze({status,reasonCode,...extra});
    const knownContinuationGap=loadRules===loadRepositoryRules&&current?.catalog&&
      current.sourceKind==='repository-rule-catalog'&&current.catalog.RULE_SET_VERSION==='2026-11-30.2'&&
      current.fingerprint===DELIVERED_CATALOG_FINGERPRINT;
    const knownContinuationSupport=loadRules===loadRepositoryRules&&current?.catalog&&
      current.catalog.RULE_SET_VERSION==='2026-11-30.3'&&current.fingerprint===CONTINUATION_CATALOG_FINGERPRINT;
    const checks=Object.freeze({
      rules:current?item('ready'):item(failureCode==='RULE_MODULE_MISSING'?'missing':'unavailable',failureCode),
      inputAdapters:item(missing.length?'missing':'ready',missing.length?'RULE_EVENT_EVIDENCE_ADAPTER_MISSING':null,
        {missing:Object.freeze(missing)}),
      deliveryReview:typeof deliveryReview==='function'?item('ready'):item('missing','ORIGINAL_DELIVERY_REVIEW_MISSING'),
      // No event or final body is supplied to status. Merely having a resolver
      // cannot prove any message's complete source/strategy/independent-risk
      // reviews, and a timing callback cannot prove its records are approved.
      messageReviews:typeof resolveEvidence==='function'?item('unverified','FINAL_MESSAGE_REVIEWS_UNVERIFIED')
        :item('missing','FINAL_MESSAGE_REVIEWS_MISSING'),
      timingApproval:typeof timingPolicies==='function'?item('unverified','APPROVED_TIMING_POLICY_UNVERIFIED')
        :item('missing','APPROVED_TIMING_POLICY_MISSING'),
      reservationContinuation:knownContinuationSupport?item('supported'):
        knownContinuationGap?item('unsupported','RULE_ACTIVE_RESERVATION_UNSUPPORTED')
        :item('unverified','RULE_ACTIVE_RESERVATION_UNVERIFIED')
    });
    return Object.freeze({schemaVersion:1,ready:false,scope:'scheduled-report-policy-prerequisites',checks,
      blockerCodes:Object.freeze([...new Set(Object.values(checks).map(check=>check.reasonCode).filter(Boolean))])});
  }
  function rules() {
    const loaded = loadRules();
    const legacy=typeof loaded?.admission?.preparePushPolicy==='function'&&
      typeof loaded?.admission?.reviewPushPolicy==='function'&&typeof loaded?.content?.reviewPushContent==='function';
    const catalog=loaded?.catalog?.SCHEMA_VERSION===1&&safeCode(loaded?.catalog?.RULE_SET_VERSION)&&
      ['evaluatePushRules','payloadDigest','getRuleCatalog'].every(key=>typeof loaded?.catalog?.[key]==='function');
    if (!loaded || asynchronous(loaded) || legacy===catalog ||
        !safeCode(loaded.ruleVersion) ||
        typeof loaded.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(loaded.fingerprint))
      throw Object.assign(Error('rule contract unavailable'), {code:'RULE_CONTRACT_UNAVAILABLE'});
    // Node caches module exports. A changed file cannot acquire a new version
    // label while continuing to execute cached old rules in this process.
    if (pinned && (pinned.fingerprint !== loaded.fingerprint || pinned.ruleVersion !== loaded.ruleVersion))
      throw Object.assign(Error('rule files changed'), {code:'RULE_VERSION_CHANGED_RESTART_REQUIRED'});
    if (!pinned) pinned = loaded;
    return pinned;
  }
  function status() {
    try {
      const current = rules();
      return {available:true,ruleVersion:current.ruleVersion,sourceKind:current.sourceKind || 'isolated-fixture',
        sourceFiles:(current.sourceFiles||RULE_FILES).slice(),fingerprint:current.fingerprint,
        ...(current.catalog?{contract:'rule-catalog-v1',ruleSetVersion:current.catalog.RULE_SET_VERSION,
          evidenceAdapterReady:[buildRuleInput,resolveEvidence,timingPolicies].every(value=>typeof value==='function'),
          originalHistoryAdapterConnected:typeof readDeliveryHistory==='function',
          originalIdentityAdapterConnected:typeof readDeliveryIdentity==='function',
          originalFactAdapterConnected:typeof prepareOriginalFacts==='function'}:{} ),
        readiness:readiness(current)};
    } catch (error) {
      const failureCode=error?.code === 'ENOENT' || error?.code === 'MODULE_NOT_FOUND' ? 'RULE_MODULE_MISSING'
        : reason(error?.code,'RULE_READ_FAILED');
      return {available:false,ruleVersion:null,sourceKind:'unavailable',
        sourceFiles:(loadRules===loadRepositoryRules?CATALOG_RULE_FILES:RULE_FILES).slice(),
        reason:failureCode,readiness:readiness(null,failureCode)};
    }
  }
  function review(event, context={}) {
    if (!object(context)) context = {};
    const now = context.now ?? Date.now(), eventId = context.eventId || event?.eventId;
    const requestedExpiry = context.report?.expiresAt ?? event?.expiresAt;
    const base = {decision:'unknown',ruleVersion:null,eventId:typeof eventId === 'string' ? eventId : null,
      category:null,categoryCode:null,priority:null,expiresAt:time(requestedExpiry)?requestedExpiry:null,
      privacy:'private',reasonCodes:[],gatewayAccepted:false,receiverConfirmed:false};
    const answer = (decision, why, extra={}) => Object.freeze({...base,...extra,decision,reasonCodes:[why]});
    if (!object(event) || !time(now) || !time(requestedExpiry) || requestedExpiry <= now ||
        typeof eventId !== 'string' || !/^[a-f0-9]{64}$/.test(eventId) ||
        event.eventId !== undefined && event.eventId !== eventId ||
        event.expiresAt !== undefined && (!time(event.expiresAt) || event.expiresAt <= now || requestedExpiry > event.expiresAt) ||
        event.judgedAt !== undefined && (!time(event.judgedAt) || event.judgedAt > now) ||
        typeof context.text !== 'string' || !context.text.trim())
      return answer('deny','INVALID_OR_EXPIRED_EVENT');
    let current;
    try { current = rules(); }
    catch (error) {
      return answer('unknown',error?.code === 'ENOENT' || error?.code === 'MODULE_NOT_FOUND'
        ? 'RULE_MODULE_MISSING' : reason(error?.code,'RULE_READ_FAILED'));
    }
    const version = {ruleVersion:current.ruleVersion,sourceKind:current.sourceKind || 'isolated-fixture'};
    try {
      if (typeof deliveryReview !== 'function') return answer('unknown','ORIGINAL_DELIVERY_REVIEW_MISSING',version);
      const options = {...(context.sendOptions || {}),private:true,public:false,expiresAt:requestedExpiry,
        pushPolicy:{eventId,generatedAt:time(event?.judgedAt)?event.judgedAt:now,
          expiresAt:requestedExpiry,phase:'first',purpose:'assistant-summary'},
        sensitiveKind:event?.center === 'portfolio' ? 'holdings' : 'private'};
      const delivery = deliveryReview(context.text,options,now);
      if (!delivery || asynchronous(delivery) || delivery.ok !== true)
        return answer('deny','ORIGINAL_DELIVERY_REVIEW_DENIED',version);
      if (typeof delivery.text !== 'string' || delivery.text !== context.text)
        return answer('deny','ORIGINAL_DELIVERY_TEXT_CHANGED',version);
      if(current.catalog)return require('./assistant-catalog-rule-adapter').reviewCatalogRules(current,event,
        {...context,eventId,now,delivery},{buildRuleInput,resolveEvidence,timingPolicies,readDeliveryHistory,readDeliveryIdentity,prepareOriginalFacts});
      const prepared = current.admission.preparePushPolicy(context.text,options,delivery,now);
      if (!prepared || asynchronous(prepared)) return answer('unknown','RULE_RESULT_UNCLEAR',version);
      if (prepared.ok !== true) return answer(prepared.ok === false?'deny':'unknown',reason(prepared.reason,'RULE_PREPARATION_DENIED'),version);
      const policy = prepared.policy;
      const snapshot = sourcePolicyScalars(policy,eventId,now,requestedExpiry);
      if (!snapshot || (event.eventVersion != null && snapshot.eventVersion !== event.eventVersion))
        return answer('unknown','RULE_CONTRACT_MISMATCH',version);
      const currentConfig = config();
      if (!object(currentConfig)) return answer('unknown','ORIGINAL_CONFIG_UNAVAILABLE',version);
      const judged = current.admission.reviewPushPolicy(policy,currentConfig,now);
      if (!judged || asynchronous(judged) || judged.ok !== true)
        return answer(judged?.ok === false?'deny':'unknown',reason(judged?.reason,'RULE_REVIEW_NOT_APPROVED'),version);
      const content = current.content.reviewPushContent(context.text,{privateChannel:true,
        sensitiveKind:options.sensitiveKind,allowOtp:false});
      if (!content || asynchronous(content) || content.ok !== true ||
          typeof content.text !== 'string' || content.text !== context.text)
        return answer(content?.ok === false?'deny':'unknown',reason(content?.reason,'CONTENT_REVIEW_NOT_APPROVED'),version);
      if (JSON.stringify(sourcePolicyScalars(policy,eventId,now,requestedExpiry)) !== JSON.stringify(snapshot))
        return answer('unknown','RULE_CONTRACT_CHANGED_DURING_REVIEW',version);
      return Object.freeze({...base,...version,decision:'allow',category:snapshot.category[0],categoryCode:snapshot.category,
        priority:snapshot.priority,expiresAt:snapshot.expiresAt,reasonCodes:[],
        sourceMessageId:snapshot.messageId,sourcePolicy:snapshot});
    } catch { return answer('unknown','RULE_EVALUATION_FAILED',version); }
  }
  return {review,status};
}

module.exports = {createAssistantPolicyBridge,RULE_FILES,CATALOG_RULE_FILES};
