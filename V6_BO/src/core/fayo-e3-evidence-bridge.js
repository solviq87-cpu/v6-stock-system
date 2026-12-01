'use strict';
// E1 owns supply selection, grading and invalidation. E3 only projects the
// actual CNINFO metadata bytes; no body, trading, or acquisition permission.
const {prepareCninfoEvidence}=require('./fayo-e3-cninfo-intake');
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,dispatchAllowed:false,operatingFactConfirmed:false});
const token=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(x);
const stamp=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
function disclosureTitleDemand({code,id,maxAgeMs,minimumGroups=2}={}){
 if(typeof code!=='string'||!/^\d{6}$/.test(code)||typeof id!=='string'||!/^\d{1,30}$/.test(id)||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<=0||!Number.isSafeInteger(minimumGroups)||minimumGroups<2||minimumGroups>32)throw Error('INVALID_DISCLOSURE_DEMAND');
 return {schemaVersion:1,market:'CN',dataClass:'cn-disclosure',subject:'CN:'+code,factKey:'source-declared-disclosure-title',scope:'cninfo:'+id,unit:'text',maxAgeMs,minimumGroups};
}
// This is an internal trusted archive-reader callback, not a public JSON API.
// The raw response receipt and the normalized fact must both be verified by
// E1's actual receipt verifier. Missing authorization or source time fails closed.
function projectCninfoTitle({pages,query,id,maxAgeMs,minimumGroups=2,archiveReceiptFor,permitResearch}={}){
 const demand=disclosureTitleDemand({code:query?.code,id,maxAgeMs,minimumGroups});
 const parsed=prepareCninfoEvidence(pages,query),doc=parsed.documents.find(d=>d.id===id);
 const missing=reason=>({demand,records:[],reason,coverage:parsed.coverage,...flags});
 if(!doc)return missing('DOCUMENT_MISSING_OR_CONFLICTING');
 if(!stamp(doc.publishedAt)||doc.title.length>512)return missing('SOURCE_TIME_OR_VALUE_UNQUALIFIED');
 let allowed=false;try{allowed=typeof permitResearch==='function'&&permitResearch({sourceId:'cninfo',scope:'disclosure-metadata',asOf:query.now})===true;}catch{}
 if(!allowed)return missing('SOURCE_PERMISSION_UNVERIFIED');
 let receipt;try{receipt=typeof archiveReceiptFor==='function'?archiveReceiptFor({rawSha256:doc.rawHash,receivedAt:doc.receivedAt,location:doc.location}):null;}catch{}
 if(!receipt||receipt.sourceId!=='cninfo'||receipt.rawSha256!==doc.rawHash||!token(receipt.receiptId)||receipt.receivedAt!==doc.receivedAt||!stamp(receipt.recordedAt)||receipt.recordedAt<doc.receivedAt||receipt.recordedAt>query.now||!stamp(receipt.validUntil)||receipt.validUntil<=receipt.recordedAt)return missing('ARCHIVE_RECEIPT_UNBOUND');
 const {maxAgeMs:age,minimumGroups:groups,...identity}=demand;
 return {demand,records:[{...identity,recordType:'observed',sourceId:'cninfo',rawSha256:doc.rawHash,receiptId:receipt.receiptId,revision:doc.editionHash,value:doc.title,observedAt:doc.publishedAt,knownAt:doc.receivedAt,receivedAt:receipt.recordedAt,validUntil:receipt.validUntil}],reason:'E1_RECEIPT_VERIFICATION_REQUIRED',coverage:parsed.coverage,sourceLocation:doc.location,...flags};
}
function reviewCninfoTitle(options,{verifyReceipt,changes=[],verifyChange,counterSearch=[],verifyCounterSearch}={}){
 const projection=projectCninfoTitle(options);
 let e1;try{e1=require('./evidence-contract');}catch(e){if(e.code==='MODULE_NOT_FOUND'&&e.message.includes("'./evidence-contract'"))return {...projection,assessment:null,supply:null,bridgeStatus:'e1-not-integrated'};throw e;}
 const assessment=e1.assessEvidence(projection.demand,projection.records,{asOf:options.query.now,verifyReceipt,changes,verifyChange,counterSearch,verifyCounterSearch});
 return {...projection,assessment,supply:e1.matchEvidenceSupply(projection.demand),bridgeStatus:'e1-reviewed'};
}
module.exports={disclosureTitleDemand,projectCninfoTitle,reviewCninfoTitle};
