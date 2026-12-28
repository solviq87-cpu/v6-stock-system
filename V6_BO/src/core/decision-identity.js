'use strict';
const crypto=require('node:crypto');
// One canonical identity algorithm for selected and sufficiently evidenced
// rejected decisions. Pending rows never call this to manufacture identity.
function decisionIdentity(card,{ruleVersion,positionCapPct,ruleFingerprint}={}){
 const q=card?.quoteBasis||{},plan=card?.plan||{};
 const canonical={ruleVersion,day:card?.day,code:card?.code,strategyAt:card?.strategyAt,
  source:q.source,mode:q.mode,plan:[plan.buyLow,plan.buyHigh,plan.stop,plan.target,plan.positionPct],positionCapPct};
 // Bind the decision to the evaluator source release actually loaded. Only a
 // complete lower-case sha256 fingerprint is admissible: absent or malformed
 // values retain the frozen legacy canonical object rather than inventing a
 // version or echoing an unverified one into the identity.
 if(typeof ruleFingerprint==='string'&&/^[a-f0-9]{64}$/.test(ruleFingerprint))canonical.ruleFingerprint=ruleFingerprint;
 if(card?.factorRanking?.rankingApplied)canonical.approvedFactorRanking={modelFingerprint:card.factorRanking.modelFingerprint,
  sourceCheckId:card.factorRanking.sourceCheckId,signalDay:card.factorRanking.signalDay,targetDay:card.factorRanking.targetDay};
 return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
module.exports={decisionIdentity};
