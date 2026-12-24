'use strict';
const crypto=require('node:crypto');
// One canonical identity algorithm for selected and sufficiently evidenced
// rejected decisions. Pending rows never call this to manufacture identity.
function decisionIdentity(card,{ruleVersion,positionCapPct}={}){
 const q=card?.quoteBasis||{},plan=card?.plan||{};
 const canonical={ruleVersion,day:card?.day,code:card?.code,strategyAt:card?.strategyAt,
  source:q.source,mode:q.mode,plan:[plan.buyLow,plan.buyHigh,plan.stop,plan.target,plan.positionPct],positionCapPct};
 if(card?.factorRanking?.rankingApplied)canonical.approvedFactorRanking={modelFingerprint:card.factorRanking.modelFingerprint,
  sourceCheckId:card.factorRanking.sourceCheckId,signalDay:card.factorRanking.signalDay,targetDay:card.factorRanking.targetDay};
 return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
module.exports={decisionIdentity};
