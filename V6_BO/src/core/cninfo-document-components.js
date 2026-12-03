'use strict';
// Local acquisition observations only. This namespace deliberately uses the
// original schema-1 news envelope, so rollback readers retain the whole chain.
const crypto=require('node:crypto');
const {documentKey}=require('../strategy/issuer-event-linkage');
const SOURCE='cninfo-document-components',PRIMARY='cninfo-operator-pdf',PROTOCOL='cninfo-document-components-v1';
const MAX_COMPONENTS=8,MAX_COMPONENT_BYTES=2*1024*1024,MAX_TOTAL_BYTES=16*1024*1024;
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?
 Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const fingerprint=value=>digest(JSON.stringify(canonical(value)));
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const id=value=>typeof value==='string'&&/^[A-Za-z0-9._-]{1,80}$/.test(value);
const time=value=>Number.isSafeInteger(value)&&value>=946684800000&&value<4102444800000;
const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
const keys=(value,list)=>plain(value)&&Object.keys(value).sort().join(',')===list.slice().sort().join(',');
const official=url=>typeof url==='string'&&/^https:\/\/static\.cninfo\.com\.cn\/finalpage\/\d{4}-\d{2}-\d{2}\/\d{1,32}\.pdf$/i.test(url);
const roles=['supplement','table','explanation','revision'];
function stableObservation(body){
 // A retry is a new local read, not a new acquisition version. Reuse its
 // first immutable receipt unless actual content, scope or status changed.
 return {protocol:body.protocol,primary:body.primary,components:body.components.map(({observedAt,...entry})=>entry)};
}
function validateBody(body){
 if(!keys(body,['protocol','primary','observedAt','manifestHash','components'])||body.protocol!==PROTOCOL||!time(body.observedAt)||!hash(body.manifestHash)||
    !keys(body.primary,['source','eventId','pdfSha256','bodySha256','catalogueSha256','symbol','url'])||body.primary.source!==PRIMARY||
    !/^\d{1,32}$/.test(body.primary.eventId)||!/^\d{6}$/.test(body.primary.symbol)||!official(body.primary.url)||!documentKey(body.primary.url,body.observedAt)||
    !body.primary.url.toLowerCase().endsWith('/'+body.primary.eventId+'.pdf')||
    !['pdfSha256','bodySha256','catalogueSha256'].every(k=>hash(body.primary[k]))||
    !Array.isArray(body.components)||body.components.length>MAX_COMPONENTS)throw Error('INVALID_DOCUMENT_COMPONENTS');
 const ids=new Set(),urls=new Set();let total=0;
 for(const entry of body.components){
  if(!keys(entry,['componentId','role','announcementId','url','permissionRef','expectedSha256','status','reason','sha256','bytes','contentType','typeValidation','observedAt'])||
     !id(entry.componentId)||ids.has(entry.componentId)||!roles.includes(entry.role)||!/^\d{1,32}$/.test(entry.announcementId)||
     !official(entry.url)||!documentKey(entry.url,entry.observedAt)||!entry.url.toLowerCase().endsWith('/'+entry.announcementId+'.pdf')||urls.has(entry.url)||
     entry.url===body.primary.url||!id(entry.permissionRef)||entry.expectedSha256!==null&&!hash(entry.expectedSha256)||
     !time(entry.observedAt)||entry.observedAt>body.observedAt)throw Error('INVALID_DOCUMENT_COMPONENT');
  ids.add(entry.componentId);urls.add(entry.url);
  if(entry.status==='obtained'){
   if(entry.reason!==null||!hash(entry.sha256)||entry.expectedSha256!==entry.sha256||!Number.isSafeInteger(entry.bytes)||
      entry.bytes<8||entry.bytes>MAX_COMPONENT_BYTES||entry.contentType!=='application/pdf'||entry.typeValidation!=='sandboxed-pdf-container')throw Error('INVALID_OBTAINED_COMPONENT');
   total+=entry.bytes;
  }else if(entry.status==='missing'){
   if(!['local-file-not-provided','local-file-not-found'].includes(entry.reason)||entry.sha256!==null||entry.bytes!==null||
      entry.contentType!==null||entry.typeValidation!==null)throw Error('INVALID_MISSING_COMPONENT');
  }else throw Error('INVALID_DOCUMENT_COMPONENT_STATUS');
 }
 if(total>MAX_TOTAL_BYTES||fingerprint(stableObservation(body))!==body.manifestHash)throw Error('INVALID_DOCUMENT_COMPONENT_FINGERPRINT');
 return body;
}
function parseEnvelope(input){
 if(input.source!==SOURCE)return null;
 if(input.bodyScope!=='declared-body'||input.publishedAt!==null||input.revisedAt!==null||input.securities?.length!==0||
    Object.hasOwn(input,'attachment')||Object.hasOwn(input,'firstObservedEditionRevisedAt'))throw Error('INVALID_COMPONENT_ENVELOPE');
 let body;try{body=JSON.parse(input.body);}catch{throw Error('INVALID_DOCUMENT_COMPONENTS_JSON');}
 validateBody(body);
 if(input.eventId!==body.primary.eventId||input.url!==body.primary.url||input.sourceRevisionId!==body.manifestHash||
    body.observedAt>input.receivedAt)throw Error('DOCUMENT_COMPONENT_SOURCE_MISMATCH');
 return body;
}
function matchesPrimary(body,evidence){
 const p=body.primary;
 return evidence?.source===PRIMARY&&evidence.eventId===p.eventId&&evidence.sourceRevisionId===p.pdfSha256&&
  evidence.bodyHash===p.bodySha256&&evidence.attachment?.catalogueSha256===p.catalogueSha256&&evidence.url===p.url&&
  evidence.securities?.length===1&&evidence.securities[0]===p.symbol&&evidence.bodyScope==='pdf-text-layer';
}
function checkParent(index,evidence){
 const body=parseEnvelope(evidence);if(!body)return;
 const parent=index.get(JSON.stringify([PRIMARY,body.primary.eventId]))?.last;
 if(!parent||parent.evidence.kind==='retracted'||!matchesPrimary(body,parent.evidence))throw Error('DOCUMENT_COMPONENT_PARENT_NOT_CURRENT');
}
function projectDocumentComponents(row,visible,{asOf}){
 const base={schemaVersion:1,status:'unknown',scope:'operator-declared-components-only',completeSetCertified:false,
  semanticContentsVerified:false,parentRelationIndependentlyVerified:false,canTrade:false,canTrain:false,canNotify:false};
 if(!row.current||row.associated===false||row.evidence.kind==='retracted')return {...base,reason:'primary-not-current-or-associated',components:[]};
 const latest=visible.filter(e=>e.evidence.source===SOURCE&&e.evidence.eventId===row.evidence.eventId).at(-1);
 if(!latest)return {...base,reason:'no-component-observation',components:[]};
 const body=parseEnvelope(latest.evidence);
 if(latest.evidence.kind==='retracted'||latest.recordedAt>asOf||body.observedAt>asOf||!matchesPrimary(body,row.evidence))
  return {...base,reason:'component-observation-not-applicable',components:[]};
 const obtained=body.components.filter(c=>c.status==='obtained').length,declared=body.components.length;
 return {...base,status:!declared?'unknown':obtained===declared?'obtained-within-declared-scope':'partial',
  reason:!declared?'no-components-declared':obtained===declared?'declared-files-acquired-not-complete-set-certification':'declared-files-missing',
  evidenceEventHash:latest.eventHash,manifestHash:body.manifestHash,observedAt:body.observedAt,recordedAt:latest.recordedAt,
  primary:body.primary,counts:{declared,obtained,missing:declared-obtained},components:body.components};
}
module.exports={SOURCE,PRIMARY,PROTOCOL,MAX_COMPONENTS,MAX_COMPONENT_BYTES,MAX_TOTAL_BYTES,digest,fingerprint,stableObservation,validateBody,parseEnvelope,matchesPrimary,checkParent,projectDocumentComponents};
