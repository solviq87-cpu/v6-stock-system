'use strict';

// Narrow first-version factual intake from the original close archive. No
// collector, strategy, source-review writer, approval, queue or transport.
const crypto=require('node:crypto');
const {MAX_MARKET_INSTANT,aShareCalendarDate}=require('../core/a-share-calendar');
const {assistantSchedule,assistantSubscription}=require('../core/investment-assistant-preferences');
const {buildAssistantScheduledReport}=require('../core/investment-assistant-center');
const {projectAssistantMarket}=require('./assistant-snapshot-sources');
const hash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const stamp=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const planFields=['key','day','dueAt','expiresAt','dedupeKey','mode','researchOnly','canTrade'];
const fixture=value=>value?.fixtureOnly===true;
function frozen(value){
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))frozen(child);
    Object.freeze(value);
  }
  return value;
}
function prepareScheduledCloseFacts(event,context,{readIdentity,readPreferences,readSession,readMarketRecord}={}){
  try{
    const {now,eventId,text,report}=context||{},at=event?.judgedAt;
    if(!object(event)||fixture(event)||!object(report)||fixture(report)||
        !stamp(now)||!stamp(at)||at>now||!stamp(report.dueAt)||!stamp(report.expiresAt)||
        report.key!=='close'||report.mode!=='trading-day'||report.researchOnly!==false||
        report.canTrade!==false||report.dueAt>at||now>=report.expiresAt||
        report.day!==aShareCalendarDate(at)||report.day!==aShareCalendarDate(now)||
        report.dedupeKey!=='investment-assistant:'+report.day+':close'||
        eventId!==crypto.createHash('sha256').update(report.dedupeKey).digest('hex')||
        event.eventId!==eventId||typeof text!=='string'||!text.trim()||
        Buffer.byteLength(text,'utf8')>64000||event.privacy!=='private'||
        event.authorization?.authorized!==true||event.center!=='market'||event.kind!=='summary'||
        !same(event.contentCategories,['market'])||event.originalSourcesUsed!==true||
        !Array.isArray(event.originalSourceEvidence)||event.originalSourceEvidence.length!==1||
        !Array.isArray(event.sourceRefs)||event.sourceRefs.length!==1||
        event.accountId!=null||event.canTrade!==false||event.authorizesDelivery!==false||
        [readIdentity,readPreferences,readSession,readMarketRecord].some(fn=>typeof fn!=='function'))return null;
    const identity=readIdentity(event,context),preferences=readPreferences();
    if(!identity||identity.schemaVersion!==1||typeof identity.principalId!=='string'||
        typeof identity.systemId!=='string'||!Number.isSafeInteger(identity.configRevision)||
        !stamp(identity.validFrom)||identity.validFrom>at||
        event.subscriptionMode!==preferences?.mode||
        !['custom','market-summary'].includes(preferences.mode)||
        assistantSubscription(preferences,event).matches!==true)return null;
    const session=readSession(at),currentSession=readSession(now);
    const scheduled=assistantSchedule(preferences,{now,session:currentSession}).reports
      .find(item=>planFields.every(key=>item[key]===report[key]));
    if(!scheduled||session?.calendarKnown!==true||session.openDay!==true||
        currentSession?.calendarKnown!==true||currentSession.openDay!==true)return null;
    const raw=readMarketRecord(report.day,'收盘');
    if(!raw||fixture(raw)||fixture(raw.index)||fixture(raw.index?.distribution))return null;
    const market=projectAssistantMarket([raw],{now:at});
    if(!market||market.tradeDate!==report.day||market.source!=='打板客收盘涨跌分布'||
        market.sourceFacts?.complete!==true||
        market.sourceAt>market.receivedAt||market.receivedAt>at)return null;
    // Rebuild the exact original market-only body at its original judgment
    // instant, not now. Changed facts, mixed content, and omitted coverage fail.
    const rebuilt=buildAssistantScheduledReport(report,{now:at,session,market,preferences});
    if(rebuilt.ready!==true||rebuilt.text!==text||
        !Object.keys(rebuilt.event).every(key=>same(rebuilt.event[key],event[key])))return null;
    const receipt=market.originalSourceEvidence;
    if(!digest(receipt?.fingerprint)||!same(event.originalSourceEvidence,[receipt]))return null;
    const messageId=hash(['fayo-close-rule-message-v1',eventId,at,text,receipt.fingerprint,identity.principalId]);
    const factId=hash(['fayo-close-rule-fact-v1',messageId,receipt.recordId,receipt.revision,receipt.fingerprint]);
    // A confirmed original observation is not a source-wide or independent
    // investment review. No passed review records or review IDs are created.
    const fact={id:factId,kind:'fact',status:'verified',eventId,eventVersion:1,
      observedAt:market.sourceAt,current:true,sourceKind:'market-archive',
      sourceRef:receipt.recordId+':'+receipt.revision+':'+receipt.fingerprint,
      userId:identity.principalId,assertions:{'B01.04':true}};
    const input={schemaVersion:1,message:{id:messageId,eventId,eventVersion:1,ruleIds:['B01.04'],
      purpose:'report',text,generatedAt:at,expiresAt:report.expiresAt,change:'first',
      sensitivity:'private',presentation:'historical',relatedSymbols:[]},
      factEvidence:{'B01.04':[factId]},reviews:{},
      context:{userId:identity.principalId,systemId:identity.systemId,accountId:null,authorized:true,
        relevant:true,severity:'info',enabledModules:{B01:true},channel:{visibility:'private',
          authorized:true,ownerId:identity.principalId},eventState:'active',deliveryMode:'scheduled',
        schedule:{id:report.dedupeKey,at:report.dueAt,windowEnd:report.expiresAt,
          timeZone:'Asia/Shanghai',enabled:true}}};
    return frozen({input,records:[fact]});
  }catch{return null;}
}

module.exports={prepareScheduledCloseFacts};
