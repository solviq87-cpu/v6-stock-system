'use strict';
// Candidate planning boundary only. No network, install, entitlement, production write or trading authority.
const actions=new Set(['install','update','run','enable']);
const billing=['requiresPayment','requiresPoints','requiresSubscription','requiresBillingAccount','requiresPaymentMethod','trial','autoCharge','usesPaidQuota','quotaExhausted','mayOverage'];
const permittedCapabilities=new Set(['read-public-evidence','local-research']);
const {isProxy}=require('node:util').types;
const risky=['remoteScript','unreviewedExecutable','externalDataTransfer'];
// Never execute proposal getters or proxy traps as evidence of authorization.
const ownData=(record,key)=>{const d=Object.getOwnPropertyDescriptor(record,key);return d&&Object.hasOwn(d,'value')?d.value:undefined;};
const plain=record=>!!record&&typeof record==='object'&&!isProxy(record)&&!Array.isArray(record)&&[Object.prototype,null].includes(Object.getPrototypeOf(record));
function capabilitiesOK(value){
 if(!Array.isArray(value)||isProxy(value)||value.length>permittedCapabilities.size||Object.getOwnPropertySymbols(value).length)return false;
 const fields=Object.getOwnPropertyDescriptors(value),items=[];
 for(let i=0;i<value.length;i++){const field=fields[i];if(!field||!Object.hasOwn(field,'value')||!permittedCapabilities.has(field.value))return false;items.push(field.value);}
 return Object.keys(fields).length===items.length+1&&new Set(items).size===items.length;
}
const deny=(status,reason)=>Object.freeze({allowed:false,status,reason,networkAllowed:false,installAllowed:false,productionEnableAllowed:false,canTrade:false,canNotify:false});
function assessExternalProposal(candidate,proposal){
 if(!plain(candidate)||typeof ownData(candidate,'id')!=='string')return deny('REJECTED','UNKNOWN_CANDIDATE');
 const descriptor=Object.getOwnPropertyDescriptors(candidate);
 if(Object.getOwnPropertySymbols(candidate).length||Object.values(descriptor).some(d=>!Object.hasOwn(d,'value')))return deny('REJECTED_SECURITY','UNREVIEWED_CANDIDATE_METADATA');
 const candidatePolicy=ownData(candidate,'policy'),servicePolicy=ownData(candidate,'externalServicePolicy');
 const localOnly=servicePolicy==='EXCLUDE_PAID_EXTERNAL_USE_LOCAL_WORKFLOW';
 if(proposal===undefined){
  if(localOnly)return deny('EXCLUDED_PAID','LOCAL_WORKFLOW_ONLY');
  if(candidatePolicy==='reference')return deny('REFERENCE_ONLY','REFERENCE_NOT_EXECUTABLE');
  if(candidatePolicy==='source-pending')return deny('LICENSE_OR_ACCESS_PENDING','EXACT_ROUTE_ENTITLEMENT_NOT_VERIFIED');
  return deny('COST_UNVERIFIED','NO_APPROVED_EXTERNAL_PROPOSAL');
 }
 if(!plain(proposal)||!actions.has(ownData(proposal,'action')))return deny('REJECTED','INVALID_ACTION');
 const descriptors=Object.getOwnPropertyDescriptors(proposal);
 if(Object.getOwnPropertySymbols(proposal).length||Object.values(descriptors).some(d=>!Object.hasOwn(d,'value')))return deny('REJECTED_SECURITY','UNREVIEWED_EXECUTION_OR_EGRESS');
 proposal=Object.assign(Object.create(null),Object.fromEntries(Object.entries(descriptors).map(([k,d])=>[k,d.value])));
 if(localOnly)return deny('EXCLUDED_PAID','LOCAL_WORKFLOW_ONLY');
 if((typeof proposal.feeCny==='number'&&proposal.feeCny>0)||billing.some(k=>proposal[k]===true))return deny('EXCLUDED_PAID','PAYMENT_OR_BILLING_RISK');
 if(proposal.permissions!==undefined&&!capabilitiesOK(proposal.permissions))return deny('REJECTED_SECURITY','UNREVIEWED_OR_PRIVILEGED_CAPABILITY');
 if(risky.some(k=>Object.hasOwn(proposal,k)&&proposal[k]!==false))return deny('REJECTED_SECURITY','UNREVIEWED_EXECUTION_OR_EGRESS');
 if(candidatePolicy==='reference')return deny('REFERENCE_ONLY','REFERENCE_NOT_EXECUTABLE');
 if(proposal.feeCny!==0||!billing.every(k=>proposal[k]===false))return deny('COST_UNVERIFIED','ZERO_FEE_AND_NO_BILLING_RISK_NOT_ESTABLISHED');
 if(proposal.licenseVerified!==true||proposal.dataAccessVerified!==true)return deny('LICENSE_OR_ACCESS_PENDING','SOFTWARE_AND_DATA_RIGHTS_NOT_ESTABLISHED');
 // Untrusted declarations, including claimed signatures or hashes, cannot grant authority.
 return deny('REVIEW_REQUIRED','TRUSTED_APPROVAL_AND_RUNTIME_GATE_NOT_IMPLEMENTED');
}
module.exports={assessExternalProposal};
