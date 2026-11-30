'use strict';

// A pending-review projection, never an approval or a new evidence writer.
// Only the narrow market-only close report currently has a real fact adapter.
const crypto=require('node:crypto');
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const stamp=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const version=value=>typeof value==='string'&&/^[A-Za-z0-9_.:/-]{1,180}$/.test(value);
const fields=['schemaVersion','scope','eventId','messageId','eventVersion','ruleId','generatedAt','expiresAt',
  'ruleVersion','ruleSetVersion','payloadDigest','bodyDigest','factId','sourceAt','sourceRecordId','sourceRevision',
  'sourceFingerprint','bindingDigest','requiresIndependentReview','authorizesDelivery','canTrade'];
function normalizeCloseReviewDraft(raw,{event,report,text,now,ruleVersion}={}){
  try{
    const source=event?.originalSourceEvidence?.[0];
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==fields.length||
        fields.some(key=>!Object.hasOwn(raw,key))||
        raw.schemaVersion!==1||raw.scope!=='scheduled-close-market-review-v1'||
        raw.eventVersion!==1||raw.ruleId!=='B01.04'||raw.eventId!==event?.eventId||
        raw.generatedAt!==event.judgedAt||!stamp(raw.generatedAt)||!stamp(now)||raw.generatedAt>now||
        report?.key!=='close'||raw.expiresAt!==report.expiresAt||!stamp(raw.expiresAt)||now>=raw.expiresAt||
        event.center!=='market'||event.kind!=='summary'||event.privacy!=='private'||event.accountId!=null||
        event.authorization?.authorized!==true||event.canTrade!==false||event.authorizesDelivery!==false||
        !Array.isArray(event.contentCategories)||event.contentCategories.length!==1||event.contentCategories[0]!=='market'||
        event.originalSourcesUsed!==true||event.originalSourceEvidence.length!==1||
        !Array.isArray(event.sourceRefs)||event.sourceRefs.length!==1||event.sourceRefs[0]?.kind!=='market'||
        raw.sourceRecordId!==report.day+'/收盘'||raw.sourceRecordId!==source?.recordId||
        !/^[a-f0-9]{16}$/.test(raw.sourceRevision||'')||raw.sourceRevision!==source.revision||
        raw.sourceFingerprint!==source.fingerprint||raw.sourceAt!==source.sourceAt||
        !stamp(raw.sourceAt)||raw.sourceAt>raw.generatedAt||
        ![raw.eventId,raw.messageId,raw.payloadDigest,raw.bodyDigest,raw.factId,raw.sourceFingerprint,raw.bindingDigest].every(digest)||
        !/^sha256:[a-f0-9]{64}$/.test(raw.ruleVersion||'')||raw.ruleVersion!==ruleVersion||!version(raw.ruleSetVersion)||
        typeof text!=='string'||!text.trim()||Buffer.byteLength(text,'utf8')>64000||raw.bodyDigest!==hash(text)||
        raw.requiresIndependentReview!==true||raw.authorizesDelivery!==false||raw.canTrade!==false)return null;
    return Object.freeze(Object.fromEntries(fields.map(key=>[key,raw[key]])));
  }catch{return null;}
}
function createCloseReviewDraft({current,input,record,identity,event,report,now}={}){
  try{
    const m=input?.message,source=event?.originalSourceEvidence?.[0];
    if(!identity||!m||!record||m.purpose!=='report'||m.change!=='first'||m.sensitivity!=='private'||
        m.presentation!=='historical'||m.ruleIds?.length!==1||m.ruleIds[0]!=='B01.04'||
        input.context?.accountId!==null||input.context?.userId!==identity.principalId||
        record.kind!=='fact'||record.status!=='verified'||record.current!==true||
        record.eventId!==m.eventId||record.eventVersion!==1||record.userId!==identity.principalId||
        record.sourceKind!=='market-archive'||record.sourceRef!==source?.recordId+':'+source?.revision+':'+source?.fingerprint||
        record.observedAt!==source?.sourceAt||Object.keys(record.assertions||{}).length!==1||
        record.assertions['B01.04']!==true||
        Object.keys(input.factEvidence||{}).length!==1||input.factEvidence['B01.04']?.length!==1||
        input.factEvidence['B01.04'][0]!==record.id||Object.keys(input.reviews||{}).length!==0)return null;
    return normalizeCloseReviewDraft({schemaVersion:1,scope:'scheduled-close-market-review-v1',
      eventId:m.eventId,messageId:m.id,eventVersion:1,ruleId:'B01.04',generatedAt:m.generatedAt,expiresAt:m.expiresAt,
      ruleVersion:current.ruleVersion,ruleSetVersion:current.catalog.RULE_SET_VERSION,
      payloadDigest:current.catalog.payloadDigest(input),bodyDigest:hash(m.text),factId:record.id,
      sourceAt:record.observedAt,sourceRecordId:source.recordId,sourceRevision:source.revision,sourceFingerprint:source.fingerprint,
      bindingDigest:hash(JSON.stringify(identity)),requiresIndependentReview:true,authorizesDelivery:false,canTrade:false},
      {event,report,text:m.text,now,ruleVersion:current.ruleVersion});
  }catch{return null;}
}
function publicCloseReviewDraft(draft,text){
  // Do not project the internal recipient binding or raw evidence objects.
  const {bindingDigest,...metadata}=draft;
  return Object.freeze({...metadata,text});
}
module.exports={createCloseReviewDraft,normalizeCloseReviewDraft,publicCloseReviewDraft};
