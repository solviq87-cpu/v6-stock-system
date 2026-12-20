'use strict';
// Shared by raw worker receipts, the daily cycle and journal replay.
// Optional declarations remain readable in historical entries, but a
// contradictory claim must be rejected before projection drops the field.
// Only outcomes emitted by the prospective worker or the daily maturity gate.
// A shared prefix is insufficient: e.g. shadow-promoted is never a valid receipt.
const SHADOW_RESULTS=new Set([
 'candidate-auto-preregistered','shadow-updated','shadow-recovered','shadow-retained',
 'paused-shadow-decay','paused-shadow-cooldown','paused-market-shock',
 'skipped-insufficient-matured-h5-days','skipped-auto-prereg-needs-sealed-history',
 'skipped-awaiting-preregistered-prefix-maturity','skipped-awaiting-post-prereg-signals',
 'skipped-no-new-trial-holdout','skipped-awaiting-post-prereg-matured-days',
 'skipped-insufficient-independent-h5-days','skipped-model-no-change',
 'skipped-global-trial-budget-exhausted','skipped-no-new-training','skipped-identical-evidence'
]);
const forbiddenClaims=['canTrade','canNotify','productionWeightsChanged','weightsChanged',
 'autoPromotion','eligibleForPromotion','deploymentVerified','liveQuotesVerified',
 'providerRightsIndependentlyVerified'];
function researchBoundary(value){
 return !!value&&typeof value==='object'&&!Array.isArray(value)&&!forbiddenClaims.some(k=>k in value&&value[k]!==false)&&
   (!('researchOnly' in value)||value.researchOnly===true)&&(!('ok' in value)||value.ok===true);
}

const allowedShadowStatus=status=>SHADOW_RESULTS.has(status);
function checkStage(stage,out){
 if(!researchBoundary(out)||stage==='independent-shadow-model'&&!allowedShadowStatus(out.status))
  throw Error('研究阶段回执或权限声明不符合只读研究边界');
 return out;
}
module.exports={researchBoundary,allowedShadowStatus,checkStage};
