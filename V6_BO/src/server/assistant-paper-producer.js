'use strict';

// Bind the original paper-account receipt to committed fills. This is a
// read-only producer boundary, not a trade permission or a catalog approval.
const {createHash}=require('node:crypto');
const {fillEvidenceOf,executionTimeOf}=require('../core/paper-fill-evidence');
const {readAssistantPreferences,assistantSubscription}=require('../core/investment-assistant-preferences');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const instant=value=>Number.isSafeInteger(value)&&value>0&&value<=8e15;
function synchronous(value){
  if(value&&typeof value.then==='function'){Promise.resolve(value).catch(()=>{});return false;}
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
function freeze(value){if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
const atLabel=at=>new Date(at+8*3600000).toISOString().slice(0,19).replace('T',' ');

function createPaperDigestProducer({readBook,preferences,isPrimary,now=Date.now}={}){
  if([readBook,preferences,isPrimary,now].some(value=>typeof value!=='function'))throw Error('paper receipt readers required');
  const known=new WeakMap();
  function account(key){
    if(!['pool','pre'].includes(key))throw Error('unknown original account');
    const loaded=readBook(key),book=loaded?.book;
    if(!synchronous(loaded)||!synchronous(book)||book.schemaVersion!==1||book.paperOnly!==true||book.brokerConnected!==false||
      !Number.isSafeInteger(book.revision)||book.revision<1||!digest(book.fingerprint)||
      !synchronous(book.reconciliationOpening)||!Array.isArray(book.account?.events))throw Error('original account unavailable');
    return loaded;
  }
  function selected(requireConfigured=false){
    const raw=preferences();
    // No saved assistant record preserves the original user's subscription.
    // An explicit saved off switch must not silently fall back to legacy on.
    if(raw===undefined)return {configured:false,matches:!requireConfigured};
    if(!synchronous(raw))return {configured:true,matches:false};
    const p=readAssistantPreferences(raw);
    return {configured:true,matches:assistantSubscription(p,{center:'portfolio',kind:'summary',codes:[],contentCategories:['portfolio'],
      authorization:{authorized:true,allowHoldings:true}}).matches===true};
  }
  function capture(text,input){
    try{
      const at=now();
      if(!instant(at)||isPrimary()!==true||typeof text!=='string'||!text.trim()||text.length>32000||
        !synchronous(input)||!['buy','sell'].includes(input.side)||!Array.isArray(input.codes)||
        !input.codes.length||input.codes.length>256||new Set(input.codes).size!==input.codes.length||
        input.codes.some(code=>typeof code!=='string'||!/^\d{6}$/.test(code)))return null;
      const subscription=selected();if(!subscription.matches)return null;
      const {book,expectedRevision}=account(input.accountKey);
      if(expectedRevision!==book.revision)return null;
      const events=book.account.events.filter(row=>row.accountRevision===book.revision&&row.side===input.side&&input.codes.includes(row.symbol));
      if(!events.length||events.length>256||new Set(events.map(row=>row.eventId)).size!==events.length||
        input.codes.some(code=>!events.some(row=>row.symbol===code)))return null;
      const refs=events.map(row=>{
        const evidence=fillEvidenceOf(row),executedAt=executionTimeOf(row);
        if(!evidence||!instant(executedAt)||executedAt>at||typeof row.eventId!=='string'||!row.eventId||
          typeof row.orderId!=='string'||!row.orderId)throw Error('original fill unavailable');
        return {eventId:row.eventId,orderId:row.orderId,code:row.symbol,side:row.side,executedAt,
          quoteAt:evidence.quoteAt,receivedAt:evidence.receivedAt,provider:evidence.provider,
          eventFingerprint:hash(row),fillEvidenceFingerprint:evidence.fingerprint};
      });
      const times=refs.map(row=>row.executedAt),first=Math.min(...times),last=Math.max(...times);
      const body=text+'\n  成交时间：'+atLabel(first)+(last===first?'':' 至 '+atLabel(last))+' 北京时间（模拟盘成交记录）';
      const binding={accountKey:input.accountKey,generation:hash(book.reconciliationOpening),revision:book.revision,configured:subscription.configured,
        refs,textDigest:hash(body)};
      const envelope=freeze({schemaVersion:1,producer:'paper-digest',eventId:hash(binding),
        accountKey:input.accountKey,accountGeneration:binding.generation,revision:book.revision,
        capturedAt:at,sourceAt:first,refs,text:body,canTrade:false,catalogApproved:false});
      known.set(envelope,binding);return envelope;
    }catch{return null;}
  }
  function review(envelope){
    const deny=(code,why)=>({ok:false,code,why});
    try{
      const binding=known.get(envelope),at=now();
      if(!binding||!instant(at)||at<envelope.capturedAt||hash(envelope.text)!==binding.textDigest)
        return deny('PAPER_RECEIPT_BINDING_UNAVAILABLE','模拟盘原成交通知无法核验');
      if(isPrimary()!==true)return deny('PAPER_RECEIPT_NOT_PRIMARY','当前实例不允许发送模拟盘通知');
      if(!selected(binding.configured).matches)return deny('PAPER_RECEIPT_SUBSCRIPTION_CHANGED','组合推送设置已关闭或范围不匹配');
      const {book}=account(binding.accountKey);
      if(book.revision<binding.revision||hash(book.reconciliationOpening)!==binding.generation)
        return deny('PAPER_RECEIPT_ACCOUNT_CHANGED','模拟盘账户已重置或原记录已变化');
      for(const ref of binding.refs){
        const found=book.account.events.filter(row=>row.eventId===ref.eventId);
        if(found.length!==1||hash(found[0])!==ref.eventFingerprint||
          fillEvidenceOf(found[0])?.fingerprint!==ref.fillEvidenceFingerprint)
          return deny('PAPER_RECEIPT_EVENT_CHANGED','模拟盘原成交记录已变化');
      }
      return {ok:true};
    }catch{return deny('PAPER_RECEIPT_ACCOUNT_UNAVAILABLE','模拟盘原成交记录无法读取');}
  }
  return {capture,review};
}
module.exports={createPaperDigestProducer};
