'use strict';

// These are existing producer contracts, not strategy holding periods. P03 and
// the original delivery classifier can establish an intraday observation. No
// original short/medium/long strategy-duration contract is supplied by them.
// In particular, row.horizon, a score, a model's 5/20/60-session evaluation
// window or a caller's approval flag cannot manufacture such a contract.
const INTRADAY_OBSERVATIONS=new Set(['p03-intraday','intraday-recommendation','continuous-stock-observation']);

function assistantOriginalHorizonPreference(preferences,originalProducerKind){
  const requested=preferences?.investmentHorizon;
  if(requested==='unspecified')return {matches:true,reason:'investment-horizon-unrestricted',canTrade:false};
  if(requested==='intraday'&&INTRADAY_OBSERVATIONS.has(originalProducerKind))
    return {matches:true,reason:'original-intraday-observation',canTrade:false};
  return {matches:false,reason:'investment-horizon-unavailable',canTrade:false};
}

module.exports={assistantOriginalHorizonPreference};
