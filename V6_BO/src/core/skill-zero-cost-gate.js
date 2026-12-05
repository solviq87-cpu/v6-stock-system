'use strict';
// Candidate planning boundary only. No network, install, entitlement, production write or trading authority.
const actions=new Set(['install','update','run','enable']);
const billing=['requiresPayment','requiresPoints','requiresSubscription','requiresBillingAccount','requiresPaymentMethod','trial','autoCharge','usesPaidQuota','quotaExhausted','mayOverage'];
const permittedCapabilities=new Set(['read-public-evidence','local-research']);
const deny=(status,reason)=>Object.freeze({allowed:false,status,reason,networkAllowed:false,installAllowed:false,productionEnableAllowed:false,canTrade:false,canNotify:false});
function assessExternalProposal(candidate,proposal){
 if(!candidate||typeof candidate.id!=='string')return deny('REJECTED','UNKNOWN_CANDIDATE');
 const localOnly=candidate.externalServicePolicy==='EXCLUDE_PAID_EXTERNAL_USE_LOCAL_WORKFLOW';
 if(proposal===undefined){
  if(localOnly)return deny('EXCLUDED_PAID','LOCAL_WORKFLOW_ONLY');
  if(candidate.policy==='reference')return deny('REFERENCE_ONLY','REFERENCE_NOT_EXECUTABLE');
  if(candidate.policy==='source-pending')return deny('LICENSE_OR_ACCESS_PENDING','EXACT_ROUTE_ENTITLEMENT_NOT_VERIFIED');
  return deny('COST_UNVERIFIED','NO_APPROVED_EXTERNAL_PROPOSAL');
 }
 if(!proposal||typeof proposal!=='object'||Array.isArray(proposal)||!actions.has(proposal.action))return deny('REJECTED','INVALID_ACTION');
 if(localOnly)return deny('EXCLUDED_PAID','LOCAL_WORKFLOW_ONLY');
 if((typeof proposal.feeCny==='number'&&proposal.feeCny>0)||billing.some(k=>proposal[k]===true))return deny('EXCLUDED_PAID','PAYMENT_OR_BILLING_RISK');
 if(proposal.permissions!==undefined&&(!Array.isArray(proposal.permissions)||proposal.permissions.some(p=>!permittedCapabilities.has(p))))return deny('REJECTED_SECURITY','UNREVIEWED_OR_PRIVILEGED_CAPABILITY');
 if(proposal.remoteScript===true||proposal.unreviewedExecutable===true||proposal.externalDataTransfer===true)return deny('REJECTED_SECURITY','UNREVIEWED_EXECUTION_OR_EGRESS');
 if(candidate.policy==='reference')return deny('REFERENCE_ONLY','REFERENCE_NOT_EXECUTABLE');
 if(proposal.feeCny!==0||!billing.every(k=>proposal[k]===false))return deny('COST_UNVERIFIED','ZERO_FEE_AND_NO_BILLING_RISK_NOT_ESTABLISHED');
 if(proposal.licenseVerified!==true||proposal.dataAccessVerified!==true)return deny('LICENSE_OR_ACCESS_PENDING','SOFTWARE_AND_DATA_RIGHTS_NOT_ESTABLISHED');
 // Untrusted declarations, including claimed signatures or hashes, cannot grant authority.
 return deny('REVIEW_REQUIRED','TRUSTED_APPROVAL_AND_RUNTIME_GATE_NOT_IMPLEMENTED');
}
module.exports={assessExternalProposal};
