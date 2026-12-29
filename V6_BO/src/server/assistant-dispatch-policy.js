'use strict';

const crypto=require('node:crypto');
const {MAX_MARKET_INSTANT,aShareCalendarDate}=require('../core/a-share-calendar');
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const stamp=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const safeCode=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:/-]{1,180}$/.test(value);
const deliveryChanges=new Set(['first','update','escalated','resolved','correction','retraction','reopened']);
const deliveryScopeFields=['schemaVersion','userId','accountId','eventVersion','change'];
const sourceKinds=new Set(['market','sector','stock','portfolio','research','operations','auction','news']);
function frozen(value){
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))frozen(child);
    Object.freeze(value);
  }
  return value;
}

function sourcePolicy(value,parent,now){
  if(!value||value.schemaVersion!==1||!digest(value.messageId)||value.eventId!==parent.eventId||
      typeof value.category!=='string'||!new RegExp('^'+parent.category+'\\d{2}$').test(value.category)||
      value.priority!==parent.priority||value.privateChannel!==true||!stamp(value.generatedAt)||value.generatedAt>now||
      value.expiresAt!==parent.expiresAt||typeof value.urgent!=='boolean'||typeof value.bypassOrdinaryQuota!=='boolean'||
      !['info','warning','critical'].includes(value.severity)||!safeCode(value.phase)||!safeCode(value.purpose)||
      !safeCode(value.sensitiveKind)||!(value.eventVersion===null||safeCode(value.eventVersion)||
        Number.isSafeInteger(value.eventVersion)&&value.eventVersion>=0))return null;
  // Preserve only the original producer's documented scalar contract. Never
  // copy an opaque extension, payload, webhook or diagnostic text into logs.
  return Object.fromEntries(['schemaVersion','messageId','category','priority','generatedAt','expiresAt','eventId',
    'eventVersion','phase','severity','privateChannel','sensitiveKind','bypassOrdinaryQuota','urgent','purpose'].map(key=>[key,value[key]]));
}
function normalizeAssistantDeliveryScope(value,original){
  if(!value||typeof value!=='object'||Array.isArray(value)||
      ![Object.prototype,null].includes(Object.getPrototypeOf(value))||
      Reflect.ownKeys(value).length!==deliveryScopeFields.length||
      deliveryScopeFields.some(key=>{
        const descriptor=Object.getOwnPropertyDescriptor(value,key);
        return !descriptor||!Object.hasOwn(descriptor,'value')||!descriptor.enumerable;
      })||value.schemaVersion!==1||!safeCode(value.userId)||
      !(value.accountId===null||safeCode(value.accountId))||
      !Number.isSafeInteger(value.eventVersion)||value.eventVersion<1||
      !deliveryChanges.has(value.change)||!original||
      value.eventVersion!==original.eventVersion||value.change!==original.phase)return null;
  return frozen(Object.fromEntries(deliveryScopeFields.map(key=>[key,value[key]])));
}
function safePolicy(value,eventId,now){
  if(!value||typeof value!=='object'||Array.isArray(value)||
      value.diagnosticOnly===true||
      !['allow','deny','unknown'].includes(value.decision)||!safeCode(value.ruleVersion)||
      value.eventId!==eventId||!['A','B','C'].includes(value.category)||
      !['P0','P1','P2','P3'].includes(value.priority)||!stamp(value.expiresAt)||
      value.expiresAt<=now||!['private','public'].includes(value.privacy)||
      !Array.isArray(value.reasonCodes)||value.reasonCodes.length>32||value.reasonCodes.some(code=>!safeCode(code)))return null;
  let original;
  if(value.sourcePolicy!==undefined){original=sourcePolicy(value.sourcePolicy,value,now);if(!original)return null;}
  let deliveryScope;
  if(value.deliveryScope!==undefined){
    deliveryScope=normalizeAssistantDeliveryScope(value.deliveryScope,original);
    if(!deliveryScope)return null;
  }
  // A catalog-approved message carries the same owner/account throughout the
  // journal and dispatch. Older unscoped records remain readable for duplicate
  // protection, but cannot be projected into the catalog as trusted history.
  if(value.sourceKind==='repository-rule-catalog'&&!deliveryScope)return null;
  if(value.reviewDigest!==undefined&&!digest(value.reviewDigest))return null;
  if(value.ruleSetVersion!==undefined&&!safeCode(value.ruleSetVersion))return null;
  return frozen({decision:value.decision,ruleVersion:value.ruleVersion,eventId,category:value.category,
    priority:value.priority,expiresAt:value.expiresAt,privacy:value.privacy,reasonCodes:value.reasonCodes.slice(),
    ...(original?{sourcePolicy:original,sourceMessageId:original.messageId,categoryCode:original.category}:{}),
    ...(deliveryScope?{deliveryScope}:{}),
    ...(value.reviewDigest!==undefined?{reviewDigest:value.reviewDigest}:{}),
    ...(value.ruleSetVersion!==undefined?{ruleSetVersion:value.ruleSetVersion}:{}),
    ...(safeCode(value.sourceKind)?{sourceKind:value.sourceKind}:{})});
}
function normalizeAssistantDispatchSourceRefs(raw,at){
  if(!stamp(at)||!Array.isArray(raw)||raw.length>64)return null;
  const output=[];
  for(const item of raw){
    if(typeof item==='string'){
      if(!item.trim()||item.length>1024)return null;
      output.push(digest(item)?item:hash(item));continue;
    }
    if(!item||typeof item!=='object'||Array.isArray(item)||
        ![Object.prototype,null].includes(Object.getPrototypeOf(item)))return null;
    const original=Object.hasOwn(item,'source');
    const keys=['kind',original?'source':'sourceId','sourceAt','receivedAt','tradeDate'];
    if(Object.keys(item).length!==keys.length||Object.keys(item).some(key=>!keys.includes(key))||
        !sourceKinds.has(item.kind)||!stamp(item.sourceAt)||!stamp(item.receivedAt)||
        item.sourceAt>item.receivedAt||item.receivedAt>at||item.tradeDate!==aShareCalendarDate(item.sourceAt))return null;
    if(original?(typeof item.source!=='string'||!item.source.trim()||item.source.length>160):!digest(item.sourceId))return null;
    output.push({kind:item.kind,sourceId:original?hash(item.source.trim()):item.sourceId,
      sourceAt:item.sourceAt,receivedAt:item.receivedAt,tradeDate:item.tradeDate});
  }
  return frozen(output);
}
module.exports={hash,stamp,digest,safeCode,frozen,safePolicy,normalizeAssistantDeliveryScope,normalizeAssistantDispatchSourceRefs,normalizeAssistantDispatchPolicy:safePolicy};
