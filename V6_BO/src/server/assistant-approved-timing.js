'use strict';

// Read-only intake of an explicitly approved policy in the original private
// config.json. No default values, signing, approval issuance, HTTP writes or
// notification permission. The approved record must be provisioned by the
// actual policy authority; a JSON claim is not independent source review.
const {types}=require('node:util');
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const {readPrincipalIdentity}=require('./assistant-principal-identity');
const PURPOSES=new Set(['news_digest','risk_alert','security_notice','system_alert','report']);
const FIELDS=['schemaVersion','ruleVersion','ruleSetVersion','principalId','systemId','identityRevision','policies'];
const POLICY_FIELDS=['status','approvalRef','approvedAt','validUntil','maxAgeMs'];
const stamp=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const hash=value=>typeof value==='string'&&/^sha256:[a-f0-9]{64}$/.test(value);
const plain=value=>!!value&&typeof value==='object'&&!types.isProxy(value)&&
  [Object.prototype,null].includes(Object.getPrototypeOf(value));
function ownData(value){
  if(!plain(value))return false;
  const descriptors=Object.getOwnPropertyDescriptors(value);
  return Reflect.ownKeys(descriptors).every(key=>typeof key==='string'&&
    descriptors[key].enumerable===true&&Object.hasOwn(descriptors[key],'value'));
}
function exact(value,fields){
  return ownData(value)&&Reflect.ownKeys(value).length===fields.length&&
    fields.every(key=>Object.hasOwn(value,key));
}
function readApprovedAssistantTimingPolicies(raw,{access,now,ruleVersion,ruleSetVersion}={}){
  try{
    if(!stamp(now)||!hash(ruleVersion)||typeof ruleSetVersion!=='string'||!ruleSetVersion||
        ruleSetVersion.length>160)return null;
    const identity=readPrincipalIdentity(access,{now});
    if(!identity)return null;
    // Absent config is not corruption and supplies no approved purposes.
    if(raw===undefined)return Object.freeze({});
    if(!exact(raw,FIELDS)||raw.schemaVersion!==1||raw.ruleVersion!==ruleVersion||
        raw.ruleSetVersion!==ruleSetVersion||raw.principalId!==identity.principalId||
        raw.systemId!==identity.systemId||raw.identityRevision!==identity.revision||
        !ownData(raw.policies))return null;
    const keys=Object.keys(raw.policies);
    if(keys.length>PURPOSES.size||keys.some(key=>!PURPOSES.has(key)))return null;
    const out={};
    for(const purpose of keys){
      const record=raw.policies[purpose];
      if(!exact(record,POLICY_FIELDS)||!['approved','revoked'].includes(record.status)||
          !hash(record.approvalRef)||!stamp(record.approvedAt)||!stamp(record.validUntil)||
          record.approvedAt<identity.establishedAt||record.approvedAt>now||
          record.validUntil<=record.approvedAt||
          !Number.isSafeInteger(record.maxAgeMs)||record.maxAgeMs<=0||
          record.maxAgeMs>MAX_MARKET_INSTANT)return null;
      if(record.status==='approved'&&now<record.validUntil)
        out[purpose]=Object.freeze({maxAgeMs:record.maxAgeMs});
    }
    return Object.freeze(out);
  }catch{return null;}
}
module.exports={readApprovedAssistantTimingPolicies};
