'use strict';

// Stable, non-secret identity for the original single-account service. Reads
// never enroll a principal. Only an already-verified native identity flow may
// prepare a value for the original access/config writers to commit atomically.
const crypto=require('node:crypto');
const {types}=require('node:util');
const {MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const ACTIONS=new Set(['initial-setup','change-password','reset-password','private-channel-confirm']);
const IDENTITY_FIELDS=['schemaVersion','principalId','systemId','revision','establishedAt','establishedBy'];
const BINDING_FIELDS=['schemaVersion','principalId','systemId','identityRevision','channelRevision','channelDigest','verifiedAt'];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const time=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const positive=value=>Number.isSafeInteger(value)&&value>=1;
const object=value=>!!value&&typeof value==='object'&&!types.isProxy(value)&&
  [Object.prototype,null].includes(Object.getPrototypeOf(value));
function exact(value,fields){
  if(!object(value)||Reflect.ownKeys(value).length!==fields.length)return false;
  const descriptors=Object.getOwnPropertyDescriptors(value);
  return fields.every(key=>Object.hasOwn(descriptors,key)&&descriptors[key].enumerable===true&&
    Object.hasOwn(descriptors[key],'value'));
}
const identifier=(value,prefix)=>typeof value==='string'&&value.startsWith(prefix)&&UUID.test(value.slice(prefix.length));
function failure(code){return Object.assign(Error(code),{code});}
function identityValue(value,{now}={}){
  if(!exact(value,IDENTITY_FIELDS)||value.schemaVersion!==1||
    !identifier(value.principalId,'principal-')||!identifier(value.systemId,'system-')||
    !positive(value.revision)||!time(value.establishedAt)||!ACTIONS.has(value.establishedBy))
    throw failure('ASSISTANT_IDENTITY_INVALID');
  if(now!==undefined&&(!time(now)||value.establishedAt>now))throw failure('ASSISTANT_IDENTITY_NOT_YET_VALID');
  return Object.freeze(Object.fromEntries(IDENTITY_FIELDS.map(key=>[key,value[key]])));
}
function readPrincipalIdentity(access,{now}={}){
  if(access==null)return null;
  if(!object(access))throw failure('ASSISTANT_IDENTITY_INVALID');
  const descriptor=Object.getOwnPropertyDescriptor(access,'identity');
  if(!descriptor)return null;
  if(!descriptor.enumerable||!Object.hasOwn(descriptor,'value'))throw failure('ASSISTANT_IDENTITY_INVALID');
  // Null, malformed or partial established identities must not be silently
  // replaced: regeneration would detach the original delivery history.
  return identityValue(descriptor.value,{now});
}
function verified(verify){
  try{
    if(typeof verify!=='function')return false;
    const result=verify();
    if(result&&typeof result.then==='function'){Promise.resolve(result).catch(()=>{});return false;}
    return result===true;
  }catch{return false;}
}
function preparePrincipalIdentity(access,{verifiedAction,verifiedAt,verify,randomUUID=crypto.randomUUID}={}){
  const existing=readPrincipalIdentity(access,{now:verifiedAt});
  if(!ACTIONS.has(verifiedAction)||!time(verifiedAt)||!verified(verify))
    throw failure('ASSISTANT_IDENTITY_VERIFICATION_REQUIRED');
  const before=JSON.stringify(existing);
  let identity=existing;
  if(!identity){
    if(typeof randomUUID!=='function')throw failure('ASSISTANT_IDENTITY_RANDOMNESS_UNAVAILABLE');
    let principal,system;
    try{principal=randomUUID();system=randomUUID();}catch{throw failure('ASSISTANT_IDENTITY_RANDOMNESS_UNAVAILABLE');}
    if(typeof principal!=='string'||typeof system!=='string'||!UUID.test(principal)||!UUID.test(system)||principal===system)
      throw failure('ASSISTANT_IDENTITY_RANDOMNESS_UNAVAILABLE');
    identity=identityValue({schemaVersion:1,principalId:'principal-'+principal,systemId:'system-'+system,
      revision:1,establishedAt:verifiedAt,establishedBy:verifiedAction},{now:verifiedAt});
  }
  if(!verified(verify)||JSON.stringify(readPrincipalIdentity(access,{now:verifiedAt}))!==before)
    throw failure('ASSISTANT_IDENTITY_AUTHORITY_CHANGED');
  return Object.freeze({identity,created:existing===null});
}
function channelDigest(channelId){
  if(typeof channelId!=='string'||!/^[-\w]{8,128}$/.test(channelId))
    throw failure('PRIVATE_OWNER_CHANNEL_INVALID');
  // This digest only detects a change of the verified recipient. It is never
  // a user/system ID and includes neither the signing secret nor a webhook URL.
  return crypto.createHash('sha256').update('fayo-private-channel-v1\0'+channelId).digest('hex');
}
function bindingValue(value){
  if(!exact(value,BINDING_FIELDS)||value.schemaVersion!==1||
    !identifier(value.principalId,'principal-')||!identifier(value.systemId,'system-')||
    !positive(value.identityRevision)||!positive(value.channelRevision)||!time(value.verifiedAt)||
    typeof value.channelDigest!=='string'||!/^[a-f0-9]{64}$/.test(value.channelDigest))
    throw failure('PRIVATE_OWNER_BINDING_INVALID');
  return Object.freeze(Object.fromEntries(BINDING_FIELDS.map(key=>[key,value[key]])));
}
function preparePrivateChannelOwnerBinding(identity,{channelId,channelRevision,verifiedAt,verify}={}){
  const principal=identityValue(identity,{now:verifiedAt}),recipient=channelDigest(channelId);
  if(!positive(channelRevision)||!time(verifiedAt)||!verified(verify))
    throw failure('PRIVATE_OWNER_VERIFICATION_REQUIRED');
  const binding=bindingValue({schemaVersion:1,principalId:principal.principalId,systemId:principal.systemId,
    identityRevision:principal.revision,channelRevision,channelDigest:recipient,verifiedAt});
  if(!verified(verify)||JSON.stringify(identityValue(identity,{now:verifiedAt}))!==JSON.stringify(principal))
    throw failure('PRIVATE_OWNER_AUTHORITY_CHANGED');
  return binding;
}
function verifyPrivateChannelOwnerBinding(binding,identity,{channelId,channelRevision,now,eventAt}={}){
  const denied=code=>Object.freeze({ok:false,code});
  if(binding==null||identity==null)return denied('PRIVATE_OWNER_BINDING_UNAVAILABLE');
  try{
    const principal=identityValue(identity,{now}),current=bindingValue(binding),recipient=channelDigest(channelId);
    if(!positive(channelRevision)||!time(now)||current.verifiedAt>now||current.verifiedAt<principal.establishedAt)
      return denied('PRIVATE_OWNER_BINDING_TIME_OR_REVISION_INVALID');
    if(current.principalId!==principal.principalId||current.systemId!==principal.systemId||
      current.identityRevision!==principal.revision||current.channelRevision!==channelRevision||current.channelDigest!==recipient)
      return denied('PRIVATE_OWNER_BINDING_CHANGED');
    const validFrom=Math.max(principal.establishedAt,current.verifiedAt);
    if(eventAt!==undefined&&(!time(eventAt)||eventAt<validFrom||eventAt>now))
      return denied('PRIVATE_OWNER_HISTORICAL_SCOPE_UNAVAILABLE');
    return Object.freeze({ok:true,binding:current,validFrom});
  }catch(error){return denied(error?.code||'PRIVATE_OWNER_BINDING_UNAVAILABLE');}
}

module.exports={readPrincipalIdentity,preparePrincipalIdentity,
  preparePrivateChannelOwnerBinding,verifyPrivateChannelOwnerBinding};
