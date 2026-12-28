'use strict';

// Engineering adapter for the separately owned schema-v1 rule catalog. It does
// not choose A/B/C rules or invent approved facts, strategy/risk reviews or TTLs.
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const {normalizeAssistantDeliveryScope}=require('./investment-assistant-runtime');
const {SCOPE:scheduledHistoryScope}=require('./assistant-delivery-history');
const {createCloseReviewDraft}=require('./assistant-close-review-draft');
const time=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const code=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:/-]{1,180}$/.test(value);
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function synchronous(value){
  if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});return false;}
  return !!value&&typeof value==='object'&&!Array.isArray(value);
}
function freeze(value){if(value&&typeof value==='object'){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value;}

const ACCOUNTLESS_CATEGORIES=new Set(['market','sector','stock','research','operations','news','auction']);
function deliveryIdentitySnapshot(value,event,now){
  if(!synchronous(value)||value.schemaVersion!==1||!code(value.principalId)||!code(value.systemId)||
      !Number.isSafeInteger(value.configRevision)||value.configRevision<0||
      !Number.isSafeInteger(value.identityRevision)||value.identityRevision<1||
      !Number.isSafeInteger(value.channelRevision)||value.channelRevision<1||
      !digest(value.channelDigest)||!time(value.validFrom)||!time(event.judgedAt)||
      value.validFrom>event.judgedAt||event.judgedAt>now)return null;
  return Object.freeze(Object.fromEntries(['schemaVersion','principalId','systemId','configRevision',
    'identityRevision','channelRevision','channelDigest','validFrom'].map(key=>[key,value[key]])));
}
function reviewCatalogRules(current,event,context,{buildRuleInput,resolveEvidence,timingPolicies,readDeliveryHistory,readDeliveryIdentity,prepareOriginalFacts}={}){
  const {now,eventId,text,report,delivery}=context;
  const expiresAt=report?.expiresAt??event.expiresAt;
  const base={decision:'unknown',ruleVersion:current.ruleVersion,eventId,category:null,categoryCode:null,
    priority:null,expiresAt,privacy:'private',reasonCodes:[],sourceKind:current.sourceKind,
    gatewayAccepted:false,receiverConfirmed:false};
  const reject=(reason,decision='unknown')=>Object.freeze({...base,decision,reasonCodes:[reason]});
  const originalFacts=typeof prepareOriginalFacts==='function';
  if(typeof timingPolicies!=='function'||!originalFacts&&
      (typeof buildRuleInput!=='function'||typeof resolveEvidence!=='function'))
    return reject('RULE_EVENT_EVIDENCE_ADAPTER_MISSING');
  try{
    // This separate, narrow production path supplies original facts only.
    // It cannot manufacture a final source, strategy or risk approval.
    let factRecords=null,prepared;
    if(originalFacts){
      const bundle=prepareOriginalFacts(event,{...context,delivery});
      if(!synchronous(bundle)||!synchronous(bundle.input)||!Array.isArray(bundle.records)||
          !bundle.records.length||bundle.records.length>64||
          bundle.input.reviews!==undefined&&(!synchronous(bundle.input.reviews)||Object.keys(bundle.input.reviews).length))
        return reject('RULE_ORIGINAL_FACTS_UNAVAILABLE');
      factRecords=new Map();
      for(const record of bundle.records){
        if(!synchronous(record)||record.kind!=='fact'||!digest(record.id)||
            record.fixtureOnly===true||factRecords.has(record.id))
          return reject('RULE_ORIGINAL_FACTS_UNAVAILABLE');
        factRecords.set(record.id,freeze(structuredClone(record)));
      }
      prepared=bundle.input;
    }else prepared=buildRuleInput(event,{...context,delivery});
    if(!synchronous(prepared))return reject('RULE_EVENT_ADAPTER_UNAVAILABLE');
    const input=structuredClone(prepared),message=input.message;
    // Test envelopes cannot enter the live rule/evidence path, even when
    // a resolver returns otherwise valid-looking, unmarked records.
    if(input.fixtureOnly===true)return reject('RULE_FIXTURE_INPUT_REJECTED','deny');
    // The rule input must bind the exact same reviewed text and original event.
    // A frontend preview payload or a timestamp substituted at dispatch is not a binding.
    if(input.schemaVersion!==1||!message||message.eventId!==eventId||!digest(message.id)||
      message.text!==text||!time(message.generatedAt)||message.generatedAt!==(event.judgedAt??now)||
      !Number.isSafeInteger(message.eventVersion)||message.eventVersion<1||
      (event.eventVersion!=null&&message.eventVersion!==event.eventVersion)||
      !time(expiresAt)||!time(message.expiresAt)||message.expiresAt>expiresAt||message.expiresAt<=now||
      (event.expiresAt!==undefined&&(!time(event.expiresAt)||message.expiresAt>event.expiresAt))||
      !Array.isArray(message.ruleIds)||message.ruleIds.length<1||message.ruleIds.length>100||
      input.context?.channel?.visibility!=='private'||message.purpose==='account_otp')
      return reject('RULE_EVENT_PAYLOAD_MISMATCH','deny');
    // The production reader derives identity from the original private
    // authority, never the message builder. This first scheduled-report
    // scope has no verified mapping for account-specific material.
    let identity=null;
    if(readDeliveryIdentity!==undefined){
      if(typeof readDeliveryIdentity!=='function')return reject('RULE_DELIVERY_IDENTITY_UNAVAILABLE');
      identity=deliveryIdentitySnapshot(readDeliveryIdentity(event,context),event,now);
      if(!identity)return reject('RULE_DELIVERY_IDENTITY_UNAVAILABLE');
      const scope=input.context;
      if(scope?.authorized!==true||scope?.channel?.authorized!==true||
          scope.userId!==identity.principalId||scope.channel.ownerId!==identity.principalId||
          scope.systemId!==undefined&&scope.systemId!==identity.systemId)
        return reject('RULE_DELIVERY_IDENTITY_MISMATCH','deny');
      if(event.privacy!=='private'||event.authorization?.authorized!==true||
          !ACCOUNTLESS_CATEGORIES.has(event.center)||!Array.isArray(event.contentCategories)||
          !event.contentCategories.length||event.contentCategories.some(kind=>!ACCOUNTLESS_CATEGORIES.has(kind))||
          !Array.isArray(event.sourceRefs)||!event.sourceRefs.length||
          event.sourceRefs.some(ref=>!ref||!ACCOUNTLESS_CATEGORIES.has(ref.kind))||
          scope.accountId!=null||event.accountId!=null||
          !['private','none'].includes(message.sensitivity)||message.purpose==='execution_hint')
        return reject('RULE_ACCOUNT_OWNERSHIP_UNVERIFIED');
    }
    // Production installs the original archive reader, independently of the
    // event builder. An embedded history array cannot replace that source.
    if(readDeliveryHistory!==undefined){
      if(typeof readDeliveryHistory!=='function')return reject('RULE_DELIVERY_HISTORY_UNAVAILABLE');
      if(message.eventVersion!==1||message.change!=='first')
        return reject('RULE_SCHEDULED_HISTORY_SCOPE_UNSUPPORTED');
      const history=readDeliveryHistory(event,{...context,eventId,now});
      const start=Date.parse(report?.day+'T00:00:00+08:00');
      if(!synchronous(history)||history.ok!==true||history.scope!==scheduledHistoryScope||
        history.eventId!==eventId||history.reportDay!==report?.day||history.readAt!==now||
        history.wholeHistoryComplete!==false||history.completeForRequestedRange!==true||
        !time(start)||history.requestedRange?.fromAt!==start||
        !time(history.requestedRange?.throughAt)||history.requestedRange.throughAt<start||
        history.requestedRange.throughAt>now||history.coverage?.priorHistory!=='unknown'||
        !time(history.coverage?.fromAt)||history.coverage.fromAt>start||
        history.coverage.throughAt!==history.requestedRange.throughAt||
        !Array.isArray(history.rows)||history.rows.length>10000)
        return reject('RULE_DELIVERY_HISTORY_UNAVAILABLE');
      input.context.previousDeliveries=structuredClone(history.rows);
    }
    const policies=timingPolicies(Object.freeze({now,ruleVersion:current.ruleVersion,
      ruleSetVersion:current.catalog.RULE_SET_VERSION}));
    if(!synchronous(policies))return reject('APPROVED_TIMING_POLICY_UNAVAILABLE');
    const policySnapshot=structuredClone(policies);
    // An explicit fixture marker is never a production timing approval.
    // This only rejects known test data; unmarked data still needs its
    // authoritative approved source and the original catalog's review.
    if(policySnapshot.fixtureOnly===true||policySnapshot[message.purpose]?.fixtureOnly===true)
      return reject('RULE_FIXTURE_TIMING_POLICY_REJECTED','deny');
    const approvedPolicies=freeze(policySnapshot);
    const boundInput=freeze(input);
    const result=current.catalog.evaluatePushRules(boundInput,{now,timingPolicies:approvedPolicies,
      verifyReservationContinuation:context.verifyReservationContinuation,
      resolveEvidence:id=>{
        const record=factRecords?factRecords.get(id):resolveEvidence(id);
        if(!synchronous(record)||record.id!==id||record.fixtureOnly===true)return undefined;
        return freeze(structuredClone(record));
      }});
    if(!synchronous(result)||result.schemaVersion!==1||result.ruleSetVersion!==current.catalog.RULE_SET_VERSION||
      !['allow','deny','insufficient','digest'].includes(result.decision)||result.canExecute!==false||
      result.deliveryVerified!==false||result.requiresFinalRecheck!==true||
      !Array.isArray(result.reasons)||result.reasons.length>100||result.reasons.some(item=>!code(item?.code)))
      return reject('RULE_CATALOG_RESULT_UNCLEAR');
    const reasons=[...new Set(result.reasons.map(item=>item.code))].slice(0,32);
    const matchedRules=Array.isArray(result.matchedRules)&&result.matchedRules.length<=100&&
      Array.from(result.matchedRules).every(id=>typeof id==='string'&&/^[ABC]\d{2}\.\d{2}$/.test(id))
      ?result.matchedRules.slice():[];
    if(result.decision!=='allow'){
      let reviewDraft=null;
      // An exact fact-backed draft is useful to a separate reviewer, but is
      // not an allow. Recheck the real owner after the catalog has run.
      if(factRecords?.size===1&&identity&&typeof readDeliveryHistory==='function'&&
          result.decision==='insufficient'&&reasons.includes('SOURCE_REVIEW_REQUIRED')){
        const rechecked=deliveryIdentitySnapshot(readDeliveryIdentity(event,context),event,now);
        if(rechecked&&JSON.stringify(rechecked)===JSON.stringify(identity))
          reviewDraft=createCloseReviewDraft({current,input:boundInput,record:factRecords.values().next().value,
            identity,event,report,now});
      }
      return Object.freeze({...base,
        decision:result.decision==='deny'?'deny':'unknown',
        category:['A','B','C'].includes(result.scopeCategory)?result.scopeCategory:null,
        priority:['P0','P1','P2','P3'].includes(result.priority)?result.priority:null,matchedRules,
        reasonCodes:reasons.length?reasons:[result.decision==='digest'?'RULE_AWAITING_DIGEST':'RULE_EVIDENCE_INSUFFICIENT'],
        ...(reviewDraft?{reviewDraft}:{})});
    }
    if(factRecords)return reject('FINAL_MESSAGE_REVIEWS_MISSING');
    // A resolver can synchronously change the current route/configuration
    // while the catalog runs. The same durable owner must still be current.
    if(identity){
      const rechecked=deliveryIdentitySnapshot(readDeliveryIdentity(event,context),event,now);
      if(!rechecked||JSON.stringify(rechecked)!==JSON.stringify(identity))
        return reject('RULE_DELIVERY_IDENTITY_CHANGED','deny');
    }
    const until=result.freshness?.expiresAt;
    const categoryCode=Array.isArray(result.matchedRules)&&result.matchedRules
      .filter(id=>typeof id==='string'&&/^[AB]\d{2}\.\d{2}$/.test(id)&&id[0]===result.scopeCategory)
      .map(id=>id.slice(0,3))[0];
    if(!['A','B'].includes(result.scopeCategory)||!['P0','P1','P2','P3'].includes(result.priority)||!categoryCode||
      !time(until)||until<=now||until>message.expiresAt||!code(message.change)||!code(message.purpose)||
      !code(message.sensitivity)||!['info','warning','critical'].includes(input.context?.severity))
      return reject('RULE_CATALOG_ALLOW_INCOMPLETE');
    const sourcePolicy=Object.freeze({schemaVersion:1,messageId:message.id,category:categoryCode,
      priority:result.priority,generatedAt:message.generatedAt,expiresAt:until,eventId,eventVersion:message.eventVersion,
      phase:message.change,severity:input.context.severity,privateChannel:true,sensitiveKind:message.sensitivity,
      bypassOrdinaryQuota:result.priority==='P0',urgent:result.priority==='P0',purpose:message.purpose});
    const deliveryScope=normalizeAssistantDeliveryScope({schemaVersion:1,userId:input.context?.userId,
      accountId:input.context?.accountId??null,eventVersion:message.eventVersion,change:message.change},sourcePolicy);
    if(!deliveryScope||input.context?.channel?.ownerId!==deliveryScope.userId)
      return reject('RULE_CATALOG_DELIVERY_SCOPE_UNAVAILABLE');
    return Object.freeze({...base,decision:'allow',category:result.scopeCategory,categoryCode,priority:result.priority,
      expiresAt:until,reasonCodes:reasons,sourceMessageId:message.id,sourcePolicy,deliveryScope,
      reviewDigest:current.catalog.payloadDigest(boundInput),ruleSetVersion:current.catalog.RULE_SET_VERSION});
  }catch{return reject('RULE_CATALOG_EVALUATION_UNAVAILABLE');}
}

module.exports={reviewCatalogRules,deliveryIdentitySnapshot};
