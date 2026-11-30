'use strict';

// A saved preference is not a delivery approval. This read-only projection
// explains the prerequisites even when no report is currently due. It neither
// evaluates a message nor changes the original scheduler or saved settings.
function assistantDeliveryReadiness({configured,preferences,rules,preview,session,historyStatus}={}) {
  const blockers=[];
  const add=code=>{if(!blockers.includes(code))blockers.push(code);};
  if(rules?.available!==true)add('RULES_UNAVAILABLE');
  if(rules?.sourceKind==='isolated-fixture')add('ISOLATED_RULES_NOT_PRODUCTION');
  const policy=rules?.readiness;
  if(policy?.schemaVersion!==1||policy.scope!=='scheduled-report-policy-prerequisites'||policy.ready!==true)
    add('POLICY_PREREQUISITES_INCOMPLETE');
  if(policy?.schemaVersion===1&&Array.isArray(policy.blockerCodes))
    for(const code of policy.blockerCodes.slice(0,24))
      if(typeof code==='string'&&/^[A-Z][A-Z0-9_]{0,95}$/.test(code))add(code);
  if(preview?.authorityReady!==true)add('PRIVATE_AUTHORITY_UNAVAILABLE');
  if(session?.calendarKnown!==true)add('TRADING_CALENDAR_UNAVAILABLE');
  if(historyStatus!=='available')add('DELIVERY_HISTORY_UNAVAILABLE');
  const enabled=preferences?.enabled===true;
  return Object.freeze({schemaVersion:1,scope:'assistant-scheduled-reports',
    configured:configured===true,enabled,
    state:configured!==true?'unconfigured':!enabled?'disabled':blockers.length?'blocked':'awaiting-report-review',
    prerequisitesReady:blockers.length===0,blockerCodes:Object.freeze(blockers),
    // Even complete prerequisites cannot certify a future message, a gateway
    // response, the user's phone, or the production deployment.
    messageApproved:false,gatewayAccepted:false,receiverConfirmed:false,
    legacyDigestSuppressed:configured===true});
}

module.exports={assistantDeliveryReadiness};
