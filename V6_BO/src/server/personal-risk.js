'use strict';
const {normalizeStock}=require('../strategy/snapshot-normalizer');
const {prepareCandidateRisk,applyRiskFilter}=require('../strategy/risk-filter');

// Selection requires original monetary evidence. Delivery can only veto a
// published decision, never infer an amount or re-score the underlying bars.
function candidateRisk(stock){
 return prepareCandidateRisk(normalizeStock(stock),stock,{requireLiquidityEvidence:true}).risk;
}
function conflictsWithObservation(r){
 return r.canObserve===false||r.riskWarning||r.withdrawn||r.imported||r.readOnlyBackup||
  r.kind!=null&&r.kind!=='provider'||r.category!=null&&r.category!=='dated-stock-observation'||
  !applyRiskFilter(normalizeStock(r)).pass;
}
module.exports={candidateRisk,conflictsWithObservation};
