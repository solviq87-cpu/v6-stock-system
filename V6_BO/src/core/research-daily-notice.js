'use strict';
// Content preparation for the existing review producer. These pure functions
// neither approve a message nor own a queue, message identity or receipt store.
const {createHash}=require('node:crypto');
const {canonical,digest,FLAGS}=require('./research-workspace-store');
const {buildDailyConclusion,renderDailyConclusion}=require('./research-daily-conclusion');
const {buildMarketSectorStockLinkage}=require('./market-sector-stock-linkage');
const {enrichMarketLinkageHistory}=require('./market-linkage-history');
const {researchInstant}=require('./observed-market-timing');
const MODE='daily-research-review-attachment';
const MAX_ATTACHMENT_BYTES=128*1024,MAX_REPORT_BYTES=256*1024;
const CATEGORIES=['market','sector','stock','portfolio','research','operations','news','security'];
const PENDING=['ORIGINAL_RULE_ADMISSION_REQUIRED','ORIGINAL_SOURCE_REVIEW_REQUIRED',
 'ORIGINAL_SUBSCRIPTION_RECHECK_REQUIRED','ORIGINAL_MESSAGE_RECEIPT_REQUIRED'];
const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const stamp=x=>Number.isSafeInteger(x)&&x>0&&researchInstant(x)!==null;
const day=x=>new Date(x+28800000).toISOString().slice(0,10);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const bodyDigest=text=>createHash('sha256').update(text,'utf8').digest('hex');
const uniq=values=>[...new Set(values)];
const authority={...FLAGS,authorizesDelivery:false};
function freeze(value){if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
function clone(value,maxBytes){const out=canonical(value);if(Buffer.byteLength(JSON.stringify(out))>maxBytes)throw Error('content-capacity');return out;}
const delivery=()=>({status:'awaiting-original-admission',messageId:null,sourceMessageId:null,
 originalMessageLinked:false,gatewayAccepted:false,receiverConfirmed:false,reasonCodes:PENDING.slice()});
function unavailable(reason,dataDay=null){return freeze({schemaVersion:1,mode:MODE,status:'unavailable',reasonCodes:[reason],
 dataDay,text:null,textDigest:null,fingerprint:null,source:null,codes:[],contentCategories:[],delivery:delivery(),...authority});}
function originalEvent(event,kind,id,sourceAt,cutoff,expectedDay){
 if(!plain(event)||event.kind!==kind||event.hash!==id||!hash(id)||!plain(event.data)||
  !stamp(sourceAt)||event.data.asOf!==sourceAt||!stamp(event.recordedAt)||sourceAt>event.recordedAt||event.recordedAt>cutoff||
  day(sourceAt)!==expectedDay||kind==='analysis'&&event.data.tradeDate!==expectedDay)return null;
 // appendEvent returns a transient `reused` indicator; it is not part of the
 // stored event. Everything else, including original data and clocks, is bound.
 try{
  const {hash:eventHash,reused,...body}=event;
  if(reused!==undefined&&typeof reused!=='boolean'||event.schemaVersion!==1||
   Object.entries(FLAGS).some(([key,value])=>event[key]!==value)||digest(body)!==eventHash||
   event.inputHash!==digest({kind:event.kind,data:event.data}))return null;
 }catch{return null;}
 return {kind,id,sourceAsOf:sourceAt,recordedAt:event.recordedAt,tradeDate:expectedDay};
}
function buildDailyResearchAttachment(summary,{now=Date.now(),screenEvent,analysisEvent,projectionEvents,historical=false}={}){
 let s;
 try{s=clone(summary,MAX_REPORT_BYTES);}catch{return unavailable('RESEARCH_SUMMARY_INVALID');}
 if(!plain(s)||s.schemaVersion!==1||s.mode!=='frozen-daily-research-conclusion'||
  Object.entries(FLAGS).some(([key,value])=>s[key]!==value)||s.delivery?.messageId!==null||
  !stamp(now)||!stamp(s.asOf)||s.asOf>now||!validDate(s.viewDate)||s.viewDate!==day(s.asOf))return unavailable('RESEARCH_SUMMARY_INVALID');
 const dataDay=s.viewDate.replaceAll('-','');
 if(historical||s.viewDate!==day(now))return unavailable('HISTORICAL_RESEARCH_VIEW',dataDay);
 if(!plain(s.market)||!plain(s.risks)||!plain(s.changes)||!plain(s.changes.screen)||!plain(s.coverage)||
  !Array.isArray(s.priority)||s.priority.length>10||!Array.isArray(s.watch)||s.watch.length>20||
  !Array.isArray(s.directions)||s.directions.length>5||!Array.isArray(s.risks.rows)||!Array.isArray(s.dispositions)||
  !Array.isArray(s.changes.screen.rows)||!Array.isArray(s.limitations))return unavailable('RESEARCH_SUMMARY_INCOMPLETE',dataDay);
 if(s.sourceScreenId===null&&s.sourceRunId===null)return unavailable('ORIGINAL_RESEARCH_SOURCE_MISSING',dataDay);
 const screen=s.sourceScreenId===null?null:originalEvent(screenEvent,'screen',s.sourceScreenId,s.sourceScreenAsOf,s.asOf,s.viewDate);
 const analysis=s.sourceRunId===null?null:originalEvent(analysisEvent,'analysis',s.sourceRunId,s.market.sourceAsOf,s.asOf,s.viewDate);
 if(s.sourceScreenId!==null&&!screen||s.sourceRunId!==null&&!analysis||
  s.market.sourceRunId!==s.sourceRunId||analysis&&s.market.tradeDate!==s.viewDate)return unavailable('ORIGINAL_RESEARCH_SOURCE_MISMATCH',dataDay);
 // Bind directions and changes to the same original read scope, not a
 // caller-authored summary. The workspace supplies its existing bounded
 // numerical archive. No new read, scan, fetch or delivery authority.
 try{
  const input=projectionEvents===undefined?[screen&&screenEvent,analysis&&analysisEvent].filter(Boolean):projectionEvents;
  if(!Array.isArray(input)||input.length>2000)return unavailable('ORIGINAL_RESEARCH_PROJECTION_MISMATCH',dataDay);
  const originals=input.filter(e=>e&&['screen','analysis'].includes(e.kind)&&stamp(e.recordedAt)&&e.recordedAt<=s.asOf);
  if(new Set(originals.map(e=>e.hash)).size!==originals.length||originals.some(e=>!stamp(e.data?.asOf)||
    !originalEvent(e,e.kind,e.hash,e.data.asOf,s.asOf,day(e.data.asOf)))||
    screen&&!originals.some(e=>e.hash===screen.id)||analysis&&!originals.some(e=>e.hash===analysis.id))
   return unavailable('ORIGINAL_RESEARCH_PROJECTION_MISMATCH',dataDay);
  const selected=analysis&&originals.find(e=>e.hash===analysis.id),chosen=screen&&originals.find(e=>e.hash===screen.id);
  const linkage=selected?enrichMarketLinkageHistory(buildMarketSectorStockLinkage(originals,{selectedEvent:selected,asOf:s.asOf}),
   originals,{selectedEvent:selected,asOf:s.asOf}):null;
  const expected=buildDailyConclusion(originals,{screenEvent:chosen,selectedEvent:selected,marketLinkage:linkage,asOf:s.asOf,
   priorityLimit:s.coverage.priorityLimit,watchLimit:s.coverage.watchLimit});
  if(['priority','watch','coverage','dispositions','market','directions','changes','risks','noOpportunityReason','limitations','delivery']
   .some(key=>digest(s[key])!==digest(expected[key])))return unavailable('ORIGINAL_RESEARCH_PROJECTION_MISMATCH',dataDay);
 }catch{return unavailable('ORIGINAL_RESEARCH_PROJECTION_MISMATCH',dataDay);}
 const candidates=[...s.priority,...s.watch];
 if(candidates.some(row=>!plain(row)||!/^\d{6}$/.test(row.symbol||'')||!screen||row.sourceScreenId!==screen.id||
  !stamp(row.sourceAsOf)||row.sourceAsOf>screen.sourceAsOf||day(row.sourceAsOf)!==s.viewDate||
  row.recordedAt!==screen.recordedAt||row.current!==true||row.expired!==false||
  row.expiresAt!==null&&(!stamp(row.expiresAt)||row.expiresAt<=now)||
  row.signalId!==null&&(typeof row.signalId!=='string'||!row.signalId.trim()||row.signalId.length>160)||
  ['satisfied','waiting','counterEvidence','invalidation','evidenceReferences','reasons'].some(key=>!Array.isArray(row[key]))))
  return unavailable('RESEARCH_CANDIDATE_TIME_OR_IDENTITY_INVALID',dataDay);
 let text;
 try{text=renderDailyConclusion(s);}catch{return unavailable('RESEARCH_BODY_UNAVAILABLE',dataDay);}
 if(!text||Buffer.byteLength(text)>16*1024)return unavailable('RESEARCH_BODY_CAPACITY',dataDay);
 // Classify every visible stock code, including watch/risk/changes prose. The
 // full source also retains original candidate references; none grant priority.
 const visibleCodes=[...text.matchAll(/(?<![A-Za-z0-9])\d{6}(?![A-Za-z0-9])/g)].map(m=>m[0]);
 const codes=uniq([...candidates.map(row=>row.symbol),...s.changes.screen.rows.map(row=>row?.symbol).filter(code=>/^\d{6}$/.test(code||'')),...visibleCodes]).sort();
 const contentCategories=['market',...(s.directions.length||candidates.some(row=>row.sector?.name)?['sector']:[]),
  ...(codes.length||s.coverage.input>0?['stock']:[]),'research'];
 const source={screen,analysis,market:s.market,directions:s.directions,priority:s.priority,watch:s.watch,
  risks:s.risks,changes:s.changes,coverage:s.coverage,noOpportunityReason:s.noOpportunityReason,
  dispositionDigest:digest(s.dispositions),limitations:s.limitations,
  originalSignalIds:uniq(candidates.map(row=>row.signalId).filter(value=>typeof value==='string'&&value.trim())).sort()};
 const value={schemaVersion:1,mode:MODE,status:'prepared',reasonCodes:PENDING.slice(),dataDay,text,textDigest:bodyDigest(text),
  source,codes,contentCategories,delivery:delivery(),...authority};
 try{return freeze({...clone(value,MAX_ATTACHMENT_BYTES),fingerprint:digest(value)});}
 catch{return unavailable('RESEARCH_ATTACHMENT_CAPACITY',dataDay);}
}
function inspectAttachment(raw,now){
 try{
  const a=clone(raw,MAX_ATTACHMENT_BYTES),{fingerprint,...value}=a;
  if(!plain(a)||a.schemaVersion!==1||a.mode!==MODE||a.status!=='prepared'||!hash(fingerprint)||digest(value)!==fingerprint||
   Object.entries(authority).some(([key,v])=>a[key]!==v)||digest(a.delivery)!==digest(delivery())||digest(a.reasonCodes)!==digest(PENDING)||
   !stamp(now)||a.dataDay!==day(now).replaceAll('-','')||!a.text||bodyDigest(a.text)!==a.textDigest||
   !Array.isArray(a.contentCategories)||!a.contentCategories.includes('research')||a.contentCategories.some(x=>!CATEGORIES.includes(x))||
   !Array.isArray(a.codes)||a.codes.some(x=>!/^\d{6}$/.test(x))||a.codes.length&&!a.contentCategories.includes('stock')||
   !plain(a.source)||!Array.isArray(a.source.priority)||!Array.isArray(a.source.watch))return null;
  for(const source of [a.source.screen,a.source.analysis])if(source!==null&&(!plain(source)||!hash(source.id)||
    !stamp(source.sourceAsOf)||!stamp(source.recordedAt)||source.sourceAsOf>source.recordedAt||source.recordedAt>now||
    day(source.sourceAsOf).replaceAll('-','')!==a.dataDay))return null;
  if(!a.source.screen&&!a.source.analysis||[...a.source.priority,...a.source.watch].some(row=>row.expiresAt!==null&&(!stamp(row.expiresAt)||row.expiresAt<=now)))return null;
  return a;
 }catch{return null;}
}
function composeDailyResearchReview(report,attachment,{now=Date.now()}={}){
 let original;
 try{original=clone(report,MAX_REPORT_BYTES);}catch{original=null;}
 const reject=reason=>freeze({ok:false,status:'not-composed',reasonCodes:[reason],report:original,
  textDigest:null,fingerprint:null,delivery:delivery(),...authority});
 if(!plain(original)||typeof original.text!=='string'||!original.text.trim()||!plain(original.source)||!plain(original.source.review)||
  !/^\d{8}$/.test(original.source.review.date||'')||!validDate(original.source.review.date.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'))||
  !Array.isArray(original.source.review.items)||!Array.isArray(original.contentCategories)||!original.contentCategories.length||
  original.contentCategories.some(x=>!CATEGORIES.includes(x))||original.messageId!=null||original.sourceMessageId!=null||
  original.canNotify===true||original.canTrade===true||original.authorizesDelivery===true||original.approved===true||
  original.pushPolicy!=null||original.sourcePolicy!=null)return reject('ORIGINAL_REVIEW_ENVELOPE_INVALID');
 if(Object.hasOwn(original.source,'dailyResearchNotice'))return reject('ORIGINAL_REVIEW_ALREADY_COMPOSED');
 const a=inspectAttachment(attachment,now);
 if(!a)return reject('RESEARCH_ATTACHMENT_UNAVAILABLE_OR_CHANGED');
 if(original.source.review.date!==a.dataDay)return reject('ORIGINAL_REVIEW_RESEARCH_DAY_MISMATCH');
 const text=original.text+'\n\n'+a.text,textDigest=bodyDigest(text);
 const merged={...original,text,contentCategories:uniq([...original.contentCategories,...a.contentCategories]),
  source:{...original.source,dailyResearchNotice:{...a,originalReportFingerprint:digest(original),
   originalTextDigest:bodyDigest(original.text),composedTextDigest:textDigest}}};
 try{return freeze({ok:true,status:'composed-awaiting-original-admission',reasonCodes:PENDING.slice(),
  report:clone(merged,MAX_REPORT_BYTES),textDigest,fingerprint:digest(merged),delivery:delivery(),...authority});}
 catch{return reject('COMPOSED_REVIEW_CAPACITY');}
}
module.exports={buildDailyResearchAttachment,composeDailyResearchReview};
